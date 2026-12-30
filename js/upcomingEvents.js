/* ==========================================
   Southbound: the Upcoming events banner on the home page

   The date comes from the group sessions the coach posts in the app with "Show on the website" on
   (publicSessions, readable by anyone, no names in it). The next one with a spot left is shown.
   Nothing posted, no signal, or the database rules not pasted yet: the banner says "Date coming soon"
   with a "Tell me first" button, which is also what home.html says before any script runs.
   GROUP_EVENT below is a hand-written date to fall back on; leave date as "" normally.
========================================== */

export const GROUP_EVENT = {
    title: "Small group session",
    date: "",   // "YYYY-MM-DD"
    time: "",   // "9:00 to 10:30 AM"
    place: "",  // "Pelham"
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/* What the banner shows for an event on a given day (today is "YYYY-MM-DD" on the visitor's device). */
export function bannerState(event, today) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(event?.date || "");
    const d = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const real = d && d.getMonth() === Number(m[2]) - 1 && event.date >= today;
    if (!real) return { dated: false, title: event?.title || "Small group session", top: "Date", big: "Soon", line: "Date coming soon", button: "Tell me first" };
    return {
        dated: true, title: event.title, top: MONTHS[d.getMonth()], big: String(d.getDate()),
        line: [DAYS[d.getDay()], event.time, event.place].filter(Boolean).join(", "), button: "Save a spot", date: event.date,
    };
}

const clock = (t) => { const [h, m] = t.split(":").map(Number); return [`${h % 12 || 12}:${String(m).padStart(2, "0")}`, h >= 12 ? "PM" : "AM"]; };
/* "09:00" and "10:30" -> "9:00 to 10:30 AM"; "11:00" and "12:30" -> "11:00 AM to 12:30 PM". */
export function timeRange(start, end) {
    if (!/^\d{2}:\d{2}$/.test(start || "")) return "";
    const [a, ap] = clock(start);
    if (!/^\d{2}:\d{2}$/.test(end || "")) return `${a} ${ap}`;
    const [b, bp] = clock(end);
    return ap === bp ? `${a} to ${b} ${bp}` : `${a} ${ap} to ${b} ${bp}`;
}

/* The question for the database: sessions from today on, soonest first. */
export const sessionsQuery = (today) => ({ structuredQuery: {
    from: [{ collectionId: "publicSessions" }],
    where: { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: today } } },
    orderBy: [{ field: { fieldPath: "date" } }], limit: 10,
} });

/* Its answer -> the next session with a spot left, or null. Never trusts the shape of what came back. */
export function nextSession(rows, today) {
    const text = (f) => String(f?.stringValue ?? "").trim();
    const list = (Array.isArray(rows) ? rows : []).map((r) => r?.document?.fields).filter(Boolean).map((f) => ({
        title: text(f.title) || "Small group session", date: text(f.date), start: text(f.startTime),
        time: timeRange(text(f.startTime), text(f.endTime)), place: text(f.place), spotsLeft: Number(f.spotsLeft?.integerValue ?? 0),
    })).filter((e) => bannerState(e, today).dated && e.spotsLeft > 0);
    return list.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[0] || null;
}
