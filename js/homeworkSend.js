/* ==========================================
   Southbound — the quick homework sheet (coach)

   Pick a drill, check who, send. Opens from the Homework page, the Soccer
   page and a client's Homework tab, and from Wrap up (mode "pick": it hands
   the choice back instead of sending). The sheet stays open until the send
   has worked, so nothing chosen is lost. What to show: js/homeworkPicks.js.
   Sending: js/homeworkDeliver.js.
========================================== */

import { pickItems, ownItem, defaultWhen, whenText, inputFor } from "./homeworkPicks.js";
import { SKILLS, isoOf } from "./homeworkModel.js";
import { openSheet } from "./homeworkCoach.js";
import { deliverHomework, deliveredText } from "./homeworkDeliver.js";
import { mountFamilies } from "./parentShare.js";
import { esc } from "./homeworkView.js";
import { icon } from "./icons.js";
import { toast, friendlyError } from "./ui.js";

const today = () => isoOf(new Date());
const first = n => String(n || "Player").split(/\s+/)[0];
const FIRST_SKILLS = ["First touch", "Weak foot"];

let playbook = null;
// The Playbook's drills: the starter ones at once, then the coach's own (this device, then the account copy).
export async function starterDrills() { return (await import("./playbook/drillSeed.js")).SEED_DRILLS; }
export function loadDrills() {
    playbook ||= import("./sessionPlanCoach.js").then(m => m.loadPlaybook()).catch(error => { playbook = null; throw error; });
    return playbook;
}
// The values to save for a pick, with the drill's diagram when it has one.
export async function resolveInput(item, when) {
    let diagram = "";
    if (item.drill?.boardId) { try { diagram = await (await loadDrills()).diagram(item.drill.boardId); } catch { /* sent without the picture */ } }
    return inputFor(item, when, { diagram });
}

// A row in the list, shared with Wrap up.
export const pickRowHtml = (item, on, tag = "") => `<button type="button" class="hs-row${on ? " on" : ""}" data-item="${esc(item.key)}" aria-pressed="${on}"><span class="hs-tick" aria-hidden="true">${icon("check")}</span><span class="hs-main"><b>${esc(item.title)}</b><small>${esc(item.sub)}</small></span>${tag}</button>`;

/**
 * players: [{ uid, name, email, group, one }], to: uids ticked to start with,
 * presets: [{ label, uids }] (a session today), sent: library() rows, item/when: a choice to start from,
 * mode: "send" | "pick", details: open with "how often" showing, beforeSend(uids): e.g. link new players.
 * Resolves to { sent } | { item, when } | null.
 */
