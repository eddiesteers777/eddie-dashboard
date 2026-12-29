// Players: every player's numbers in one table, and the saved games (2026-12-20). Rules: profileModel.js, gameLogModel.js.
import "./shell.js";
import * as P from "./profileModel.js";
import * as GL from "./gameLogModel.js";
import * as TR from "./trackModel.js";
import { loadAll, saveLog, h, toast, profileHref } from "./pfData.js";

const $ = id => document.getElementById(id);
let data = loadAll();
const SORTS = { name: r => r.name.toLowerCase(), min: r => -(r.min ?? -1), g: r => -r.g, a: r => -r.a, miss: r => -r.miss, mile: r => r.mile ?? 1e9, beep: r => -(r.beep ?? -1), ag: r => r.ag ?? 1e9, skill: r => -(r.skill ?? -1) };
let sortBy = "min";

function drawTable() {
    const rows = P.rows(data);
    const skill = data.skills.skills[0];
    $("pfSkillH").textContent = skill ? (skill.name.length > 8 ? skill.name.split(" ")[0] : skill.name) : "Skill";
    $("pfSkillH").title = skill ? skill.name : "";
    $("pfCount").textContent = data.roster.length ? `${data.roster.length} players · ${data.log.games.length} game${data.log.games.length === 1 ? "" : "s"} saved` : "";
    $("pfEmpty").hidden = rows.length > 0;
    $("pfTable").hidden = rows.length === 0;
    const key = SORTS[sortBy];
    rows.sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name); });
    document.querySelectorAll("#pfTable [data-sort]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.sort === sortBy)));
    const body = $("pfRows"); body.replaceChildren();
    for (const r of rows) {
        const tr = h("tr");
        const th = h("th"); th.scope = "row";
        const a = h("a", "pf-name"); a.href = profileHref(r.id);
        a.append(h("span", "", r.name));
        if (r.status) a.append(h("small", "pf-out", P.STATUS_LABELS[r.status] + (r.back ? " · back " + P.shortDate(r.back) : "")));
        th.append(a); tr.append(th);
        const cell = (text, cls) => tr.append(h("td", cls || "", text));
        cell(r.min === null ? "–" : String(r.min));
        cell(String(r.g)); cell(String(r.a));
        cell(String(r.miss), r.miss >= 3 ? "pf-warn" : "");
        cell(r.mile ? P.mileText(r.mile) : "–", r.mileOld ? "pf-old" : "");
        cell(r.beep ? P.beepText(r.beep) : "–");
        cell(r.ag ? P.agilityText(r.ag) : "–", r.agOld ? "pf-old" : "");
        cell(r.skill === null ? "–" : String(r.skill));
        body.append(tr);
    }
}
document.querySelectorAll("#pfTable [data-sort]").forEach(b => { b.onclick = () => { sortBy = b.dataset.sort; drawTable(); }; });

