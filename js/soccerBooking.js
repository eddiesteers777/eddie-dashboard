/* ==========================================
   Southbound — the soccer client's booking list (pure)

   Turns a coach's weekly open times into dated times for the next two
   weeks, group sessions first and then one-on-one days
   (tests/soccerBooking.test.mjs). A time is:
     open  — can be asked for
     full  — no spot left (fullDates, from the coach's availability doc)
     mine  — this client already asked for it or is booked on it
   No data is written here; booking itself is still `requestBooking`.
========================================== */
import { addDays } from "./homeworkModel.js";

export const WINDOW_DAYS = 14;
const minutes = hhmm => { const [h, m] = String(hhmm || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const dayOf = iso => new Date(`${iso}T00:00:00`).getDay();
// A weekly time falls on its weekday; a one-date session (`date` set, kept in
// the availability doc's `events`) only on that date.
export const slotOn = (slot, date) => slot?.date ? slot.date === date : slot?.dayOfWeek === dayOf(date);
export const isGroup = slot => (Number(slot?.capacity) || 1) > 1;

// Every dated time in the next `days` days, soonest first. `nowHHMM` hides
// today's times that have already started. `bookedCounts` (optional, from
// the availability doc) gives a group's spots left. A coach's day off
// (`blackoutDates`) offers nothing new; a time already booked still shows.
export function datedTimes({ slots = [], fullDates = {}, mine = [], waiting = [], bookedCounts = {}, blackoutDates = [], today, nowHHMM = "00:00", days = WINDOW_DAYS } = {}) {
    const active = slots.filter(s => s && s.active !== false);
    const off = new Set(blackoutDates || []);
    const mineKeys = new Map();   // key -> the players this account has in it
    for (const r of mine) {
        if (r.status !== "requested" && r.status !== "approved") continue;
        for (const d of r.dates || []) mineKeys.set(`${r.slotId}|${d}`, [...(mineKeys.get(`${r.slotId}|${d}`) || []), r.playerName || ""]);
    }
    const waitKeys = new Set((waiting || []).map(w => `${w.slotId}|${w.date}`));
    const out = [];
    for (let i = 0; i < days; i++) {
        const date = addDays(today, i);
        for (const slot of active.filter(s => slotOn(s, date))) {
            if (i === 0 && minutes(slot.startTime) <= minutes(nowHHMM)) continue;
            const cap = Math.max(1, Number(slot.capacity) || 1);
            const taken = Number(bookedCounts?.[slot.id]?.[date]) || 0;
            const isFull = (fullDates?.[slot.id] || []).includes(date) || taken >= cap;
            const k = `${slot.id}|${date}`;
            // A group with room stays open, so a brother or sister can join.
            const state = mineKeys.has(k) && (cap === 1 || isFull) ? "mine" : isFull ? (waitKeys.has(k) ? "waiting" : "full") : "open";
            if (off.has(date) && state !== "mine") continue;
            out.push({ key: `${slot.id}|${date}`, slot, date, state, left: cap > 1 ? Math.max(0, cap - taken) : null, players: mineKeys.get(k) || [] });
        }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.slot.startTime.localeCompare(b.slot.startTime));
}

// "Your usual": the 1-on-1 weekly time this client has booked most
// (needs 2+ bookings, not declined or cancelled) that is still on offer.
export function usualSlot(requests = [], slots = []) {
    const counts = new Map();
    for (const r of requests) {
        if (r.status !== "approved" || !r.slotId) continue;
        counts.set(r.slotId, (counts.get(r.slotId) || 0) + Math.max(1, (r.allDates || r.dates || []).length));
    }
    let best = null;
    for (const slot of slots) {
        const n = counts.get(slot.id) || 0;
        if (slot.active === false || n < 2) continue;
        if (!best || n > best.count) best = { slot, count: n };
    }
    return best;
}

// ---- Waitlist and cancel notice (Phase D) ----
// A client can ask to be told when a spot opens on a full date. Nothing is
// booked for them: the coach sees the list and approves a new request.
export const waitId = (coachUid, clientUid, slotId, date) => `${coachUid}_${clientUid}_${slotId}_${date}`;

// Whole hours from `now` until a session starts (negative once it has).
export function hoursUntil(date, startTime, now = new Date()) {
    const [h, m] = String(startTime || "0:0").split(":").map(Number);
    const start = new Date(`${date}T00:00:00`);
    start.setHours(h || 0, m || 0, 0, 0);
    return (start.getTime() - now.getTime()) / 36e5;
}

export const NOTICE_MAX = 168;
export function cleanNotice(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n > 0 ? Math.min(n, NOTICE_MAX) : 0;
}

// Cancelling inside the coach's notice window is a late cancel. It is
// allowed and only warned about: the coach decides what it means.
export function isLateCancel(date, startTime, noticeHours, now = new Date()) {
    const n = cleanNotice(noticeHours);
    return n > 0 && hoursUntil(date, startTime, now) < n;
}

// ---- One-date sessions, players, and posting (2026-12-30) ----
export const EVENT_DAYS = 200;

// What the family sees first: every one-date group session still to come, and
// weekly groups' next two weeks, soonest first.
export function groupTimes(input = {}) {
    const events = datedTimes({ ...input, slots: (input.slots || []).filter(s => s.date && isGroup(s)), days: EVENT_DAYS });
    const weekly = datedTimes({ ...input, slots: (input.slots || []).filter(s => !s.date && isGroup(s)) });
    return [...events, ...weekly].sort((a, b) => a.date.localeCompare(b.date) || a.slot.startTime.localeCompare(b.slot.startTime));
}

// One-on-one times grouped by day: [{ date, times }]. One-date ones count too.
export function soloDays(input = {}, days = 28) {
    const out = [];
    for (const t of datedTimes({ ...input, slots: (input.slots || []).filter(s => !isGroup(s)), days })) {
        if (out.at(-1)?.date !== t.date) out.push({ date: t.date, times: [] });
        out.at(-1).times.push(t);
    }
    return out;
}

const short = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const playerLabel = r => r?.playerName || r?.clientName || "Player";

// The players this account has booked before, newest first: [{ name, age }].
export function knownPlayers(requests = []) {
    const seen = new Map();
    const at = r => String((r.dates || [])[0] || "");
    for (const r of [...requests].sort((a, b) => at(b).localeCompare(at(a)))) {
        const name = short(r.playerName, 40);
        if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), { name, age: r.playerAge || null });
    }
    return [...seen.values()];
}
export function cleanPlayer({ name, age } = {}) {
    const n = Math.round(Number(age));
    return { name: short(name, 40), age: n >= 3 && n <= 99 ? n : null };
}

