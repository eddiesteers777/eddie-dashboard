import "./shell.js";
import * as D from "./drillModel.js";
import { SEED_DRILLS } from "./drillSeed.js";
import { loadLibrary } from "./boardLibrary.js";
import { boardThumb } from "./boardThumb.js";
import { diagramFor } from "./drillDiagramData.js";
import { diagramPanel } from "./drillDiagram.js";
import { isSignedIn, isCoachUser } from "./cloud.js";
import * as HW from "./drillHomework.js";
import { addDays } from "../homeworkModel.js";
import { KEYS, migrateOldKeys, applyTheme } from "./store.js";
import * as P from "./practiceModel.js";

const KEY = KEYS.drills, LIB_KEY = KEYS.library;
const $ = id => document.getElementById(id);


let drills = [], topic = "", editingId = null, openId = null;

function read() {
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) { const l = D.parseDrills(raw); if (l) return l; }
    } catch {}
    return D.mergeSeeds([], SEED_DRILLS); // first visit: starter drills
}
function write(list) {
    drills = list;
    try { localStorage.setItem(KEY, D.serializeDrills(list)); } catch { toast("Couldn't save on this device"); }
    render();
}
const boards = () => { try { return loadLibrary(localStorage.getItem(LIB_KEY)).boards; } catch { return []; } };

function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("on");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200);
}
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function render() {
    const list = D.filterDrills(drills, { topic, q: $("q").value, intensity: $("fInt").value, maxMinutes: Number($("fMin").value) });
    $("count").textContent = `${drills.length} drills`;
    const tbox = $("topics");
    if (!tbox.childElementCount) {
        for (const t of ["", ...D.TOPICS]) {
            const b = h("button", "pb-tool", t || "All"); b.type = "button"; b.dataset.t = t;
            b.onclick = () => { topic = t; render(); };
            tbox.appendChild(b);
        }
    }
    [...tbox.children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.t === topic)));
    const grid = $("grid"); grid.replaceChildren();
    $("none").hidden = list.length > 0;
    const none = $("none"), clr = $("clearF");
    none.querySelector("p").textContent = drills.length ? "No drills match. Clear a filter or add your own." : "No drills yet. Add your own, or bring back the starter drills from More.";
    clr.hidden = !drills.length;
    // Said before the tiles return below, so the count goes away when the last filter does (2026-12-28 audit).
    const on = [D_int() && `${D_int()} intensity`, Number($("fMin").value) && `${$("fMin").value} min or less`].filter(Boolean);
    $("filtN").hidden = !on.length; $("filtN").textContent = on.length;
    $("filtOn").hidden = !on.length; $("filtWhat").textContent = `Showing ${on.join(", ")}.`;
    // Library opens on skill tiles; a skill, a search or a filter shows the drills themselves.
    const tiles = !topic && !$("q").value.trim() && !D_int() && !Number($("fMin").value);
    tbox.hidden = tiles || !!topic;
    if (tiles && drills.length) {
        const box = h("div", "dr-tiles");
        for (const { topic: name, count } of D.topicCounts(drills)) {
            const b = h("button", "dr-tile"); b.type = "button"; b.append(h("b", "", String(count)), h("span", "", name));
            b.onclick = () => { topic = name; render(); window.scrollTo({ top: 0 }); };
            box.append(b);
        }
        grid.append(box);
        renderTray();
        return;
    }
    if (topic) { const back = h("button", "dr-back", "\u2039 Library"); back.type = "button"; back.onclick = () => { topic = ""; render(); }; grid.append(back); }
    const bs = boards(), byTopic = new Map();
    for (const d of list) { if (!byTopic.has(d.topic)) byTopic.set(d.topic, []); byTopic.get(d.topic).push(d); }
    for (const [name, items] of byTopic) {
        const head = h("div", "dr-sec-h"); head.append(h("span", "", name), h("span", "", String(items.length)));
        grid.append(head);
        for (const d of items) {
            const row = h("div", "dr-row");
            const board = d.boardId && bs.find(x => x.id === d.boardId);
            if (board) { const t = h("span", "dr-thumb"); try { t.append(boardThumb(board.board)); row.append(t); } catch {} }
            const c = h("button", "dr-card"); c.type = "button";
            c.append(h("b", "", d.name));
            const meta = h("span", "dr-meta", `${d.minutes} min · ${d.minPlayers}+ players`);
            meta.append(h("span", "dr-int " + d.intensity, d.intensity));
            c.append(meta);
            c.onclick = () => showDetail(d.id);
            const on = picked.has(d.id);
            const pick = h("button", "dr-pick", on ? "\u2713" : "+"); pick.type = "button";
            pick.setAttribute("aria-pressed", String(on));
            pick.setAttribute("aria-label", (on ? "Remove " : "Add ") + d.name + (on ? " from" : " to") + " practice");
            pick.dataset.id = d.id; pick.onclick = () => togglePick(d.id);
            row.append(c, pick);
            grid.append(row);
        }
    }
    renderTray();
}
const D_int = () => $("fInt").value;

