// Playbook season schedule: pure model (no DOM). A schedule item is a team session (date + kind)
// with optional time, arrive, site, place, opp and planId, so attendance, lineups and the practice
// plan all hang off the same entry. Dates are "YYYY-MM-DD" in the coach's own time.
import { openSession, cleanSchedule, todayKey, sameSlot, gameNo, gamesOn, nextGameNo } from "./teamModel.js";

export const REQUIRED_PRACTICE_DAYS = 13; // AHSAA bylaws, Section 14 (13 days of practice before the first contest)
const MAX_SESSIONS = 400;
export const ADDABLE = Object.freeze(["game", "practice", "conditioning"]); // what the Season page can add
const isDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T12:00:00Z"));
const toDate = d => new Date(d + "T12:00:00");
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d, n) => { const x = toDate(d); x.setDate(x.getDate() + n); return key(x); };
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
// Monday of the week that holds `d`.
export function weekStart(d) { const x = toDate(d), back = (x.getDay() + 6) % 7; x.setDate(x.getDate() - back); return key(x); }
export function weekDays(team, monday) {
    return Array.from({ length: 7 }, (_, i) => {
        const date = addDays(monday, i);
        const items = team.sessions.filter(s => s.date === date && s.kind !== "other").sort((a, b) => (a.time || "99").localeCompare(b.time || "99") || (a.kind === b.kind ? gameNo(a) - gameNo(b) : a.kind === "game" ? -1 : 1));
        return { date, items };
    });
}
export const isGame = s => s.kind === "game";
// A game that is on the schedule (has an opponent or a kickoff) and not yet played.
// `played(session)` leaves out a game already finished, so on a tournament day the second game is next after the first.
const byStart = (a, b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || gameNo(a) - gameNo(b);
export function nextGame(team, today = todayKey(), played = () => false) {
    const all = team.sessions.filter(s => s.kind === "game" && s.date >= today && (s.opp || s.time || s.game?.opp)).sort(byStart);
    const g = all.find(s => !played(s)) || (all[0]?.date === today ? all.filter(s => s.date === today).pop() : all[0]);
    return g ? { session: g, days: daysBetween(today, g.date) } : null;
}
// The game a page opens on: today's (the first one not finished, else the last), or the next one.
export function gameToOpen(team, today = todayKey(), played = () => false) {
    const here = gamesOn(team, today).sort(byStart);
    return here.find(s => !played(s)) || here.pop() || nextGame(team, today, played)?.session || null;
}
// The end of a link to one game: "date=2027-02-06", with "&g=2" for the second game of a day.
export const gameQuery = s => `date=${s.date}${gameNo(s) > 1 ? `&g=${gameNo(s)}` : ""}`;
export const opponent = s => s.opp || s.game?.opp || "";
// Scheduled practices dated before a game. Only the season's first game gets the count (the rule is about the first contest).
export function practiceDaysBefore(team, game) {
    const first = team.sessions.filter(s => s.kind === "game" && (s.opp || s.time || s.game?.opp)).sort(byStart)[0];
    if (!first || first.id !== game.id) return null;
    const n = new Set(team.sessions.filter(s => s.kind === "practice" && !s.cancelled && s.date < game.date).map(s => s.date)).size;
    return { have: n, need: REQUIRED_PRACTICE_DAYS };
}

// ---- edits (all return a new team) ----
export function saveItem(team, { id, date, kind, ...rest }) {
    if (id) { // edit in place; a changed date or kind must not collide with another item
        const cur = team.sessions.find(s => s.id === id);
        if (!cur) return { team, id: null, error: "missing" };
        const nd = isDate(date) ? date : cur.date, nk = ADDABLE.includes(kind) ? kind : cur.kind;
        const others = { ...team, sessions: team.sessions.filter(s => s.id !== id) };
        // A game moved onto a day with a game becomes that day's next one; a same-day edit keeps its number.
        const same = nd === cur.date && nk === cur.kind, no = nk !== "game" ? 1 : same ? gameNo(cur) : nextGameNo(others, nd);
        if (!no || others.sessions.some(s => sameSlot(s, { date: nd, kind: nk, n: no }))) return { team, id: null, error: "taken" };
        const merged = { ...cur, date: nd, kind: nk };
        delete merged.n; if (no > 1) merged.n = no;
        delete merged.time; delete merged.arrive; delete merged.site; delete merged.place; delete merged.opp; delete merged.note; delete merged.planId;
        if (nk !== "game") delete merged.game;
        return { team: { ...team, sessions: team.sessions.map(s => (s.id === id ? { ...merged, ...cleanSchedule({ ...rest, kind: nk, planId: rest.planId ?? cur.planId }) } : s)) }, id };
    }
    if (!isDate(date) || !ADDABLE.includes(kind)) return { team, id: null, error: "bad" };
    // A second game on a day is a tournament day. One practice and one conditioning a day, as before.
    const no = kind === "game" ? nextGameNo(team, date) : 1;
    if (!no || team.sessions.some(s => sameSlot(s, { date, kind, n: no }))) return { team, id: null, error: "taken" };
    const o = openSession(team, date, kind, no);
    return { team: { ...o.team, sessions: o.team.sessions.map(s => (s.id === o.id ? { ...s, ...cleanSchedule({ ...rest, kind }) } : s)) }, id: o.id };
}
export const setPlan = (team, sid, planId) => ({ ...team, sessions: team.sessions.map(s => { if (s.id !== sid) return s; const { planId: _, ...r } = s; return planId ? { ...r, planId: String(planId).slice(0, 40) } : r; }) });
export function removeItem(team, sid) {
    return { ...team, sessions: team.sessions.filter(s => s.id !== sid), runs: team.runs.filter(r => r.sid !== sid) };
}
// Practices (or conditioning, with extra.kind) on chosen weekdays (1=Mon..7=Sun) from `from` to `to`, skipping days that already have one.
export function repeatPractices(team, from, to, weekdays, extra = {}) {
    if (!isDate(from) || !isDate(to) || to < from || daysBetween(from, to) > 120) return { team, added: 0 };
    let t = team, added = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) {
        const wd = ((toDate(d).getDay() + 6) % 7) + 1;
        if (!weekdays.includes(wd) || t.sessions.length >= MAX_SESSIONS) continue;
        const r = saveItem(t, { date: d, kind: "practice", ...extra });
        if (r.id) { t = r.team; added++; }
    }
    return { team: t, added };
}