// Which of these weekly dates can still be asked for: not full, not a day
// off, not already this player's.
export function openDates(slot, dates, { fullDates = {}, blackoutDates = [], mine = [], player = "" } = {}) {
    const taken = new Set([...(fullDates?.[slot.id] || []), ...(blackoutDates || [])]);
    for (const r of mine) {
        if (r.slotId !== slot.id || (r.status !== "requested" && r.status !== "approved")) continue;
        if (isGroup(slot) && short(r.playerName, 40).toLowerCase() !== short(player, 40).toLowerCase()) continue;
        for (const d of r.dates || []) taken.add(d);
    }
    return dates.filter(d => !taken.has(d));
}

export function addMinutes(hhmm, n) {
    const t = Math.min(minutes(hhmm) + n, 23 * 60 + 59);
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
export const lengthOf = slot => Math.max(0, minutes(slot?.endTime) - minutes(slot?.startTime));

// The coach's "Post a session" form -> what is saved, or { error } in words.
export function cleanSession(input = {}, today = "") {
    const oneDate = input.mode === "date";
    if (oneDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.date || "")) return { error: "Pick a date." };
    if (oneDate && input.date < today) return { error: "That date has passed." };
    if (!/^\d{2}:\d{2}$/.test(input.startTime || "")) return { error: "Pick a start time." };
    const length = Math.min(480, Math.max(15, Math.round(Number(input.length)) || 60));
    if (minutes(input.startTime) + length >= 24 * 60) return { error: "That would run past midnight." };
    const capacity = Math.min(200, Math.max(1, Math.round(Number(input.capacity)) || 1));
    const slot = {
        active: true, capacity, startTime: input.startTime, endTime: addMinutes(input.startTime, length),
        dayOfWeek: oneDate ? dayOf(input.date) : Number(input.dayOfWeek) || 0,
        sessionType: input.sessionType || "soccer",
        label: short(input.label, 80), place: short(input.place, 120), ages: short(input.ages, 40),
        price: short(input.price, 40), bring: short(input.bring, 120)
    };
    if (oneDate) Object.assign(slot, { date: input.date, isPublic: Boolean(input.isPublic) && capacity > 1 });
    return { slot };
}

// Booked one-on-ones that run into this one on the same date (a 5:00 and a
// 5:30 are separate open times, so nothing else would notice).
export function clashes(request, requests = []) {
    const out = [];
    for (const r of requests) {
        if (r.id === request.id || r.status !== "approved" || (r.slotId && r.slotId === request.slotId)) continue;
        if (!(minutes(r.startTime) < minutes(request.endTime) && minutes(request.startTime) < minutes(r.endTime))) continue;
        const date = (r.dates || []).find(d => (request.dates || []).includes(d));
        if (date) out.push({ request: r, date });
    }
    return out;
}

// What the public website may show about a posted session: nothing about
// who is booked, only how many spots are left.
export function publicSession(slot, coachUid, booked = 0) {
    return {
        coachUid, title: slot.label || "Group session", date: slot.date, startTime: slot.startTime, endTime: slot.endTime,
        place: slot.place || "", ages: slot.ages || "", price: slot.price || "", bring: slot.bring || "",
        capacity: slot.capacity, spotsLeft: Math.max(0, slot.capacity - booked)
    };
}

// The waitlist entry behind "Tell me when there's a date".
export const ANY_GROUP = Object.freeze({ id: "any-group", startTime: "", label: "Any group session" });
export const ANY_DATE = "9999-12-31";
