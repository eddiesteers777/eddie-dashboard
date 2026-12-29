// Southbound Playbook: player profiles and the coach's dashboard (2026-12-20). Pure; tests/playbookProfiles.test.mjs.
// Borrowed from Anchor Board's student profiles (js/profileCore.js there): one profile per player, built
// from what the tools already record, with personal bests and a next mark. Nothing here is stored: every
// number is worked out from the roster, attendance (teamModel), saved games (gameLogModel), fitness
// results (fitnessModel) and skill tests (skillModel), so the coach never types a number twice.
// Coach only: none of this goes into a share or parent link.
import { pendingRuns } from "./teamModel.js";
import * as F from "./fitnessModel.js";
import * as K from "./skillModel.js";
import { record as gameRecord, result, playedIn } from "./gameLogModel.js";
import { nextGame, opponent, addDays } from "./seasonModel.js";

export const STATUS = Object.freeze(["", "limited", "out"]);
export const STATUS_LABELS = Object.freeze({ "": "Available", limited: "Limited", out: "Out" });
const ATTEND_KINDS = new Set(["practice", "conditioning"]);
const RECENT = 8;

const lc = s => String(s || "").trim().toLowerCase();
// The same middle with two decimals kept, for 5-10-5 seconds.
const median2 = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) * 50) / 100; };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const lowMid = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[(s.length - 1) >> 1]; };
const beepVal = b => (b && b.level ? b.level * 100 + (b.shuttle || 0) : 0);
const beepOf = v => ({ level: Math.floor(v / 100), shuttle: v % 100 });
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = d => { const [, m, dd] = String(d).split("-").map(Number); return m ? `${MON[m - 1]} ${dd}` : ""; };

