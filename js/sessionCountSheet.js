/* ==========================================
   Southbound — session count sheet

   Pick the dates of a pay period and see what was coached
   (js/sessionCounts.js). Eddie opens it on a coach's page (My Coaches);
   the coach opens the same numbers for themselves on their Today.
========================================== */

import { countSessions, countText, hoursText, rangeFor, rowText } from "./sessionCounts.js";
import { esc } from "./homeworkView.js";
import { toast } from "./ui.js";
import { icon } from "./icons.js";

const RANGES = [["month", "This month"], ["last-month", "Last month"], ["two-weeks", "Last 14 days"]];

export function openSessionCount({ name, requests, logs }) {
    const st = { range: "month", ...rangeFor("month") };
    const dialog = document.createElement("dialog");
    dialog.className = "sb-dialog hs-dialog";
    dialog.setAttribute("aria-labelledby", "ctTitle");
    dialog.innerHTML = `<div class="hs-sheet"><div class="hs-head"><h2 id="ctTitle" tabindex="-1">Sessions coached</h2><button type="button" class="hs-x" data-close aria-label="Close">${icon("close")}</button></div>
        <div class="hs-body"><p class="hs-lead">${esc(name)}</p>
            <div class="hs-chips ct-ranges" role="group" aria-label="Dates">${RANGES.map(([id, label]) => `<button type="button" class="hs-chip" data-range="${id}">${label}</button>`).join("")}</div>
            <div class="ct-dates"><label class="hs-field">From<input type="date" class="sb-dialog-input" name="from"></label><label class="hs-field">To<input type="date" class="sb-dialog-input" name="to"></label></div>
            <div class="ct-out" aria-live="polite"></div></div>
        <div class="hs-foot"><button type="button" class="sb-btn sb-btn-primary hs-go" data-copy>Copy the list</button></div></div>`;
    const $ = s => dialog.querySelector(s);
    let count = null;
    const draw = () => {
        dialog.querySelectorAll("[data-range]").forEach(b => { const on = b.dataset.range === st.range; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
        $("[name=from]").value = st.from; $("[name=to]").value = st.to;
        const bad = !st.from || !st.to || st.from > st.to;
        count = bad ? null : countSessions({ requests, logs, from: st.from, to: st.to });
        $("[data-copy]").disabled = !count?.total;
        const notes = count ? [
            count.unlogged && count.logsKnown ? `${count.unlogged} not wrapped up yet. They count, but nobody has marked who came.` : "",
            count.noLength ? `${count.noLength} with no end time, so the hours leave ${count.noLength === 1 ? "it" : "them"} out.` : "",
            count.late.length ? `${count.late.length} cancelled late and not counted.` : "",
            count.logsKnown ? "" : "Couldn't check for cancelled sessions, so this may count some that didn't happen. The latest Firestore rules need publishing."
        ].filter(Boolean) : [];
        $(".ct-out").innerHTML = bad ? `<p class="hs-none">Pick a start date before the end date.</p>` : `
            <div class="ct-nums"><div><b>${count.total}</b><span>Sessions</span></div><div><b>${count.group}</b><span>Group</span></div><div><b>${count.solo}</b><span>1-on-1</span></div><div><b>${esc(hoursText(count.minutes))}</b><span>Total</span></div></div>
            ${notes.map(n => `<p class="hs-lead">${esc(n)}</p>`).join("")}
            ${count.total ? `<ul class="ct-list">${count.sessions.map(s => `<li><b>${esc(s.label || (s.group ? "Group session" : s.people[0].name))}</b><small>${esc(rowText(s))}</small></li>`).join("")}</ul>` : `<p class="hs-none">No sessions finished in these dates.</p>`}`;
    };
    dialog.addEventListener("click", async e => {
        if (e.target === dialog || e.target.closest("[data-close]")) return dialog.close();
        const r = e.target.closest("[data-range]");
        if (r) { Object.assign(st, { range: r.dataset.range }, rangeFor(r.dataset.range)); return draw(); }
        if (e.target.closest("[data-copy]")) {
            try { await navigator.clipboard.writeText(countText(count, { name, from: st.from, to: st.to })); toast("List copied."); }
            catch { toast("Couldn't copy on this device.", { type: "error" }); }
        }
    });
    dialog.addEventListener("change", e => { if (e.target.name === "from" || e.target.name === "to") { st[e.target.name] = e.target.value; st.range = ""; draw(); } });
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    draw();
    dialog.showModal();
    $("h2").focus();
}
