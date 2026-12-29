// Southbound Playbook: joining two edits of the same list (2026-12-28). Pure; tests/playbookMerge.test.mjs.
// Before this, when two devices changed the same key the newer copy replaced the older one whole, so
// one phone's attendance could wipe the other's fitness day. Now each player, day, mark and result is
// compared with the last copy both devices agreed on (`base`): what only one side changed is kept,
// what a side deleted stays deleted, and only the very same item changed on both sides goes to the newer.
import { KEYS } from "./store.js";
import { isSample, SAMPLE } from "./sampleModel.js";
import * as L from "./boardLibrary.js";
import * as DR from "./drillModel.js";
import * as PM from "./practiceModel.js";
import * as RO from "./rosterModel.js";
import * as TM from "./teamModel.js";
import * as FM from "./fitnessModel.js";
import * as GL from "./gameLogModel.js";
import * as SK from "./skillModel.js";
import * as CM from "./conditioningModel.js";

const str = v => JSON.stringify(v === undefined ? null : v);
const eq = (a, b) => a === b || str(a) === str(b);
const lc = s => String(s || "").trim().toLowerCase();

// One value: whoever changed it; both changed it, the newer side.
const pick = (b, l, r, localNewer) => (eq(l, r) ? l : eq(l, b) ? r : eq(r, b) ? l : localNewer ? l : r);
// An object field by field. `deep` names fields that are themselves joined, not picked.
function fields(b, l, r, localNewer, deep = {}) {
    const out = {};
    for (const k of new Set([...Object.keys(l || {}), ...Object.keys(r || {})])) {
        const v = (deep[k] || pick)(b?.[k], l?.[k], r?.[k], localNewer);
        if (v !== undefined && v !== null || k in (l || {}) && l[k] === null) out[k] = v;
    }
    return out;
}
const map = (b, l, r, n) => fields(b || {}, l || {}, r || {}, n);
// A list of records. Deleted on one side and untouched on the other: gone. Deleted here, changed there: kept.
function records(b, l, r, localNewer, keyOf, join) {
    const by = list => new Map((list || []).map(x => [keyOf(x), x]));
    const B = by(b), L_ = by(l), R = by(r), out = [];
    for (const [k, x] of L_) {
        if (R.has(k)) out.push(eq(x, R.get(k)) ? x : join(B.get(k), x, R.get(k), localNewer));
        else if (!B.has(k) || !eq(B.get(k), x)) out.push(x);
    }
    for (const [k, x] of R) if (!L_.has(k) && (!B.has(k) || !eq(B.get(k), x))) out.push(x);
    return out;
}
const setOf = (b, l, r) => { const B = new Set(b || []), L_ = new Set(l || []), R = new Set(r || []); return [...new Set([...L_, ...R])].filter(x => !B.has(x) || (L_.has(x) && R.has(x))); };