// Picked drills collect in a tray; "Open practice" adds them to the current practice and opens the planner.
const picked = new Set();
function togglePick(id) {
    if (picked.has(id)) picked.delete(id); else picked.add(id);
    render();
    [...document.querySelectorAll(".dr-pick")].find(b => b.dataset.id === id)?.focus({ preventScroll: true }); // the row was redrawn
}
function renderTray() {
    const chosen = drills.filter(d => picked.has(d.id));
    $("tray").hidden = !chosen.length;
    if (!chosen.length) return;
    $("trayN").textContent = `${chosen.length} drill${chosen.length === 1 ? "" : "s"} picked`;
    $("trayM").textContent = `${chosen.reduce((a, d) => a + d.minutes, 0)} min`;
}
function openPractice() {
    const chosen = drills.filter(d => picked.has(d.id));
    if (!chosen.length) return;
    let pr = null;
    try { pr = P.parsePractice(JSON.parse(localStorage.getItem(KEYS.practice) || "null")); } catch {}
    pr = pr || P.newPractice();
    let items = pr.items;
    for (const d of chosen) if (items.length < 20 && !items.some(i => i.drillId === d.id)) items = P.addItem(items, d);
    try { localStorage.setItem(KEYS.practice, JSON.stringify({ ...pr, items })); } catch { return toast("Couldn't save on this device"); }
    location.href = "playbook-practice.html";
}

function section(title, body) {
    const s = h("div", "dr-sec"); s.append(h("h3", "", title));
    if (Array.isArray(body)) { const ul = h("ul"); body.forEach(x => ul.append(h("li", "", x))); s.append(ul); } else s.append(h("p", "", body));
    return s;
}

function showDetail(id) {
    const d = drills.find(x => x.id === id); if (!d) return;
    openId = id;
    const dlg = $("detail"); dlg.replaceChildren();
    dlg.append(h("span", "dr-tag", d.topic), h("h2", "", d.name));
    const meta = h("p", "dr-meta", `${d.minutes} min · ${d.minPlayers}+ players${d.space ? " · " + d.space : ""}`);
    meta.append(h("span", "dr-int " + d.intensity, d.intensity));
    dlg.append(meta);
    const board = d.boardId && boards().find(b => b.id === d.boardId);
    const dia = board ? null : diagramFor(d);
    const cols = h("div", "dr-cols" + (board || dia ? " has-pic" : ""));
    const left = h("div");
    if (d.equipment.length) left.append(section("Equipment", d.equipment.join(", ")));
    if (d.setup) left.append(section("Setup", d.setup));
    if (d.how) left.append(section("How it runs", d.how));
    if (d.points.length) left.append(section("Coaching points", d.points));
    if (d.progressions.length) left.append(section("Make it harder", d.progressions));
    if (d.easier.length) left.append(section("Make it easier", d.easier));
    cols.append(left);
    if (board) { const pic = h("div", "dr-sec"); pic.append(h("h3", "", "Diagram"), boardThumb(board.board)); cols.append(pic); }
    if (dia) { const pic = h("div", "dr-sec dr-dia"); pic.append(h("h3", "", "Diagram"), diagramPanel(dia, d.name)); cols.prepend(pic); }
    dlg.append(cols);
    const act = h("div", "dr-detail-actions");
    const btn = (label, cls, fn) => { const b = h("button", "pb-btn " + cls, label); b.type = "button"; b.onclick = () => fn(b); act.append(b); return b; };
    if (board) { const a = h("a", "pb-btn", "Open diagram on board"); a.href = "playbook-board.html?board=" + encodeURIComponent(board.id); act.append(a); }
    btn(picked.has(id) ? "Remove from practice" : "Add to practice", picked.has(id) ? "" : "pb-primary", () => { dlg.close(); togglePick(id); });
    if (isCoachUser()) btn("Assign as homework", "", () => openAssign(d, board));
    btn("Print", "", () => window.print());
    btn("Edit", "", () => { dlg.close(); openEditor(id); });
    btn("Copy", "", () => { const r = D.duplicateDrill(drills, id); write(r.list); dlg.close(); toast("Copy added"); });
    btn("Delete", "", b => {
        if (b.dataset.arm !== "1") { b.dataset.arm = "1"; b.textContent = "Tap to confirm"; setTimeout(() => { b.dataset.arm = ""; b.textContent = "Delete"; }, 3000); return; }
        write(D.deleteDrill(drills, id)); dlg.close(); toast("Deleted");
    });
    btn("Close", "", () => dlg.close());
    dlg.append(act);
    dlg.showModal();
}