// AHSAA middle school soccer 2027 (ahsaa.com/Sports/Spring/Soccer): first practice Jan 18, season ends Apr 17. Editable.
export const DEFAULT_WINDOW = Object.freeze({ start: "2027-01-18", end: "2027-04-17" });
export const seasonWindow = team => team.season || { ...DEFAULT_WINDOW };
export function setWindow(team, start, end) {
    if (!isDate(start) || !isDate(end) || end < start) return team;
    return { ...team, season: { start, end } };
}
export function setCancelled(team, sid, on) {
    return { ...team, sessions: team.sessions.map(s => { if (s.id !== sid || s.kind !== "practice") return s; const { cancelled: _, ...r } = s; return on ? { ...r, cancelled: true } : r; }) };
}
export const handle = (team, id) => ({ ...team, handled: [...new Set([...(team.handled || []), String(id).slice(0, 60)])].slice(-300) });

// ---- month view ----
// The first day of the month `n` months from the month that holds `d`.
export function addMonths(d, n) { const x = toDate(d.slice(0, 7) + "-01"); x.setMonth(x.getMonth() + n); return key(x); }
// Weeks (Monday first) that cover the month holding `d`. Each day: { date, items, inMonth }.
export function monthWeeks(team, d) {
    const first = d.slice(0, 7) + "-01", last = addDays(addMonths(first, 1), -1);
    const weeks = [];
    for (let mon = weekStart(first); mon <= last; mon = addDays(mon, 7)) {
        weeks.push(weekDays(team, mon).map(x => ({ ...x, inMonth: x.date.slice(0, 7) === first.slice(0, 7) })));
    }
    return weeks;
}

