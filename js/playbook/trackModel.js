// Southbound Playbook game-day tracking (2026-12-20, Eddie: "When I click a players name, it lets me sub them
// out ... or I select goal, assist, injury"). Pure; tests/playbookProfiles.test.mjs. It sits on the game clock
// (liveModel.js) and adds to its saved state, which stays on this device:
//   scorers: [{ by, ast }]  one per goal we scored, in order (gameLogModel reads it at full time)
//   events:  [{ m, k, ... }] what happened, with the game minute: k "goal" (by, ast), "them", "sub" (off, on), "hurt" (rid, how),
//            "card" (rid, c: "y" yellow | "r" red; 2026-12-20)
//   hurt:    { <roster id>: "limited" | "out" }  status only, never a reason
//   past:    the last few states before each tap, for Undo
// Like Anchor Board's class tracker (js/trackCore.js there), every tap can be taken back.
import * as L from "./liveModel.js";

export const UNDO_MAX = 20;
const KEEP = ["us", "them", "scorers", "events", "hurt", "onField", "brk"];
const DEF = { us: 0, them: 0, scorers: [], events: [], hurt: {}, onField: [], brk: [] };
const snap = l => Object.fromEntries(KEEP.map(k => [k, l[k] === undefined ? DEF[k] : l[k]]));
const push = (l, before) => ({ ...l, past: [...(l.past || []), before].slice(-UNDO_MAX) });

// The game minute now, counting from 1 (a goal 20 seconds in is in the 1st minute).
export function minuteOf(l, game, now) {
    const len = game.minutes * 60000;
    const left = L.remaining(l, now) + (l.early && !L.remaining(l, now) ? l.early.cut : 0); // a half ended early
    const into = Math.max(0, Math.min(len, len - left));
    return l.period * game.minutes + Math.max(1, Math.ceil(into / 60000));
}
const add = (l, ev) => [...(l.events || []), ev].slice(-200);
// A change made at the break is the coach's word on the next period's lineup (liveModel.carryInto).
const atBreak = (l, now, off, on) => (L.isOver(l, now) ? { brk: [...(l.brk || []), { off, on }] } : {});
const ok = (l, rid) => !!rid && (l.onField || []).includes(rid);

