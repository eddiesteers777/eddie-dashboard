// Playbook "Run practice": pure model (no DOM, no clock). The timer is a deadline, not a counter,
// so a reload, a locked phone or a closed tab never loses time. Every function takes `now` (ms).
const MIN = 60000, HOUR = 60 * MIN, MAX_ITEMS = 20;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const isNum = v => Number.isFinite(Number(v));

// items: [{ name, minutes, note?, setup?, points? }] copied from the plan when the run starts.
// setup and points (2026-12-20) show on the activity that is up, so the coach sees how to set it up.
export function newRun(items, title = "Practice", now = 0) {
    const list = (items || []).slice(0, MAX_ITEMS).filter(i => i && typeof i.name === "string").map(i => {
        const it = { name: i.name.slice(0, 80), minutes: clamp(Math.round(Number(i.minutes)) || 10, 1, 90), note: typeof i.note === "string" ? i.note.slice(0, 160) : "" };
        if (typeof i.setup === "string" && i.setup.trim()) it.setup = i.setup.trim().slice(0, 240);
        if (typeof i.drillId === "string" && i.drillId) it.drillId = i.drillId.slice(0, 40);
        if (Array.isArray(i.points)) { const p = i.points.filter(x => typeof x === "string" && x.trim()).slice(0, 3).map(x => x.trim().slice(0, 100)); if (p.length) it.points = p; }
        return it;
    });
    return { v: 1, title: String(title || "Practice").slice(0, 60), items: list, done: list.map(() => false), skipped: list.map(() => false), extra: list.map(() => 0), left: list.map(() => null), active: list.length ? 0 : -1, status: "ready", endAt: 0, leftMs: list[0] ? list[0].minutes * MIN : 0, startedAt: now, sound: true };
}

// The next open activity from here on, or -1. It never wraps back to the top: an activity you moved
// past stays "Not done" until you tap it (2026-12-28; a warm-up used to come up again after the cool-down).
function firstOpen(done, skipped, from = 0) {
    for (let i = from; i < done.length; i++) if (!done[i] && !skipped[i]) return i;
    return -1;
}
const lengthMs = (r, i) => (r.items[i].minutes + r.extra[i]) * MIN;

// Milliseconds left on the active activity (negative once over time). 0 when the run is finished.
export function remaining(r, now) {
    if (r.active < 0) return 0;
    return r.status === "running" ? r.endAt - now : r.leftMs;
}
export const isFinished = r => r.active < 0 && r.items.length > 0;
export const doneCount = r => r.done.filter(Boolean).length;
export const plannedMinutes = r => r.items.reduce((a, it, i) => a + it.minutes + r.extra[i], 0);

// The activity you leave keeps the time it had left, so a wrong tap and back never hands it the full
// time again. One that had run out starts over with its full time.
function setActive(r, i, now, run) {
    const left = r.left.slice();
    if (r.active >= 0 && r.active !== i) { const l = Math.round(remaining(r, now)); left[r.active] = l > 0 && l < lengthMs(r, r.active) ? l : null; }
    if (i < 0) return { ...r, left, active: -1, status: "finished", endAt: 0, leftMs: 0 };
    const ms = left[i] || lengthMs(r, i);
    left[i] = null;
    return { ...r, left, active: i, status: run ? "running" : "ready", endAt: run ? now + ms : 0, leftMs: ms };
}

// The day of a practice is the day it was started, not the day the page was opened.
export function start(r, now) {
    if (r.active < 0 || r.status === "running") return r;
    const fresh = !r.done.some(Boolean) && !r.skipped.some(Boolean) && r.left.every(x => x === null);
    return { ...r, status: "running", endAt: now + r.leftMs, startedAt: fresh ? now : r.startedAt };
}
export function pause(r, now) { return r.status === "running" ? { ...r, status: "paused", leftMs: r.endAt - now, endAt: 0 } : r; }
export function resume(r, now) { return r.status === "paused" ? { ...r, status: "running", endAt: now + r.leftMs, leftMs: 0 } : r; }

