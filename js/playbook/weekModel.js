// Southbound Playbook home ("This week"): what is next, from the team schedule (pure; tests/playbookWeek.test.mjs).
// Dates are "YYYY-MM-DD" and times "HH:MM" in the coach's own time.
import { todayKey, pendingRuns, gameNo } from "./teamModel.js";
import { nextGame, opponent, daysBetween, addDays, weekStart, isGame } from "./seasonModel.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const at = (date, time) => new Date(`${date}T${time || "00:00"}:00`);

export function dayText(date) {
    const d = new Date(date + "T12:00:00");
    return Number.isNaN(d.getTime()) ? "" : `${DAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
export function timeText(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t || "");
    if (!m) return "";
    const h = Number(m[1]);
    return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? "AM" : "PM"}`.replace(":00", "");
}

// A short countdown. With a start time: "2d 14h", "5h 20m", "Now". Without: "Today", "Tomorrow", "In 3 days".
export function countdown(date, time, now = new Date()) {
    if (time) {
        const ms = at(date, time) - now;
        if (ms <= 0) return ms > -3 * 3600e3 ? "Now" : "Started";
        const mins = Math.floor(ms / 60000), d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
        return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
    }
    const n = daysBetween(todayKey(now), date);
    return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`;
}

const where = s => [s.site === "home" ? "Home" : s.site === "away" ? "Away" : s.site === "neutral" ? "Neutral" : "", s.place].filter(Boolean).join(" · ");

// The last day (Sunday) of the week that holds this date, weeks running Monday to Sunday.
export function weekEnd(date) {
    const d = new Date(date + "T12:00:00");
    return addDays(date, (7 - d.getDay()) % 7);
}

// The next scheduled game, practice and conditioning day, plus whether there is anything to show.
// Each says whether it falls in this week (Monday to Sunday), so "This week" means this week.
export function weekView(team, now = new Date(), played) {
    const today = todayKey(now);
    const ng = nextGame(team, today, played);
    let game = null;
    if (ng) {
        const s = ng.session, opp = opponent(s);
        game = { id: s.id, date: s.date, n: gameNo(s), title: opp ? `${s.site === "away" ? "at" : "vs"} ${opp}` : "Game", when: [dayText(s.date), timeText(s.time)].filter(Boolean).join(" · "), count: countdown(s.date, s.time, now), arrive: s.arrive ? timeText(s.arrive) : "", where: where(s), hasLineup: !!s.game && s.game.lineups.flat().some(Boolean), thisWeek: s.date <= weekEnd(today) };
    }
    const upNext = kind => {
        const p = team.sessions.filter(s => s.kind === kind && !s.cancelled && s.date >= today).sort((a, b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99"))[0];
        return p ? { id: p.id, date: p.date, planId: p.planId || "", note: p.note || "", when: [dayText(p.date), timeText(p.time)].filter(Boolean).join(" · "), count: countdown(p.date, p.time, now), thisWeek: p.date <= weekEnd(today) } : null;
    };
    const practice = upNext("practice"), conditioning = upNext("conditioning");
    return { game, practice, conditioning, empty: !game && !practice && !conditioning };
}

// Today (2026-12-20): on a practice or conditioning day the Week page leads with three steps for the
// field: take attendance, run it, and who owes a make-up run. roster: [{id, name}]. Null on other days.
// A day with both gives both, the earlier one first (2026-12-28).
export function todayViews(team, roster, now = new Date()) {
    const today = todayKey(now);
    return ["practice", "conditioning"].map(k => team.sessions.find(s => s.date === today && s.kind === k && !s.cancelled)).filter(Boolean)
        .sort((a, b) => (a.time || "99").padStart(5, "0").localeCompare((b.time || "99").padStart(5, "0"))).map(s => dayView(team, roster, s));
}
export const todayView = (team, roster, now = new Date()) => todayViews(team, roster, now)[0] || null;
const KINDS = ["practice", "conditioning", "game"];
const byTime = (a, b) => (a.time || "99").padStart(5, "0").localeCompare((b.time || "99").padStart(5, "0")) || gameNo(a) - gameNo(b);
// One day for the Week page (2026-12-29): its practices, conditioning and games, earliest first, cancelled ones too.
export function dayViews(team, roster, date) {
    return team.sessions.filter(s => s.date === date && KINDS.includes(s.kind)).sort(byTime).map(s => {
        const opp = opponent(s);
        return { ...dayView(team, roster, s), cancelled: !!s.cancelled, ...(isGame(s) ? { n: gameNo(s), title: opp ? `${s.site === "away" ? "at" : "vs"} ${opp}` : "Game", arrive: s.arrive ? timeText(s.arrive) : "", where: where(s), hasLineup: !!s.game && s.game.lineups.flat().some(Boolean) } : {}) };
    });
}
// The seven days on the strip, Monday first, each with the kinds on it (cancelled ones left out).
export function weekStrip(team, date) {
    const mon = weekStart(date);
    return Array.from({ length: 7 }, (_, i) => { const d = addDays(mon, i); return { date: d, kinds: [...new Set(team.sessions.filter(s => s.date === d && KINDS.includes(s.kind) && !s.cancelled).sort(byTime).map(s => s.kind))] }; });
}
// What is next after the picked day, one line each: the next game first, then the soonest other days, up to `max`.
export function comingUp(team, date, { today = date, played, max = 1 } = {}) {
    const after = date > today ? date : today, from = addDays(after, 1);
    const g = nextGame(team, from, played)?.session;
    const next = k => team.sessions.filter(s => s.kind === k && !s.cancelled && s.date >= from).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b))[0];
    const rest = [next("practice"), next("conditioning")].filter(Boolean).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
    return [g, ...rest].filter(Boolean).slice(0, max).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b)).map(s => {
        const days = daysBetween(today, s.date), opp = opponent(s);
        return { id: s.id, kind: s.kind, date: s.date, planId: s.planId || "", note: s.note || "", time: timeText(s.time), days,
            lead: isGame(s) ? `${days} ${days === 1 ? "day" : "days"}` : days < 7 ? DAYS[new Date(s.date + "T12:00:00").getDay()] : dayText(s.date).slice(4),
            title: isGame(s) ? (opp ? `${s.site === "away" ? "at" : "vs"} ${opp}` : "Game") : s.kind === "conditioning" ? "Conditioning" : "Practice" };
    });
}
function dayView(team, roster, s) {
    const ids = new Set(roster.map(p => p.id));
    const marks = Object.entries(s.marks || {}).filter(([rid]) => ids.has(rid));
    const came = marks.filter(([, m]) => m === "here" || m === "late").length;
    const nameOf = rid => (roster.find(p => p.id === rid) || {}).name || "";
    const open = pendingRuns(team).filter(r => ids.has(r.rid) && nameOf(r.rid));
    const owed = [...new Set(open.map(r => nameOf(r.rid)))];
    // runsOwed counts runs, not players, so it matches the "Runs owed" tile on the same page.
    return { sid: s.id, kind: s.kind, date: s.date, when: timeText(s.time), place: s.place || "", note: s.note || "", planId: s.planId || "", total: roster.length, marked: marks.length, came, owed, runsOwed: open.length };
}
