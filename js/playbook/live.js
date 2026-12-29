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

const readLog = () => { try { return GL.parseLog(localStorage.getItem(KEYS.games) || ""); } catch { return GL.emptyLog(); } };
const played = s => GL.playedIn(readLog())(s);

// Which game: ?date= (and ?g=2 for the day's second game), else today's game that isn't finished, else the next one.
const today = T.todayKey(), query = new URLSearchParams(location.search);
let date = query.get("date");
let session = null, no = 1;
if (/^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
    const g = Number(query.get("g")) || 0;
    session = T.findSession(team, date, "game", g);
    no = session ? T.gameNo(session) : g >= 1 && g <= T.MAX_GAMES_A_DAY ? Math.round(g) : 1;
} else { session = S.gameToOpen(team, today, played); date = session?.date || today; no = T.gameNo(session); }
const key = GL.gameKey(date, no), me = () => S.gameQuery({ date, kind: "game", n: no });
const marks = T.gameMarks(team, session);
// Since 2026-12-20 the clock runs with or without a lineup. Without one the spots start empty and the
// coach fills them from the bench; minutes count from the clock either way.
let game = session?.game ? session.game : { ...G.newGame(), squad: roster.map(p => p.id).filter(id => marks[id] !== "absent" && marks[id] !== "excused") };
const hasLineup = !!(session?.game && session.game.lineups.flat().some(Boolean));
let squad = squadOf();
function squadOf() { return (game.squad && game.squad.length ? game.squad : roster.map(p => p.id)).filter(rid => nameOf(rid)); }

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
    $("sub").textContent = [T.gamesOn(team, date).length > 1 || no > 1 ? `Game ${no}` : "", opp() ? `${session?.site === "away" ? "at" : "vs"} ${opp()}` : "", away].filter(Boolean).join(" · ");
    $("lvThemName").textContent = opp() || "Them";
    $("lvEdit").href = `playbook-game.html?${me()}`;
    const over = L.isOver(live, now()), fin = L.isFinal(live);
    document.body.classList.toggle("pb-live-on", live.status === "running" || live.status === "paused" || over);
    $("lvPeriod").textContent = fin ? "Full time" : G.periodName(game, live.period);
    $("lvState").textContent = fin ? "" : over ? "Period over" : live.status === "running" ? "Live" : live.status === "paused" ? "Paused" : "Ready";
    $("lvState").dataset.s = over ? "over" : live.status;
    $("lvUs").textContent = String(live.us); $("lvThem").textContent = String(live.them);
    const main = $("lvMain"), minute = $("lvMinute"), end = $("lvEnd");
    minute.hidden = main.hidden = fin;
    // The referee's whistle, not the clock, ends a half (2026-12-29). A tap by mistake goes back.
    const early = !!live.early && live.status === "paused" && live.leftMs === 0, going = (live.status === "running" || live.status === "paused") && !over;
    end.hidden = !((fin && live.onField.some(Boolean)) || early || going); // a game opened from its saved copy has no clock to go back to
    end.dataset.do = fin ? "reopen" : early ? "keep" : "end";
    end.textContent = fin ? "Not over? Back to the clock" : early ? "Not over yet, keep playing" : live.period + 1 >= game.periods ? "End the game" : `End ${G.periodName(game, live.period)}`;
    const last = live.period + 1 >= game.periods;
    main.textContent = over ? (last ? "Full time" : `Start ${G.periodName(game, live.period + 1)}`) : live.status === "ready" ? "Start" : live.status === "running" ? "Pause" : "Resume";
    $("lvTime").textContent = fin ? "–" : clock(L.remaining(live, now()));

    // The changes for the next period, from who is really on now (2026-12-29: they came from the plan alone,
    // so after a sub they named players who weren't on).
    const up = over || (live.status === "running" && L.remaining(live, now()) <= 120000) ? TR.nextUp(live, game, now()) : null;
    const ch = up && (up.off.length || up.on.length || up.sits.length) ? up : null;
    $("lvChange").hidden = !ch;
    $("lvChange").classList.toggle("due", over);
    if (ch) {
        $("lvChangeK").textContent = `${over ? "Going into the" : "Changes at the break,"} ${G.periodName(game, ch.period)}`;
        $("lvOff").textContent = ch.off.map(label).join(", ") || "no one";
        $("lvOn").textContent = ch.on.map(label).join(", ") || "no one";
        $("lvSits").hidden = !ch.sits.length;
        $("lvSits").textContent = ch.sits.length ? `Planned to start, but staying off after your change: ${ch.sits.map(label).join(", ")}.` : "";
        $("lvChangeHint").hidden = !over;
    }
    drawWho();

    drawField();
    $("lvTrack").hidden = fin;
    drawRecap();
    $("usUp").disabled = fin; $("themUp").disabled = fin;
}