// A goal for us by a player on the field, with an assist from another one (or none).
export function goal(l, game, now, by, ast = "") {
    if (!ok(l, by)) return l;
    const a = ast && ast !== by && ok(l, ast) ? ast : "";
    const before = snap(l);
    const next = { ...l, us: Math.min(99, (l.us || 0) + 1), scorers: [...(l.scorers || []), { by, ast: a }], events: add(l, { m: minuteOf(l, game, now), k: "goal", by, ast: a }) };
    return push(next, before);
}
// Started from the assist: the scorer is picked second. Same result.
export const assist = (l, game, now, ast, by) => goal(l, game, now, by, ast);
export function goalAgainst(l, game, now) {
    const before = snap(l);
    return push({ ...l, them: Math.min(99, (l.them || 0) + 1), events: add(l, { m: minuteOf(l, game, now), k: "them" }) }, before);
}
export function subOut(l, game, now, off, on) {
    if (!ok(l, off) || !on || (l.onField || []).includes(on) || (l.hurt || {})[on] === "out" || sentOff(l, on)) return l;
    const before = snap(l);
    const moved = L.sub(l, now, off, on);
    return push({ ...moved, ...atBreak(l, now, off, on), events: add(l, { m: minuteOf(l, game, now), k: "sub", off, on }) }, before);
}
// A bench player goes into an empty spot. Undo takes back this tap, not the one before it (2026-12-29).
export function fillSpot(l, now, slot, on) {
    if ((l.hurt || {})[on] === "out" || sentOff(l, on)) return l;
    const next = L.fill(l, now, slot, on);
    return next === l ? l : push({ ...next, ...atBreak(l, now, "", on) }, snap(l));
}
// A goal whose scorer the coach will pick later.
export function goalLater(l, game, now) {
    return push({ ...l, us: Math.min(99, (l.us || 0) + 1), scorers: [...(l.scorers || []), { by: "", ast: "" }], events: add(l, { m: minuteOf(l, game, now), k: "goal", by: "", ast: "" }) }, snap(l));
}
// Hurt: mark Limited or Out, then the coach picks who comes on (`on`), or nobody when the bench is empty.
export function hurt(l, game, now, rid, how, on = "") {
    if (!ok(l, rid) || !["limited", "out"].includes(how)) return l;
    const before = snap(l);
    let next = { ...l, hurt: { ...(l.hurt || {}), [rid]: how }, events: add(l, { m: minuteOf(l, game, now), k: "hurt", rid, how }) };
    if (on && !(next.onField || []).includes(on) && next.hurt[on] !== "out" && !sentOff(l, on)) {
        next = L.sub(next, now, rid, on);
    } else {
        // Nobody to bring on: the spot stays empty and the player's minutes stop.
        const c = L.credit(next, now);
        next = { ...c, onField: c.onField.map(x => (x === rid ? "" : x)) };
    }
    return push({ ...next, ...atBreak(l, now, rid, on) }, before);
}
// A card (2026-12-20). Yellow: noted, the player stays on. Red: the player is sent off, the spot stays empty
// (no one replaces a sent-off player) and their minutes stop.
export function card(l, game, now, rid, c) {
    if (!ok(l, rid) || !["y", "r"].includes(c)) return l;
    const before = snap(l);
    let next = { ...l, events: add(l, { m: minuteOf(l, game, now), k: "card", rid, c }) };
    if (c === "r") { const cr = L.credit(next, now); next = { ...cr, onField: cr.onField.map(x => (x === rid ? "" : x)) }; }
    return push(next, before);
}
// Cards a player has this game: { y, r }.
export function cardsOf(l, rid) {
    const out = { y: 0, r: 0 };
    for (const e of l.events || []) if (e.k === "card" && e.rid === rid) out[e.c] += 1;
    return out;
}
// Sent off this game: can't come back on.
export const sentOff = (l, rid) => (l.events || []).some(e => e.k === "card" && e.c === "r" && e.rid === rid);
// The planned lineup for the next period, made legal: nobody marked Out or sent off goes on, and after
// a red card the team stays one short for the rest of the game (no one replaces a sent-off player). If the
// plan still fields too many, the field player (not slot 0, the keeper) with the most minutes sits.
export function nextLineup(l, now) {
    const reds = (l.events || []).filter(e => e.k === "card" && e.c === "r").length;
    let row = (l.onField || []).map(r => (r && ((l.hurt || {})[r] === "out" || sentOff(l, r)) ? "" : r));
    while (reds && row.filter(r => !r).length < reds) {
        let best = -1;
        row.forEach((r, i) => { if (i > 0 && r && (best < 0 || L.playedMs(l, now, r) > L.playedMs(l, now, row[best]))) best = i; });
        if (best < 0) break;
        row = row.map((r, i) => (i === best ? "" : r));
    }
    return row;
}
// What the next period will look like: the lineup, who comes off and on, and any planned starter it leaves out.
export function nextUp(l, game, now) {
    const p = l.period + 1;
    if (p >= game.periods) return null;
    const next = L.nextPeriod(l, game, now), field = nextLineup(next, now), cur = (l.onField || []).filter(Boolean);
    const plan = L.rowOf(game, p).filter(Boolean);
    return { period: p, field, off: cur.filter(r => !field.includes(r)), on: field.filter(r => r && !cur.includes(r)), sits: plan.filter(r => !field.includes(r) && (l.hurt || {})[r] !== "out" && !sentOff(l, r) && !(l.brk || []).some(b => b.off === r)) };
}
// Fix any line of "What happened", however long ago (2026-12-29). `i` is its place in events.
// Goals: the nth "goal" event is the nth scorer, counted from the end in case older events were trimmed.
const scorerAt = (l, i) => { const after = (l.events || []).slice(i + 1).filter(e => e.k === "goal").length; return (l.scorers || []).length - 1 - after; };
export function removeEvent(l, now, i) {
    const ev = (l.events || [])[i];
    if (!ev) return l;
    const before = snap(l), events = l.events.filter((_, j) => j !== i);
    if (ev.k === "goal") { const s = scorerAt(l, i); return push({ ...l, us: Math.max(0, (l.us || 0) - 1), scorers: (l.scorers || []).filter((_, j) => j !== s), events }, before); }
    if (ev.k === "them") return push({ ...l, them: Math.max(0, (l.them || 0) - 1), events }, before);
    if (ev.k === "card") return push({ ...l, events }, before);
    if (ev.k === "hurt") { const hurtNow = { ...(l.hurt || {}) }; if (!events.some(e => e.k === "hurt" && e.rid === ev.rid)) delete hurtNow[ev.rid]; return push({ ...l, hurt: hurtNow, events }, before); }
    if (ev.k === "sub") {
        // Swap them back when that is still possible; the minutes already counted stay.
        const back = L.isFinal(l) || (l.hurt || {})[ev.off] === "out" || sentOff(l, ev.off) ? l : L.sub(l, now, ev.on, ev.off);
        return push({ ...back, ...(back === l ? {} : atBreak(l, now, ev.on, ev.off)), events }, before);
    }
    return l;
}
export function fixGoal(l, i, by, ast) {
    const ev = (l.events || [])[i];
    if (!ev || ev.k !== "goal") return l;
    const g = { by, ast: ast === by ? "" : ast }, s = scorerAt(l, i);
    return push({ ...l, scorers: (l.scorers || []).map((x, j) => (j === s ? g : x)), events: l.events.map((e, j) => (j === i ? { ...e, ...g } : e)) }, snap(l));
}
// Take back the last tap. Minutes already counted stay counted (the clock kept running).
export function undo(l, now) {
    const past = l.past || [];
    if (!past.length) return l;
    const before = past[past.length - 1];
    const c = L.credit(l, now);
    const back = Object.fromEntries(KEEP.map(k => [k, before[k] === undefined || before[k] === null ? DEF[k] : before[k]]));
    return { ...c, ...back, past: past.slice(0, -1) };
}
export const lastEvent = l => (l.events || [])[(l.events || []).length - 1] || null;
// The bench: the squad not on the field and not out, fewest minutes first.
export function bench(l, squad, now) {
    const on = new Set(l.onField || []);
    return squad.filter(r => !on.has(r) && (l.hurt || {})[r] !== "out" && !sentOff(l, r)).sort((a, b) => L.playedMs(l, now, a) - L.playedMs(l, now, b));
}
// Plain words for an event, given a name lookup.
export function eventText(ev, name, opp = "") {
    if (ev.k === "goal") return ev.ast ? `Goal ${name(ev.by)}, assist ${name(ev.ast)}` : `Goal ${name(ev.by)}`;
    if (ev.k === "them") return `${opp || "Their"} goal`;
    if (ev.k === "sub") return `${name(ev.off)} off, ${name(ev.on)} on`;
    if (ev.k === "hurt") return `${name(ev.rid)} hurt, ${ev.how === "out" ? "out for today" : "limited"}`;
    if (ev.k === "card") return `${ev.c === "r" ? "Red" : "Yellow"} card, ${name(ev.rid)}`;
    return "";
}
// When the clock's saved state is read back, keep only well-formed tracking fields.
export function cleanTrack(o) {
    const id = v => (typeof v === "string" && /^[A-Za-z0-9_-]{0,20}$/.test(v) ? v : "");
    const scorers = Array.isArray(o.scorers) ? o.scorers.slice(0, 99).map(x => ({ by: x && x.by === "own" ? "own" : id(x && x.by), ast: id(x && x.ast) })) : [];
    const events = Array.isArray(o.events) ? o.events.filter(e => e && typeof e.k === "string").slice(-200) : [];
    const hurtMap = {};
    for (const [k, v] of Object.entries(o.hurt && typeof o.hurt === "object" ? o.hurt : {})) if (id(k) && (v === "limited" || v === "out")) hurtMap[k] = v;
    return { scorers, events, hurt: hurtMap, past: Array.isArray(o.past) ? o.past.slice(-UNDO_MAX) : [] };
}