// Tapping Done on the active activity: check it off and start the next open one.
export function complete(r, now) {
    if (r.active < 0) return r;
    const done = r.done.slice(); done[r.active] = true;
    const next = firstOpen(done, r.skipped, r.active + 1);
    return { ...setActive(r, next, now, r.status !== "ready" || next >= 0), done };
}
// Not doing this one today: it is marked Skipped and never comes up again by itself. Before Start it
// only moves on; the clock still waits for Start.
export function skip(r, now) {
    if (r.active < 0) return r;
    const skipped = r.skipped.slice(); skipped[r.active] = true;
    return { ...setActive(r, firstOpen(r.done, skipped, r.active + 1), now, r.status === "running"), skipped };
}
// Go to another open activity (Back / Next / tapping the list). Does not check anything off.
export function goTo(r, i, now) {
    if (i < 0 || i >= r.items.length || i === r.active || r.done[i]) return r;
    const skipped = r.skipped.slice(); skipped[i] = false;
    const wasRunning = r.status === "running";
    return setActive({ ...r, skipped }, i, now, wasRunning);
}
export function step(r, dir, now) {
    if (r.active < 0) return r;
    for (let i = r.active + dir; i >= 0 && i < r.items.length; i += dir) if (!r.done[i]) return goTo(r, i, now);
    return r;
}
// Tick an already-checked activity back to open (an honest "oops").
export function undo(r, i, now) {
    if (!r.done[i]) return r;
    const done = r.done.slice(); done[i] = false;
    return r.active < 0 ? setActive({ ...r, done }, i, now, false) : { ...r, done };
}
export function addMinute(r, now, minutes = 1) {
    if (r.active < 0) return r;
    const extra = r.extra.slice(); extra[r.active] += minutes;
    return r.status === "running" ? { ...r, extra, endAt: r.endAt + minutes * MIN } : { ...r, extra, leftMs: r.leftMs + minutes * MIN };
}
export function restartActive(r, now) { return r.active < 0 ? r : setActive({ ...r, extra: r.extra.map((e, i) => (i === r.active ? 0 : e)), left: r.left.map((x, i) => (i === r.active ? null : x)) }, r.active, now, false); }

// Drag to reorder (2026-12-20): move an open activity to another place among the ones still to come.
// Done activities and the one running now stay put; a drop above them lands just after them.
const firstMovable = r => {
    let i = 0;
    while (i < r.items.length && (r.done[i] || i === r.active)) i++;
    return Math.max(i, r.active >= 0 ? r.active + 1 : 0);
};
export function canMove(r, i) { return i >= 0 && i < r.items.length && !r.done[i] && i !== r.active; }
export function move(r, from, to) {
    if (!canMove(r, from)) return r;
    const lo = firstMovable(r);
    to = clamp(Math.round(Number(to)) || 0, lo, r.items.length - 1);
    if (to === from) return r;
    const shift = a => { const out = a.slice(); const [x] = out.splice(from, 1); out.splice(to, 0, x); return out; };
    let active = r.active;
    if (active >= 0) { if (from < active && to >= active) active--; else if (from > active && to <= active) active++; }
    return { ...r, items: shift(r.items), done: shift(r.done), skipped: shift(r.skipped), extra: shift(r.extra), left: shift(r.left), active };
}
// The next open activity after the one that is up, or -1.
export function upNext(r) {
    if (r.active < 0) return -1;
    for (let i = r.active + 1; i < r.items.length; i++) if (!r.done[i] && !r.skipped[i]) return i;
    return -1;
}
// When the whole practice ends if every activity still to come runs its time from now (ms), or 0.
export function endsAt(r, now) {
    if (r.active < 0) return 0;
    const rest = r.items.reduce((a, it, i) => (r.done[i] || r.skipped[i] || i <= r.active ? a : a + (r.left[i] || lengthMs(r, i))), 0);
    return now + Math.max(0, remaining(r, now)) + rest;
}
// How long the running activity has been over its time (ms), 0 when it isn't.
export function overBy(r, now) { return r.status === "running" && r.active >= 0 ? Math.max(0, now - r.endAt) : 0; }