// Game-day tracking (2026-12-20): the field drawn as a pitch, each player with their minutes. Tap a player for
// Sub out, Goal, Assist or Hurt; tap an empty spot to fill it. Rules: trackModel.js. Every tap can be undone.
const mins = rid => Math.floor(L.playedMs(live, now(), rid) / 60000);
// Marked absent, but still in this lineup (2026-12-29): said before kickoff, with one tap to swap them out.
const fresh = () => live.status === "ready" && live.period === 0 && !started(live);
function drawWho() {
    const box = $("lvWho"), gone = session?.game && fresh() ? G.awayIn(game, marks).filter(nameOf) : [];
    box.hidden = !gone.length;
    if (!gone.length) return;
    const on = game.lineups.flat();
    $("lvWhoT").textContent = `${gone.map(label).join(", ")} ${gone.length === 1 ? "is" : "are"} marked absent${gone.some(r => on.includes(r)) ? " but in the lineup" : ""}.`;
}
function swapAway() {
    const t = readTeam(), s = T.findSession(t, date, "game", no);
    if (!s?.game) return;
    const out = G.awayIn(s.game, marks), prior = GL.seasonMinutes(readLog(), key);
    game = G.fillGaps(G.useMarks(s.game, marks), roster, prior);
    try { localStorage.setItem(KEYS.team, T.serializeTeam(T.setGame(t, s.id, game))); } catch { return toast("Couldn't save on this device"); }
    squad = squadOf(); live = L.newLive(game, date, no); render();
    toast(`${out.map(label).join(", ")} out. The bench fills in.`);
}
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
    const ch = !$("lvChange").hidden && $("lvChange").classList.contains("due") ? TR.nextUp(live, game, now()) : null;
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
    // Every line can be fixed, however long ago it happened: tap it (2026-12-29).
    const all = live.events || [], n = all.length;
    $("lvLogBox").hidden = !n && !(live.past || []).length;
    $("lvUndoLast").hidden = !(live.past || []).length;
    for (let i = n - 1; i >= (logAll ? 0 : Math.max(0, n - 5)); i--) log.append(eventRow(all[i], i));
    $("lvLogAll").hidden = logAll || n <= 5; $("lvLogAll").textContent = `Show all ${n}`;
}

let logAll = false;
function eventRow(ev, i, cls = "") {
    const li = h("li", cls), b = h("button", "lv-fix"); b.type = "button";
    b.append(h("span", "lv-log-m", ev.m + "′"), h("span", "", TR.eventText(ev, x => (x === "own" ? "own goal" : label(x)), opp())), h("em", "", "Fix"));
    b.onclick = () => openEvent(i); li.append(b); return li;
}
function openEvent(i) {
    const ev = (live.events || [])[i];
    if (!ev) return;
    const text = TR.eventText(ev, x => (x === "own" ? "own goal" : label(x)), opp());
    const off = (words, done) => pickBtn(words, "", () => { closeSheet(); track(TR.removeEvent(live, now(), i), done, ev.k === "hurt" ? { heal: ev } : {}); }, "wide");
    const body = [];
    if (ev.k === "goal") {
        body.push(pickBtn("Change who scored", ev.by ? label(ev.by) : "Not picked yet", () => openWho(i, "Who scored?", "by"), "wide"),
            pickBtn("Change the assist", ev.ast ? label(ev.ast) : "None", () => openWho(i, "Who set it up?", "ast"), "wide"));
        body.push(off("Take this goal off", `Goal off, ${Math.max(0, live.us - 1)}–${live.them}`));
    } else if (ev.k === "them") body.push(off("Take this goal off", `Goal off, ${live.us}–${Math.max(0, live.them - 1)}`));
    else if (ev.k === "sub") {
        const back = !L.isFinal(live) && (live.onField || []).includes(ev.on) && !(live.onField || []).includes(ev.off);
        body.push(off(back ? `Put ${label(ev.off)} back on for ${label(ev.on)}` : "Take this line off", back ? `${label(ev.off)} back on for ${label(ev.on)}` : "Line taken off"));
    } else body.push(off("Take this off", "Taken off"));
    openSheet(ev.m + "′", text, ev.k === "sub" ? "Minutes already counted stay as they are." : "", body);
}
function openWho(i, title, field) {
    const ev = live.events[i], pick = id => { closeSheet(); track(TR.fixGoal(live, i, field === "by" ? id : ev.by, field === "by" ? ev.ast : id), "Goal fixed"); };
    const ids = [...squad].filter(id => field === "by" || id !== ev.by).sort((a, b) => label(a).localeCompare(label(b)));
    openSheet(ev.m + "′", title, "", [grid(ids.map(id => pickBtn(label(id), "", () => pick(id)))), pickBtn(field === "by" ? "Not sure yet" : "No assist", "", () => pick(""), "wide")]);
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
        track(TR.goalLater(live, game, now()), "Goal saved, scorer left blank");
    }, "wide")]);
}
function openHurt(rid) {
    openSheet(kick(rid), `How is ${label(rid)}?`, "No reason is saved, only Limited or Out. Next you pick who comes on.", [
        pickBtn("Limited", "Can go back on later today", () => openSub(rid, "limited", "limited"), "wide left"),
        pickBtn("Out for today", "Left off the bench list", () => openSub(rid, "out for today", "out"), "wide left")
    ]);
}
function openFill(slot) {
    const items = benchNow().map(on => pickBtn(label(on), `${mins(on)} min`, () => { closeSheet(); track(TR.fillSpot(live, now(), slot, on), `${label(on)} is in`); }));
    openSheet("Empty spot", "Who goes in?", "Fewest minutes first.", [items.length ? grid(items) : h("p", "pb-hint", "Nobody on the bench.")]);
}

