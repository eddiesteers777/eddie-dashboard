// Game day: the live clock for one game. The model is liveModel.js; the lineup comes from the game plan (gameModel.js).
import "./shell.js";
import * as G from "./gameModel.js";
import * as L from "./liveModel.js";
import * as T from "./teamModel.js";
import * as R from "./rosterModel.js";
import * as S from "./seasonModel.js";
import { clock } from "./runModel.js";
import { sbConfirm } from "../ui.js";
import { KEYS } from "./store.js";

const $ = id => document.getElementById(id);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const readTeam = () => { try { return T.loadTeam(localStorage.getItem(KEYS.team)); } catch { return T.emptyTeam(); } };
const readRoster = () => { try { return R.parseRoster(localStorage.getItem(KEYS.roster) || "") || []; } catch { return []; } };
const team = readTeam(), roster = readRoster();
const nameOf = rid => roster.find(p => p.id === rid)?.name || "";
const numOf = rid => roster.find(p => p.id === rid)?.num;
const label = rid => (nameOf(rid) ? nameOf(rid) : "?");

// Which game: ?date=, else a game today, else the next game on the schedule.
const today = T.todayKey();
let date = new URLSearchParams(location.search).get("date");
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) date = T.findSession(team, today, "game") ? today : (S.nextGame(team, today)?.session.date || today);
const session = T.findSession(team, date, "game");
// Since 2026-12-20 the clock runs with or without a lineup. Without one the spots start empty and the
// coach fills them from the bench; minutes count from the clock either way.
const hasLineup = !!(session?.game && session.game.lineups.flat().some(Boolean));
const game = session?.game ? session.game : { ...G.newGame(), squad: roster.map(p => p.id) };
const squad = (game.squad && game.squad.length ? game.squad : roster.map(p => p.id)).filter(rid => nameOf(rid));
let pick = -1; // the spot tapped on the field: who comes off

let live = null, lock = null, buzzed = -1, tick = 0, tickCount = 0;
const save = () => { try { live ? localStorage.setItem(KEYS.live, L.serializeLive(live)) : localStorage.removeItem(KEYS.live); } catch { /* clock still runs this visit */ } };
const apply = next => { live = next; save(); render(); };
const now = () => Date.now();

async function keepAwake(on) {
    try {
        if (on && !lock && "wakeLock" in navigator) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); }
        if (!on && lock) { await lock.release(); lock = null; }
    } catch { /* not allowed: the clock still works */ }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && live?.status === "running") keepAwake(true); });

function show(empty) {
    $("lvEmpty").hidden = !empty; $("lvBody").hidden = empty;
}

function render() {
    if (!roster.length) {
        show(true);
        $("sub").textContent = "";
        $("lvEmptyH").textContent = "Add your players first";
        $("lvEmptyP").textContent = "The clock counts each player's minutes, so it needs first names. Add them, then come back.";
        const go = $("lvEmptyGo"); go.textContent = "Add players"; go.href = "playbook-roster.html";
        document.body.classList.remove("pb-live-on");
        return;
    }
    show(false);
    const opp = game.opp || session?.opp || "";
    $("sub").textContent = opp ? `${session?.site === "away" ? "at" : "vs"} ${opp}` : "";
    $("lvThemName").textContent = opp || "Them";
    $("lvEdit").href = `playbook-game.html?date=${date}`;
    const over = L.isOver(live, now()), fin = L.isFinal(live);
    document.body.classList.toggle("pb-live-on", live.status === "running" || live.status === "paused" || over);
    $("lvPeriod").textContent = fin ? "Full time" : G.periodName(game, live.period);
    $("lvState").textContent = fin ? "" : over ? "Period over" : live.status === "running" ? "Live" : live.status === "paused" ? "Paused" : "Ready";
    $("lvState").dataset.s = over ? "over" : live.status;
    $("lvUs").textContent = live.us; $("lvThem").textContent = live.them;
    const main = $("lvMain"), minute = $("lvMinute");
    minute.hidden = fin;
    const last = live.period + 1 >= game.periods;
    main.textContent = fin ? "New game clock" : over ? (last ? "Full time" : `Start ${G.periodName(game, live.period + 1)}`) : live.status === "ready" ? "Start" : live.status === "running" ? "Pause" : "Resume";
    $("lvTime").textContent = fin ? "–" : clock(L.remaining(live, now()));

    // The changes: before the break (next period) or, in a ready period, what was made going in.
    const into = over || (live.status === "running" && L.remaining(live, now()) <= 120000) ? live.period + 1 : live.status === "ready" && live.period > 0 ? live.period : -1;
    const ch = into > 0 && into < game.periods ? L.changeInto(game, into) : null;
    $("lvChange").hidden = !ch;
    $("lvChange").classList.toggle("due", over);
    if (ch) {
        $("lvChangeK").textContent = over ? `Make these changes now · ${G.periodName(game, into)}` : live.status === "ready" ? `Changes made for the ${G.periodName(game, into).toLowerCase()}` : `Changes at the break · ${G.periodName(game, into)}`;
        $("lvOff").textContent = ch.off.map(label).join(", ") || "no one";
        $("lvOn").textContent = ch.on.map(label).join(", ") || "no one";
    }

    drawField();
}