// ---- attendance ----
// A practice counts once attendance was taken for it (any mark), it was not cancelled and it is not in the future.
export function heldPractices(team, today) {
    return team.sessions.filter(s => ATTEND_KINDS.has(s.kind) && !s.cancelled && s.date <= today && Object.keys(s.marks || {}).length)
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
export function attendanceOf(team, r, today) {
    const held = heldPractices(team, today);
    const out = { held: held.length, here: 0, late: 0, absent: 0, excused: 0, recent: [], lastMissed: 0 };
    for (const s of held) {
        const m = (s.marks || {})[r] || "";
        if (m === "here") out.here++; else if (m === "late") out.late++; else if (m === "absent") out.absent++; else if (m === "excused") out.excused++;
    }
    out.recent = held.slice(-12).map(s => ({ date: s.date, mark: (s.marks || {})[r] || "" }));
    out.lastMissed = held.slice(-RECENT).filter(s => (s.marks || {})[r] === "absent").length;
    out.lastHeld = Math.min(RECENT, held.length);
    return out;
}
export const runsOwed = (team, r) => pendingRuns(team).filter(x => x.rid === r).length;

// ---- games ----
export function gamesOf(log, r) {
    return log.games.map(g => ({
        date: g.date, opp: g.opp, res: result(g), us: g.us, them: g.them,
        mins: g.mins[r] || 0, g: g.goals.filter(x => x.by === r).length, a: g.goals.filter(x => x.ast === r).length
    })).filter(x => x.mins || x.g || x.a).reverse();
}
export function gameTotals(log, r) {
    const rows = gamesOf(log, r);
    const timed = rows.filter(x => x.mins > 0);
    const mins = timed.reduce((n, x) => n + x.mins, 0);
    return { games: rows.length, timed: timed.length, mins, perGame: timed.length ? Math.round(mins / timed.length) : null, g: rows.reduce((n, x) => n + x.g, 0), a: rows.reduce((n, x) => n + x.a, 0) };
}

// ---- fitness (results are kept by the player's roster name, like the Fitness page) ----
// data.names (rosterModel.testNames) tells two players with exactly the same name apart.
export const fitName = (data, p) => (data.names && data.names.get(p.id)) || p.name;
export function fitnessOf(results, name, goals) {
    const days = results.filter(x => lc(x.name) === lc(name)).sort((a, b) => a.date.localeCompare(b.date));
    const miles = days.filter(d => d.mile && d.mile.seconds && !d.mile.dnf);
    const nonstop = miles.filter(d => d.mile.nonstop);
    const pool = nonstop.length ? nonstop : miles;
    const bestMile = pool.reduce((b, d) => (!b || d.mile.seconds < b.mile.seconds ? d : b), null);
    const beeps = days.filter(d => d.beep && d.beep.level);
    const bestBeep = beeps.reduce((b, d) => (!b || beepVal(d.beep) > beepVal(b.beep) ? d : b), null);
    const ags = days.filter(d => F.agilityBest(d.agility) !== null);
    const bestAg = ags.reduce((b, d) => (!b || F.agilityBest(d.agility) < F.agilityBest(b.agility) ? d : b), null);
    const met = { mile: days.some(d => F.goalMet(d, goals).mile === true), beep: days.some(d => F.goalMet(d, goals).beep === true) };
    return {
        mile: miles.length ? { first: miles[0].mile.seconds, firstDate: miles[0].date, best: bestMile.mile.seconds, bestDate: bestMile.date, nonstop: !!bestMile.mile.nonstop, tests: miles.length, lastDate: miles[miles.length - 1].date } : null,
        beep: beeps.length ? { first: beepVal(beeps[0].beep), firstDate: beeps[0].date, best: beepVal(bestBeep.beep), bestDate: bestBeep.date, tests: beeps.length, lastDate: beeps[beeps.length - 1].date } : null,
        agility: ags.length ? { first: F.agilityBest(ags[0].agility), firstDate: ags[0].date, best: F.agilityBest(bestAg.agility), bestDate: bestAg.date, tests: ags.length, lastDate: ags[ags.length - 1].date } : null,
        met, goals
    };
}
export const beepText = v => (v ? F.scoreText(Math.floor(v / 100), v % 100) : "");
export const mileText = s => (s ? F.clockText(s) : "");
// Plain words for the change since the first test, or "".
export function mileChange(m) {
    if (!m || m.tests < 2) return "";
    const d = m.first - m.best;
    return d > 0 ? `${d >= 60 ? F.clockText(d) : d + " sec"} faster` : d < 0 ? "No faster yet" : "Same as Day 1";
}
export const agilityText = v => (v ? F.secText(v) : "");
export function agilityChange(a) {
    if (!a || a.tests < 2) return "";
    const d = Math.round((a.first - a.best) * 100) / 100;
    return d > 0 ? `${F.secText(d)} sec faster` : "Same as Day 1";
}
export function beepChange(b) {
    if (!b || b.tests < 2) return "";
    const a = beepOf(b.first), z = beepOf(b.best);
    if (b.best === b.first) return "Same as Day 1";
    const lv = z.level - a.level;
    return lv >= 1 ? `Up ${lv} level${lv === 1 ? "" : "s"}` : `Up ${z.shuttle - a.shuttle} shuttle${z.shuttle - a.shuttle === 1 ? "" : "s"}`;
}

// ---- skills ----
export function skillsOf(skills, r) {
    return skills.skills.map(s => {
        const b = K.bestOf(skills, s.id, r);
        return { id: s.id, name: s.name, best: b ? b.v : null, date: b ? b.d : "", prev: b ? b.prev : null, next: b ? K.nextMark(b.v) : null };
    });
}

// ---- one player ----
export function profile(data, r) {
    const p = data.roster.find(x => x.id === r);
    if (!p) return null;
    return {
        player: p, fitName: fitName(data, p), status: p.status || "", back: p.back || "",
        att: attendanceOf(data.team, r, data.today), owed: runsOwed(data.team, r),
        totals: gameTotals(data.log, r), games: gamesOf(data.log, r),
        fit: fitnessOf(data.results, fitName(data, p), data.goals), skills: skillsOf(data.skills, r)
    };
}
// The closest next mark across the player's skills, Anchor Board's "next lock": { name, next, left } or null.
export function nextGoal(prof) {
    let best = null;
    for (const s of prof.skills) {
        if (s.best === null || !s.next) continue;
        const left = s.next - s.best, frac = left / s.next;
        if (!best || frac < best.frac) best = { name: s.name, next: s.next, left, frac };
    }
    return best;
}

// ---- the whole team ----
export function rows(data) {
    const retest = teamTests(data);
    return data.roster.map(p => {
        const t = gameTotals(data.log, p.id), f = fitnessOf(data.results, fitName(data, p), data.goals), a = attendanceOf(data.team, p.id, data.today);
        const first = data.skills.skills[0];
        const b = first ? K.bestOf(data.skills, first.id, p.id) : null;
        return {
            id: p.id, name: p.name, num: p.num, status: p.status || "", back: p.back || "",
            min: t.perGame, g: t.g, a: t.a, miss: a.absent,
            mile: f.mile ? f.mile.best : null, mileOld: !!(f.mile && retest.mile && f.mile.lastDate < retest.mile),
            beep: f.beep ? f.beep.best : null, skill: b ? b.v : null,
            ag: f.agility ? f.agility.best : null, agOld: !!(f.agility && retest.agility && f.agility.lastDate < retest.agility)
        };
    });
}

// Team test days: dates where at least half of the players with any result were tested. The newest one
// after the first is the retest; a player with nothing on or after it has not been retested.
export function teamTests(data) {
    const out = { mile: null, beep: null, agility: null, firstMile: null, firstBeep: null, firstAgility: null };
    const names = new Set(data.roster.map(p => lc(fitName(data, p))));
    for (const k of ["mile", "beep", "agility"]) {
        const tested = data.results.filter(x => names.has(lc(x.name)) && x[k] && (k === "beep" ? x.beep.level || x.beep.shuttle !== undefined : k === "agility" ? F.agilityBest(x.agility) !== null : true));
        const people = new Set(tested.map(x => lc(x.name))).size;
        if (!people) continue;
        const per = new Map();
        for (const x of tested) per.set(x.date, (per.get(x.date) || new Set()).add(lc(x.name)));
        const days = [...per.entries()].filter(([, s]) => s.size * 2 >= people).map(([d]) => d).sort();
        if (days.length) out[FIRST[k]] = days[0];
        if (days.length >= 2) out[k] = days[days.length - 1];
    }
    return out;
}

const FIRST = Object.freeze({ mile: "firstMile", beep: "firstBeep", agility: "firstAgility" });
const TEST_WORD = Object.freeze({ mile: "mile", beep: "beep test", agility: "5-10-5" });
const listNames = names => (names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`);

// Up to three things worth the coach's eye, most pressing first. Each: { kind, text, sub, rid? , href }.
export function worthALook(data) {
    const out = [];
    for (const p of data.roster) {
        const a = attendanceOf(data.team, p.id, data.today);
        if (a.lastMissed >= 2) out.push({ kind: "attend", n: a.lastMissed, rid: p.id, text: `${p.name} missed ${a.lastMissed} of the last ${a.lastHeld} practices`, sub: runsOwed(data.team, p.id) ? `${runsOwed(data.team, p.id)} make-up run${runsOwed(data.team, p.id) === 1 ? "" : "s"} still owed` : "No make-up runs owed" });
    }
    out.sort((a, b) => b.n - a.n);
    const items = out.slice(0, 2);
    const unnamed = data.log.games.reduce((n, g) => n + g.goals.filter(x => !x.by).length, 0);
    if (unnamed) items.push({ kind: "goals", text: `${unnamed} goal${unnamed === 1 ? " has" : "s have"} no scorer yet`, sub: "Pick the scorer on Players, under Games" });
    const per = data.roster.map(p => ({ p, t: gameTotals(data.log, p.id) })).filter(x => x.t.perGame !== null);
    const timedGames = data.log.games.filter(g => Object.keys(g.mins).length).length;
    if (timedGames >= 2 && per.length >= 3) {
        const avg = Math.round(per.reduce((n, x) => n + x.t.perGame, 0) / per.length);
        const low = per.sort((a, b) => a.t.perGame - b.t.perGame || a.p.name.localeCompare(b.p.name))[0];
        if (avg - low.t.perGame >= 10) items.push({ kind: "minutes", rid: low.p.id, text: `${low.p.name} plays ${low.t.perGame} minutes a game`, sub: `Fewest on the team. Team average is ${avg}.` });
    }
    const tests = teamTests(data);
    for (const k of ["mile", "beep", "agility"]) {
        if (!tests[k]) continue;
        const missing = data.roster.filter(p => p.status !== "out" && !data.results.some(x => lc(x.name) === lc(fitName(data, p)) && x[k] && x.date >= tests[k])).map(p => p.name);
        if (missing.length) items.push({ kind: "test", text: `${listNames(missing)} ${missing.length === 1 ? "has" : "have"} no ${TEST_WORD[k]} retest`, sub: `Team retest was ${shortDate(tests[k])}` });
    }
    return items.slice(0, 3);
}

// Leaders for one board: [{ rid, name, val, text }], top five, ties by name. Empty when nobody has a number.
export function leaders(data, board, n = 5) {
    const list = [];
    for (const p of data.roster) {
        let val = null, text = "";
        if (board === "goals" || board === "assists" || board === "minutes") {
            const t = gameTotals(data.log, p.id);
            val = board === "goals" ? t.g : board === "assists" ? t.a : t.perGame;
            if (!val) val = null; else text = String(val);
        } else if (board === "mile" || board === "beep") {
            const f = fitnessOf(data.results, fitName(data, p), data.goals)[board];
            if (f) { val = board === "mile" ? -f.best : f.best; text = board === "mile" ? mileText(f.best) : beepText(f.best); }
        } else {
            const b = K.bestOf(data.skills, board, p.id);
            if (b) { val = b.v; text = String(b.v); }
        }
        if (val !== null) list.push({ rid: p.id, name: p.name, val, text });
    }
    return list.sort((a, b) => b.val - a.val || a.name.localeCompare(b.name)).slice(0, n);
}
export function boards(data) {
    const out = [{ id: "goals", label: "Goals" }, { id: "assists", label: "Assists" }, { id: "minutes", label: "Minutes" }, { id: "mile", label: "Mile" }, { id: "beep", label: "Beep" }];
    for (const s of data.skills.skills) if (data.skills.entries.some(e => e.s === s.id)) out.push({ id: s.id, label: s.name });
    return out;
}

// The team's fitness since the first team test: the middle of the players' first numbers against the
// middle of their bests, and how many met the coach's goals. null before a retest.
export function fitnessSince(data) {
    const tests = teamTests(data), out = {};
    const counts = F.goalCounts(data.results.filter(x => data.roster.some(p => lc(fitName(data, p)) === lc(x.name))), data.goals);
    for (const k of ["mile", "beep", "agility"]) {
        if (!tests[k]) { out[k] = null; continue; }
        if (k === "agility") {
            const f = data.roster.map(p => fitnessOf(data.results, fitName(data, p), data.goals).agility).filter(Boolean);
            const first = median2(f.map(x => x.first)), best = median2(f.map(x => x.best));
            out.agility = { first, best, firstText: agilityText(first), bestText: agilityText(best), goal: null, met: 0, tested: f.length, since: tests.firstAgility };
            continue;
        }
        const f = data.roster.map(p => fitnessOf(data.results, fitName(data, p), data.goals)[k]).filter(Boolean);
        // A beep score is a level and a shuttle, so its middle is a real player's score, never an average.
        const mid = k === "mile" ? median : lowMid;
        const first = mid(f.map(x => x.first)), best = mid(f.map(x => x.best));
        out[k] = { first, best, firstText: k === "mile" ? mileText(first) : beepText(first), bestText: k === "mile" ? mileText(best) : beepText(best), goal: data.goals[k], met: counts[k].met, tested: counts[k].tested, since: tests[k === "mile" ? "firstMile" : "firstBeep"] };
    }
    return out.mile || out.beep || out.agility ? out : null;
}

// New bests in the last 7 days: skill tests and fitness tests that beat the player's own earlier best.
export function recentBests(data) {
    const since = addDays(data.today, -6), out = [];
    for (const b of K.newBests(data.skills, since)) {
        const p = data.roster.find(x => x.id === b.r);
        if (p) out.push({ rid: p.id, name: p.name, what: b.name.toLowerCase(), now: String(b.v), was: String(b.prev), d: b.d });
    }
    for (const p of data.roster) {
        const days = data.results.filter(x => lc(x.name) === lc(fitName(data, p))).sort((a, b) => a.date.localeCompare(b.date));
        const miles = days.filter(d => d.mile && d.mile.seconds && !d.mile.dnf && d.mile.nonstop);
        const last = miles[miles.length - 1];
        if (last && last.date >= since && miles.length >= 2) {
            const before = Math.min(...miles.slice(0, -1).map(d => d.mile.seconds));
            if (last.mile.seconds < before) out.push({ rid: p.id, name: p.name, what: "mile", now: mileText(last.mile.seconds), was: mileText(before), d: last.date });
        }
        const beeps = days.filter(d => d.beep && d.beep.level), lb = beeps[beeps.length - 1];
        if (lb && lb.date >= since && beeps.length >= 2) {
            const before = Math.max(...beeps.slice(0, -1).map(d => beepVal(d.beep)));
            if (beepVal(lb.beep) > before) out.push({ rid: p.id, name: p.name, what: "beep", now: beepText(beepVal(lb.beep)), was: beepText(before), d: lb.date });
        }
        const ags = days.filter(d => F.agilityBest(d.agility) !== null), la = ags[ags.length - 1];
        if (la && la.date >= since && ags.length >= 2) {
            const before = Math.min(...ags.slice(0, -1).map(d => F.agilityBest(d.agility)));
            if (F.agilityBest(la.agility) < before) out.push({ rid: p.id, name: p.name, what: "5-10-5", now: agilityText(F.agilityBest(la.agility)), was: agilityText(before), d: la.date });
        }
    }
    return out.sort((a, b) => b.d.localeCompare(a.d)).slice(0, 6);
}

export function season(data) {
    const r = gameRecord(data.log), ng = nextGame(data.team, data.today, playedIn(data.log));
    return { ...r, next: ng ? { date: ng.session.date, days: ng.days, opp: opponent(ng.session), away: ng.session.site === "away", time: ng.session.time || "" } : null };
}

// ---- trend lines (2026-12-21): one point per test day, the player's own numbers only ----
// test: "mile" (seconds, lower is better), "beep" (level*100+shuttle, higher), "agility" (seconds, lower).
// -> [{ date, v }] oldest first, the day's result (best try for the 5-10-5); days with no result skipped.
export const TREND_MAX = 8;
export function trendOf(results, name, test) {
    const days = results.filter(x => lc(x.name) === lc(name)).sort((a, b) => a.date.localeCompare(b.date));
    const pick = d => test === "mile" ? (d.mile && d.mile.seconds && !d.mile.dnf ? d.mile.seconds : null)
        : test === "beep" ? (d.beep && d.beep.level ? beepVal(d.beep) : null)
            : test === "agility" ? F.agilityBest(d.agility) : null;
    return days.map(d => ({ date: d.date, v: pick(d) })).filter(p => p.v !== null).slice(-TREND_MAX);
}
export const LOWER_IS_BETTER = Object.freeze({ mile: true, beep: false, agility: true });
// Where each point sits in a w x h box with `pad` around it: better is always higher on screen.
// A flat series sits in the middle. -> [{ x, y, date, v }]
export function trendPoints(series, { w, h, pad, lowerIsBetter }) {
    if (!series.length) return [];
    const vs = series.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), n = series.length;
    return series.map((p, i) => {
        const x = n === 1 ? w / 2 : pad + i * (w - 2 * pad) / (n - 1);
        const t = hi === lo ? 0.5 : (p.v - lo) / (hi - lo); // 0 = lowest value
        const up = lowerIsBetter ? 1 - t : t; // 1 = best
        return { x: Math.round(x * 10) / 10, y: Math.round((pad + (1 - up) * (h - 2 * pad)) * 10) / 10, date: p.date, v: p.v };
    });
}
