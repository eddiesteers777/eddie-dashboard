// Southbound Playbook Game day: the live clock for one game (pure; tests/playbookLive.test.mjs).
// The clock is a deadline (endAt), so a reload or a locked screen loses no time. One period (half or quarter) at a time;
// the changes between periods come from the game plan (gameModel.changes); since 2026-12-20 subs can also be
// made at any stoppage and real minutes are counted from the clock. Kept on this device only.
import { changes, slotCount } from "./gameModel.js";

const MIN = 60000;
const num = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

// Live subs (2026-12-20): onField is who is on now (one id or "" per formation slot), played is game
// time each player has been on, in ms, and markLeft is the clock reading when played was last brought
// up to date. Only running game time counts; a pause counts for no one.
export function rowOf(game, period) {
    const row = (game.lineups && game.lineups[Math.min(period, game.periods - 1)]) || [];
    const n = Math.max(row.length, slotCount(game.formation));
    return Array.from({ length: n }, (_, i) => row[i] || "");
}
export function newLive(game, date) {
    const leftMs = game.minutes * MIN;
    return { v: 1, date: String(date), period: 0, status: "ready", endAt: 0, leftMs, us: 0, them: 0, onField: rowOf(game, 0), played: {}, markLeft: leftMs };
}
// Bring played up to date with the clock.
export function credit(l, now) {
    const rem = remaining(l, now);
    const d = (Number(l.markLeft) || 0) - rem;
    if (!(d > 0)) return { ...l, markLeft: rem };
    const played = { ...(l.played || {}) };
    for (const rid of l.onField || []) if (rid) played[rid] = (played[rid] || 0) + d;
    return { ...l, played, markLeft: rem };
}
// Minutes played so far, counting the time since the last update.
export function playedMs(l, now, rid) {
    const base = (l.played || {})[rid] || 0;
    if (!(l.onField || []).includes(rid)) return base;
    return base + Math.max(0, (Number(l.markLeft) || 0) - remaining(l, now));
}
// A change at any stoppage: `on` takes `off`'s place. `on` must not be on the field already.
export function sub(l, now, off, on) {
    const i = (l.onField || []).indexOf(off);
    if (i < 0 || !on || (l.onField || []).includes(on)) return l;
    const c = credit(l, now);
    const onField = [...c.onField]; onField[i] = on;
    return { ...c, onField };
}
// Put a bench player into an empty spot (a game with gaps in the lineup).
export function fill(l, now, slot, on) {
    if (!on || (l.onField || []).includes(on) || slot < 0 || slot >= (l.onField || []).length || l.onField[slot]) return l;
    const c = credit(l, now);
    const onField = [...c.onField]; onField[slot] = on;
    return { ...c, onField };
}
export const remaining = (l, now) => (l.status === "running" ? Math.max(0, l.endAt - now) : l.leftMs);
// The period's time is used up and the coach has not moved on yet.
export const isOver = (l, now) => (l.status === "running" || l.status === "paused") && remaining(l, now) <= 0;
export const isFinal = l => l.status === "final";

export function start(l, now) { return l.status === "ready" ? { ...l, status: "running", endAt: now + l.leftMs, leftMs: 0 } : l; }
export function pause(l, now) { if (l.status !== "running") return l; const c = credit(l, now); return { ...c, status: "paused", leftMs: Math.max(0, l.endAt - now), endAt: 0 }; }
export function resume(l, now) { return l.status === "paused" ? { ...l, status: "running", endAt: now + l.leftMs, leftMs: 0 } : l; }
export function addMinute(l, now, m = 1) {
    if (l.status === "running") { const c = credit(l, now); const endAt = Math.max(now, l.endAt + m * MIN); return { ...c, endAt, markLeft: Math.max(0, endAt - now) }; }
    if (l.status === "ready" || l.status === "paused") { const leftMs = Math.max(0, l.leftMs + m * MIN); return { ...l, leftMs, markLeft: leftMs }; }
    return l;
}
// Move to the next period, ready to start; after the last one the game is final.
export function nextPeriod(l, game, now = Date.now()) {
    const c = credit(l, now);
    if (l.period + 1 >= game.periods) return { ...c, status: "final", endAt: 0, leftMs: 0, markLeft: 0 };
    const leftMs = game.minutes * MIN;
    return { ...c, period: l.period + 1, status: "ready", endAt: 0, leftMs, markLeft: leftMs, onField: carryInto(l.onField, rowOf(game, l.period), rowOf(game, l.period + 1)) };
}
// The next period's lineup (2026-12-21 audit): the plan's changes go in only where the coach left the
// plan alone. A spot the coach changed (a sub at the break or during play) keeps the coach's choice,
// and the plan never puts on a player who is already on somewhere else.
export function carryInto(now = [], planNow = [], planNext = []) {
    const n = Math.max(now.length, planNext.length);
    const out = Array.from({ length: n }, (_, i) => now[i] || "");
    for (let i = 0; i < n; i++) {
        const want = planNext[i] || "";
        if ((now[i] || "") !== (planNow[i] || "")) continue; // the coach changed this spot
        if (want && out.some((x, j) => j !== i && x === want)) continue; // already on elsewhere
        out[i] = want;
    }
    return out;
}
export function goal(l, side, d) {
    const k = side === "us" ? "us" : "them";
    return { ...l, [k]: num(l[k] + d, 0, 99, l[k]) };
}
// Who comes off and on going into this period, or null when nothing changes.
export function changeInto(game, period) {
    const c = changes(game).find(x => x.period === period);
    return c && (c.off.length || c.on.length) ? c : null;
}
// A saved clock only fits the game it was started for.
export const fits = (l, date, game) => !!l && l.date === String(date) && l.period < game.periods;

export const serializeLive = l => JSON.stringify(l);
export function parseLive(text) {
    try {
        const o = JSON.parse(text);
        if (!o || o.v !== 1 || typeof o.date !== "string") return null;
        const status = ["ready", "running", "paused", "final"].includes(o.status) ? o.status : "ready";
        const leftMs = Math.max(0, Number(o.leftMs) || 0);
        const onField = Array.isArray(o.onField) ? o.onField.slice(0, 11).map(x => (typeof x === "string" ? x.slice(0, 20) : "")) : [];
        const played = {};
        if (o.played && typeof o.played === "object") for (const [k, v] of Object.entries(o.played).slice(0, 60)) { const n = Number(v); if (typeof k === "string" && k.length <= 20 && Number.isFinite(n) && n >= 0) played[k] = Math.min(n, 4 * 60 * MIN); }
        const markLeft = Number.isFinite(Number(o.markLeft)) ? Math.max(0, Number(o.markLeft)) : (status === "running" ? Math.max(0, (Number(o.endAt) || 0) - Date.now()) : leftMs);
        return { v: 1, date: o.date.slice(0, 10), period: num(o.period, 0, 3, 0), status, endAt: status === "running" ? Math.max(0, Number(o.endAt) || 0) : 0, leftMs, us: num(o.us, 0, 99, 0), them: num(o.them, 0, 99, 0), onField, played, markLeft };
    } catch { return null; }
}
