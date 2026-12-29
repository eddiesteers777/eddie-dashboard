// Day 1 baseline (pure). Two tests, each player's own result only: no ranking, no pass/fail,
// no standards. Results are kept on the device and, signed in, synced to the account (KEYS.baseline
// is in SYNC_KEYS since 2026-12-20, so a sign-out no longer loses them).
//
// Beep test = the widely published 20 m multistage shuttle protocol (Leger): start 8.5 km/h, +0.5
// km/h each level, a level lasts about a minute. The page makes its own beeps; no recording is used.
// Shuttles per level follow the common published table (7, 8, 8, 9, 9, 10, 10, 11, 11, 11, 12 ...):
// level 1 is 7 shuttles, every later level runs until it has passed 60 seconds.

export const LINE_M = 20;
export const START_KMH = 8.5;
export const STEP_KMH = 0.5;
export const MAX_LEVEL = 21;

export const levelSpeed = level => START_KMH + STEP_KMH * (level - 1);
export const shuttleSeconds = level => LINE_M / (levelSpeed(level) / 3.6);

export function shuttlesInLevel(level) {
    if (level <= 1) return 7;
    return Math.floor(60 / shuttleSeconds(level) + 1e-9) + 1;
}

// Every beep after the start signal: { level, shuttle, at (seconds from start), last (ends its level) }.
export function schedule(maxLevel = MAX_LEVEL) {
    const out = [];
    let at = 0;
    for (let level = 1; level <= maxLevel; level++) {
        const n = shuttlesInLevel(level), t = shuttleSeconds(level);
        for (let s = 1; s <= n; s++) { at += t; out.push({ level, shuttle: s, at, last: s === n }); }
    }
    return out;
}

// Where the group is `seconds` after the start: the shuttle being run now.
export function positionAt(seconds, sched = schedule()) {
    if (seconds < 0) return { level: 1, shuttle: 1, done: false };
    const i = sched.findIndex(b => b.at > seconds);
    if (i < 0) { const l = sched[sched.length - 1]; return { level: l.level, shuttle: l.shuttle, done: true }; }
    return { level: sched[i].level, shuttle: sched[i].shuttle, done: false };
}

// "Level.Shuttle", e.g. 7.4. Reached = the last shuttle the player completed.
export const scoreText = (level, shuttle) => `${level}.${shuttle}`;
// The last completed shuttle when stopped while running position `pos` (they did not finish it).
export function completed(pos) {
    if (pos.shuttle > 1) return { level: pos.level, shuttle: pos.shuttle - 1 };
    if (pos.level > 1) return { level: pos.level - 1, shuttle: shuttlesInLevel(pos.level - 1) };
    return { level: 0, shuttle: 0 };
}