// A hurt player's status goes on their roster card too (Limited or Out, never a reason), and comes off with Undo.
// What the card said before goes in with the tap's own undo step, so it still comes back after a reload.
let undoT = 0;
function setRosterStatus(rid, how) {
    const list = readRoster(), prev = list.find(p => p.id === rid);
    writeStatus(list, rid, how, "");
    return prev ? { rid, status: prev.status || "", back: prev.back || "" } : null;
}
function writeStatus(list, rid, how, back) {
    try { localStorage.setItem(KEYS.roster, R.serializeRoster(R.setStatus(list, rid, how, back))); } catch { /* the clock still has it */ }
}
function track(next, text, opts = {}) {
    if (next === live) return toast("That change can't be made now");
    let ros = null;
    if (opts.hurt) ros = setRosterStatus(opts.hurt, opts.how);
    else if (opts.heal && !next.hurt[opts.heal.rid] && readRoster().find(p => p.id === opts.heal.rid)?.status === opts.heal.how) ros = setRosterStatus(opts.heal.rid, "");
    if (ros) next = { ...next, past: next.past.map((x, i) => (i === next.past.length - 1 ? { ...x, ros } : x)) };
    apply(next);
    $("lvUndoT").textContent = text; $("lvUndo").hidden = false;
    clearTimeout(undoT); undoT = setTimeout(() => { $("lvUndo").hidden = true; }, 8000);
}
function undoLast() {
    if (!(live.past || []).length) { $("lvUndo").hidden = true; return; }
    const r = live.past[live.past.length - 1].ros;
    if (r) writeStatus(readRoster(), r.rid, r.status, r.back);
    apply(TR.undo(live, now()));
    $("lvUndo").hidden = true; toast("Taken back");
}

