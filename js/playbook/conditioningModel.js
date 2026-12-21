// Conditioning block (pure). The coach sets every number; nothing here is a standard or a
// suggested load. A block is a list of exercises, each: name, rounds, work seconds, rest seconds.
// Conditioning is exempt from the AHSAA out-of-season limits, so a block carries no soccer skill
// drills: it is only timed work and rest.

export const MAX_EXERCISES = 12;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const int = (v, lo, hi, fallback) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? clamp(n, lo, hi) : fallback; };

// -> a clean exercise, or null while it has no name or no work time (not ready to run).
export function cleanExercise(x) {
    const name = String(x?.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
    const work = int(x?.work, 0, 600, 0);
    if (!name || work < 1) return null;
    return { name, rounds: int(x?.rounds, 1, 30, 1), work, rest: int(x?.rest, 0, 600, 0) };
}
export const cleanBlock = list => (Array.isArray(list) ? list : []).map(cleanExercise).filter(Boolean).slice(0, MAX_EXERCISES);

// The timed sequence: [{ label, kind: "work"|"rest", seconds, round, rounds }]. The last rest of an
// exercise is kept (it is the break before the next one) except after the very last round.
export function phases(block) {
    const out = [];
    const list = cleanBlock(block);
    list.forEach((e, ei) => {
        for (let r = 1; r <= e.rounds; r++) {
            out.push({ label: e.name, kind: "work", seconds: e.work, round: r, rounds: e.rounds });
            const last = ei === list.length - 1 && r === e.rounds;
            if (e.rest > 0 && !last) out.push({ label: "Rest", kind: "rest", seconds: e.rest, round: r, rounds: e.rounds });
        }
    });
    return out;
}
export const totalSeconds = block => phases(block).reduce((a, p) => a + p.seconds, 0);

// Where we are `elapsed` seconds in: { index, phase, left, done }.
export function at(elapsed, ph) {
    let t = 0;
    for (let i = 0; i < ph.length; i++) {
        if (elapsed < t + ph[i].seconds) return { index: i, phase: ph[i], left: Math.ceil(t + ph[i].seconds - elapsed), done: false };
        t += ph[i].seconds;
    }
    return { index: ph.length, phase: null, left: 0, done: true };
}
export const clock = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

export const serialize = block => JSON.stringify({ app: "playbook-conditioning", v: 1, block: cleanBlock(block) });
export function parse(text) {
    try { const o = JSON.parse(text); return o && o.app === "playbook-conditioning" ? cleanBlock(o.block) : []; } catch { return []; }
}

// Day 1: the first practice as a Run practice checklist. Minutes are only time slots the coach can
// change in the planner; the tests are the ones the coach chose (see fitnessModel.js).
export const DAY_ONE_ITEMS = [
    { name: "Arrive, attendance and water check", minutes: 10, note: "First names. Check the weather." },
    { name: "Equipment check", minutes: 5, note: "" },
    { name: "School forms", minutes: 5, note: "Use the school's own list." },
    { name: "Expectations talk", minutes: 10, note: "Your words." },
    { name: "Warm-up", minutes: 10, note: "" },
    { name: "1 mile without stopping", minutes: 20, note: "Open Fitness check to save each time." },
    { name: "Beep test", minutes: 20, note: "Open Fitness check. Tap a name when they miss the line twice." },
    { name: "Cool-down and what to bring next time", minutes: 10, note: "" }
];

// ---- a block for each day (2026-12-21) ----
// Stored as { app: "playbook-conditioning", v: 2, block, days: { mon: [...], ... sat: [...] } }.
// `block` stays (Monday's) so an older installed version still finds something to run.
// A v1 file (one block) becomes that block on every day, to be changed day by day.
export const DAYS = Object.freeze([
    { k: "mon", label: "Mon", name: "Monday" }, { k: "tue", label: "Tue", name: "Tuesday" },
    { k: "wed", label: "Wed", name: "Wednesday" }, { k: "thu", label: "Thu", name: "Thursday" },
    { k: "fri", label: "Fri", name: "Friday" }, { k: "sat", label: "Sat", name: "Saturday" }
]);
const DAY_KEYS = DAYS.map(d => d.k);
export const emptyDays = () => Object.fromEntries(DAY_KEYS.map(k => [k, []]));
const isDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
// "YYYY-MM-DD" -> its day key; Sunday reads as Monday (no Sunday chip).
export function dayKeyFor(date) {
    if (!isDate(date)) return "mon";
    const dow = new Date(date + "T12:00:00Z").getUTCDay();
    return dow === 0 ? "mon" : DAY_KEYS[dow - 1];
}
export function parseDays(text) {
    const out = emptyDays();
    try {
        const o = JSON.parse(text);
        if (!o || o.app !== "playbook-conditioning") return out;
        if (o.v >= 2 && o.days && typeof o.days === "object") { for (const k of DAY_KEYS) out[k] = cleanBlock(o.days[k]); return out; }
        const one = cleanBlock(o.block);
        for (const k of DAY_KEYS) out[k] = one.map(x => ({ ...x }));
    } catch { /* empty */ }
    return out;
}
export function serializeDays(days) {
    const clean = Object.fromEntries(DAY_KEYS.map(k => [k, cleanBlock(days?.[k])]));
    return JSON.stringify({ app: "playbook-conditioning", v: 2, block: clean.mon, days: clean });
}

// ---- the team's effort after a session: minutes x effort, kept as a plain log ----
// { app: "playbook-effort", v: 1, entries: [{ d, m, e, at }] }: one entry per day (whole team).
// d = "YYYY-MM-DD", m = minutes 1-240, e = effort 0-10 (the coach's own read), at = when saved (ms).
// No injury scores, ratios or judgements: the number is minutes x effort, nothing more.
export const MAX_EFFORT_ENTRIES = 400;
export function cleanEffort(x) {
    if (!x || !isDate(x.d)) return null;
    const m = Math.round(Number(x.m)), e = Math.round(Number(x.e));
    if (!(m >= 1 && m <= 240) || !(e >= 0 && e <= 10)) return null;
    return { d: x.d, m, e, at: Number(x.at) > 0 ? Math.round(Number(x.at)) : 0 };
}
export function parseEffort(text) {
    try {
        const o = JSON.parse(text);
        if (!o || o.app !== "playbook-effort" || !Array.isArray(o.entries)) return [];
        const byDay = new Map();
        for (const x of o.entries) { const c = cleanEffort(x); if (c && (!byDay.has(c.d) || c.at >= byDay.get(c.d).at)) byDay.set(c.d, c); }
        return [...byDay.values()].sort((a, b) => a.d.localeCompare(b.d)).slice(-MAX_EFFORT_ENTRIES);
    } catch { return []; }
}
export const serializeEffort = list => JSON.stringify({ app: "playbook-effort", v: 1, entries: list });
export function setEffort(list, entry) {
    const c = cleanEffort(entry);
    if (!c) return list;
    return [...list.filter(x => x.d !== c.d), c].sort((a, b) => a.d.localeCompare(b.d)).slice(-MAX_EFFORT_ENTRIES);
}
export const removeEffort = (list, d) => list.filter(x => x.d !== d);
export const effortOn = (list, d) => list.find(x => x.d === d) || null;
export const loadOf = x => (x ? x.m * x.e : 0);
// Two logs (first sync of a device): every day from both; on the same day the later save wins.
export function mergeEffort(a, b) {
    const byDay = new Map();
    for (const x of [...a, ...b]) if (!byDay.has(x.d) || x.at > byDay.get(x.d).at) byDay.set(x.d, x);
    return [...byDay.values()].sort((p, q) => p.d.localeCompare(q.d)).slice(-MAX_EFFORT_ENTRIES);
}
const addDays = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
// The Monday-to-Saturday week holding `date` (Sunday belongs to the week before):
// { days: [{ k, label, date, entry, load }], total, logged }.
export function weekOf(list, date) {
    const dow = new Date(date + "T12:00:00Z").getUTCDay(), mon = addDays(date, dow === 0 ? -6 : 1 - dow);
    const days = DAYS.map((d, i) => { const dt = addDays(mon, i), entry = effortOn(list, dt); return { k: d.k, label: d.label, date: dt, entry, load: loadOf(entry) }; });
    const sun = effortOn(list, addDays(mon, 6));
    const total = days.reduce((a, d) => a + d.load, 0) + loadOf(sun);
    return { days, total, logged: days.filter(d => d.entry).length + (sun ? 1 : 0) };
}
export const minutesFor = sec => Math.max(1, Math.round((Number(sec) || 0) / 60));

// ---- a block being run right now (device only, so a reload or a locked phone picks it up) ----
// { day, date, block, startedAt (ms), pausedAt (ms or 0) }. Times are wall-clock (Date.now).
export const RUN_MAX_AGE_MS = 6 * 3600 * 1000;
export function parseRun(text, now) {
    try {
        const o = JSON.parse(text);
        if (!o || o.app !== "playbook-cond-run") return null;
        const block = cleanBlock(o.block), startedAt = Number(o.startedAt), pausedAt = Number(o.pausedAt) || 0;
        if (!block.length || !(startedAt > 0) || !DAY_KEYS.includes(o.day) || !isDate(o.date)) return null;
        if (now - startedAt > RUN_MAX_AGE_MS) return null;
        return { day: o.day, date: o.date, block, startedAt, pausedAt };
    } catch { return null; }
}
export const serializeRun = r => JSON.stringify({ app: "playbook-cond-run", v: 1, ...r, block: cleanBlock(r.block) });
export const runElapsed = (r, now) => Math.max(0, ((r.pausedAt || now) - r.startedAt) / 1000);
export const pauseRun = (r, now) => (r.pausedAt ? r : { ...r, pausedAt: now });
export const resumeRun = (r, now) => (r.pausedAt ? { ...r, startedAt: r.startedAt + (now - r.pausedAt), pausedAt: 0 } : r);
// The last `n` Monday weeks up to the week holding `date`, oldest first: [{ mon, total, logged }].
export function weeksBack(list, date, n = 6) {
    const dow = new Date(date + "T12:00:00Z").getUTCDay(), mon = addDays(date, dow === 0 ? -6 : 1 - dow);
    return Array.from({ length: n }, (_, i) => { const m = addDays(mon, -7 * (n - 1 - i)), w = weekOf(list, m); return { mon: m, total: w.total, logged: w.logged }; });
}
