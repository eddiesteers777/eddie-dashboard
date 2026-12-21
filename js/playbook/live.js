// Game day: the live clock for one game. The model is liveModel.js; the lineup comes from the game plan (gameModel.js).
import "./shell.js";
import * as G from "./gameModel.js";
import * as L from "./liveModel.js";
import * as T from "./teamModel.js";
import * as R from "./rosterModel.js";
import * as S from "./seasonModel.js";
import { clock } from "./runModel.js";
import { sbConfirm } from "../ui.js";
import * as TR from "./trackModel.js";
import * as GL from "./gameLogModel.js";
import { formationSlots } from "./boardModel.js";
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

let live = null, lock = null, buzzed = -1, tick = 0, tickCount = 0, startEarlyOk = false;
const save = () => { try { live ? localStorage.setItem(KEYS.live, L.serializeLive(live)) : localStorage.removeItem(KEYS.live); } catch { /* clock still runs this visit */ } };
const apply = next => { live = next; save(); saveGame(); render(); };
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
    // A game on another day says which day (2026-12-21 audit: a Jan 9 game read as today's game).
    const away = date === today ? "" : `${new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}${date > today ? ` · in ${S.daysBetween(today, date)} days` : ""}`;
    $("sub").textContent = [opp() ? `${session?.site === "away" ? "at" : "vs"} ${opp()}` : "", away].filter(Boolean).join(" · ");
    $("lvThemName").textContent = opp() || "Them";
    $("lvEdit").href = `playbook-game.html?date=${date}`;
    const over = L.isOver(live, now()), fin = L.isFinal(live);
    document.body.classList.toggle("pb-live-on", live.status === "running" || live.status === "paused" || over);
    $("lvPeriod").textContent = fin ? "Full time" : G.periodName(game, live.period);
    $("lvState").textContent = fin ? "" : over ? "Period over" : live.status === "running" ? "Live" : live.status === "paused" ? "Paused" : "Ready";
    $("lvState").dataset.s = over ? "over" : live.status;
    $("lvUs").textContent = String(live.us); $("lvThem").textContent = String(live.them);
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
    drawRecap();
    $("usUp").disabled = fin; $("themUp").disabled = fin;
}

