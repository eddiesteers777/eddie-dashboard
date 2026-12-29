// Southbound Playbook: saved games (2026-12-20). Pure; tests/playbookProfiles.test.mjs.
// The game clock (liveModel) is device-only and starts over for every game, so before this nothing
// kept a game's minutes, score or scorers. Each game is saved here and syncs with the account. A game is
// found by its key: the date, or the date and which game of the day it was ("2027-02-06#2", 2026-12-29).
// `n` is only on the second game of a day and later, so older records read the same.
//
//   { app: "playbook-games", v: 1, games: [GAME] }
//   GAME = { date, opp, us, them, done, at, mins: { <roster id>: minutes }, goals: [GOAL] }
//   GOAL = { by: <roster id> | "own" | "", ast: <roster id> | "" }   (one per goal we scored)
//   events (2026-12-20, optional): what happened with the game minute, the same shape as trackModel's
//   events (goal, them, sub, hurt, card), kept so the game's timeline can be read after the game.
//
// Players are roster ids, so first names live only in the roster. An empty `by` is a goal whose
// scorer the coach left for later. `done` is true once the clock reached full time (or the coach
// saved the game by hand); a game saved part way through is still kept, so nothing is lost if the
// coach never presses Full time.

const MIN = 60000;
const isDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };
const rid = v => (typeof v === "string" && /^[A-Za-z0-9_-]{1,20}$/.test(v) ? v : "");
export const MAX_GAMES = 80;
export const gameKey = (date, n = 1) => (n > 1 ? `${date}#${n}` : String(date));
export const keyOf = g => gameKey(g.date, g.n);

function cleanGoal(g) {
    const by = g && g.by === "own" ? "own" : rid(g && g.by);
    const ast = by === "own" ? "" : rid(g && g.ast);
    return { by, ast: ast === by ? "" : ast };
}
export function cleanGame(g) {
    if (!g || !isDate(g.date)) return null;
    const mins = {};
    for (const [k, v] of Object.entries(g.mins || {})) { const id = rid(k); const m = int(v, 0, 300); if (id && m > 0) mins[id] = m; }
    const us = int(g.us, 0, 99);
    const goals = (Array.isArray(g.goals) ? g.goals : []).slice(0, 99).map(cleanGoal);
    const no = int(g.n, 1, 4);
    const out = { date: g.date, ...(no > 1 ? { n: no } : {}), opp: str(g.opp, 40), us: Math.max(us, goals.length), them: int(g.them, 0, 99), done: !!g.done, at: Number(g.at) || 0, mins, goals };
    const events = cleanEvents(g.events);
    if (events.length) out.events = events;
    return out;
}
export const MAX_EVENTS = 80;
// Only known kinds and roster ids survive, so nothing but first-name ids reaches the synced copy.
export function cleanEvents(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const e of list.slice(-MAX_EVENTS)) {
        if (!e || typeof e.k !== "string") continue;
        const m = int(e.m, 0, 300);
        if (e.k === "goal") out.push({ m, k: "goal", by: e.by === "own" ? "own" : rid(e.by), ast: rid(e.ast) });
        else if (e.k === "them") out.push({ m, k: "them" });
        else if (e.k === "sub" && rid(e.off) && rid(e.on)) out.push({ m, k: "sub", off: rid(e.off), on: rid(e.on) });
        else if (e.k === "hurt" && rid(e.rid) && (e.how === "limited" || e.how === "out")) out.push({ m, k: "hurt", rid: e.rid, how: e.how });
        else if (e.k === "card" && rid(e.rid) && (e.c === "y" || e.c === "r")) out.push({ m, k: "card", rid: e.rid, c: e.c });
    }
    return out;
}
// Minutes each player has from saved games before `date` (a game key: the day's first game counts toward the second) (today's own game never counts toward its plan).
export function seasonMinutes(log, date = "9999-12-31") {
    const out = {};
    for (const g of log.games) if (keyOf(g) < date) for (const [id, m] of Object.entries(g.mins)) out[id] = (out[id] || 0) + m;
    return out;
}
export const gamesBefore = (log, date = "9999-12-31") => log.games.filter(g => keyOf(g) < date).length;
// The squad players furthest behind on the season: below the squad's average, fewest first (at most `n`).
export function behind(season, squad, n = 4) {
    if (!squad.length) return [];
    const avg = squad.reduce((a, r) => a + (season[r] || 0), 0) / squad.length;
    return squad.filter(r => (season[r] || 0) < avg).sort((a, b) => (season[a] || 0) - (season[b] || 0)).slice(0, n);
}

export const emptyLog = () => ({ games: [] });
export function parseLog(text) {
    try {
        const o = JSON.parse(text || "null");
        if (!o || o.app !== "playbook-games" || !Array.isArray(o.games)) return emptyLog();
        const seen = new Set(), games = [];
        for (const g of o.games.map(cleanGame)) if (g && !seen.has(keyOf(g))) { seen.add(keyOf(g)); games.push(g); }
        return { games: sortGames(games).slice(-MAX_GAMES) };
    } catch { return emptyLog(); }
}
export const serializeLog = log => JSON.stringify({ app: "playbook-games", v: 1, games: log.games });
const sortGames = games => [...games].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));