// The first tap on a day marks everyone else here and that player absent (teamModel.quickTap). When two phones
// do that at once, "here" is only the fill-in, so a late, absent or excused on either phone stands.
const joinMark = (b, l, r, n) => (!b && l && r && l !== r && (l === "here" || r === "here") ? (l === "here" ? r : l) : pick(b, l, r, n));
const joinMarks = (b, l, r, n) => Object.fromEntries([...new Set([...Object.keys(l || {}), ...Object.keys(r || {})])].map(k => [k, joinMark(b?.[k], l?.[k], r?.[k], n)]).filter(([, m]) => m));
function joinSession(b, l, r, n) { return fields(b, l, r, n, { marks: joinMarks, duty: map }); }
function joinTeam(b, l, r, n) {
    const out = fields(b, l, r, n, {
        jobs: (x, y, z) => records(x, y, z, n, j => j.id, (p, q, s) => fields(p, q, s, n)),
        sessions: (x, y, z) => records(x, y, z, n, s => s.id, joinSession),
        runs: () => [],
        handled: (x, y, z) => { const h = setOf(x, y, z); return h.length ? h : undefined; }
    });
    // Two days that became the same day and kind are one day.
    const kept = [], to = new Map();
    for (const s of out.sessions) {
        const i = kept.findIndex(x => x.date === s.date && x.kind === s.kind);
        if (i < 0) { kept.push(s); continue; }
        to.set(s.id, kept[i].id);
        // A made-up sample day gives way to a real one, whole (syncModel.mergeStates does the same).
        if ((s.label === SAMPLE) !== (kept[i].label === SAMPLE)) { if (kept[i].label === SAMPLE) { to.delete(s.id); to.set(kept[i].id, s.id); kept[i] = s; } continue; }
        kept[i] = { ...s, ...kept[i], marks: { ...s.marks, ...kept[i].marks }, duty: { ...s.duty, ...kept[i].duty } };
    }
    out.sessions = kept;
    const sidOf = x => to.get(x.sid) || x.sid, days = new Map(kept.map(s => [s.id, s]));
    const fix = list => (list || []).map(x => ({ ...x, sid: sidOf(x) }));
    out.runs = records(fix(b?.runs), fix(l.runs), fix(r.runs), n, x => x.sid + "|" + x.rid, (p, q, s) => ({ ...fields(p, q, s, n), id: q.id }))
        // A run stays owed only while the day still says absent (teamModel.setMark keeps the same rule).
        .filter(x => { const m = days.get(x.sid)?.marks[x.rid]; return x.done || !m || m === "absent"; });
    return out;
}
const joinTries = (b, l, r, n) => {
    if (!l || !r) return pick(b, l, r, n);
    const a = b?.tries || [], x = l.tries || [], y = r.tries || [];
    return { tries: Array.from({ length: Math.max(x.length, y.length) }, (_, i) => pick(a[i] ?? null, x[i] ?? null, y[i] ?? null, n)) };
};
const byId = (b, l, r, n) => records(b, l, r, n, x => x.id, (p, q, s) => fields(p, q, s, n));
const whole = (p, q, s, n) => pick(p, q, s, n);

// How each key is read, joined and written. A key not listed here is one piece: the newer copy wins.
const KINDS = {
    [KEYS.roster]: { read: RO.parseRoster, empty: () => [], write: RO.serializeRoster, join: byId },
    [KEYS.team]: { read: TM.parseTeam, empty: TM.emptyTeam, write: TM.serializeTeam, join: joinTeam },
    [KEYS.baseline]: { read: t => (app(t, "playbook-baseline") ? FM.parse(t) : null), empty: () => [], write: FM.serialize, join: (b, l, r, n) => records(b, l, r, n, x => lc(x.name) + "|" + x.date, (p, q, s) => fields(p, q, s, n, { agility: joinTries })) },
    [KEYS.goals]: { read: t => (app(t, "playbook-goals") ? FM.parseGoals(t) : null), empty: () => ({ mile: null, beep: null }), write: FM.serializeGoals, join: map },
    [KEYS.games]: { read: t => (app(t, "playbook-games") ? GL.parseLog(t) : null), empty: GL.emptyLog, write: GL.serializeLog, join: (b, l, r, n) => ({ games: records(b.games, l.games, r.games, n, g => g.date, (p, q, s) => fields(p, q, s, n, { mins: map })) }) },
    [KEYS.skills]: { read: t => (app(t, "playbook-skills") ? SK.parseSkills(t) : null), empty: SK.emptySkills, write: SK.serializeSkills, join: (b, l, r, n) => ({ skills: byId(b.skills, l.skills, r.skills, n), entries: records(b.entries, l.entries, r.entries, n, e => `${e.s}|${e.r}|${e.d}`, whole) }) },
    [KEYS.effort]: { read: t => (app(t, "playbook-effort") ? CM.parseEffort(t) : null), empty: () => [], write: CM.serializeEffort, join: (b, l, r, n) => records(b, l, r, n, e => e.d, whole) },
    [KEYS.practices]: { read: t => (app(t, "playbook-practices") ? PM.parsePracticeList(t) : null), empty: () => [], write: PM.serializePracticeList, join: (b, l, r, n) => records(b, l, r, n, x => x.id, whole) },
    [KEYS.drills]: { read: DR.parseDrills, empty: () => [], write: DR.serializeDrills, join: (b, l, r, n) => records(b, l, r, n, x => x.id, whole) },
    [KEYS.library]: { read: L.parseLibrary, empty: L.emptyLibrary, write: L.serializeLibrary, join: (b, l, r, n) => ({ boards: records(b.boards, l.boards, r.boards, n, x => x.id, whole) }) }
};
function app(t, name) { try { return JSON.parse(t)?.app === name; } catch { return false; } }
const readKey = (k, t) => { const K = KINDS[k]; if (!K) return null; if (t == null) return K.empty(); try { return K.read(t); } catch { return null; } };