// Game-day tracking (2026-12-20): the field drawn as a pitch, each player with their minutes. Tap a player for
// Sub out, Goal, Assist or Hurt; tap an empty spot to fill it. Rules: trackModel.js. Every tap can be undone.
const mins = rid => Math.floor(L.playedMs(live, now(), rid) / 60000);
const benchNow = () => TR.bench(live, squad, now());
// On a phone the bench sits under the pitch: after a spot is tapped, bring it into view (2026-12-20 phone check).
function showBench() {
    const box = $("lvBench"); if (!box || !box.getBoundingClientRect) return;
    const r = box.getBoundingClientRect(), over = Math.min(r.bottom, r.top + 150) - (window.innerHeight - 110);
    if (over > 0) window.scrollBy({ top: over, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function drawField() {
    const pos = G.slotPositions(game.formation), spots = formationSlots(game.formation);
    const field = $("lvField"); field.replaceChildren();
    const ch = !$("lvChange").hidden && $("lvChange").classList.contains("due") ? L.changeInto(game, live.period + 1) : null;
    const offIds = ch ? new Set(ch.off) : new Set();
    const fin = L.isFinal(live);
    (live.onField || []).forEach((rid, i) => {
        const sl = spots[i] || { x: 0.5, y: 0.75 };
        const st = (live.hurt || {})[rid];
        const b = h("button", "lv-chip" + (offIds.has(rid) ? " off" : "") + (rid ? "" : " empty") + (i === 0 ? " gk" : ""));
        b.type = "button"; b.disabled = fin;
        b.style.left = (sl.x * 100) + "%";
        b.style.top = (10 + ((sl.y - 0.58) / 0.35) * 72) + "%";
        const yc = rid ? TR.cardsOf(live, rid).y : 0;
        b.setAttribute("aria-label", rid ? `${label(rid)}, ${pos[i] || ""}, ${mins(rid)} minutes${st ? ", " + st : ""}${yc ? ", yellow card" : ""}. Tap for sub, goal, assist, hurt or card.` : `Empty ${pos[i] || "spot"}. Tap to put a player in.`);
        const num = numOf(rid);
        b.append(h("span", "lv-dot", rid ? (num == null ? label(rid).slice(0, 1) : String(num)) : "+"), h("span", "lv-pn", rid ? label(rid) : pos[i] || "Open"), h("span", "lv-min", rid ? `${mins(rid)}′${st === "limited" ? " · limited" : ""}` : "tap to fill"));
        if (yc) b.append(h("span", "lv-ycard"));
        b.onclick = () => (rid ? openMenu(rid) : openFill(i));
        field.append(b);
    });
    const bench = benchNow();
    const box = $("lvBench"); box.replaceChildren();
    for (const rid of bench) {
        const st = (live.hurt || {})[rid];
        const b = h("div", "lv-b");
        b.append(h("span", "", label(rid)), h("small", "", `${mins(rid)} min${st === "limited" ? " · limited" : ""}`));
        box.append(b);
    }
    if (!bench.length) box.append(h("p", "pb-hint", "Nobody on the bench."));
    // A nudge, never automatic: the bench player with the fewest minutes and who has played most.
    const hint = $("lvDue");
    const onIds = (live.onField || []).filter(Boolean);
    const most = [...onIds].sort((a, b) => L.playedMs(live, now(), b) - L.playedMs(live, now(), a))[0];
    if (!fin && bench.length && most && mins(most) - mins(bench[0]) >= 5) {
        hint.hidden = false;
        hint.textContent = `Next stoppage: ${label(bench[0])} has ${mins(bench[0])} min. ${label(most)} has ${mins(most)}.`;
    } else hint.hidden = true;
    $("lvNoLineup").hidden = hasLineup || onIds.length > 0;
    const log = $("lvLog"); log.replaceChildren();
    const evs = (live.events || []).slice(-4).reverse();
    $("lvLogH").hidden = !evs.length;
    for (const ev of evs) { const li = h("li"); li.append(h("span", "lv-log-m", ev.m + "′"), h("span", "", TR.eventText(ev, label, opp()))); log.append(li); }
}

// ---- the sheet: one or two taps for each thing that happens ----
const sheet = () => $("lvSheet");
function openSheet(k, title, sub, body) {
    $("lvSheetK").textContent = k; $("lvSheetH").textContent = title; $("lvSheetSub").textContent = sub || ""; $("lvSheetSub").hidden = !sub;
    $("lvSheetBody").replaceChildren(...body);
    if (!sheet().open) sheet().showModal();
}
const closeSheet = () => { if (sheet().open) sheet().close(); };
function grid(items) { const g = h("div", "lv-picks"); g.append(...items); return g; }
function pickBtn(text, small, fn, cls = "") {
    const b = h("button", "lv-pick " + cls); b.type = "button";
    b.append(h("span", "", text)); if (small) b.append(h("small", "", small));
    b.onclick = fn; return b;
}
const kick = rid => `${numOf(rid) == null ? "" : "#" + numOf(rid) + " · "}${label(rid)} · ${mins(rid)} min`;
const CARD_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="16" rx="2"></rect></svg>';
function openMenu(rid) {
    const big = (text, cls, fn, icon) => { const b = h("button", "lv-act-b " + cls); b.type = "button"; b.innerHTML = icon; b.append(h("span", "", text)); b.onclick = fn; return b; };
    openSheet(kick(rid), "What happened?", "", [grid([
        big("Sub out", "primary", () => openSub(rid), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h11l-3-3M17 17H6l3 3"></path></svg>'),
        big("Goal", "", () => openAssist(rid), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="m12 7 4 3-1.5 5h-5L8 10z"></path></svg>'),
        big("Assist", "", () => openScorer(rid), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 17c4-8 10-10 16-10"></path><path d="m16 4 4 3-3 4"></path></svg>'),
        big("Hurt", "hurt", () => openHurt(rid), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>'),
        // Cards (2026-12-20): yellow is noted; red sends the player off and leaves the spot empty. Undo takes either back.
        big("Yellow card", "card-y", () => { closeSheet(); track(TR.card(live, game, now(), rid, "y"), `Yellow card, ${label(rid)}`); }, CARD_SVG),
        big("Red card", "card-r", () => { closeSheet(); track(TR.card(live, game, now(), rid, "r"), `Red card, ${label(rid)}. Spot left empty.`); }, CARD_SVG)
    ])]);
    $("lvSheetBody").querySelector("button")?.focus();
}
function openSub(off, why = "", how = "") {
    const bench = benchNow();
    const items = bench.map(on => pickBtn(label(on), `${mins(on)} min`, () => {
        closeSheet();
        if (how) track(TR.hurt(live, game, now(), off, how, on), `${label(on)} on for ${label(off)}`, { hurt: off, how });
        else track(TR.subOut(live, game, now(), off, on), `${label(on)} on for ${label(off)}`);
    }));
    const body = [items.length ? grid(items) : h("p", "pb-hint", "Nobody on the bench.")];
    if (how) body.push(pickBtn("Nobody, leave the spot empty", "", () => { closeSheet(); track(TR.hurt(live, game, now(), off, how, ""), `${label(off)} off, spot left empty`, { hurt: off, how }); }, "wide"));
    openSheet(kick(off), "Who comes on?", why ? `${label(off)} is ${why}. Fewest minutes first.` : "Fewest minutes first.", body);
}
const others = rid => (live.onField || []).filter(x => x && x !== rid);
function openAssist(by) {
    const items = others(by).map(a => pickBtn(label(a), "", () => { closeSheet(); track(TR.goal(live, game, now(), by, a), `${label(by)} scored, ${label(a)} assisted`); }));
    openSheet(kick(by), "Assist?", `Goal by ${label(by)}. Pick who set it up.`, [grid(items), pickBtn("No assist", "", () => { closeSheet(); track(TR.goal(live, game, now(), by, ""), `${label(by)} scored`); }, "wide")]);
}
function openScorer(ast) {
    const items = others(ast).map(by => pickBtn(label(by), "", () => { closeSheet(); track(TR.assist(live, game, now(), ast, by), `${label(by)} scored, ${label(ast)} assisted`); }));
    openSheet(kick(ast), "Who scored?", `Assist by ${label(ast)}.`, [grid(items)]);
}
// The + Goal button by our score: pick the scorer, or leave it for later.
function openGoalFor() {
    const items = (live.onField || []).filter(Boolean).map(by => pickBtn(label(by), "", () => openAssist(by)));
    openSheet("Goal for us", "Who scored?", "Players on the field now.", [grid(items), pickBtn("Not sure, fill it in after the game", "", () => {
        closeSheet();
        const before = { us: live.us, scorers: live.scorers || [], events: live.events || [], them: live.them, hurt: live.hurt || {}, onField: live.onField };
        track({ ...live, us: Math.min(99, live.us + 1), scorers: [...(live.scorers || []), { by: "", ast: "" }], events: [...(live.events || []), { m: TR.minuteOf(live, game, now()), k: "goal", by: "", ast: "" }], past: [...(live.past || []), before].slice(-TR.UNDO_MAX) }, "Goal saved, scorer left blank");
    }, "wide")]);
}
function openHurt(rid) {
    openSheet(kick(rid), `How is ${label(rid)}?`, "No reason is saved, only Limited or Out. Next you pick who comes on.", [
        pickBtn("Limited", "Can go back on later today", () => openSub(rid, "limited", "limited"), "wide left"),
        pickBtn("Out for today", "Left off the bench list", () => openSub(rid, "out for today", "out"), "wide left")
    ]);
}
function openFill(slot) {
    const items = benchNow().map(on => pickBtn(label(on), `${mins(on)} min`, () => { closeSheet(); track(L.fill(live, now(), slot, on), `${label(on)} is in`); }));
    openSheet("Empty spot", "Who goes in?", "Fewest minutes first.", [items.length ? grid(items) : h("p", "pb-hint", "Nobody on the bench.")]);
}

// A hurt player's status goes on their roster card too (Limited or Out, never a reason), and comes off with Undo.
let undoT = 0, rosterUndo = [];
function setRosterStatus(rid, how) {
    const list = readRoster();
    const prev = list.find(p => p.id === rid);
    rosterUndo.push(prev ? { rid, status: prev.status || "", back: prev.back || "" } : null);
    try { localStorage.setItem(KEYS.roster, R.serializeRoster(R.setStatus(list, rid, how, ""))); } catch { /* the clock still has it */ }
}
function track(next, text, opts = {}) {
    if (next === live) return toast("That change can't be made now");
    if (opts.hurt) setRosterStatus(opts.hurt, opts.how); else rosterUndo.push(null);
    rosterUndo = rosterUndo.slice(-TR.UNDO_MAX);
    apply(next);
    $("lvUndoT").textContent = text; $("lvUndo").hidden = false;
    clearTimeout(undoT); undoT = setTimeout(() => { $("lvUndo").hidden = true; }, 8000);
}
function undoLast() {
    const r = rosterUndo.pop();
    if (r) { try { localStorage.setItem(KEYS.roster, R.serializeRoster(R.setStatus(readRoster(), r.rid, r.status, r.back))); } catch {} }
    apply(TR.undo(live, now()));
    $("lvUndo").hidden = true; toast("Taken back");
}

// ---- the saved game: minutes, score and scorers go to the players' profiles (gameLogModel.js) ----
const opp = () => game.opp || session?.opp || "";
const started = l => l.status !== "ready" || l.period > 0 || l.us > 0 || l.them > 0 || (l.events || []).length > 0;
function saveGame() {
    if (!live || !started(live)) return;
    try {
        const log = GL.parseLog(localStorage.getItem(KEYS.games) || "");
        const ids = [...new Set([...squad, ...Object.keys(live.played || {})])];
        const rec = GL.fromLive(live, { opp: opp(), ids, played: rid => L.playedMs(live, now(), rid), keep: GL.findGame(log, date) });
        if (rec) localStorage.setItem(KEYS.games, GL.serializeLog(GL.saveGame(log, rec)));
    } catch { /* the clock still has it on this device */ }
}
function timelineItem(e, name, against) {
    const li = h("li", "lv-tl-" + (e.k === "card" ? "c" + e.c : e.k));
    li.append(h("span", "lv-log-m", e.m + "′"), h("span", "", TR.eventText(e, x => name(x) || "?", against)));
    return li;
}
function drawRecap() {
    const fin = L.isFinal(live);
    $("lvRecap").hidden = !fin;
    if (!fin) return;
    const res = live.us > live.them ? "Won" : live.us < live.them ? "Lost" : "Tied";
    $("lvRecapH").textContent = `${res} ${live.us}–${live.them}${opp() ? ` ${session?.site === "away" ? "at" : "vs"} ${opp()}` : ""}`;
    const goals = $("lvRecapGoals"); goals.replaceChildren();
    const evs = (live.events || []).filter(e => e.k === "goal");
    if (!evs.length) goals.append(h("p", "pb-hint", live.us ? "Scorers not picked. Fix them on the Players page under Games." : "No goals for us."));
    for (const e of evs) { const r = h("p", "lv-recap-g"); r.append(h("span", "lv-log-m", e.m + "′"), h("b", "", e.by ? label(e.by) : "Scorer not picked"), h("span", "", e.ast ? ` · assist ${label(e.ast)}` : "")); goals.append(r); }
    // How it went (2026-12-20): every goal, sub, card and injury with its minute. Saved with the game too.
    const tl = $("lvRecapTl"); tl.replaceChildren();
    $("lvRecapTlH").hidden = !(live.events || []).length;
    for (const e of live.events || []) tl.append(timelineItem(e, label, opp()));
    const bars = $("lvRecapMins"); bars.replaceChildren();
    const total = game.minutes * game.periods;
    const ids = [...new Set([...squad, ...Object.keys(live.played || {})])].filter(id => mins(id) > 0).sort((a, b) => mins(b) - mins(a) || label(a).localeCompare(label(b)));
    for (const id of ids) {
        const r = h("div", "lv-bar"), track = h("span", "lv-bar-t"), fill = h("span", "lv-bar-f" + (mins(id) < 15 ? " low" : ""));
        fill.style.width = Math.min(100, Math.round(mins(id) / total * 100)) + "%"; track.append(fill);
        r.append(h("span", "lv-bar-n", label(id)), track, h("span", "lv-bar-v", String(mins(id))));
        bars.append(r);
    }
}

// The clock text and the buzz at zero update every second without redrawing the page.
function frame() {
    if (!live) return;
    const left = L.remaining(live, now());
    if (live.status === "running") {
        $("lvTime").textContent = clock(left);
        if (left <= 0 && buzzed !== live.period) { buzzed = live.period; try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([400, 150, 400]); } catch {} render(); }
        else if (left <= 120000 && !$("lvChange").classList.contains("due")) render();
        else if (++tickCount % 30 === 0) { drawField(); saveGame(); } // minutes move every 15 seconds
    }
}

function wire() {
    $("lvMain").onclick = () => {
        if (L.isFinal(live)) return apply(L.newLive(game, date));
        if (L.isOver(live, now())) {
            let next = L.nextPeriod(live, game, now()); buzzed = -1; keepAwake(false); closeSheet();
            // The plan's lineup for the next period never puts a player marked Out or sent off back on,
            // and after a red card the team stays one short (trackModel.nextLineup).
            next = { ...next, onField: TR.nextLineup(next, now()) };
            return apply(L.isFinal(next) ? next : L.start(next, now()));
        }
        if (live.status === "ready") {
            if (date > today && live.period === 0 && !startEarlyOk) {
                return sbConfirm(`This game is on ${new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}, not today. The minutes will be saved to that game. Start the clock anyway?`, { title: "Not game day yet", confirmLabel: "Start anyway" })
                    .then(ok => { if (ok) { startEarlyOk = true; $("lvMain").click(); } });
            }
            keepAwake(true); return apply(L.start(live, now()));
        }
        if (live.status === "running") { keepAwake(false); return apply(L.pause(live, now())); }
        keepAwake(true); apply(L.resume(live, now()));
    };
    $("lvMinute").onclick = () => apply(L.addMinute(live, now(), 1));
    $("usUp").onclick = () => openGoalFor();
    $("themUp").onclick = () => track(TR.goalAgainst(live, game, now()), `${opp() || "Their"} goal, ${live.us}–${live.them + 1}`);
    $("lvUndoB").onclick = undoLast;
    $("lvSheetX").onclick = closeSheet;
    $("lvReset").onclick = async () => {
        if (!(await sbConfirm("The clock, the score and this game's saved minutes and goals go back to the start.", { title: "Reset the clock?", confirmLabel: "Reset", danger: true }))) return;
        buzzed = -1; keepAwake(false);
        try { localStorage.setItem(KEYS.games, GL.serializeLog(GL.removeGame(GL.parseLog(localStorage.getItem(KEYS.games) || ""), date))); } catch {}
        rosterUndo = []; live = L.newLive(game, date); save(); render();
    };
}

function toast(msg) { const t = $("toast"); if (!t) return; t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); }

if (roster.length) {
    let saved = null;
    try {
        const raw = localStorage.getItem(KEYS.live) || "";
        saved = L.parseLive(raw);
        if (saved) saved = { ...saved, ...TR.cleanTrack(JSON.parse(raw)) }; // goals, subs and hurts kept since 2026-12-20
    } catch { /* none */ }
    live = L.fits(saved, date, game) ? saved : L.newLive(game, date);
    if (!live.onField || !live.onField.length) live = { ...live, onField: L.rowOf(game, live.period) }; // a clock saved before live subs
    if (live.status === "running") keepAwake(true);
    wire();
    tick = setInterval(frame, 500);
}
render();