// `date` in these is a game key.
export const findGame = (log, date) => log.games.find(g => keyOf(g) === date) || null;
// playedIn(log)(session): that scheduled game is saved as finished.
export const playedIn = log => s => !!findGame(log, gameKey(s.date, s.n))?.done;
// Add or replace that game.
export function saveGame(log, game) {
    const g = cleanGame(game);
    if (!g) return log;
    return { games: sortGames([...log.games.filter(x => keyOf(x) !== keyOf(g)), g]).slice(-MAX_GAMES) };
}
export const removeGame = (log, date) => ({ games: log.games.filter(g => keyOf(g) !== date) });

// The record the game clock gives: minutes from running game time, the score, the scorers so far.
// `played(rid)` is liveModel.playedMs for the clock at that moment.
export function fromLive(live, { opp = "", ids = [], played, keep = null }) {
    const mins = {};
    for (const id of ids) { const m = Math.round((played(id) || 0) / MIN); if (m > 0) mins[id] = m; }
    const goals = Array.isArray(live.scorers) ? live.scorers : [];
    // A coach who fixed a scorer after the game keeps that fix while the clock is not running again.
    // Only while the goals still line up: a goal taken off the clock moves the ones after it.
    const fixed = keep && keep.goals && keep.goals.length === goals.length ? goals.map((g, i) => (g.by || !keep.goals[i] ? g : keep.goals[i])) : goals;
    return cleanGame({ date: live.date, n: live.n, opp, us: live.us, them: live.them, done: live.status === "final", at: Date.now(), mins, goals: fixed, events: live.events });
}

// ---- goals, for the recap ----
export function setGoal(log, date, i, goal) {
    const g = findGame(log, date);
    if (!g || i < 0 || i >= g.goals.length) return log;
    const goals = g.goals.map((x, j) => (j === i ? cleanGoal(goal) : x));
    // The timeline names the scorer too, when it has a line for every goal.
    const lines = (g.events || []).filter(e => e.k === "goal").length;
    let k = -1;
    const events = lines === goals.length ? g.events?.map(e => (e.k === "goal" && ++k === i ? { ...e, ...goals[i] } : e)) : g.events;
    return saveGame(log, { ...g, goals, events });
}
export function setScore(log, date, us, them) {
    const g = findGame(log, date);
    if (!g) return log;
    const u = int(us, 0, 99);
    const goals = g.goals.slice(0, u);
    while (goals.length < u) goals.push({ by: "", ast: "" });
    return saveGame(log, { ...g, us: u, them: int(them, 0, 99), goals });
}
// A game played without the clock: the score and scorers, no minutes.
export function byHand(log, { date, n = 1, opp, us, them }) {
    if (!isDate(date)) return log;
    const old = findGame(log, gameKey(date, n));
    if (old) return setScore(saveGame(log, { ...old, opp: str(opp, 40) || old.opp, done: true }), gameKey(date, n), us, them);
    const u = int(us, 0, 99);
    return saveGame(log, { date, n, opp, us: u, them, done: true, at: Date.now(), mins: {}, goals: Array.from({ length: u }, () => ({ by: "", ast: "" })) });
}

export const result = g => (g.us > g.them ? "W" : g.us < g.them ? "L" : "T");
export function record(log) {
    const out = { w: 0, l: 0, t: 0, gf: 0, ga: 0, games: 0 };
    for (const g of log.games) {
        out.games++; out.gf += g.us; out.ga += g.them;
        const r = result(g); if (r === "W") out.w++; else if (r === "L") out.l++; else out.t++;
    }
    return out;
}
// Goals with no scorer yet, across all games (the recap asks about these).
export const unnamedGoals = log => log.games.reduce((n, g) => n + g.goals.filter(x => !x.by).length, 0);

// The next free game number on a date (0 when the day is full).
export const nextNo = (log, date) => [1, 2, 3, 4].find(n => !findGame(log, gameKey(date, n))) || 0;

// Two copies (first sync of a device): every game from both; for the same game the newer save wins.
export function mergeLogs(mine, theirs) {
    const by = new Map(mine.games.map(g => [keyOf(g), g]));
    for (const g of theirs.games) { const m = by.get(keyOf(g)); if (!m || (g.at || 0) > (m.at || 0)) by.set(keyOf(g), g); }
    return { games: sortGames([...by.values()]).slice(-MAX_GAMES) };
}
// Roster ids changed (a first sync joined two rosters): point every minute and goal at the new id.
export function remapLog(log, to) {
    const m = id => (id && id !== "own" ? to(id) || id : id);
    return { games: log.games.map(g => ({ ...g, mins: Object.fromEntries(Object.entries(g.mins).map(([k, v]) => [m(k), v])), goals: g.goals.map(x => ({ by: m(x.by), ast: m(x.ast) })) })) };
}