// Assign this drill to a linked client as homework, with its diagram if there is one.
async function openAssign(d, board) {
    let links = [], mod = null;
    try {
        const [ca, hw] = await Promise.all([import("../coachAccess.js"), import("../homeworkDeliver.js")]);
        mod = hw; links = await ca.listMyClients();
        // Soccer players only; a profile that won't load stays in the list.
        const [{ getProfile }, { hasSoccerService }] = await Promise.all([import("../userProfile.js"), import("../services.js")]);
        const soccer = await Promise.all(links.map(l => getProfile(l.clientUid).then(p => !p || hasSoccerService(p.services), () => true)));
        links = links.filter((_, i) => soccer[i]);
    } catch { return toast("Couldn't reach your clients. Check your connection."); }
    if (!links.length) { const { sbAlert } = await import("../ui.js"); return sbAlert("A client with a soccer service shows up here. Then you can send them drills.", { title: "No soccer players yet" }); }
    const dlg = $("assign"); dlg.replaceChildren();
    const picked = new Set(links.length === 1 ? [links[0].clientUid] : []);
    const e = (tag, cls, text) => h(tag, cls, text);
    const field = (label, el) => { const l = e("label"); l.append(label, el); return l; };
    dlg.append(e("h2", "", "Assign as homework"));
    const who = e("div", "gm-squad");
    const chips = links.map(l => { const b = e("button", "gm-chip", (l.clientName || "Client").split(" ")[0]); b.type = "button"; b.onclick = () => { picked.has(l.clientUid) ? picked.delete(l.clientUid) : picked.add(l.clientUid); sync(); }; who.append(b); return [b, l.clientUid]; });
    const sync = () => chips.forEach(([b, u]) => { b.classList.toggle("on", picked.has(u)); b.setAttribute("aria-pressed", String(picked.has(u))); });
    sync();
    const lbl = e("p", "pb-hint", "Who is it for? Tap one or more."); dlg.append(lbl, who);
    const title = e("input"); title.maxLength = 100; title.value = d.name;
    const cad = e("select"); [["weekly", "Weekly"], ["daily", "Daily"], ["once", "Once"]].forEach(([v, t]) => cad.add(new Option(t, v)));
    const per = e("input"); per.type = "number"; per.min = 1; per.max = 7; per.value = 3; per.inputMode = "numeric";
    const perL = field("Times a week", per);
    cad.onchange = () => { perL.hidden = cad.value !== "weekly"; };
    const due = e("input"); due.type = "date"; due.value = addDays(todayIso(), 7);
    const note = e("textarea"); note.rows = 5; note.maxLength = 1000; note.value = HW.noteFor(d);
    const row = e("div", "dr-two"); row.append(field("How often", cad), perL);
    dlg.append(field("Title", title), row, field("Due", due));
    let withPic = false, token = "";
    if (board) {
        token = await HW.diagramToken(board.board);
        if (token) {
            withPic = true;
            const cb = e("input"); cb.type = "checkbox"; cb.checked = true; cb.onchange = () => { withPic = cb.checked; pic.hidden = !cb.checked; };
            const l = e("label", "gm-tick"); l.append(cb, " Send the diagram too");
            const pic = e("div", "gm-pic"); pic.append(boardThumb(board.board));
            dlg.append(l, pic);
        }
    }
    if (!HW.soloFriendly(d)) dlg.append(e("p", "pb-hint", `Heads up: this drill is set up for ${d.minPlayers}+ players. Add a line to the note if it needs a partner.`));
    dlg.append(field("Note for them (from the drill, edit freely)", note));
    const foot = e("div", "pb-dlg-foot");
    const cancel = e("button", "pb-btn", "Cancel"); cancel.type = "button"; cancel.onclick = () => dlg.close();
    const go = e("button", "pb-btn pb-primary", "Assign"); go.type = "button";
    go.onclick = async () => {
        if (!picked.size) return toast("Pick a player first.");
        if (due.value && due.value < todayIso()) return toast("That due date has passed. Pick today or later.");
        go.disabled = true;
        const players = links.filter(l => picked.has(l.clientUid)).map(l => ({ uid: l.clientUid, name: l.clientName, email: l.clientEmail }));
        const result = await mod.deliverHomework(players, { ...HW.assignmentFor(d, { diagram: withPic ? token : "", due: due.value, cadence: cad.value, timesPerWeek: Number(per.value) }), title: title.value, note: note.value });
        go.disabled = false;
        if (result.failed.length) {
            // Only the ones that didn't go stay picked.
            picked.clear(); result.failed.forEach(p => picked.add(p.uid)); sync();
            const { friendlyError } = await import("../ui.js");
            return toast(result.sent.length ? `Sent to ${result.sent.length}. ${result.failed.length} didn't go, try again.` : friendlyError(result.error, "send that"));
        }
        dlg.close(); toast(mod.deliveredText(result, players.map(p => p.name)));
    };
    foot.append(cancel, go); dlg.append(foot);
    $("detail").close(); dlg.showModal();
}
const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };

