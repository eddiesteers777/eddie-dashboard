/* ==========================================
   Southbound — the coach's soccer Players page (soccer-players.html)

   A coach's own players and their camps' (every soccer client for the
   admin): search, filter, tick several or tap Assign on one to send
   homework. The rows and the send sheet are js/soccerSend.js; the pure
   parts js/soccerCoachModel.js.
========================================== */

import { listenForAuth } from "./auth.js";
import { listRequestsForMyClients } from "./scheduling.js";
import { listHomeworkIAssigned } from "./homework.js";
import { listMyClients } from "./coachAccess.js";
import { shareWithParent } from "./parentShare.js";
import { filterPlayers, PLAYER_FILTERS } from "./soccerCoachModel.js";
import { loadCoachPlayers, sendHomework } from "./soccerSend.js";
import { getNavAccess } from "./navAccess.js";
import { esc } from "./homeworkView.js";
import { friendlyError } from "./ui.js";

const $ = id => document.getElementById(id);
const empty = text => `<div class="sc-empty">${esc(text)}</div>`;

let pl = { onlyMine: false, mine: new Set(), rows: [], camps: [], filter: "all", search: "", picked: new Set() };
const ago = ms => { if (!ms) return "no practice yet"; const d = Math.floor((Date.now() - ms) / 864e5); return d <= 0 ? "practiced today" : d === 1 ? "practiced yesterday" : `practiced ${d} days ago`; };
const initials = name => String(name || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
const STATUS = { new: ["New", "ice"], behind: ["Behind", "clay"], ok: ["On track", "sage"] };

const baseRows = () => pl.onlyMine ? pl.rows.filter(r => pl.mine.has(r.uid)) : pl.rows;
const campOf = filter => pl.camps.find(c => `camp:${c.id}` === filter);
function shownRows() {
    const camp = campOf(pl.filter);
    return camp ? filterPlayers(baseRows().filter(r => camp.uids.includes(r.uid)), "all", pl.search) : filterPlayers(baseRows(), pl.filter, pl.search);
}

function renderPlayers() {
    const base = baseRows();
    const shown = shownRows();
    $("scPlCount").textContent = `${base.length} ${base.length === 1 ? "player" : "players"}`;
    const n = f => filterPlayers(base, f).length;
    const mineCount = pl.rows.filter(r => pl.mine.has(r.uid)).length;
    const scope = pl.rows.length > mineCount ? `<button type="button" class="sc-chip${pl.onlyMine ? " on" : ""}" data-mine aria-pressed="${pl.onlyMine}">${pl.onlyMine ? `My players ${mineCount}` : `All players ${pl.rows.length}`} · switch</button>` : "";
    $("scPlChips").innerHTML = scope + PLAYER_FILTERS.map(([id, label]) => `<button type="button" class="sc-chip${pl.filter === id ? " on" : ""}" data-filter="${id}" aria-pressed="${pl.filter === id}">${esc(label)} ${n(id)}</button>`).join("")
        + pl.camps.map(c => `<button type="button" class="sc-chip${pl.filter === `camp:${c.id}` ? " on" : ""}" data-filter="camp:${esc(c.id)}" aria-pressed="${pl.filter === `camp:${c.id}`}">${esc(c.label)} ${c.uids.length}</button>`).join("")
        + (shown.length ? `<button type="button" class="sc-chip" data-all>${shown.every(r => pl.picked.has(r.uid)) ? "Clear shown" : "Select all shown"}</button>` : "");
    $("scPlayers").innerHTML = shown.length ? shown.map(r => {
        const [label, tone] = STATUS[r.status];
        return `<div class="sc-prow${pl.picked.has(r.uid) ? " picked" : ""}">
            <label class="sc-tick"><input type="checkbox" data-pick="${esc(r.uid)}" ${pl.picked.has(r.uid) ? "checked" : ""} aria-label="Pick ${esc(r.name)}"><span></span></label>
            ${pl.mine.has(r.uid) ? `<a class="sc-pmain" href="client.html?uid=${encodeURIComponent(r.uid)}&tab=homework">` : `<div class="sc-pmain">`}<span class="ac-av">${esc(initials(r.name))}</span><div><b>${esc(r.name)}</b><small>${esc(r.kind)} · ${r.homework ? `${r.homework} homework` : "no homework yet"} · ${esc(ago(r.lastMs))}${pl.mine.has(r.uid) ? "" : " · not yet yours"}</small></div>${pl.mine.has(r.uid) ? "</a>" : "</div>"}
            <span class="sc-pill ${tone}">${label}</span>
            <div class="sc-pacts"><button type="button" class="sb-btn ${r.status === "new" ? "sb-btn-primary" : "sb-btn-secondary"}" data-assign="${esc(r.uid)}">Assign</button>
            ${pl.mine.has(r.uid) ? `<a class="sb-btn sb-btn-tertiary" href="soccer-preview.html?uid=${encodeURIComponent(r.uid)}">View as player</a><button type="button" class="sb-btn sb-btn-tertiary" data-parent="${esc(r.uid)}">Share with parent</button><button type="button" class="sb-btn sb-btn-tertiary" data-emergency="${esc(r.uid)}">Emergency</button>` : ""}</div></div>`;
    }).join("") : empty(pl.rows.length ? "Nobody matches." : pl.admin ? "No soccer clients yet. A client with a soccer service shows up here." : "No players yet. Invite one, or ask Eddie to add someone who already has an account.");
    const k = pl.picked.size;
    $("scPickBar").hidden = !k;
    $("scPickText").textContent = `${k} ${k === 1 ? "player" : "players"} picked`;
}

async function assignTo(uids) {
    const reached = await sendHomework(pl, uids);
    if (!reached) return;
    reached.forEach(u => pl.picked.delete(u));
    renderPlayers();
}

function wirePlayers() {
    $("scPlSearch").addEventListener("input", e => { pl.search = e.target.value; renderPlayers(); });
    $("scPlayersWrap").addEventListener("click", e => {
        if (e.target.closest("[data-mine]")) { pl.onlyMine = !pl.onlyMine; renderPlayers(); return; }
        const f = e.target.closest("[data-filter]");
        if (f) { pl.filter = f.dataset.filter; renderPlayers(); return; }
        if (e.target.closest("[data-all]")) {
            const shown = shownRows();
            const all = shown.every(r => pl.picked.has(r.uid));
            shown.forEach(r => all ? pl.picked.delete(r.uid) : pl.picked.add(r.uid));
            renderPlayers(); return;
        }
        const par = e.target.closest("[data-parent]");
        if (par) {
            const row = pl.rows.find(r => r.uid === par.dataset.parent);
            if (row && pl.user) shareWithParent({ coachUid: pl.user.uid, coachName: pl.user.displayName || "", uid: row.uid, name: row.name, requests: pl.requests, homework: pl.homework });
            return;
        }
        const em = e.target.closest("[data-emergency]");
        if (em) { const row = pl.rows.find(r => r.uid === em.dataset.emergency); if (row) import("./emergencySheet.js").then(m => m.openEmergency([{ uid: row.uid, name: row.name }])); return; }
        const a = e.target.closest("[data-assign]");
        if (a) { assignTo([a.dataset.assign]); return; }
        if (e.target.closest("#scPickGo")) assignTo([...pl.picked]);
    });
    $("scPlayersWrap").addEventListener("change", e => {
        const c = e.target.closest("[data-pick]");
        if (!c) return;
        c.checked ? pl.picked.add(c.dataset.pick) : pl.picked.delete(c.dataset.pick);
        renderPlayers();
    });
}

listenForAuth(async user => {
    if (!user) return;
    // Who may open this page is decided by PAGE_REQUIRES in js/navAccess.js (coach + homework).
    try {
        const [requests, homework, links] = await Promise.all([listRequestsForMyClients().catch(() => []), listHomeworkIAssigned(), listMyClients()]);
        pl = { ...pl, ...(await loadCoachPlayers({ user, requests, links, homework })) };
        $("scLoading").hidden = true;
        $("scPlayersWrap").hidden = false;
        wirePlayers();
        renderPlayers();
        const access = await getNavAccess().catch(() => null);
        if (access?.isCoach && access.coachScope === "soccer") {
            $("scInvite").hidden = false;
            $("scInvite").onclick = () => import("./inviteSheet.js").then(m => m.openInvite({ coach: { uid: user.uid, name: user.displayName } }));
        }
    } catch (error) {
        console.warn("Southbound: couldn't load Players.", error);
        $("scLoading").hidden = true;
        $("scError").hidden = false;
        $("scError").innerHTML = `<p>${esc(friendlyError(error, "open your players"))}</p><button type="button" class="clients-btn-primary" onclick="location.reload()">Try again</button>`;
    }
});