// ---- 1 mile: time as m:ss, and whether they ran it without stopping ----
// The number pad on a phone has no colon, so "830", "8.30" and "8 30" mean 8:30 too (2026-12-28).
export function parseClock(text) {
    const m = /^\s*(\d{1,2})[:.,\s]?([0-5]\d)\s*$/.exec(String(text || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export const clockText = sec => Number.isFinite(sec) && sec >= 0 ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}` : "";

// ---- stored results: one entry per player and day ----
const cleanName = s => String(s || "").replace(/\s+/g, " ").trim().slice(0, 40);
export function setResult(list, { name, date, test, value }) {
    const n = cleanName(name);
    if (!n || !/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !["mile", "beep", "agility"].includes(test)) return list;
    const key = x => x.name.toLowerCase() === n.toLowerCase() && x.date === date;
    const row = list.find(key) || { name: n, date };
    const next = { ...row };
    if (test === "mile") {
        const sec = Number(value?.seconds);
        next.mile = { seconds: Number.isFinite(sec) && sec > 0 && sec <= 3600 ? Math.round(sec) : null, nonstop: !!value?.nonstop };
        if (value?.dnf) next.mile = { seconds: null, nonstop: false, dnf: true };
    } else if (test === "agility") {
        const tries = (Array.isArray(value?.tries) ? value.tries : []).slice(0, AGILITY_MAX_TRIES).map(cleanTry);
        while (tries.length && tries[tries.length - 1] === null) tries.pop();
        if (!tries.length) { delete next.agility; return [...list.filter(x => !key(x)), ...(next.mile || next.beep ? [next] : [])].slice(-400); }
        next.agility = { tries };
    } else {
        const level = Math.round(Number(value?.level)), shuttle = Math.round(Number(value?.shuttle));
        next.beep = { level: level >= 0 && level <= MAX_LEVEL ? level : 0, shuttle: shuttle >= 0 && shuttle <= 30 ? shuttle : 0 };
    }
    return [...list.filter(x => !key(x)), next].slice(-400);
}
export const removeResult = (list, name, date) => list.filter(x => !(x.name.toLowerCase() === String(name).toLowerCase() && x.date === date));
export const serialize = list => JSON.stringify({ app: "playbook-baseline", v: 1, results: list });
// Two sets of results (first sync of a device): every player and day from both; on the same player
// and day, `mine` wins each test it has and the other side fills the test it lacks.
export function mergeResults(mine, theirs) {
    const out = [...mine];
    for (const t of theirs) {
        const i = out.findIndex(x => x.name.toLowerCase() === t.name.toLowerCase() && x.date === t.date);
        if (i < 0) { out.push(t); continue; }
        const m = out[i];
        out[i] = { ...m, ...(m.mile ? {} : t.mile ? { mile: t.mile } : {}), ...(m.beep ? {} : t.beep ? { beep: t.beep } : {}), ...(m.agility ? {} : t.agility ? { agility: t.agility } : {}) };
    }
    return out.slice(-400);
}
// ---- names (2026-12-28) ----
// Results are saved under the name the roster gives each player (rosterModel.testNames). Before that
// they were saved under the first word only.
const firstWord = s => cleanName(s).split(" ")[0].toLowerCase();
// What a typed or older name means on this roster: the player with that name, or the only player whose
// first name it is. Anyone else (a visitor, or a first name two players share) stays as typed.
export function rosterName(name, names) {
    const n = cleanName(name), low = n.toLowerCase();
    const same = names.find(x => x.toLowerCase() === low);
    if (same) return same;
    const first = low.includes(" ") ? [] : names.filter(x => firstWord(x) === low);
    return first.length === 1 ? first[0] : n;
}
// Renames results all at once: `to` maps a lowercase name to its new name. Two entries that end up as
// the same player and day are combined, never dropped.
export function renameResults(list, to) {
    if (!to.size) return list;
    const out = [];
    let changed = false;
    for (const r of list) {
        const n = to.get(r.name.toLowerCase());
        const row = n && n !== r.name ? (changed = true, { ...r, name: n }) : r;
        const i = out.findIndex(x => x.date === row.date && x.name.toLowerCase() === row.name.toLowerCase());
        if (i < 0) out.push(row); else { changed = true; out[i] = mergeResults([out[i]], [row])[0]; }
    }
    return changed ? out : list;
}
// Results saved under a first name, handed to the one roster player it can be.
export function adoptNames(list, names) {
    const to = new Map();
    for (const r of list) { const n = rosterName(r.name, names); if (n.toLowerCase() !== r.name.toLowerCase()) to.set(r.name.toLowerCase(), n); }
    return renameResults(list, to);
}
// After the roster changes: a player whose saved name changed (a spelling fix, a second Jackson joining)
// keeps their results. before/after: Map(roster id -> name).
export function followRoster(list, before, after) {
    const to = new Map();
    for (const [id, was] of before) { const now = after.get(id); if (now && now !== was) to.set(was.toLowerCase(), now); }
    return renameResults(list, to);
}
export function parse(text) {
    try {
        const o = JSON.parse(text);
        if (!o || o.app !== "playbook-baseline" || !Array.isArray(o.results)) return [];
        return o.results.filter(r => r && cleanName(r.name) && /^\d{4}-\d{2}-\d{2}$/.test(r.date || "")).slice(-400);
    } catch { return []; }
}

// ---- a beep test being run right now (2026-12-28), kept so a reload loses nothing ----
// { startedAt (ms, when level 1 started), date, out: [names] }. Scores are saved as results straight away.
export const newBeep = (startedAt, date) => ({ startedAt, date, out: [] });
export const beepLength = (sched = schedule()) => sched[sched.length - 1].at;
export const isOut = (b, name) => !!b && b.out.some(x => sameName(x, name));
export const beepOut = (b, name) => { const n = cleanName(name); return n && !isOut(b, n) ? { ...b, out: [...b.out, n] } : b; };
export const beepBackIn = (b, name) => ({ ...b, out: b.out.filter(x => !sameName(x, name)) });
export const serializeBeep = b => JSON.stringify({ app: "playbook-beep", v: 1, ...b });
// null when there is none, or when its time has run out.
export function parseBeep(text, now) {
    try {
        const o = JSON.parse(text);
        if (!o || o.app !== "playbook-beep" || !Number.isFinite(o.startedAt) || !/^\d{4}-\d{2}-\d{2}$/.test(o.date || "")) return null;
        const s = (now - o.startedAt) / 1000;
        if (s < -10 || s > beepLength()) return null;
        return { startedAt: o.startedAt, date: o.date, out: (Array.isArray(o.out) ? o.out : []).map(cleanName).filter(Boolean).slice(0, 80) };
    } catch { return null; }
}

// ---- 1 mile run mode: one shared stopwatch, tap a name when they finish, tap "walked" to mark/unmark ----
// State: { startedAt (ms), date, finished: { name: seconds }, walked: [names] }. Kept so a reload
// mid-run loses nothing.
export const newMile = (now, date) => ({ startedAt: now, date, finished: {}, walked: [], names: [], dnf: [] });
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const findKey = (obj, name) => Object.keys(obj).find(k => sameName(k, name));
export const elapsedSec = (m, now) => Math.max(0, Math.round((now - m.startedAt) / 1000));
export function finishMile(m, name, now) {
    const n = cleanName(name);
    if (!m || !n || findKey(m.finished, n)) return m;
    return { ...m, dnf: (m.dnf || []).filter(d => !sameName(d, n)), finished: { ...m.finished, [n]: elapsedSec(m, now) } };
}
export function undoFinish(m, name) {
    const k = findKey(m.finished, name);
    if (!k) return m;
    const { [k]: _gone, ...rest } = m.finished;
    return { ...m, finished: rest };
}
export function toggleWalked(m, name) {
    const n = cleanName(name);
    if (!n) return m;
    const has = m.walked.some(w => sameName(w, n));
    return { ...m, walked: has ? m.walked.filter(w => !sameName(w, n)) : [...m.walked, n] };
}
// "Didn't finish": toggles on and off; it replaces a finish time, and a finish replaces it.
export const hasDnf = (m, name) => (m.dnf || []).some(d => sameName(d, name));
export function toggleDnf(m, name) {
    const n = cleanName(name);
    if (!n) return m;
    if (hasDnf(m, n)) return { ...m, dnf: m.dnf.filter(d => !sameName(d, n)) };
    return { ...undoFinish(m, n), dnf: [...(m.dnf || []), n] };
}
export const hasWalked = (m, name) => m.walked.some(w => sameName(w, name));
export const serializeMile = m => JSON.stringify({ app: "playbook-mile", v: 1, ...m });
export function parseMile(text) {
    try {
        const o = JSON.parse(text);
        if (!o || o.app !== "playbook-mile" || !Number.isFinite(o.startedAt) || !/^\d{4}-\d{2}-\d{2}$/.test(o.date || "")) return null;
        const finished = {};
        for (const [k, v] of Object.entries(o.finished || {})) if (cleanName(k) && Number.isFinite(v) && v > 0 && v <= 3600) finished[cleanName(k)] = Math.round(v);
        return { startedAt: o.startedAt, date: o.date, finished, walked: (Array.isArray(o.walked) ? o.walked : []).map(cleanName).filter(Boolean).slice(0, 80), names: (Array.isArray(o.names) ? o.names : []).map(cleanName).filter(Boolean).slice(0, 80), dnf: (Array.isArray(o.dnf) ? o.dnf : []).map(cleanName).filter(Boolean).slice(0, 80) };
    } catch { return null; }
}
export function addName(m, name) {
    const n = cleanName(name);
    return n && !m.names.some(x => sameName(x, n)) ? { ...m, names: [...m.names, n] } : m;
}
// Remove one test from a player's day without touching the other test.
export function clearTest(list, name, date, test) {
    return list.map(x => (x.name.toLowerCase() === String(name).toLowerCase() && x.date === date ? (({ [test]: _gone, ...rest }) => rest)(x) : x))
        .filter(x => x.mile || x.beep || x.agility);
}

// ---- results across days (no ranking, no standards): each player's own tests, newest first ----
export const mileText = m => !m ? "" : m.dnf ? "didn't finish" : `${m.seconds ? clockText(m.seconds) : "no time"}${m.nonstop ? "" : ", walked"}`;
export const beepText = b => !b ? "" : b.level ? scoreText(b.level, b.shuttle) : "out in level 1";
export const agilityText = a => { const b = agilityBest(a); return b === null ? "" : `${secText(b)}${a.tries.filter(t => t !== null).length > 1 ? ` (${a.tries.map(t => (t === null ? "–" : secText(t))).join(", ")})` : ""}`; };

export function byPlayer(list) {
    const map = new Map();
    for (const r of list) {
        const k = r.name.toLowerCase();
        if (!map.has(k)) map.set(k, { name: r.name, days: [] });
        map.get(k).days.push({ date: r.date, mile: r.mile || null, beep: r.beep || null, agility: r.agility || null });
    }
    return [...map.values()].map(p => {
        p.days.sort((a, b) => b.date.localeCompare(a.date));
        return { ...p, change: changeSince(p.days) };
    }).sort((a, b) => a.name.localeCompare(b.name));
}

// Plain wording about the player's own earlier test, or "" when there is nothing to compare.
export function changeSince(daysNewestFirst) {
    const days = daysNewestFirst, out = {};
    const miles = days.filter(d => d.mile && d.mile.seconds && !d.mile.dnf);
    if (miles.length >= 2) {
        const diff = miles[miles.length - 1].mile.seconds - miles[0].mile.seconds;
        out.mile = diff === 0 ? "Mile: same as the first test" : `Mile: ${clockText(Math.abs(diff))} ${diff > 0 ? "faster" : "slower"} than the first test`;
    }
    const beeps = days.filter(d => d.beep && d.beep.level);
    if (beeps.length >= 2) {
        const first = beeps[beeps.length - 1].beep, last = beeps[0].beep;
        const a = first.level * 100 + first.shuttle, b = last.level * 100 + last.shuttle;
        out.beep = a === b ? "Beep: same as the first test" : `Beep: ${scoreText(last.level, last.shuttle)} now, ${scoreText(first.level, first.shuttle)} the first time`;
    }
    const ags = days.filter(d => agilityBest(d.agility) !== null);
    if (ags.length >= 2) {
        const diff = Math.round((agilityBest(ags[ags.length - 1].agility) - agilityBest(ags[0].agility)) * 100) / 100;
        out.agility = diff === 0 ? "5-10-5: same as the first test" : `5-10-5: ${secText(Math.abs(diff))} s ${diff > 0 ? "faster" : "slower"} than the first test`;
    }
    return out;
}

export function summaryText(list) {
    const lines = ["Fitness check results (each player's own tests)"];
    for (const p of byPlayer(list)) {
        lines.push("", p.name);
        for (const d of p.days) lines.push(`  ${d.date}: ${[d.mile ? "mile " + mileText(d.mile) : "", d.beep ? "beep " + beepText(d.beep) : "", d.agility ? "5-10-5 " + agilityText(d.agility) : ""].filter(Boolean).join(", ")}`);
        for (const c of Object.values(p.change)) lines.push(`  ${c}`);
    }
    return lines.join("\n");
}

// ---- coach's goals (2026-12-20): optional, the coach's own numbers for the team ----
// { mile: seconds | null, beep: { level, shuttle } | null }. A mile goal counts only if run without
// stopping. The page shows goals met and a count, never a list of who missed.
export function parseGoals(text) {
    try {
        const o = JSON.parse(text || "null");
        if (!o || o.app !== "playbook-goals") return { mile: null, beep: null };
        const sec = Math.round(Number(o.mile));
        const lv = Math.round(Number(o.beep?.level)), sh = Math.round(Number(o.beep?.shuttle));
        return { mile: sec > 0 && sec <= 3600 ? sec : null, beep: lv >= 1 && lv <= MAX_LEVEL && sh >= 0 && sh <= 30 ? { level: lv, shuttle: sh } : null };
    } catch { return { mile: null, beep: null }; }
}
export const serializeGoals = g => JSON.stringify({ app: "playbook-goals", v: 1, mile: g.mile || null, beep: g.beep || null });
// "8:00" -> 480; "6.4" -> { level: 6, shuttle: 4 }; "" -> null.
export function parseBeepScore(text) {
    const m = /^\s*(\d{1,2})(?:[.:\s](\d{1,2}))?\s*$/.exec(String(text || ""));
    if (!m) return null;
    const level = Number(m[1]), shuttle = Number(m[2] || 0);
    return level >= 1 && level <= MAX_LEVEL && shuttle <= 30 ? { level, shuttle } : null;
}
const beepValue = b => (b && b.level ? b.level * 100 + (b.shuttle || 0) : 0);
export function goalMet(day, goals) {
    const out = { mile: null, beep: null };
    if (goals.mile && day.mile) out.mile = !day.mile.dnf && !!day.mile.nonstop && !!day.mile.seconds && day.mile.seconds <= goals.mile;
    if (goals.beep && day.beep) out.beep = beepValue(day.beep) >= beepValue(goals.beep);
    return out;
}
// How many players met each goal on any test so far, out of how many tested.
export function goalCounts(list, goals) {
    const out = { mile: { met: 0, tested: 0 }, beep: { met: 0, tested: 0 } };
    for (const p of byPlayer(list)) for (const k of ["mile", "beep"]) {
        if (!goals[k]) continue;
        const days = p.days.filter(d => d[k]);
        if (!days.length) continue;
        out[k].tested++;
        if (days.some(d => goalMet(d, goals)[k])) out[k].met++;
    }
    return out;
}

// ---- 5-10-5 shuttle (pro-agility), 2026-12-21: the coach picked it; no standards here ----
// Three cones 5 yards apart: start at the middle, 5 yards one way, 10 back, 5 to the middle.
// Each player gets AGILITY_TRIES tries on a test day and the best (lowest) time counts. One
// runner at a time, in roster order, try 1 for everyone, then try 2. Times in seconds, 2 decimals.
export const AGILITY_TRIES = 2, AGILITY_MAX_TRIES = 3;
export function cleanTry(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Math.round(Number(v) * 100) / 100;
    return n >= 2 && n <= 30 ? n : null;
}
export const secText = s => (Number.isFinite(s) ? s.toFixed(2) : "");
export function agilityBest(a) {
    const t = (a?.tries || []).filter(x => typeof x === "number");
    return t.length ? Math.min(...t) : null;
}
// "5.62" or "5,62" -> 5.62; anything else -> null.
export function parseSeconds(text) {
    const m = /^\s*(\d{1,2})(?:[.,](\d{1,2}))?\s*$/.exec(String(text || ""));
    return m ? cleanTry(Number(m[1]) + Number((m[2] || "0").padEnd(2, "0")) / 100) : null;
}
// The tries saved so far for one player and day: [t1, t2] (null = not run yet).
export function triesOf(list, name, date) {
    const r = list.find(x => x.name.toLowerCase() === String(name).toLowerCase() && x.date === date);
    const t = r?.agility?.tries || [];
    return Array.from({ length: AGILITY_TRIES }, (_, i) => (typeof t[i] === "number" ? t[i] : null));
}
// Record one try (1-based) for a player, keeping the others.
export function setTry(list, name, date, n, seconds) {
    const t = triesOf(list, name, date);
    t[n - 1] = seconds === null ? null : cleanTry(seconds);
    return setResult(list, { name, date, test: "agility", value: { tries: t } });
}
// Who runs next: try 1 for everyone in order, then try 2. skipped: names passed over this session.
// Skipped once, they come back after the others; skipped again, they are left out (2026-12-28: a
// player who wasn't there kept coming back). -> { name, n }, or null when nobody is left to run.
export const leftOut = skipped => {
    const seen = new Set(), out = [];
    for (const x of skipped) { const k = x.toLowerCase(); if (seen.has(k)) { if (!out.some(o => o.toLowerCase() === k)) out.push(x); } else seen.add(k); }
    return out;
};
export function nextRunner(names, list, date, skipped = []) {
    const sk = new Set(skipped.map(x => x.toLowerCase())), gone = new Set(leftOut(skipped).map(x => x.toLowerCase()));
    for (let n = 1; n <= AGILITY_TRIES; n++) {
        const open = names.filter(x => !gone.has(x.toLowerCase()) && triesOf(list, x, date)[n - 1] === null);
        const first = open.find(x => !sk.has(x.toLowerCase())) || open[0];
        if (first) return { name: first, n };
    }
    return null;
}