function openEditor(id) {
    editingId = id || null;
    const d = id ? drills.find(x => x.id === id) : null;
    const f = $("form");
    $("edTitle").textContent = d ? "Edit drill" : "New drill";
    const sel = $("edTopic"); if (!sel.options.length) D.TOPICS.forEach(t => sel.add(new Option(t)));
    const bs = $("edBoard"); bs.replaceChildren(new Option("No diagram", ""));
    boards().forEach(b => bs.add(new Option(b.name, b.id)));
    const v = d || { name: "", topic: topic || "Passing", intensity: "Medium", minutes: 10, minPlayers: 6, space: "", equipment: [], setup: "", how: "", points: [], progressions: [], easier: [], boardId: "" };
    for (const k of ["name", "topic", "intensity", "minutes", "minPlayers", "space", "setup", "how", "boardId"]) f.elements[k].value = v[k];
    for (const k of ["equipment", "points", "progressions", "easier"]) f.elements[k].value = v[k].join("\n");
    $("editor").showModal();
}

function wire() {
    ["q", "fInt", "fMin"].forEach(id => $(id).addEventListener("input", render));
    $("newDrill").onclick = () => openEditor(null);
    $("trayGo").onclick = openPractice;
    $("filtClear").onclick = () => { $("fInt").value = ""; $("fMin").value = "0"; render(); $("filt").querySelector("summary").focus(); };
    // Coming Back to this page, the browser puts the old search and filters into the boxes after the first draw.
    addEventListener("pageshow", () => setTimeout(render));
    $("clearF").onclick = () => { $("q").value = ""; $("fInt").value = ""; $("fMin").value = "0"; topic = ""; render(); };
    $("edCancel").onclick = () => $("editor").close();
    $("form").onsubmit = e => {
        e.preventDefault();
        const f = $("form").elements, o = { id: editingId || "" };
        for (const k of ["name", "topic", "intensity", "minutes", "minPlayers", "space", "setup", "how", "boardId", "equipment", "points", "progressions", "easier"]) o[k] = f[k].value;
        const r = D.saveDrill(drills, o);
        if (!r.id) return toast("Give the drill a name");
        write(r.list); $("editor").close(); toast("Drill saved");
    };
    $("more").onclick = () => $("moreDlg").showModal();
    $("mClose").onclick = () => $("moreDlg").close();
    $("mBackup").onclick = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([D.serializeDrills(drills)], { type: "application/json" })); a.download = "southbound-playbook-drills.json";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        $("moreDlg").close(); toast("Backup saved");
    };
    $("mImport").onchange = async e => {
        const file = e.target.files[0]; e.target.value = "";
        if (!file) return;
        const inc = D.parseDrills(await file.text());
        $("moreDlg").close();
        if (!inc) return toast("That isn't a drills file");
        const before = drills.length; write(D.importDrills(drills, inc)); toast(`Added ${drills.length - before} drills`);
    };
    $("mSeeds").onclick = () => { const before = drills.length; write(D.mergeSeeds(drills, SEED_DRILLS)); $("moreDlg").close(); toast(drills.length > before ? `Added ${drills.length - before} starter drills` : "All starter drills are already here"); };
}

// A device that already has drills is offered starter drills added since it last looked, once,
// without bringing back any it deleted: it compares counts, not names.
function offerNewSeeds() {
    try {
        const total = SEED_DRILLS.length, seen = Number(localStorage.getItem(KEYS.seedsOffered));
        const returning = Boolean(localStorage.getItem(KEY));
        if (!returning || !seen) { localStorage.setItem(KEYS.seedsOffered, String(total)); return; }
        if (seen >= total) return;
        const box = h("div", "dr-new"); box.setAttribute("role", "status");
        const add = h("button", "pb-btn pb-primary", "Add them"); add.type = "button";
        const skip = h("button", "pb-btn", "Not now"); skip.type = "button";
        const done = () => { try { localStorage.setItem(KEYS.seedsOffered, String(total)); } catch {} box.remove(); };
        add.onclick = () => { const before = drills.length; write(D.mergeSeeds(drills, SEED_DRILLS)); done(); toast(`Added ${drills.length - before} starter drills`); };
        skip.onclick = done;
        box.append(h("span", "", `${total - seen} new starter drill${total - seen === 1 ? "" : "s"} since you last looked.`), add, skip);
        $("topics").before(box);
    } catch { /* storage unavailable: no banner */ }
}

(() => {
    migrateOldKeys(); applyTheme();
    drills = read();
    wire(); render(); offerNewSeeds();
})();