// ---- saved games ----
const nameOf = id => data.roster.find(p => p.id === id)?.name || "";
function scorerSelect(value, label, withOwn) {
    const s = h("select"); s.setAttribute("aria-label", label);
    s.add(new Option(withOwn ? "Not sure yet" : "No assist", ""));
    if (withOwn) s.add(new Option("Own goal by them", "own"));
    for (const p of data.roster) s.add(new Option(p.name, p.id));
    if (value && value !== "own" && !nameOf(value)) s.add(new Option("Player no longer on roster", value));
    s.value = value || "";
    return s;
}
function drawGames() {
    const box = $("pfGameList"); box.replaceChildren();
    const games = [...data.log.games].reverse();
    $("pfNoGames").hidden = games.length > 0;
    for (const g of games) {
        const card = h("details", "pf-game");
        const sum = h("summary");
        const res = GL.result(g);
        sum.append(h("span", "pf-game-d", P.shortDate(g.date) + (g.n ? ` · game ${g.n}` : "")), h("b", "", g.opp ? "vs " + g.opp : "Game"), h("span", "pf-res pf-res-" + res, `${res} ${g.us}–${g.them}`));
        if (!g.done) sum.append(h("small", "pf-out", "not finished"));
        card.append(sum);
        const scorers = g.goals.map(x => (x.by === "own" ? "own goal" : nameOf(x.by) || "?")).join(", ");
        card.append(h("p", "pb-hint", g.goals.length ? "Goals: " + scorers : "No goals for us."));
        const mins = Object.entries(g.mins).sort((a, b) => b[1] - a[1]);
        if (mins.length) card.append(h("p", "pb-hint", "Minutes: " + mins.map(([id, m]) => `${nameOf(id) || "?"} ${m}`).join(", ")));
        // How it went (2026-12-20): the timeline saved with the game, read only.
        if (g.events && g.events.length) {
            const tl = h("ol", "lv-tl pf-tl");
            for (const e of g.events) { const li = h("li", "lv-tl-" + (e.k === "card" ? "c" + e.c : e.k)); li.append(h("span", "lv-log-m", e.m + "′"), h("span", "", TR.eventText(e, id => (id === "own" ? "own goal" : nameOf(id) || "?"), g.opp))); tl.append(li); }
            card.append(h("p", "pf-tl-h", "How it went"), tl);
        }
        // The score, then one row per goal: who scored, who assisted.
        const score = h("div", "pf-score");
        const us = h("input"); us.type = "number"; us.min = "0"; us.max = "99"; us.value = g.us; us.inputMode = "numeric"; us.setAttribute("aria-label", "Our goals");
        const them = h("input"); them.type = "number"; them.min = "0"; them.max = "99"; them.value = g.them; them.inputMode = "numeric"; them.setAttribute("aria-label", "Their goals");
        const set = () => { data.log = GL.setScore(data.log, GL.keyOf(g), us.value, them.value); save("Score saved"); };
        us.onchange = set; them.onchange = set;
        score.append(h("span", "", "Score"), us, h("span", "", "to"), them);
        card.append(score);
        g.goals.forEach((x, i) => {
            const row = h("div", "pf-goalrow");
            const by = scorerSelect(x.by, `Goal ${i + 1}, who scored`, true), ast = scorerSelect(x.ast, `Goal ${i + 1}, assist`, false);
            ast.disabled = x.by === "own";
            const change = () => { data.log = GL.setGoal(data.log, GL.keyOf(g), i, { by: by.value, ast: by.value === "own" ? "" : ast.value }); save("Goal saved"); };
            by.onchange = change; ast.onchange = change;
            row.append(h("span", "pf-goal-n", `Goal ${i + 1}`), by, ast);
            card.append(row);
        });
        const del = h("button", "pb-btn pf-del", "Delete this game"); del.type = "button";
        del.onclick = async () => {
            const { sbConfirm } = await import("../ui.js");
            if (!(await sbConfirm("Its minutes, goals and assists come off every player's profile.", { title: "Delete this game?", confirmLabel: "Delete", danger: true }))) return;
            data.log = GL.removeGame(data.log, GL.keyOf(g)); save("Game deleted");
        };
        card.append(del);
        box.append(card);
    }
}
function save(msg) { if (!saveLog(data.log)) return toast("Couldn't save on this device"); data = loadAll(); drawGames(); drawTable(); toast(msg); }

$("pfAddForm").onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    const n = GL.nextNo(data.log, f.date.value), had = data.log.games.find(g => g.date === f.date.value);
    if (!n) return toast("That day already has four games");
    if (had) {
        const { sbConfirm } = await import("../ui.js");
        if (!(await sbConfirm(`A game${had.opp ? ` vs ${had.opp}` : ""} is already saved that day, ${had.us}–${had.them}. This adds a second one. To change the first one's score, open it in the list.`, { title: "Add a second game that day?", confirmLabel: "Add it" }))) return;
    }
    data.log = GL.byHand(data.log, { date: f.date.value, n, opp: f.opp.value, us: f.us.value, them: f.them.value });
    e.target.reset(); $("pfAdd").open = false;
    save("Game saved. Add the scorers below.");
};

function show(view) {
    document.querySelectorAll(".pf-seg [data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    $("pfPlayers").hidden = view !== "players"; $("pfGames").hidden = view !== "games";
    try { history.replaceState(null, "", view === "games" ? "#games" : location.pathname + location.search); } catch {}
}
document.querySelectorAll(".pf-seg [data-view]").forEach(b => { b.onclick = () => show(b.dataset.view); });
drawTable(); drawGames();
show(location.hash === "#games" ? "games" : "players");