// "9:42", "15:00", "-0:20" (over time).
export function clock(ms) {
    const over = ms < 0, s = Math.ceil(Math.abs(ms) / 1000);
    return (over ? "-" : "") + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
// Share of the active activity already used, 0..1 (for the ring).
export function used(r, now) {
    if (r.active < 0) return 1;
    return clamp(1 - remaining(r, now) / lengthMs(r, r.active), 0, 1);
}

// A run saved before 2026-12-20 has no setup or points. Fill them from the drill library by drill
// name so the activity that is up still shows how to set it up. Items that have either are kept.
export function fillDetails(r, drills) {
    if (!r || !Array.isArray(r.items) || !Array.isArray(drills)) return r;
    const by = new Map(drills.filter(d => d && d.name).map(d => [d.name, d]));
    let changed = false;
    const items = r.items.map(it => {
        if (it.setup || it.points) return it;
        const d = by.get(it.name);
        if (!d) return it;
        const one = newRun([{ name: it.name, minutes: 1, setup: d.setup, points: d.points }]).items[0];
        if (!one.setup && !one.points) return it;
        changed = true;
        return { ...it, ...(one.setup ? { setup: one.setup } : {}), ...(one.points ? { points: one.points } : {}) };
    });
    return changed ? { ...r, items } : r;
}
// The chime at the end of each activity (on by default; the setting lives with the run on this device).
export const setSound = (r, on) => ({ ...r, sound: Boolean(on) });
export function serializeRun(r) { return JSON.stringify(r); }
export function parseRun(text) {
    let o; try { o = JSON.parse(text); } catch { return null; }
    if (!o || o.v !== 1 || !Array.isArray(o.items) || !o.items.length) return null;
    const base = newRun(o.items, o.title, Number(o.startedAt) || 0);
    const n = base.items.length, arr = (a, d) => (Array.isArray(a) && a.length === n ? a.map(x => (typeof d === "boolean" ? x === true : clamp(Math.round(Number(x)) || 0, 0, 60))) : base[d === false ? "done" : "extra"]);
    const done = arr(o.done, false), skipped = arr(o.skipped, false), extra = arr(o.extra, 0);
    const status = ["ready", "running", "paused", "finished"].includes(o.status) ? o.status : "ready";
    let active = isNum(o.active) ? Math.round(Number(o.active)) : base.active;
    if (active >= n || active < -1 || (active >= 0 && done[active])) active = firstOpen(done, skipped);
    const left = Array.isArray(o.left) && o.left.length === n ? o.left.map(x => (Number(x) > 0 ? Math.min(Math.round(Number(x)), 150 * MIN) : null)) : base.left;
    const r = { ...base, ...(typeof o.src === "string" && o.src ? { src: o.src.slice(0, 60) } : {}), sound: o.sound !== false, done, skipped, extra, left, active, status: active < 0 ? "finished" : status === "finished" ? "ready" : status, endAt: Number(o.endAt) || 0, leftMs: Number(o.leftMs) || 0 };
    if (r.active >= 0 && r.status === "ready" && !(r.leftMs > 0 && r.leftMs <= lengthMs(r, r.active))) r.leftMs = lengthMs(r, r.active);
    if (r.active >= 0 && r.status === "paused" && !(r.leftMs > -1e9)) r.leftMs = lengthMs(r, r.active);
    return r;
}

// A reorder on the field goes back to the plan it came from (2026-12-21 audit). The plan's items take
// the run's order by drill; any plan item the run doesn't hold keeps its place at the end.
export function reorderPractice(practice, r) {
    if (!practice || !Array.isArray(practice.items) || !r) return practice;
    const pool = practice.items.slice(), out = [];
    for (const it of r.items) {
        if (!it.drillId) continue;
        const k = pool.findIndex(x => x.drillId === it.drillId);
        if (k >= 0) out.push(pool.splice(k, 1)[0]);
    }
    const next = [...out, ...pool];
    return next.every((x, i) => x === practice.items[i]) ? practice : { ...practice, items: next };
}

// ---- which practice opens (2026-12-28) ----
const dayOf = ms => new Date(ms).toDateString();
// Yesterday's run is over: it opens nothing today. One that runs past midnight is still tonight's.
export const isStale = (r, now) => dayOf(r.startedAt) !== dayOf(now) && now - r.startedAt > 6 * HOUR;
// Started at all: the clock ran, or something was checked off or skipped.
export const underway = r => r.status !== "ready" || r.done.some(Boolean) || r.skipped.some(Boolean) || r.left.some(x => x !== null);
// The same practice? `src` is a saved practice's id, or "draft" for one that was never saved. A draft is
// the same practice only while it still holds half of the run's drills (tomorrow's draft does not).
export function samePlan(r, fresh) {
    if (!r || !fresh || !r.src || r.src !== fresh.src) return false;
    if (r.src !== "draft") return true;
    const ids = new Set(fresh.items.map(i => i.drillId));
    return r.items.filter(i => i.drillId && ids.has(i.drillId)).length * 2 >= r.items.length;
}
// The plan changed after the practice started: what's done and what is up now stay, and everything still
// to come follows the plan (its order, its minutes, drills added or cut). Returns the same run when
// nothing changed.
export function followPlan(r, fresh) {
    if (!r || !fresh || !fresh.items.length || !r.items.every(i => i.drillId)) return r;
    const pool = r.items.map((it, i) => ({ it, i, stay: r.done[i] || i === r.active }));
    const rest = [];
    const newTime = new Map(); // the activity that is up: its minutes can change under the clock
    for (const f of fresh.items) {
        const stay = pool.find(x => x.stay && !x.used && x.it.drillId === f.drillId);
        if (stay) { stay.used = true; if (stay.i === r.active) newTime.set(stay.i, f.minutes); continue; }
        const was = pool.find(x => !x.stay && !x.used && x.it.drillId === f.drillId);
        if (was) was.used = true;
        rest.push({ it: f, i: was ? was.i : -1 });
    }
    // Something left open above the one that is up keeps its place above it.
    const above = rest.filter(x => x.i >= 0 && r.active >= 0 && x.i < r.active), below = rest.filter(x => !above.includes(x));
    const head = [...pool.filter(x => x.stay), ...above].sort((a, b) => a.i - b.i);
    const all = [...head, ...below];
    const of = (arr, none) => all.map(x => (x.i >= 0 ? arr[x.i] : none));
    const items = all.map(x => (newTime.has(x.i) ? { ...x.it, minutes: newTime.get(x.i) } : x.it));
    const same = items.length === r.items.length && items.every((it, k) => all[k].i === k && it.minutes === r.items[k].minutes);
    if (same) return r.title === fresh.title ? r : { ...r, title: fresh.title };
    const left = all.map((x, k) => (x.i >= 0 && items[k].minutes === r.items[x.i].minutes ? r.left[x.i] : null));
    const next = { ...r, title: fresh.title, items: items.slice(0, MAX_ITEMS), done: of(r.done, false), skipped: of(r.skipped, false), extra: of(r.extra, 0), left, active: r.active < 0 ? -1 : all.findIndex(x => x.i === r.active) };
    for (const k of ["done", "skipped", "extra", "left"]) next[k] = next[k].slice(0, MAX_ITEMS);
    if (newTime.size) {
        const more = (newTime.get(r.active) - r.items[r.active].minutes) * MIN;
        if (r.status === "running") next.endAt = r.endAt + more; else next.leftMs = r.status === "ready" ? Math.max(MIN, r.leftMs + more) : r.leftMs + more;
    }
    return next;
}
// Opening Run practice. saved: the run on this phone. fresh: the plan as it stands now (or null).
// asked: this plan was tapped by name (Week, Season, the planner), not just the page reopened.
// { run } is what to show; { run, instead } means another practice is still going, so ask first.
export function openRun(saved, fresh, asked, now) {
    const s = saved && !isStale(saved, now) ? saved : null;
    if (!s) return { run: fresh };
    if (samePlan(s, fresh)) return { run: underway(s) ? followPlan(s, fresh) : fresh };
    if (!fresh || !asked) return { run: s };
    return underway(s) && !isFinished(s) ? { run: s, instead: fresh } : { run: fresh };
}
