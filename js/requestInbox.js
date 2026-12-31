/* ==========================================
   Southbound — session requests waiting on the coach

   One card per request with Approve, Offer a time and Decline, used on the
   Coach Dashboard, the Soccer page and Schedule, so a request is answered
   wherever the coach sees it. Approve is one tap: it saves at once (still
   checked in a transaction, js/scheduling.js), and the family's email waits
   a few seconds so Undo can stop it.
========================================== */

import { respondToRequest, syncSlotBookings, undoApproval, offerTime, getCoachAvailability, SESSION_TYPES, DAY_NAMES } from "./scheduling.js";
import { bookedCounts } from "./slotBookings.js";
import { clashes, isGroup, playerLabel, datedTimes } from "./soccerBooking.js";
import { sendBookingResponseEmail, holdBookingResponseEmail } from "./emailNotify.js";
import { sbAlert, sbConfirm, sbPrompt, sbChoose, toast, friendlyError } from "./ui.js";
import { esc, dayText, timeText, rangeText, kindText, joined } from "./bookingWords.js";

const UNDO_MS = 7000;
const localToday = () => new Date().toLocaleDateString("en-CA");
const first = name => String(name || "").trim().split(/\s+/)[0] || "They";
const typeName = v => v === "soccer" ? "" : SESSION_TYPES.find(t => t.value === v)?.label || "";

function whenLines(r) {
    const dates = [...(r.dates || [])].sort();
    return {
        big: joined(dates[0] ? dayText(dates[0]) : "", timeText(r.startTime)),
        more: dates.length > 1 ? `${dates.length} weeks, ${DAY_NAMES[r.dayOfWeek]}s until ${dayText(dates.at(-1))}` : ""
    };
}

export function requestCardHtml(r, all, today = localToday()) {
    const when = whenLines(r);
    const date = [...(r.dates || [])].sort()[0];
    const already = bookedCounts(all, today)[r.slotId]?.[date] || 0;
    const cap = r.capacity || 1;
    const who = playerLabel(r);
    const isNew = !all.some(x => x.clientUid === r.clientUid && x.status === "approved");
    const clash = clashes(r, all)[0];
    const warn = already >= cap ? "This time is already full."
        : clash ? `Overlaps ${playerLabel(clash.request)}, ${dayText(clash.date)} at ${timeText(clash.request.startTime)}.` : "";
    return `
        <article class="bk-card bk-req" data-request="${esc(r.id)}">
            <div class="bk-req-top"><span class="bk-av" aria-hidden="true">${esc(who.slice(0, 1).toUpperCase())}</span>
                <div><h3>${esc(who)}${r.playerAge ? `, ${esc(r.playerAge)}` : ""}</h3><p>${esc(joined(r.playerName && r.playerName !== r.clientName ? `Asked by ${r.clientName}` : "", isNew ? "First session" : ""))}</p></div></div>
            <p class="bk-title">${esc(when.big)}</p>
            <p>${esc(joined(cap > 1 ? `Group, ${Math.min(already + 1, cap)} of ${cap} with ${first(who)}` : kindText(r), r.label, typeName(r.sessionType), r.place))}</p>
            ${when.more ? `<p>${esc(when.more)}</p>` : ""}
            ${r.clientNote ? `<p class="bk-quote">${esc(r.clientNote)}</p>` : ""}
            ${warn ? `<p class="bk-warn">${esc(warn)}</p>` : ""}
            <button type="button" class="bk-btn" data-do="approve">Approve</button>
            <div class="bk-row"><button type="button" class="bk-btn is-quiet" data-do="offer">Offer a time</button><button type="button" class="bk-btn is-quiet" data-do="decline">Decline</button></div>
        </article>`;
}

/**
 * Draws the waiting requests into `root`. `requests` is every request with
 * this coach (booked ones give the spots and overlaps). `onChange` runs after
 * an answer so the page can reload. Returns how many are waiting.
 */
export function renderRequestInbox(root, requests, { coachName = "", onChange = () => {} } = {}) {
    const all = requests || [];
    const waiting = all.filter(r => r.status === "requested")
        .sort((a, b) => String((a.dates || [])[0] || "").localeCompare(String((b.dates || [])[0] || "")) || String(a.startTime).localeCompare(String(b.startTime)));
    const today = localToday();
    root.innerHTML = waiting.map(r => requestCardHtml(r, all, today)).join("");
    root.onclick = async event => {
        const btn = event.target.closest("[data-do]");
        const r = btn && waiting.find(x => x.id === btn.closest("[data-request]").dataset.request);
        if (!r) return;
        const card = btn.closest("[data-request]");
        const buttons = [...card.querySelectorAll("button")];
        buttons.forEach(b => { b.disabled = true; });
        try { if (await answerRequest(btn.dataset.do, r, all, { coachName, onChange })) await onChange(); }
        finally { buttons.forEach(b => { b.disabled = false; }); }
    };
    return waiting.length;
}

// One answer ("approve", "offer" or "decline"). True when something changed: reload then.
export const answerRequest = (what, r, all, { coachName = "", onChange = () => {} } = {}) => ({ approve, offer, decline })[what](r, all, coachName, onChange);

