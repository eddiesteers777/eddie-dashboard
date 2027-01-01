/* ==========================================
   Southbound — the coach's Today (pure)

   What the soccer coach's home (soccer-coach.html) shows right now: one
   session card that changes with the clock (before: the plan, during: who's
   here, after: wrap up), the rest of the day, what needs the coach, and the
   week. Times are the device's own. Unit-tested in
   tests/soccerToday.test.mjs; drawn by js/soccerCoach.js.
========================================== */

import { sessionList, weekStart } from "./sessionModel.js";
import { planKey } from "./sessionPlanModel.js";
import { waitingRequests, homeworkToReview } from "./soccerCoachModel.js";
import { inboxByClient, preview } from "./messageThread.js";

export const EARLY_MIN = 10;      // "Who's here?" opens this long before the start
export const DEFAULT_MIN = 60;    // a session saved without an end time
export const OWED_DAYS = 3;       // a wrap up not sent keeps asking this long

const MIN = 60000;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const isoDay = now => iso(new Date(now));
const shift = (day, n) => { const [y, m, d] = day.split("-").map(Number); return iso(new Date(y, m - 1, d + n)); };
const at = (day, time) => {
    const [y, m, d] = String(day).split("-").map(Number);
    const [h, mm] = String(time || "0:00").split(":").map(Number);
    return new Date(y, m - 1, d, h || 0, mm || 0).getTime();
};
// When a booked session starts and ends, in ms. No end time (or one before the start) counts as an hour.
export const startsAt = s => at(s.date, s.startTime);
export const endsAt = s => { const start = startsAt(s), end = s.endTime ? at(s.date, s.endTime) : 0; return end > start ? end : start + DEFAULT_MIN * MIN; };
export const clock = t => { if (!t) return ""; const [h, m] = String(t).split(":").map(Number); return `${h % 12 || 12}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; };
export const wrapKey = s => `${s.key}|${s.date}`;

/**
 * Booked sessions from the start of this week (or OWED_DAYS back) on, one row
 * per session with everyone in it. Two kids on one login are one entry
 * ("Leo and Maya"): attendance is kept per account.
 */
export function coachSessions(requests = [], now = Date.now()) {
    const today = isoDay(now);
    const from = [weekStart(today), shift(today, -OWED_DAYS)].sort()[0];
    const by = new Map();
    for (const s of sessionList(requests, today)) {
        if (s.date < from || ["cancelled", "late-cancel"].includes(s.log?.status)) continue;
        const key = planKey(s), id = `${key}|${s.date}`;
        const startMs = startsAt(s), endMs = endsAt(s);
        const g = by.get(id) || { key, date: s.date, startTime: s.startTime, endTime: s.endTime, startMs, endMs, label: s.label, place: s.place, players: [], logged: true };
        const name = s.playerName || s.clientName || "Player";
        const same = g.players.find(p => p.clientUid === s.clientUid);
        if (same) { if (!same.names.includes(name)) same.names.push(name); }
        else g.players.push({ clientUid: s.clientUid, names: [name] });
        if (!s.log) g.logged = false;
        by.set(id, g);
    }
    return [...by.values()].map(g => ({ ...g, players: g.players.map(p => ({ ...p, name: p.names.join(" and ") })) })).sort((a, b) => a.startMs - b.startMs);
}

export const headcount = players => (players || []).reduce((n, p) => n + (p.names?.length || 1), 0);
// "Thursday group", or for one player "First touch with Ava".
export const sessionName = s => {
    if (s.players.length !== 1) return s.label || "Soccer";
    return s.label ? `${s.label} with ${s.players[0].names.map(n => n.split(/\s+/)[0]).join(" and ")}` : s.players[0].name;
};
// The name on a row beside an avatar: the player, or the group.
export const rowName = s => s.players.length === 1 ? s.players[0].name : sessionName(s);
export const isWrapped = (s, wraps) => Boolean(s.logged || wraps?.get(wrapKey(s))?.sentAt);

/**
 * The one card: { mode: "during" | "after" | "before" | "none", session }.
 * On now wins, then a session that finished today without its wrap up, then
 * the next one.
 */
export function focusNow(sessions = [], wraps = new Map(), now = Date.now()) {
    const open = sessions.filter(s => !isWrapped(s, wraps));
    const live = open.filter(s => now >= s.startMs - EARLY_MIN * MIN && now < s.endMs).at(-1);
    if (live) return { mode: "during", session: live };
    const done = open.filter(s => s.endMs <= now && s.date === isoDay(now)).at(-1);
    if (done) return { mode: "after", session: done };
    const next = sessions.find(s => s.startMs > now);
    return next ? { mode: "before", session: next } : { mode: "none", session: null };
}

// Wrap ups not sent yet, newest first, without the one on the card.
export function owedWraps(sessions = [], wraps = new Map(), now = Date.now(), focus = null) {
    const from = shift(isoDay(now), -OWED_DAYS);
    return sessions.filter(s => s.endMs <= now && s.date >= from && !isWrapped(s, wraps) && !(focus && wrapKey(focus) === wrapKey(s))).reverse();
}

// Still to come: { today: the rest of today, ahead: the next days } without the card's session.
export function comingUp(sessions = [], now = Date.now(), focus = null, limit = 4) {
    const left = sessions.filter(s => s.endMs > now && !(focus && wrapKey(focus) === wrapKey(s)));
    const today = isoDay(now);
    return { today: left.filter(s => s.date === today), ahead: left.filter(s => s.date > today).slice(0, limit) };
}

// "in 25 min", "in 2 hr 10 min", "tomorrow", "Sat, Jan 2".
export function untilText(session, now = Date.now()) {
    const today = isoDay(now), mins = Math.max(1, Math.ceil((session.startMs - now) / MIN));
    if (session.date === today) {
        if (mins < 60) return `in ${mins} min`;
        const h = Math.floor(mins / 60), m = mins % 60;
        return `in ${h} hr${m ? ` ${m} min` : ""}`;
    }
    if (session.date === shift(today, 1)) return "tomorrow";
    return new Date(session.startMs).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// ---- Who's here: kept as the wrap up's "missed" list, so wrapping up starts with it filled in ----

// Before anyone is ticked nobody is here; after that it's everyone not on the missed list.
export function hereNow(session, wrap) {
    if (!wrap) return new Set();
    const missed = new Set(wrap.missed || []);
    return new Set(session.players.map(p => p.clientUid).filter(u => !missed.has(u)));
}
// The new missed list after a tap on one player.
export function missedAfterTap(session, wrap, uid) {
    const here = hereNow(session, wrap);
    here.has(uid) ? here.delete(uid) : here.add(uid);
    return session.players.map(p => p.clientUid).filter(u => !here.has(u));
}
export const hereCount = (session, wrap) => { const here = hereNow(session, wrap); return headcount(session.players.filter(p => here.has(p.clientUid))); };

// ---- Needs you ----

/**
 * Everything waiting on the coach, in order: requests, messages, wrap ups,
 * homework practices. [{ type, id, uid, name, ... }]
 */
export function needsYou({ requests = [], messages = [], homework = [], sessions = [], wraps = new Map(), names = new Map(), now = Date.now(), focus = null } = {}) {
    const nameOf = uid => names.get(uid) || "Player";
    const firstDate = r => [...(r.dates || [])].sort()[0] || "";
    const out = waitingRequests(requests)
        .sort((a, b) => firstDate(a).localeCompare(firstDate(b)) || String(a.startTime).localeCompare(String(b.startTime)))
        .map(r => ({ type: "request", id: `r:${r.id}`, uid: r.clientUid, name: r.playerName || r.clientName || nameOf(r.clientUid), request: r }));
    out.push(...[...inboxByClient(messages)].filter(([, e]) => e.unread).sort((a, b) => a[1].waitingSince - b[1].waitingSince)
        .map(([uid, e]) => ({ type: "message", id: `m:${uid}`, uid, name: names.get(uid) || e.last?.senderName || "Player", unread: e.unread, text: e.unread === 1 && e.last?.from === "client" ? preview(e.last.text, 60) : "" })));
    out.push(...owedWraps(sessions, wraps, now, focus).map(s => ({ type: "wrap", id: `w:${wrapKey(s)}`, uid: "", name: rowName(s), session: s })));
    out.push(...homeworkToReview(homework).map(({ hw, fresh }) => ({ type: "homework", id: `h:${hw.id}`, uid: hw.clientUid, name: nameOf(hw.clientUid), title: hw.title || "", fresh })));
    return out;
}

// "2 sessions today. 3 things need you."
export function leadLine(sessions = [], needs = 0, now = Date.now()) {
    const n = sessions.filter(s => s.date === isoDay(now)).length;
    const day = n ? `${n} ${n === 1 ? "session" : "sessions"} today.` : "No sessions today.";
    return `${day} ${needs ? `${needs} ${needs === 1 ? "thing needs" : "things need"} you.` : "Nothing is waiting on you."}`;
}

// Monday to Sunday: [{ date, weekday, day, count, today }]
export function weekStrip(sessions = [], now = Date.now()) {
    const today = isoDay(now), from = weekStart(today);
    return Array.from({ length: 7 }, (_, i) => {
        const date = shift(from, i), d = new Date(at(date, "12:00"));
        return { date, weekday: d.toLocaleDateString("en-US", { weekday: "short" }), day: d.getDate(), count: sessions.filter(s => s.date === date).length, today: date === today };
    });
}

// A coach nobody has ever booked: the three things to set up first. null once anything has been booked or asked.
export function firstSteps({ requests = [], slots = [], events = [], players = 0 } = {}) {
    if (requests.length) return null;
    const group = s => Number(s?.capacity) > 1;
    return { times: slots.some(s => !group(s)), group: [...slots, ...events].some(group), players };
}
