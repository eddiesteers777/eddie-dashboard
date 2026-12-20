// Southbound Playbook: skill tests (2026-12-20). Pure; tests/playbookProfiles.test.mjs.
// The coach names a few skills that are a number (juggling record, wall passes in 30 seconds) and
// types each player's number on a test day. A higher number is better. Each player keeps a best,
// like Anchor Board's personal bests (js/profileCore.js `best`), and a next mark to aim for, like
// its "next lock": the closest round number above the best.
//
//   { app: "playbook-skills", v: 1, skills: [SKILL], entries: [ENTRY] }
//   SKILL = { id, name, hint }       ENTRY = { s: skill id, r: roster id, d: "YYYY-MM-DD", v: number }
// One entry per skill, player and day: typing again on the same day replaces it.

const isDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const str = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const rid = v => (typeof v === "string" && /^[A-Za-z0-9_-]{1,20}$/.test(v) ? v : "");
export const MAX_SKILLS = 12, MAX_ENTRIES = 3000, MAX_VALUE = 9999;
export const MARKS = Object.freeze([5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000]);

export const DEFAULT_SKILLS = Object.freeze([
    { id: "juggle", name: "Juggling record", hint: "Touches without a drop. Best of 3 tries." },
    { id: "weak", name: "Weak foot juggles", hint: "Weak foot only, touches without a drop." },
    { id: "wall", name: "Wall passes in 30 sec", hint: "Passes against a wall or bench in 30 seconds." }
]);
export const emptySkills = () => ({ skills: DEFAULT_SKILLS.map(s => ({ ...s })), entries: [] });

export function parseSkills(text) {
    try {
        const o = JSON.parse(text || "null");
        if (!o || o.app !== "playbook-skills") return emptySkills();
        const seen = new Set(), skills = [];
        for (const s of Array.isArray(o.skills) ? o.skills : []) {
            const id = rid(s && s.id), name = str(s && s.name, 40);
            if (!id || !name || seen.has(id)) continue;
            seen.add(id); skills.push({ id, name, hint: str(s.hint, 80) });
        }
        const entries = [];
        for (const e of Array.isArray(o.entries) ? o.entries : []) {
            const v = Math.round(Number(e && e.v));
            if (seen.has(e && e.s) && rid(e.r) && isDate(e.d) && v >= 0 && v <= MAX_VALUE) entries.push({ s: e.s, r: e.r, d: e.d, v });
        }
        return { skills: skills.slice(0, MAX_SKILLS), entries: entries.slice(-MAX_ENTRIES) };
    } catch { return emptySkills(); }
}
export const serializeSkills = st => JSON.stringify({ app: "playbook-skills", v: 1, skills: st.skills, entries: st.entries });

const nextId = st => { let n = 1; while (st.skills.some(s => s.id === "k" + n)) n++; return "k" + n; };
export function addSkill(st, name, hint = "") {
    const n = str(name, 40);
    if (!n || st.skills.length >= MAX_SKILLS || st.skills.some(s => s.name.toLowerCase() === n.toLowerCase())) return { st, id: null };
    const id = nextId(st);
    return { st: { ...st, skills: [...st.skills, { id, name: n, hint: str(hint, 80) }] }, id };
}
export function renameSkill(st, id, name, hint) {
    const n = str(name, 40);
    if (!n) return st;
    return { ...st, skills: st.skills.map(s => (s.id === id ? { ...s, name: n, hint: hint === undefined ? s.hint : str(hint, 80) } : s)) };
}
// Removing a skill removes its numbers too (the page asks first).
export const removeSkill = (st, id) => ({ skills: st.skills.filter(s => s.id !== id), entries: st.entries.filter(e => e.s !== id) });
export const skillOf = (st, id) => st.skills.find(s => s.id === id) || null;

// value "" or null takes that day's number away.
export function setEntry(st, skill, r, date, value) {
    if (!skillOf(st, skill) || !rid(r) || !isDate(date)) return st;
    const rest = st.entries.filter(e => !(e.s === skill && e.r === r && e.d === date));
    const v = Math.round(Number(value));
    if (value === "" || value === null || value === undefined || !Number.isFinite(v) || v < 0) return { ...st, entries: rest };
    return { ...st, entries: [...rest, { s: skill, r, d: date, v: Math.min(MAX_VALUE, v) }].slice(-MAX_ENTRIES) };
}
export const entryOn = (st, skill, r, date) => st.entries.find(e => e.s === skill && e.r === r && e.d === date) || null;

// The player's best for a skill: { v, d, prev } where prev is the best before that day (null when it
// is their first number), or null when they have no number yet. `before` limits it to earlier days.
export function bestOf(st, skill, r, before = "9999-12-31") {
    const mine = st.entries.filter(e => e.s === skill && e.r === r && e.d < before).sort((a, b) => a.d.localeCompare(b.d));
    if (!mine.length) return null;
    let best = null, prev = null;
    for (const e of mine) if (!best || e.v > best.v) { prev = best ? best.v : null; best = e; }
    return { v: best.v, d: best.d, prev };
}
export const nextMark = v => MARKS.find(m => m > (Number(v) || 0)) || null;

// New bests on or after `since`: a number that beat the player's earlier best (a first number is not a new best).
export function newBests(st, since) {
    const out = [];
    for (const s of st.skills) {
        const players = [...new Set(st.entries.filter(e => e.s === s.id && e.d >= since).map(e => e.r))];
        for (const r of players) {
            const b = bestOf(st, s.id, r);
            if (b && b.d >= since && b.prev !== null) out.push({ skill: s.id, name: s.name, r, v: b.v, prev: b.prev, d: b.d });
        }
    }
    return out.sort((a, b) => b.d.localeCompare(a.d) || (b.v - b.prev) - (a.v - a.prev));
}
// Two copies (first sync of a device): the skill lists join by id, the numbers by skill, player and day (mine wins).
export function mergeSkills(mine, theirs) {
    const skills = [...mine.skills];
    for (const s of theirs.skills) if (!skills.some(x => x.id === s.id)) skills.push(s);
    const key = e => e.s + "|" + e.r + "|" + e.d, have = new Set(mine.entries.map(key));
    return { skills: skills.slice(0, MAX_SKILLS), entries: [...mine.entries, ...theirs.entries.filter(e => !have.has(key(e)))].slice(-MAX_ENTRIES) };
}
export const remapSkills = (st, to) => ({ ...st, entries: st.entries.map(e => ({ ...e, r: to(e.r) || e.r })) });
