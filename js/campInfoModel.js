/* ==========================================
   Southbound — camp details for the players (pure logic)

   campInfo/{campId}: what a camp's players read (js/campInfo.js): name,
   dates, time, field, one line of focus per day, what to bring, a note.
   Nothing here is invented: a field Eddie leaves empty is simply not shown.
   Tested in tests/campInfoModel.test.mjs. Rules: firestore.rules campInfo.
========================================== */

export const INFO_LIMITS = Object.freeze({ time: 80, place: 160, note: 400, day: 120, days: 10, item: 60, bring: 20 });

const lines = text => String(text || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);

// The form's text boxes (one line per day / item) become what is saved.
export function cleanInfo(values = {}) {
    return {
        name: String(values.name || "").trim(), startDate: values.startDate || "", endDate: values.endDate || "",
        time: String(values.time || "").trim(), place: String(values.place || "").trim(),
        days: (Array.isArray(values.days) ? values.days : lines(values.days)).map(d => String(d).trim()).filter(Boolean),
        bring: (Array.isArray(values.bring) ? values.bring : lines(values.bring)).map(d => String(d).trim()).filter(Boolean),
        note: String(values.note || "").trim()
    };
}

export function infoError(values = {}) {
    const L = INFO_LIMITS, v = cleanInfo(values);
    if (v.time.length > L.time) return `The time is too long (${L.time} letters at most).`;
    if (v.place.length > L.place) return `The field is too long (${L.place} letters at most).`;
    if (v.note.length > L.note) return `The note is too long (${L.note} letters at most).`;
    if (v.days.length > L.days) return `A camp can list up to ${L.days} days.`;
    if (v.days.some(d => d.length > L.day)) return `Each day's line can be ${L.day} letters at most.`;
    if (v.bring.length > L.bring) return `The bring list can hold up to ${L.bring} items.`;
    if (v.bring.some(d => d.length > L.item)) return `Each thing to bring can be ${L.item} letters at most.`;
    return "";
}

export const toText = list => (Array.isArray(list) ? list : []).join("\n");

const DAY = 86400000;
const parse = iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) : null);
const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
const fmt = (iso, opts) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
export const longDay = iso => fmt(iso, { weekday: "short", month: "short", day: "numeric" });
export const shortDates = ({ startDate, endDate }) => {
    if (!startDate && !endDate) return "";
    const a = startDate || endDate, b = endDate || startDate;
    return a === b ? fmt(a, { month: "short", day: "numeric" }) : `${fmt(a, { weekday: "short", month: "short", day: "numeric" })} to ${fmt(b, { weekday: "short", month: "short", day: "numeric" })}`;
};

// One row per camp day with its focus line: day 1 = first day, and so on.
export function campDays(info) {
    const start = parse(info.startDate), end = parse(info.endDate) ?? start;
    const focus = Array.isArray(info.days) ? info.days : [];
    if (start == null) return focus.map(f => ({ iso: "", focus: f }));
    const count = Math.max(1, Math.min(10, Math.round(((end ?? start) - start) / DAY) + 1));
    return Array.from({ length: count }, (_, i) => ({ iso: isoOf(start + i * DAY), focus: focus[i] || "" }));
}

// A camp is over the day after its last day. With no dates it stays until ended.
export const campOver = (info, todayIso) => !!(info.endDate || info.startDate) && (info.endDate || info.startDate) < todayIso;

// The camp to show first: one going on or next to start, else null.
export function pickCamp(camps = [], todayIso) {
    const open = camps.filter(c => !campOver(c, todayIso));
    return open.sort((a, b) => (a.startDate || "9999").localeCompare(b.startDate || "9999"))[0] || null;
}

// The slim line on Today: { key, title, sub }.
export function stripView(info, todayIso) {
    const sub = [info.time, info.place].filter(Boolean).join(" \u00b7 ");
    const start = info.startDate, end = info.endDate || info.startDate;
    let title;
    if (!start) title = "Details are on the way";
    else if (todayIso >= start && todayIso <= end) title = "Camp today";
    else if (parse(start) - parse(todayIso) === DAY) title = "Camp starts tomorrow";
    else title = `Starts ${longDay(start)}`;
    return { title, sub: sub || info.name };
}

// The camp page's "each day" rows, today's marked.
export function dayRows(info, todayIso) {
    return campDays(info).filter(d => d.focus || d.iso).map(d => ({ label: d.iso ? longDay(d.iso) : "", focus: d.focus, today: d.iso === todayIso }));
}

export const mapsUrl = place => (place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : "");
