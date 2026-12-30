/* ==========================================
   Southbound — the words booking uses (pure)

   Dates, times and one-line descriptions shared by the family's booking
   screen (js/schedule.js), the coach's request cards (js/requestInbox.js)
   and the post form (js/postSession.js).
========================================== */

import { isGroup, lengthOf } from "./soccerBooking.js";

export const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const dayText = iso => new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
export function timeText(t) {
    if (!t) return "";
    const [h, m] = t.split(":").map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}
// "10:00–11:30 AM", or both halves named when it crosses noon.
export function rangeText(s) {
    const a = timeText(s.startTime), b = timeText(s.endTime);
    if (!b) return a;
    return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a}–${b}`;
}
export const lengthText = s => lengthOf(s) ? `${lengthOf(s)} minutes` : "";
export const kindText = s => isGroup(s) ? "Group" : "One-on-one";
export const joined = (...parts) => parts.filter(Boolean).join(" · ");
export const mapsUrl = place => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
// When / Where / Ages… as a two-column list; empty rows are left out.
export const factsHtml = rows => `<dl class="bk-facts">${rows.filter(r => r[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
