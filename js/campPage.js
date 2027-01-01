/* ==========================================
   Southbound — Your Camp (camp.html)

   What a camp's players read: dates, time, field, each day's focus, what to
   bring, a note from the coach. Only what Eddie typed is shown. Data:
   js/campInfo.js. What to show: js/campInfoModel.js.
========================================== */

import { esc } from "./homeworkView.js";
import { listMyCampInfo } from "./campInfo.js";
import { dayRows, mapsUrl, pickCamp, shortDates, campOver } from "./campInfoModel.js";

const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const row = (label, html) => `<div class="cp-row"><b>${label}</b><span>${html}</span></div>`;

export function campHtml(info, today) {
    const rows = dayRows(info, today);
    const map = mapsUrl(info.place);
    return `<section class="clients-card cp-card" aria-label="${esc(info.name)}"><span class="cp-k">Camp</span><h2>${esc(info.name)}</h2>
        ${shortDates(info) || info.time ? `<p>${esc([shortDates(info), info.time].filter(Boolean).join(" \u00b7 "))}</p>` : `<p>Dates are coming from your coach.</p>`}
        ${info.place ? row("Where", `${esc(info.place)}${map ? ` \u00b7 <a href="${esc(map)}" target="_blank" rel="noopener">Open in Maps</a>` : ""}`) : ""}
        ${rows.some(r => r.focus) ? row("Each day", rows.map(r => `<span class="cp-day${r.today ? " is-today" : ""}">${r.label ? `<em>${esc(r.label)}</em> ` : ""}${esc(r.focus)}</span>`).join("")) : ""}
        ${(info.bring || []).length ? row("Bring", `<ul class="cp-bring">${info.bring.map(b => `<li>${esc(b)}</li>`).join("")}</ul>`) : ""}
        ${info.note ? row("From your coach", esc(info.note)) : ""}
        ${row("Questions", `<a href="messages.html">Message your coach</a>`)}</section>`;
}

async function init() {
    const loading = document.getElementById("campLoading"), list = document.getElementById("campList");
    const today = isoToday();
    let camps = [];
    try { camps = await listMyCampInfo(); } catch (error) {
        console.warn("Southbound: camp details didn't load.", error?.code || error);
        loading.hidden = true;
        list.innerHTML = `<div class="clients-card"><p>Couldn't load your camp. Check your connection and try again.</p></div>`;
        return;
    }
    loading.hidden = true;
    const open = camps.filter(c => !campOver(c, today)).sort((a, b) => (a.startDate || "").localeCompare(b.startDate || ""));
    const first = pickCamp(camps, today);
    list.innerHTML = first ? open.map(c => campHtml(c, today)).join("")
        : `<div class="clients-card"><p>No camp right now. Your coach will add the details here.</p></div>`;
}

if (typeof document !== "undefined") init();