const emailFor = (r, coachName, extra) => ({
    clientEmail: r.clientEmail, clientName: r.clientName, coachName: coachName || "Your coach", playerName: r.playerName,
    sessionType: SESSION_TYPES.find(t => t.value === r.sessionType)?.label || "Session", label: r.label, dayLabel: DAY_NAMES[r.dayOfWeek],
    startTime: timeText(r.startTime), endTime: timeText(r.endTime), dates: r.dates, place: r.place, bring: r.bring, ...extra
});

// Each returns true when something changed.
async function approve(r, all, coachName, onChange) {
    const clash = clashes(r, all)[0];
    if (clash && !(await sbConfirm(`${playerLabel(clash.request)} is booked ${dayText(clash.date)}, ${rangeText(clash.request)}. That runs into this one.`, { title: "You're already booked then", confirmLabel: "Approve anyway", cancelLabel: "Go back" }))) return false;
    try {
        await syncSlotBookings();
        await respondToRequest(r.id, "approved", "");
    } catch (error) {
        if (error?.code === "slot-full") await sbAlert(`Someone is already booked on ${error.dates.map(dayText).join(", ")}. Offer ${first(r.clientName)} another time instead.`, { title: "That time is taken" });
        else if (error?.code === "day-off") await sbAlert(`${error.dates.map(dayText).join(", ")} is on your days off list. Take it off the list to approve this, or offer another time.`, { title: "You marked that day off" });
        else if (error?.code === "not-waiting") toast("That request was already answered.");
        else { toast(friendlyError(error, "approve that"), { type: "error" }); return false; }
        return true;
    }
    const stopEmail = holdBookingResponseEmail(emailFor(r, coachName, { status: "approved" }), UNDO_MS);
    toast(`${playerLabel(r)} is booked, ${whenLines(r).big}`, {
        duration: UNDO_MS, action: {
            label: "Undo", onClick: async () => {
                stopEmail();
                try { await undoApproval(r.id); toast("Back to waiting."); }
                catch (error) {
                    toast(error?.code === "permission-denied" ? "Undo needs the latest database rules. The session is still booked." : friendlyError(error, "undo that"), { type: "error" });
                    if (error?.code === "permission-denied") sendBookingResponseEmail(emailFor(r, coachName, { status: "approved" }));
                }
                onChange();
            }
        }
    });
    return true;
}

async function decline(r, all, coachName) {
    const note = await sbPrompt("Optional. They see it in the app and in the email.", { title: `Decline ${playerLabel(r)}'s request?`, placeholder: "That week is full, sorry.", multiline: true, maxLength: 1000, confirmLabel: "Decline" });
    if (note === null) return false;
    try { await respondToRequest(r.id, "denied", note); }
    catch (error) { toast(friendlyError(error, "decline that"), { type: "error" }); return false; }
    sendBookingResponseEmail(emailFor(r, coachName, { status: "denied", coachNote: note })).catch(() => {});
    toast("Declined.");
    return true;
}

async function offer(r, all, coachName) {
    let avail;
    try { avail = await getCoachAvailability(r.coachUid); }
    catch (error) { toast(friendlyError(error, "load your open times"), { type: "error" }); return false; }
    const today = localToday();
    const now = new Date();
    const group = isGroup(r);
    const open = datedTimes({
        slots: [...avail.slots, ...avail.events], blackoutDates: avail.blackoutDates, bookedCounts: bookedCounts(all, today),
        mine: all.filter(x => x.clientUid === r.clientUid), today, nowHHMM: `${now.getHours()}:${now.getMinutes()}`, days: group ? 200 : 21
    }).filter(t => t.state === "open" && isGroup(t.slot) === group && !clashes({ ...t.slot, id: r.id, slotId: t.slot.id, dates: [t.date] }, all).length
        && !(t.slot.id === r.slotId && (r.dates || []).includes(t.date))).slice(0, 8);
    if (!open.length) { await sbAlert("You have no other open times in the next three weeks. Post one on Schedule first, or decline with a note.", { title: "Nothing to offer" }); return false; }
    const key = await sbChoose("They get an email and can take it with one tap.", {
        title: `Offer ${first(playerLabel(r))} another time`, stack: true, className: "bk-offer", cancelLabel: "Go back",
        choices: open.map(t => ({ value: t.key, label: joined(dayText(t.date), timeText(t.slot.startTime)) }))
    });
    const pick = open.find(t => t.key === key);
    if (!pick) return false;
    try { await offerTime(r.id, { slotId: pick.slot.id, date: pick.date }); }
    catch (error) {
        toast(error?.code === "permission-denied" ? "Offering a time needs the latest database rules. Nothing was sent." : friendlyError(error, "send that"), { type: "error" });
        return false;
    }
    sendBookingResponseEmail(emailFor(r, coachName, { status: "denied", offer: joined(dayText(pick.date), rangeText(pick.slot)) })).catch(() => {});
    toast(`Offered ${joined(dayText(pick.date), timeText(pick.slot.startTime))}.`);
    return true;
}
