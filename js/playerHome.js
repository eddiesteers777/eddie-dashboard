/* ==========================================
   Southbound — a soccer player's page, first screen (pure)

   What the Client Hub's Overview shows a coach for a player who does soccer
   and nothing else: the next session, the last ones, and homework. Everything
   comes from data the hub already has. Unit-tested in
   tests/playerHome.test.mjs; drawn by js/playerHomeView.js.
========================================== */

import { sessionList, CANCELLED } from "./sessionModel.js";
import { planKey } from "./sessionPlanModel.js";
import { isoDay, startsAt, endsAt } from "./soccerToday.js";
import { progress, sortForClient, hasEnded } from "./homeworkModel.js";
import { hasSoccerService, hasTrainingService } from "./services.js";

// Soccer and nothing else. Anyone who also runs or lifts keeps the usual page.
export const isPlayerOnly = services => hasSoccerService(services) && !hasTrainingService(services);

// The attention list without what the cards already say.
const ON_THE_CARDS = ["health", "sessions", "session-log", "intake"];
export const playerAttention = (items = []) => items.filter(i => !ON_THE_CARDS.includes(i.kind));

/**
 * { next, last: [..2] }. A session is next until it ends, then it's last.
 * Cancelled ones are left out. Two kids on one login are one session.
 */
export function playerSessions(requests = [], now = Date.now()) {
    const seen = new Set(), all = [];
    for (const s of sessionList(requests, isoDay(now))) {
        const key = planKey(s), id = `${key}|${s.date}`;
        if (CANCELLED.includes(s.log?.status) || seen.has(id)) continue;
        seen.add(id);
        all.push({ ...s, key });
    }
    return { next: all.find(s => endsAt(s) > now) || null, last: all.filter(s => endsAt(s) <= now).slice(-2).reverse() };
}

// "Today", "Tomorrow", "Sat, Jan 2".
export function whenDay(date, now = Date.now()) {
    const d = new Date(now);
    if (date === isoDay(now)) return "Today";
    if (date === isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime())) return "Tomorrow";
    const [y, m, day] = date.split("-").map(Number);
    return new Date(y, m - 1, day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// One line on a past session, and whether it still needs wrapping up.
export function lastLine(s) {
    const log = s.log;
    if (!log) return { text: s.state === "not-logged" ? "Not logged" : "Not wrapped up yet", owed: s.state !== "not-logged" };
    if (log.status === "no-show") return { text: "Didn't come", owed: false };
    const clip = v => { const t = String(v || "").replace(/\s+/g, " ").trim(); return t.length > 140 ? `${t.slice(0, 139).trimEnd()}…` : t; };
    const words = [log.workedOn ? `Worked on: ${clip(log.workedOn)}` : log.focus ? clip(log.focus) : "", log.nextTime ? `Next time: ${clip(log.nextTime)}` : ""].filter(Boolean);
    return { text: words.join(" · ") || "Came", owed: false };
}

// Up to three: practice the coach hasn't looked at first, then what's still open.
export function playerHomework(list = [], today = "") {
    const fresh = h => (h.logs || []).filter(l => (l.at || 0) > (Number(h.reviewedMs) || 0)).length;
    const active = sortForClient(list, today);
    const rows = [...active.filter(fresh), ...active.filter(h => !fresh(h) && !progress(h, today).complete)];
    const lineFor = h => {
        const p = progress(h, today), n = fresh(h);
        const last = [...(h.logs || [])].sort((a, b) => (b.at || 0) - (a.at || 0))[0];
        return [n ? `${n} new ${n === 1 ? "practice" : "practices"}${last?.feel ? `, felt ${last.feel}` : ""}` : "", p.label].filter(Boolean).join(" · ");
    };
    return {
        rows: rows.slice(0, 3).map(h => ({ id: h.id, title: h.title || "Homework", line: lineFor(h), fresh: fresh(h) > 0, dueDate: hasEnded(h, today) || progress(h, today).complete ? "" : h.dueDate || "", late: Boolean(h.dueDate && h.dueDate < today) })),
        more: Math.max(0, rows.length - 3),
        caughtUp: !rows.length && active.length > 0
    };
}
