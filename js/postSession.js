/* ==========================================
   Southbound — Post a session (coach)

   One form for a one-date session or a weekly open time, new or being
   changed. Saves through js/scheduling.js savePostedSession; the checks are
   cleanSession in js/soccerBooking.js (pure, unit-tested).
========================================== */

import { savePostedSession, SESSION_TYPES, DAY_NAMES } from "./scheduling.js";
import { cleanSession, lengthOf } from "./soccerBooking.js";
import { friendlyError } from "./ui.js";
import { esc } from "./bookingWords.js";

const LENGTHS = [30, 45, 60, 90, 120];
const localToday = () => new Date().toLocaleDateString("en-CA");

/**
 * Resolves to { slot, published } once saved, or null when closed.
 *   slot          the one being changed (null = a new one)
 *   blackoutDates the coach's days off (a one-date session can't be on one)
 *   canPublish    the admin coach may put a group session on the website
 *   booked        how many are booked on it already
 *   places        fields used before, last one first
 */
export function openPostSession({ slot = null, blackoutDates = [], canPublish = false, booked = 0, places = [] } = {}) {
    const opener = document.activeElement;
    const oneDate = slot ? Boolean(slot.date) : true;
    const length = slot ? lengthOf(slot) : 60;
    const lengths = LENGTHS.includes(length) ? LENGTHS : [...LENGTHS, length].sort((a, b) => a - b);
    const field = (label, inner, hint = "") => `<label class="bk-field"><span>${label}</span>${inner}${hint ? `<small>${hint}</small>` : ""}</label>`;
    const text = (name, value, max, placeholder = "") => `<input type="text" name="${name}" maxlength="${max}" value="${esc(value || "")}" placeholder="${esc(placeholder)}" autocomplete="off">`;
    const radio = (name, value, label, on) => `<label class="bk-pick"><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""}><span>${label}</span></label>`;
    const d = document.createElement("dialog");
    d.className = "sb-dialog bk-dialog";
    d.setAttribute("aria-labelledby", "bkPostTitle");
    d.innerHTML = `
        <form class="sb-dialog-form" novalidate>
            <h2 class="sb-dialog-title" id="bkPostTitle">${slot ? "Change this session" : "Post a session"}</h2>
            ${booked ? `<p class="bk-warn">${booked} booked already. They keep the details they booked with, so message them if the day, time or place changes.</p>` : ""}
            <fieldset class="bk-picks is-two"${slot ? " hidden" : ""}><legend class="sr-only">How often</legend>${radio("mode", "date", "One date", oneDate)}${radio("mode", "weekly", "Every week", !oneDate)}</fieldset>
            <fieldset class="bk-picks is-two"><legend class="sr-only">Kind of session</legend>${radio("kind", "group", "Group", slot ? slot.capacity > 1 : true)}${radio("kind", "solo", "One-on-one", slot ? !(slot.capacity > 1) : false)}</fieldset>
            ${field("What it's called", text("label", slot?.label, 80, "Finishing and first touch"))}
            <div class="bk-two">
                <div data-when="date">${field("Date", `<input type="date" name="date" min="${localToday()}" value="${esc(slot?.date || "")}">`)}</div>
                <div data-when="weekly">${field("Day", `<select name="dayOfWeek">${DAY_NAMES.map((n, i) => `<option value="${i}"${i === (slot?.dayOfWeek ?? 2) ? " selected" : ""}>${n}</option>`).join("")}</select>`)}</div>
                ${field("Starts", `<input type="time" name="startTime" value="${esc(slot?.startTime || "")}">`)}
            </div>
            <fieldset class="bk-picks"><legend>How long</legend>${lengths.map(n => radio("length", n, `${n} min`, n === length)).join("")}</fieldset>
            <div class="bk-two" data-group>${field("Spots", `<input type="number" inputmode="numeric" name="capacity" min="2" max="200" value="${slot?.capacity > 1 ? slot.capacity : 8}">`)}${field("Ages", text("ages", slot?.ages, 40, "U11 to U13"))}</div>
            ${field("Where", `<input type="text" name="place" maxlength="120" list="bkPlaces" value="${esc(slot ? slot.place || "" : places[0] || "")}" placeholder="Field name" autocomplete="off"><datalist id="bkPlaces">${places.map(p => `<option value="${esc(p)}">`).join("")}</datalist>`)}
            <div class="bk-two is-uneven">${field("Price", text("price", slot?.price, 40, "$ each"))}${field("What to bring", text("bring", slot?.bring, 120, "Ball, water"))}</div>
            <details class="bk-more"${slot && slot.sessionType !== "soccer" ? " open" : ""}><summary>Not soccer?</summary>${field("Type", `<select name="sessionType">${SESSION_TYPES.map(t => `<option value="${t.value}"${t.value === (slot?.sessionType || "soccer") ? " selected" : ""}>${t.label}</option>`).join("")}</select>`)}</details>
            ${canPublish ? `<label class="bk-switch" data-public><span><b>Show on the website</b><small>Anyone can see the date, place, price and spots left. Never who is booked.</small></span><input type="checkbox" name="isPublic" role="switch"${!slot || slot.isPublic ? " checked" : ""}></label>` : ""}
            <p class="bk-error" role="alert" hidden></p>
            <div class="sb-dialog-actions"><button type="button" class="sb-btn sb-btn-secondary" data-close>Cancel</button><button type="submit" class="sb-btn sb-btn-primary">${slot ? "Save" : "Post it"}</button></div>
        </form>`;
    document.body.appendChild(d);
    const form = d.querySelector("form");
    const err = d.querySelector(".bk-error");
    const sync = () => {
        const data = new FormData(form);
        d.querySelectorAll("[data-when]").forEach(el => { el.hidden = el.dataset.when !== data.get("mode"); });
        d.querySelector("[data-group]").hidden = data.get("kind") !== "group";
        const pub = d.querySelector("[data-public]");
        if (pub) pub.hidden = data.get("mode") !== "date" || data.get("kind") !== "group";
    };
    form.addEventListener("change", sync);
    sync();
    return new Promise(resolve => {
        let result = null;
        const fail = words => { err.textContent = words; err.hidden = false; };
        d.addEventListener("close", () => { d.remove(); if (opener instanceof HTMLElement) opener.focus(); resolve(result); });
        d.querySelector("[data-close]").addEventListener("click", () => d.close());
        form.addEventListener("submit", async event => {
            event.preventDefault();
            const data = Object.fromEntries(new FormData(form));
            const { slot: clean, error } = cleanSession({ ...data, capacity: data.kind === "solo" ? 1 : Math.max(2, Number(data.capacity) || 2), ages: data.kind === "solo" ? "" : data.ages, isPublic: canPublish && data.isPublic === "on" }, localToday());
            if (error) return fail(error);
            if (clean.date && blackoutDates.includes(clean.date)) return fail("That's on your days off list. Take it off the list first, or pick another date.");
            if (booked > clean.capacity) return fail(`${booked} are booked already, so it needs at least ${booked} spots.`);
            const btn = form.querySelector('button[type="submit"]');
            btn.disabled = true;
            err.hidden = true;
            try {
                result = await savePostedSession(slot ? { ...clean, active: slot.active !== false } : clean, slot?.id || "");
                d.close();
            } catch (e) {
                console.error("Posting a session failed:", e);
                btn.disabled = false;
                fail(friendlyError(e, "save that"));
            }
        });
        d.showModal();
    });
}