// Both sides changed `k` since `base` (texts; base may be null). The joined text, or null when this key
// is one piece, one side cleared it, or a copy can't be read (the caller then takes the newer side).
export function mergeText(k, base, local, remote, localNewer = true) {
    const K = KINDS[k];
    if (!K || local == null || remote == null) return null;
    const l = readKey(k, local), r = readKey(k, remote);
    if (l === null || r === null) return null;
    try { return K.write(K.read(K.write(K.join(readKey(k, base) || K.empty(), l, r, localNewer)))); } catch { return null; }
}

// ---- ids ----
// Two devices that each add a player while apart both call them "r21". The one on this device gets a
// new id, everywhere it is used, so nobody's marks land on the other player.
const LISTS = [
    { k: KEYS.roster, of: o => o, prefix: "r", same: (a, b) => lc(a.name) === lc(b.name) && isSample(a) === isSample(b) },
    { k: KEYS.team, of: o => o.sessions, prefix: "s", same: (a, b) => a.date === b.date && a.kind === b.kind && (a.label === SAMPLE) === (b.label === SAMPLE) },
    { k: KEYS.team, of: o => o.jobs, prefix: "j", same: (a, b) => lc(a.name) === lc(b.name) },
    { k: KEYS.library, of: o => o.boards, prefix: "b", same: (a, b) => a.name === b.name && a.updatedAt === b.updatedAt },
    { k: KEYS.drills, of: o => o, prefix: "d", same: (a, b) => lc(a.name) === lc(b.name) },
    { k: KEYS.practices, of: o => o, prefix: "p", same: (a, b) => a.name === b.name && a.updatedAt === b.updatedAt },
    { k: KEYS.skills, of: o => o.skills, prefix: "k", same: (a, b) => lc(a.name) === lc(b.name) }
];
// -> Map(id on this device -> its id after the join), empty when nothing clashes.
export function clashingIds({ local, base, remote }) {
    const out = new Map();
    for (const { k, of, prefix, same } of LISTS) {
        const lt = local[k] ?? null, bt = base[k] ?? null, rt = remote[k] ?? null;
        if (lt === null || rt === null || lt === bt || rt === bt || lt === rt) continue;
        const l = readKey(k, lt), b = readKey(k, bt) || KINDS[k].empty(), r = readKey(k, rt);
        if (!l || !r) continue;
        const L_ = of(l), R = of(r), old = new Set(of(b).map(x => x.id)), theirs = new Set(R.map(x => x.id)), used = new Set([...L_, ...of(b), ...R].map(x => x.id));
        // Never the id of a deleted player that saved days or games still point at (rosterModel.usedIds).
        if (prefix === "r") for (const id of RO.usedIds([local, base, remote].flatMap(o => Object.values(o || {})))) used.add(id);
        const fresh = () => { let n = 1 + Math.max(0, ...[...used].map(i => Number(String(i).slice(1)) || 0)); used.add(prefix + n); return prefix + n; };
        const claimed = new Set();
        for (const x of L_) {
            if (old.has(x.id)) continue;
            const twin = R.find(y => !old.has(y.id) && !claimed.has(y.id) && same(x, y));
            if (twin) { claimed.add(twin.id); if (twin.id !== x.id) out.set(x.id, twin.id); }
            else if (theirs.has(x.id)) out.set(x.id, fresh());
        }
    }
    return out;
}
// Text typed by the coach is never an id, even when it looks like one.
const WORDS = new Set(["name", "label", "note", "opp", "place", "title", "text", "hint", "owed", "app", "phone", "parent", "penalty"]);
export function renameIds(text, ids) {
    if (!ids.size || typeof text !== "string") return text;
    if (ids.has(text)) return ids.get(text); // a key that is just an id (the open board, the open practice)
    let o;
    try { o = JSON.parse(text); } catch { return text; }
    let hit = false;
    const swap = s => { if (!ids.has(s)) return s; hit = true; return ids.get(s); };
    const walk = (v, key) => typeof v === "string" ? (WORDS.has(key) ? v : swap(v))
        : Array.isArray(v) ? v.map(x => walk(x, key))
            : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [swap(k), walk(x, k)])) : v;
    const out = walk(o, "");
    return hit ? JSON.stringify(out) : text;
}