// Paste a schedule (2026-12-20): one game per line, as the AD's list or a spreadsheet column gives it.
// "1/22 vs Pelham 4:30", "Thu Jan 22 at Oak Mountain 5:00 PM", "2027-01-22, Helena, away, 16:30".
// vs/home = home, at/@/away = away. A time with no AM/PM from 1 to 9 is afternoon (school games).
// A date with no year takes the year that puts it closest ahead of today. Returns games and the lines it skipped.
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function parseSchedule(text, today = todayKey()) {
    const games = [], skipped = [];
    const lines = String(text || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 60);
    const pickYear = (m, d) => {
        const y0 = Number(today.slice(0, 4));
        let best = null;
        for (const y of [y0 - 1, y0, y0 + 1]) {
            const k = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            const n = daysBetween(today, k);
            if (n >= -60 && (best === null || Math.abs(n) < Math.abs(best.n))) best = { k, n };
        }
        return best ? best.k : null;
    };
    for (const raw of lines) {
        let rest = " " + raw.replace(/[\t|,;]+/g, " ") + " ";
        let date = null, m;
        if ((m = /\s(\d{4})-(\d{1,2})-(\d{1,2})\s/.exec(rest))) { date = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`; }
        else if ((m = /\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s/.exec(rest))) {
            const mo = Number(m[1]), d = Number(m[2]);
            if (m[3]) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); date = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
            else date = pickYear(mo, d);
        } else if ((m = /\s(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:\s+(\d{4}))?/i.exec(rest))) {
            const mo = MONTH_NAMES.indexOf(m[1].toLowerCase().slice(0, 3)) + 1, d = Number(m[2]);
            date = m[3] ? `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : pickYear(mo, d);
        }
        if (!date || !isDate(date) || Number.isNaN(toDate(date).getTime()) || key(toDate(date)) !== date) { skipped.push(raw); continue; }
        rest = rest.replace(m[0], " ");
        let time = "";
        const tm = /\s(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?=\s)/i.exec(rest);
        if (tm && (tm[2] || tm[3])) {
            let hh = Number(tm[1]); const mm = Number(tm[2] || 0), ap = (tm[3] || "").toLowerCase();
            if (ap.startsWith("p") && hh < 12) hh += 12;
            if (ap.startsWith("a") && hh === 12) hh = 0;
            if (!ap && hh >= 1 && hh <= 9) hh += 12;
            if (hh <= 23 && mm <= 59) { time = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`; rest = rest.replace(tm[0], " "); }
        }
        let site = "";
        if (/\s(@|at|away)\s/i.test(rest)) site = "away"; else if (/\s(vs\.?|v\.?|home)\s/i.test(rest)) site = "home"; else if (/\sneutral\s/i.test(rest)) site = "neutral";
        const opp = rest.replace(/\s(@|at|away|vs\.?|v\.?|home|neutral)\s/gi, " ").replace(/\s(mon(day)?|tue(s|sday)?|wed(s|nesday)?|thu(r|rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?)\.?(?=\s)/gi, " ").replace(/\s-+\s/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
        games.push({ date, opp, site, time });
    }
    return { games, skipped };
}
// Add pasted games. A game already on the calendar is counted, not added again: a day only gets as many
// games as the list has for it, so pasting a corrected list twice never doubles the season.
const lcOpp = s => String(s || "").trim().toLowerCase();
export function addGames(team, games) {
    let t = team, added = 0, taken = 0;
    for (const g of games) {
        if (t.sessions.length >= MAX_SESSIONS) break;
        const have = gamesOn(t, g.date), lines = games.filter(x => x.date === g.date).length;
        if (have.length && (have.length >= lines || have.some(s => lcOpp(opponent(s)) === lcOpp(g.opp) && (!s.time || !g.time || s.time === g.time)))) { taken++; continue; }
        const extra = { time: g.time, site: g.site, opp: g.opp };
        const r = saveItem(t, { date: g.date, kind: "game", ...extra });
        if (r.id) { t = r.team; added++; } else taken++;
    }
    return { team: t, added, taken };
}

// For the practice planner (2026-12-20): how far the next game is from a practice day, as the planner's
// choices (1, 2, 3 = 3 or more, 0 = none in the next week), and which game.
export function gameAhead(team, date = todayKey()) {
    const d = isDate(date) ? date : todayKey();
    const g = team.sessions.filter(s => s.kind === "game" && !s.cancelled && s.date > d).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!g) return { days: 0, game: null };
    const n = daysBetween(d, g.date);
    return { days: n > 7 ? 0 : Math.min(3, n), inDays: n, game: g };
}