// ---- the saved game: minutes, score and scorers go to the players' profiles (gameLogModel.js) ----
const opp = () => game.opp || session?.opp || "";
const started = l => l.status !== "ready" || l.period > 0 || l.us > 0 || l.them > 0 || (l.events || []).length > 0;
function saveGame() {
    if (!live || !started(live)) return;
    try {
        const log = readLog();
        const ids = [...new Set([...squad, ...Object.keys(live.played || {})])], playedOf = rid => L.playedMs(live, now(), rid);
        const rec = GL.fromLive(live, { opp: opp(), ids, played: playedOf });
        if (rec) localStorage.setItem(KEYS.games, GL.serializeLog(GL.saveGame(log, rec)));
    } catch { /* the clock still has it on this device */ }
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
    (live.events || []).forEach((e, i) => tl.append(eventRow(e, i, "lv-tl-" + (e.k === "card" ? "c" + e.c : e.k))));
    // The next game: a second one today if there is one, or a way to add it. The saved one is never started over.
    const other = T.gamesOn(readTeam(), date).find(s => T.gameNo(s) !== no && !played(s)), more = $("lvMore"), full = !T.nextGameNo(readTeam(), date);
    more.hidden = !other && full;
    more.href = other ? `playbook-live.html?${S.gameQuery(other)}` : `playbook-game.html?date=${date}&g=new`;
    more.textContent = other ? `Go to game ${T.gameNo(other)}${S.opponent(other) ? `, vs ${S.opponent(other)}` : ""}` : "Add another game that day";
    const bars = $("lvRecapMins"); bars.replaceChildren();
    const total = game.minutes * game.periods;
    const ids = [...new Set([...squad, ...Object.keys(live.played || {})])].filter(nameOf).sort((a, b) => mins(b) - mins(a) || label(a).localeCompare(label(b)));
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
            return stopOther().then(ok => { if (ok) { keepAwake(true); apply(L.start(live, now())); } });
        }
        if (live.status === "running") { keepAwake(false); return apply(L.pause(live, now())); }
        keepAwake(true); apply(L.resume(live, now()));
    };
    $("lvEnd").onclick = () => {
        const what = $("lvEnd").dataset.do;
        if (what === "end") { keepAwake(false); closeSheet(); return apply(L.endPeriod(live, now())); }
        if (what === "keep") { if (live.early?.status === "running") keepAwake(true); return apply(L.keepPlaying(live)); }
        apply(L.reopen(live));
    };
    $("lvUndoLast").onclick = undoLast;
    $("lvLogAll").onclick = () => { logAll = true; drawField(); };
    $("lvWhoB").onclick = swapAway;
    $("lvMinute").onclick = () => apply(L.addMinute(live, now(), 1));
    $("usUp").onclick = () => openGoalFor();
    $("themUp").onclick = () => track(TR.goalAgainst(live, game, now()), `${opp() || "Their"} goal, ${live.us}–${live.them + 1}`);
    $("lvUndoB").onclick = undoLast;
    $("lvSheetX").onclick = closeSheet;
    $("lvReset").onclick = async () => {
        if (!(await sbConfirm("The clock, the score and this game's saved minutes and goals go back to the start.", { title: "Reset the clock?", confirmLabel: "Reset", danger: true }))) return;
        buzzed = -1; keepAwake(false);
        try { localStorage.setItem(KEYS.games, GL.serializeLog(GL.removeGame(readLog(), key))); } catch {}
        live = L.newLive(game, date, no); save(); render();
    };
}

// Two games on one day share this phone's one clock: say so before a new one takes over from one still going.
async function stopOther() {
    let o = null;
    try { o = L.parseLive(localStorage.getItem(KEYS.live) || ""); } catch { /* none */ }
    if (live.period > 0 || !o || L.fits(o, date, game, no) || o.date !== today || o.status === "final" || (o.status === "ready" && !o.period)) return true;
    const s = T.findSession(team, o.date, "game", o.n || 1), vs = s ? S.opponent(s) : "";
    return sbConfirm(`Your other game today${vs ? `, vs ${vs},` : ""} is still going at ${o.us}–${o.them}. Its score and minutes so far stay saved, but its clock stops here.`, { title: "Start this game?", confirmLabel: "Start this one" });
}

function toast(msg) { const t = $("toast"); if (!t) return; t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); }

if (roster.length) {
    let saved = null;
    try {
        const raw = localStorage.getItem(KEYS.live) || "";
        saved = L.parseLive(raw);
        if (saved) saved = { ...saved, ...TR.cleanTrack(JSON.parse(raw)) }; // goals, subs and hurts kept since 2026-12-20
    } catch { /* none */ }
    // A game already saved opens as it was saved (2026-12-29): Start used to replace it with 0-0. A finished
    // clock takes score and scorers fixed since on the Players page; one deleted there starts clean.
    const rec = GL.findGame(readLog(), key), mine = L.fits(saved, date, game, no);
    // A blank scorer filled in on the Players page during the game comes back to the clock here.
    if (mine && !L.isFinal(saved)) live = rec && rec.goals.length === saved.scorers.length ? { ...saved, scorers: saved.scorers.map((g, i) => (g.by ? g : rec.goals[i])) } : saved;
    else if (rec) live = mine ? { ...saved, us: rec.us, them: rec.them, scorers: rec.goals, events: rec.events || saved.events } : L.fromSaved(rec, game, date, no);
    else live = L.newLive(game, date, no);
    if (!live.onField || !live.onField.length) live = { ...live, onField: L.rowOf(game, live.period) }; // a clock saved before live subs
    if (live.status === "running") keepAwake(true);
    wire();
    tick = setInterval(frame, 500);
}
// Back from the game plan: read the lineup again. The clock itself is saved, so nothing is lost.
window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
render();