// Who is on now, with real minutes, and the bench by fewest minutes. Tap a spot, then a bench name.
const mins = rid => Math.floor(L.playedMs(live, now(), rid) / 60000);
// On a phone the bench sits under eleven spots: after a spot is tapped, bring the first rows of
// the bench up above the bottom bar so the coach can pick without scrolling (2026-12-20 phone check).
function showBench() {
    const box = $("lvBench"); if (!box || !box.getBoundingClientRect) return;
    const r = box.getBoundingClientRect(), over = Math.min(r.bottom, r.top + 150) - (window.innerHeight - 110);
    if (over > 0) window.scrollBy({ top: over, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function drawField() {
    const pos = G.slotPositions(game.formation);
    const field = $("lvField"); field.replaceChildren();
    const ch = !$("lvChange").hidden && $("lvChange").classList.contains("due") ? L.changeInto(game, live.period + 1) : null;
    const offIds = ch ? new Set(ch.off) : new Set();
    (live.onField || []).forEach((rid, i) => {
        const b = h("button", "lv-p" + (offIds.has(rid) ? " off" : "") + (pick === i ? " pick" : "") + (rid ? "" : " empty"));
        b.type = "button";
        b.setAttribute("aria-pressed", String(pick === i));
        b.setAttribute("aria-label", rid ? `${label(rid)}, ${pos[i] || ""}, ${mins(rid)} minutes. Tap to sub off.` : `Empty ${pos[i] || "spot"}. Tap, then pick a player.`);
        b.append(h("span", "lv-pos", pos[i] || ""), h("span", "lv-pn", rid ? label(rid) : "Open"), h("span", "lv-min", rid ? `${mins(rid)} min` : "tap to fill"));
        b.onclick = () => { pick = pick === i ? -1 : i; drawField(); if (pick >= 0) showBench(); };
        field.append(b);
    });
    const on = new Set(live.onField || []);
    const bench = squad.filter(rid => !on.has(rid)).sort((a, b) => L.playedMs(live, now(), a) - L.playedMs(live, now(), b));
    const box = $("lvBench"); box.replaceChildren();
    $("lvBenchH").textContent = pick >= 0 ? (live.onField[pick] ? `Who comes on for ${label(live.onField[pick])}?` : "Who goes in this spot?") : "Bench · fewest minutes first";
    for (const rid of bench) {
        const b = h("button", "lv-b" + (pick >= 0 ? " ready" : ""));
        b.type = "button";
        b.append(h("span", "", label(rid)), h("small", "", `${mins(rid)} min`));
        b.setAttribute("aria-label", `${label(rid)}, ${mins(rid)} minutes${pick >= 0 ? ". Tap to put on." : ""}`);
        b.onclick = () => {
            if (pick < 0) return toast("Tap who comes off first");
            const off = live.onField[pick];
            const next = off ? L.sub(live, now(), off, rid) : L.fill(live, now(), pick, rid);
            pick = -1;
            apply(next);
            if (off) toast(`${label(rid)} on for ${label(off)}`);
        };
        box.append(b);
    }
    if (!bench.length) box.append(h("p", "pb-hint", "Nobody on the bench."));
    // A nudge, never automatic: the bench player with the fewest minutes and who has played most.
    const hint = $("lvDue");
    const onIds = (live.onField || []).filter(Boolean);
    const most = onIds.sort((a, b) => L.playedMs(live, now(), b) - L.playedMs(live, now(), a))[0];
    if (bench.length && most && mins(most) - mins(bench[0]) >= 5) {
        hint.hidden = false;
        hint.textContent = `Next stoppage: ${label(bench[0])} has ${mins(bench[0])} min. ${label(most)} has ${mins(most)}.`;
    } else hint.hidden = true;
    $("lvNoLineup").hidden = hasLineup;
}

// The clock text and the buzz at zero update every second without redrawing the page.
function frame() {
    if (!live) return;
    const left = L.remaining(live, now());
    if (live.status === "running") {
        $("lvTime").textContent = clock(left);
        if (left <= 0 && buzzed !== live.period) { buzzed = live.period; try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([400, 150, 400]); } catch {} render(); }
        else if (left <= 120000 && !$("lvChange").classList.contains("due")) render();
        else if (++tickCount % 30 === 0) drawField(); // minutes move every 15 seconds
    }
}

function wire() {
    $("lvMain").onclick = () => {
        if (L.isFinal(live)) return apply(L.newLive(game, date));
        if (L.isOver(live, now())) { const next = L.nextPeriod(live, game, now()); buzzed = -1; pick = -1; keepAwake(false); return apply(L.isFinal(next) ? next : L.start(next, now())); }
        if (live.status === "ready") { keepAwake(true); return apply(L.start(live, now())); }
        if (live.status === "running") { keepAwake(false); return apply(L.pause(live, now())); }
        keepAwake(true); apply(L.resume(live, now()));
    };
    $("lvMinute").onclick = () => apply(L.addMinute(live, now(), 1));
    $("usUp").onclick = () => apply(L.goal(live, "us", 1)); $("usDn").onclick = () => apply(L.goal(live, "us", -1));
    $("themUp").onclick = () => apply(L.goal(live, "them", 1)); $("themDn").onclick = () => apply(L.goal(live, "them", -1));
    $("lvReset").onclick = async () => {
        if (!(await sbConfirm("The clock goes back to the start of the game and the score to 0 to 0.", { title: "Reset the clock?", confirmLabel: "Reset", danger: true }))) return;
        buzzed = -1; keepAwake(false); apply(L.newLive(game, date));
    };
}

function toast(msg) { const t = $("toast"); if (!t) return; t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); }

if (roster.length) {
    let saved = null;
    try { saved = L.parseLive(localStorage.getItem(KEYS.live) || ""); } catch { /* none */ }
    live = L.fits(saved, date, game) ? saved : L.newLive(game, date);
    if (!live.onField || !live.onField.length) live = { ...live, onField: L.rowOf(game, live.period) }; // a clock saved before live subs
    if (live.status === "running") keepAwake(true);
    wire();
    tick = setInterval(frame, 500);
}
render();