export function openSend({ players = [], to = [], presets = [], sent = [], item = null, when = null, mode = "send", details = false, beforeSend = null } = {}) {
    return new Promise(resolve => {
        const single = players.length === 1;
        const st = { drills: [], skill: "", search: "", more: false, item, own: item?.own ? item : null, when: when || defaultWhen(item, today()), details, to: new Set(single ? [players[0].uid] : to), names: false, busy: false, result: null };
        const groups = [
            ...presets.filter(p => p.uids.length),
            { label: "Group", uids: players.filter(p => p.group).map(p => p.uid) },
            { label: "1-on-1", uids: players.filter(p => p.one).map(p => p.uid) },
            { label: "Everyone", uids: players.map(p => p.uid) }
        ].filter(g => g.uids.length);
        // A whole group needs no list of names; one or a few picked players do.
        st.names = !single && st.to.size > 0 && !groups.some(g => g.uids.length === st.to.size && g.uids.every(u => st.to.has(u)));
        const dialog = document.createElement("dialog");
        dialog.className = "sb-dialog hs-dialog";
        dialog.setAttribute("aria-labelledby", "hsTitle");
        const heading = mode === "pick" ? "Pick a drill" : single ? `Homework for ${esc(first(players[0].name))}` : "Send homework";
        dialog.innerHTML = `<div class="hs-sheet">
            <div class="hs-head"><h2 id="hsTitle" tabindex="-1">${heading}</h2><button type="button" class="hs-x" data-close aria-label="Close">${icon("close")}</button></div>
            <div class="hs-body"><div class="hs-skills" role="group" aria-label="Kind of drill"></div>
                <input type="search" class="sb-dialog-input hs-search" placeholder="Search drills" aria-label="Search drills" autocomplete="off" hidden>
                <div class="hs-list"></div>
                <button type="button" class="hs-row hs-own" data-own><span class="hs-plus" aria-hidden="true">${icon("plus")}</span><span class="hs-main"><b>Paste a video or write my own</b></span></button></div>
            <div class="hs-foot"><div class="hs-who"></div><div class="hs-when"></div><p class="hs-err" role="alert" hidden></p><button type="button" class="sb-btn sb-btn-primary hs-go" data-go></button></div></div>`;
        const $ = s => dialog.querySelector(s);
        const items = () => {
            const list = pickItems({ drills: st.drills, sent, skill: st.skill, search: st.search });
            // The choice stays in sight, whatever the filter.
            const chosen = st.own || st.item;
            return chosen && !list.some(i => i.key === chosen.key) ? [chosen, ...list] : list;
        };
        const chip = (label, on, data) => `<button type="button" class="hs-chip${on ? " on" : ""}" ${data} aria-pressed="${on}">${esc(label)}</button>`;

        const drawSkills = () => {
            const shown = st.more ? SKILLS : FIRST_SKILLS;
            $(".hs-skills").innerHTML = chip("Quick", !st.skill && !st.search, `data-skill=""`) + shown.map(s => chip(s, st.skill === s, `data-skill="${esc(s)}"`)).join("") + (st.more ? "" : `<button type="button" class="hs-chip" data-more>More</button>`);
            $(".hs-search").hidden = !st.more;
        };
        const drawList = () => {
            const list = items();
            $(".hs-list").innerHTML = list.length ? list.map(i => pickRowHtml(i, i.key === st.item?.key)).join("")
                : `<p class="hs-none">${st.search ? "No drill matches that." : st.drills.length ? "No solo drill for that yet. Try another, or write your own." : "Loading drills…"}</p>`;
        };
        const sameSet = uids => uids.length === st.to.size && uids.every(u => st.to.has(u));
        const drawWho = () => {
            const box = $(".hs-who");
            if (mode === "pick" || single) { box.innerHTML = ""; return; }
            const lit = groups.find(g => sameSet(g.uids));
            box.innerHTML = players.length ? `<span class="hs-k">To</span><div class="hs-chips">${groups.map((g, i) => chip(`${g.label} · ${g.uids.length}`, g === lit, `data-group="${i}"`) + (i ? "" : chip("Choose", st.names, "data-names"))).join("")}</div>
                ${st.names ? `<div class="hs-chips hs-names">${players.map(p => chip(first(p.name) + (players.some(o => o !== p && first(o.name) === first(p.name)) ? ` ${String(p.name).split(/\s+/).slice(1).join(" ")}` : ""), st.to.has(p.uid), `data-player="${esc(p.uid)}"`)).join("")}</div>` : ""}`
                : `<p class="hs-none">No soccer players yet. A client with a soccer service shows up here.</p>`;
        };
        const drawWhen = () => {
            $(".hs-sheet").classList.toggle("is-details", st.details);
            const w = st.when, seg = [["once", 1, "Once"], ["weekly", 2, "2×"], ["weekly", 3, "3×"], ["weekly", 4, "4×"], ["weekly", 5, "5×"], ["daily", 7, "Daily"]];
            $(".hs-when").innerHTML = !st.item ? "" : `<div class="hs-line"><span>${esc(whenText(w))}</span><button type="button" data-details aria-expanded="${st.details}">${st.details ? "Hide" : "Change"}</button></div>
                ${st.details ? `<div class="hs-details">${w.cadence === "goal" ? "" : `<div class="hs-seg" role="group" aria-label="How often in a week">${seg.map(([c, n, label]) => { const on = w.cadence === c && (c !== "weekly" || w.timesPerWeek === n); return `<button type="button" class="${on ? "on" : ""}" data-often="${c}:${n}" aria-pressed="${on}">${label}</button>`; }).join("")}</div>`}
                    <label class="hs-field"><span>Due</span><input class="sb-dialog-input" type="date" data-due min="${today()}" value="${esc(w.dueDate || "")}"></label>
                    <label class="hs-field"><span>Your line, above the steps (optional)</span><input class="sb-dialog-input" type="text" data-line maxlength="200" placeholder="Left foot only this week" value="${esc(w.line)}" autocomplete="off"></label></div>` : ""}`;
        };
        const drawGo = () => {
            const n = st.to.size, go = $("[data-go]");
            const ready = st.item && (mode === "pick" || n);
            go.disabled = st.busy || !ready;
            go.textContent = st.busy ? "Sending…" : mode === "pick" ? (st.item ? "Use this drill" : "Pick a drill")
                : !st.item ? (n ? "Pick a drill" : "Pick a drill and a player") : !n ? "Pick a player"
                : `Send to ${n === 1 ? first(players.find(p => st.to.has(p.uid))?.name) : `${n} players`}`;
        };
        const draw = () => { drawSkills(); drawList(); drawWho(); drawWhen(); drawGo(); };
        const fail = text => { const e = $(".hs-err"); e.textContent = text; e.hidden = !text; };

        const send = async () => {
            if (st.when.dueDate && st.when.dueDate < today()) { st.details = true; drawWhen(); return fail("That due date has passed. Pick today or later."); }
            if (mode === "pick") { st.result = { item: st.item, when: st.when }; dialog.close(); return; }
            fail(""); st.busy = true; drawGo();
            const chosen = players.filter(p => st.to.has(p.uid));
            try {
                const input = await resolveInput(st.item, st.when);
                const blocked = new Set(beforeSend ? await beforeSend(chosen.map(p => p.uid)) || [] : []);
                const result = await deliverHomework(chosen.filter(p => !blocked.has(p.uid)), input);
                (st.emails ||= []).push(result.emailed);
                const failed = [...chosen.filter(p => blocked.has(p.uid)), ...result.failed];
                st.result = { sent: [...(st.result?.sent || []), ...result.sent] };
                st.busy = false;
                if (failed.length) {
                    // Only the ones that didn't go stay picked, so trying again can't send twice.
                    st.to = new Set(failed.map(p => p.uid)); st.names = true;
                    const who = failed.slice(0, 3).map(p => first(p.name)).join(", ") + (failed.length > 3 ? ` and ${failed.length - 3} more` : "");
                    fail(result.sent.length ? `Sent to ${result.sent.length}. It didn't reach ${who}. Try again.` : friendlyError(result.error || new Error("not-linked"), "send that"));
                    drawWho(); drawGo(); return;
                }
                if (result.queued) { toast(deliveredText(result, chosen.map(p => p.name))); dialog.close(); return; }
                showSent(input, players.filter(p => st.result.sent.some(s => s.uid === p.uid)), Promise.all(st.emails).then(lists => lists.flat()));
            } catch (error) { console.error(error); st.busy = false; fail(friendlyError(error, "send that")); drawGo(); }
        };
        const showSent = (input, done, emailed) => {
            $(".hs-sheet").innerHTML = `<div class="hs-head"><h2 tabindex="-1">Sent</h2><button type="button" class="hs-x" data-close aria-label="Close">${icon("close")}</button></div>
                <div class="hs-body"><p class="hs-lead">${esc(input.title)} went to ${done.length === 1 ? esc(first(done[0].name)) : `${done.length} players`}.</p><span class="hs-k">Let the families know</span>
                <p class="hs-lead">The link opens without signing in. It shows the open homework and the last session.</p><div class="hs-fams"></div></div>
                <div class="hs-foot"><button type="button" class="sb-btn sb-btn-primary hs-go" data-close>Done</button></div>`;
            $("h2").focus();
            const rows = done.map(p => ({ uid: p.uid, name: p.name, note: p.email ? "Sending the email" : "" }));
            const families = mountFamilies($(".hs-fams"), rows);
            // Say what really happened to each email, not what was hoped.
            emailed.then(uids => {
                rows.forEach((r, i) => { if (done[i].email && r.note === "Sending the email") r.note = uids.includes(r.uid) ? "Email sent" : "The email didn't go. Text them the link."; });
                families.redraw();
            });
        };

        dialog.addEventListener("click", async event => {
            if (event.target === dialog && !st.item) { dialog.close(); return; }
            const hit = name => event.target.closest(`[data-${name}]`);
            if (st.busy) return;
            if (hit("close")) { dialog.close(); return; }
            if (hit("more")) { st.more = true; drawSkills(); return; }
            const skill = hit("skill");
            if (skill) { st.skill = skill.dataset.skill; st.search = ""; $(".hs-search").value = ""; drawSkills(); drawList(); return; }
            if (hit("own")) {
                const values = await openSheet({ firstName: single ? first(players[0].name) : "them", prefill: st.own?.own || null, submitLabel: "Use this" });
                if (!values) return;
                st.own = st.item = ownItem(values); st.when = defaultWhen(st.item, today()); draw(); return;
            }
            const row = hit("item");
            if (row) {
                const next = items().find(i => i.key === row.dataset.item);
                if (!next) return;
                const { line } = st.when;
                st.item = next; st.when = { ...defaultWhen(next, today()), line }; fail("");
                drawList(); drawWhen(); drawGo();
                dialog.querySelector(`[data-item="${CSS.escape(next.key)}"]`)?.focus({ preventScroll: true });
                return;
            }
            const group = hit("group");
            if (group) { st.to = new Set(groups[Number(group.dataset.group)].uids); drawWho(); drawGo(); return; }
            if (hit("names")) { st.names = !st.names; drawWho(); return; }
            const player = hit("player");
            if (player) { const u = player.dataset.player; st.to.has(u) ? st.to.delete(u) : st.to.add(u); drawWho(); drawGo(); dialog.querySelector(`[data-player="${CSS.escape(u)}"]`)?.focus({ preventScroll: true }); return; }
            if (hit("details")) { st.details = !st.details; drawWhen(); return; }
            const often = hit("often");
            if (often) { const [cadence, n] = often.dataset.often.split(":"); Object.assign(st.when, { cadence, timesPerWeek: Number(n) }); drawWhen(); return; }
            if (hit("go")) send();
        });
        dialog.addEventListener("input", event => {
            if (event.target.matches(".hs-search")) { st.search = event.target.value; if (st.search) st.skill = ""; drawSkills(); drawList(); }
            if (event.target.matches("[data-line]")) st.when.line = event.target.value;
        });
        dialog.addEventListener("change", event => { if (event.target.matches("[data-due]")) { st.when.dueDate = event.target.value; fail(""); $(".hs-line span").textContent = whenText(st.when); } });
        dialog.addEventListener("cancel", event => { if (st.busy) event.preventDefault(); });
        dialog.addEventListener("close", () => { dialog.remove(); resolve(st.result); });
        document.body.append(dialog);
        draw();
        dialog.showModal();
        $("h2").focus({ preventScroll: true });
        // Starter drills first (they ship with the app), then the coach's own Playbook.
        starterDrills().then(d => { if (!st.drills.length) { st.drills = d; if (dialog.isConnected && $(".hs-list")) drawList(); } }).catch(() => {});
        loadDrills().then(pb => { st.drills = [...pb.drills.values()]; if (dialog.isConnected && $(".hs-list")) drawList(); }).catch(() => {});
    });
}
