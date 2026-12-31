/* ==========================================
   Southbound — sessions coached in a date range (pure)

   For paying a coach. One group session is one session however many came.
   Counted: a booked session that has ended and wasn't cancelled. A no-show
   still counts (the coach was there). A session where everyone cancelled
   late is listed apart, for Eddie to decide. Unit-tested in
   tests/coachExtras.test.mjs.
========================================== */

import { attachLogs, sessionList } from "./sessionModel.js";
import { planKey } from "./sessionPlanModel.js";

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mins = t => { const [h, m] = String(t || "").split(":").map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };

export function rangeFor(id, now = new Date()) {
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    if (id === "last-month") return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    if (id === "two-weeks") return { from: iso(new Date(y, m, d - 13)), to: iso(now) };
    return { from: iso(new Date(y, m, 1)), to: iso(now) };
}

// logs: null = they couldn't be read, so cancellations aren't known.
export function countSessions({ requests = [], logs = null, from, to, now = new Date() }) {
    const today = iso(now), clock = now.getHours() * 60 + now.getMinutes();
    const by = new Map();
    for (const s of sessionList(logs ? attachLogs(requests, logs) : requests, today)) {
        if (s.date < from || s.date > to || s.date > today) continue;
        const start = mins(s.startTime), end = mins(s.endTime);
        if (s.date === today && (end ?? start ?? 0) > clock) continue;
        const id = `${planKey(s)}|${s.date}|${s.startTime}`;
        const g = by.get(id) || { date: s.date, startTime: s.startTime, endTime: s.endTime, label: s.label, type: s.sessionType, minutes: start !== null && end > start ? end - start : 0, people: [] };
        g.people.push({ name: s.playerName || s.clientName || "Player", status: s.log?.status || "" });
        by.set(id, g);
    }
    // Who was booked decides group or 1-on-1, as the request says how many the time holds.
    const holds = new Map((requests || []).map(r => [`${planKey(r)}|${r.startTime || ""}`, Number(r.capacity) || 1]));
    const all = [...by.entries()].map(([id, g]) => {
        const [key, , start] = id.split("|");
        const on = g.people.filter(p => !["cancelled", "late-cancel"].includes(p.status));
        const state = on.length ? "coached" : g.people.some(p => p.status === "late-cancel") ? "late-cancel" : "cancelled";
        return { ...g, group: (holds.get(`${key}|${start}`) || 1) > 1, booked: on.length, came: on.filter(p => p.status === "completed").length, logged: on.length > 0 && on.every(p => p.status), state };
    }).sort((a, b) => a.date.localeCompare(b.date) || String(a.startTime).localeCompare(String(b.startTime)));
    const sessions = all.filter(s => s.state === "coached");
    return {
        sessions, late: all.filter(s => s.state === "late-cancel"),
        total: sessions.length, group: sessions.filter(s => s.group).length, solo: sessions.filter(s => !s.group).length,
        minutes: sessions.reduce((n, s) => n + s.minutes, 0), noLength: sessions.filter(s => !s.minutes).length,
        unlogged: sessions.filter(s => !s.logged).length, logsKnown: Boolean(logs)
    };
}

export const hoursText = m => m ? `${Math.round(m / 6) / 10} hr` : "0 hr";
const day = d => new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const clockText = t => { const m = mins(t); return m === null ? "" : `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m >= 720 ? "PM" : "AM"}`; };
export const rowText = s => `${day(s.date)}, ${clockText(s.startTime)} · ${s.group ? "Group" : "1-on-1"} · ${s.logged ? `${s.came} of ${s.booked} came` : `${s.booked} booked, not wrapped up`}`;

// Plain text to paste in a message or a sheet.
export function countText(c, { name, from, to }) {
    return [`${name}, ${day(from)} to ${day(to)}`, `${c.total} sessions (${c.group} group, ${c.solo} 1-on-1), ${hoursText(c.minutes)}`,
        ...c.sessions.map(rowText), ...(c.late.length ? ["Cancelled late, not counted:", ...c.late.map(s => `${day(s.date)}, ${clockText(s.startTime)}`)] : [])].join("\n");
}
