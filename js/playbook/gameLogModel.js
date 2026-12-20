// Southbound Playbook: saved games (2026-12-20). Pure; tests/playbookProfiles.test.mjs.
// The game clock (liveModel) is device-only and starts over for every game, so before this nothing
// kept a game's minutes, score or scorers. Each game is saved here, one record per date (a team
// has one game a day, the same as teamModel.findSession), and it syncs with the account.
//
//   { app: "playbook-games", v: 1, games: [GAME] }
//   GAME = { date, opp, us, them, done, at, mins: { <roster id>: minutes }, goals: [GOAL] }
//   GOAL = { by: <roster id> | "own" | "", ast: <roster id> | "" }   (one per goal we scored)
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
    return { date: g.date, opp: str(g.opp, 40), us: Math.max(us, goals.length), them: int(g.them, 0, 99), done: !!g.done, at: Number(g.at) || 0, mins, goals };
}

export const emptyLog = () => ({ games: [] });
export function parseLog(text) {
    try {
        const o = JSON.parse(text || "null");
        if (!o || o.app !== "playbook-games" || !Array.isArray(o.games)) return emptyLog();
        const seen = new Set(), games = [];
        for (const g of o.games.map(cleanGame)) if (g && !seen.has(g.date)) { seen.add(g.date); games.push(g); }
        return { games: sortGames(games).slice(-MAX_GAMES) };
    } catch { return emptyLog(); }
}
export const serializeLog = log => JSON.stringify({ app: "playbook-games", v: 1, games: log.games });
const sortGames = games => [...games].sort((a, b) => a.date.localeCompare(b.date));

export const findGame = (log, date) => log.games.find(g => g.date === date) || null;
// Add or replace the game on that date.
export function saveGame(log, game) {
    const g = cleanGame(game);
    if (!g) return log;
    return { games: sortGames([...log.games.filter(x => x.date !== g.date), g]).slice(-MAX_GAMES) };
}
export const removeGame = (log, date) => ({ games: log.games.filter(g => g.date !== date) });

// The record the game clock gives: minutes from running game time, the score, the scorers so far.
// `played(rid)` is liveModel.playedMs for the clock at that moment.
export function fromLive(live, { opp = "", ids = [], played, keep = null }) {
    const mins = {};
    for (const id of ids) { const m = Math.round((played(id) || 0) / MIN); if (m > 0) mins[id] = m; }
    const goals = Array.isArray(live.scorers) ? live.scorers : [];
    // A coach who fixed a scorer after the game keeps that fix while the clock is not running again.
    const fixed = keep && keep.goals ? goals.map((g, i) => (g.by || !keep.goals[i] ? g : keep.goals[i])) : goals;
    return cleanGame({ date: live.date, opp, us: live.us, them: live.them, done: live.status === "final", at: Date.now(), mins, goals: fixed });
}

// ---- goals, for the recap ----
export function setGoal(log, date, i, goal) {
    const g = findGame(log, date);
    if (!g || i < 0 || i >= g.goals.length) return log;
    const goals = g.goals.map((x, j) => (j === i ? cleanGoal(goal) : x));
    return saveGame(log, { ...g, goals });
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
export function byHand(log, { date, opp, us, them }) {
    if (!isDate(date)) return log;
    const old = findGame(log, date);
    if (old) return setScore(saveGame(log, { ...old, opp: str(opp, 40) || old.opp, done: true }), date, us, them);
    const u = int(us, 0, 99);
    return saveGame(log, { date, opp, us: u, them, done: true, at: Date.now(), mins: {}, goals: Array.from({ length: u }, () => ({ by: "", ast: "" })) });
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

// Two copies (first sync of a device): every date from both; on the same date the newer save wins.
export function mergeLogs(mine, theirs) {
    const by = new Map(mine.games.map(g => [g.date, g]));
    for (const g of theirs.games) { const m = by.get(g.date); if (!m || (g.at || 0) > (m.at || 0)) by.set(g.date, g); }
    return { games: sortGames([...by.values()]).slice(-MAX_GAMES) };
}
// Roster ids changed (a first sync joined two rosters): point every minute and goal at the new id.
export function remapLog(log, to) {
    const m = id => (id && id !== "own" ? to(id) || id : id);
    return { games: log.games.map(g => ({ ...g, mins: Object.fromEntries(Object.entries(g.mins).map(([k, v]) => [m(k), v])), goals: g.goals.map(x => ({ by: m(x.by), ast: m(x.ast) })) })) };
}
