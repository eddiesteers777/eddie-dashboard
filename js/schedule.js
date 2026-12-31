/* ==========================================
   Southbound — Schedule

   Two roles on one page, same pattern as clients.js: "My
   Availability" (this account as a coach, publishing weekly slots
   and responding to requests) and "Book a Session" (this account as
   a client, requesting time from a coach who's already linked them).
========================================== */

import { listenForAuth } from "./auth.js";
import { sbAlert, sbConfirm, toast, friendlyError } from "./ui.js";
import { listMyCoaches } from "./coachAccess.js";
import { cachedRole } from "./role.js";
import {
    SESSION_TYPES, DAY_NAMES,
    getCoachAvailability, removeAvailabilitySlot, toggleAvailabilitySlot, removeEvent,
    addBlackoutDate, removeBlackoutDate,
    generateWeeklyDates, requestBooking, listMyBookingRequests, listRequestsForMyClients,
    cancelBookingRequest, syncSlotBookings,
    joinGroupNews, tellGroupNews, joinWaitlist, leaveWaitlist, listMyWaitlist, listWaitlistForCoach
} from "./scheduling.js";
import { bookedCounts } from "./slotBookings.js";
import { datedTimes, groupTimes, soloDays, usualSlot, isGroup, isLateCancel, slotOn, knownPlayers, cleanPlayer, openDates, playerLabel, ANY_GROUP } from "./soccerBooking.js";
import { rangeText, lengthText, kindText, joined, mapsUrl, factsHtml } from "./bookingWords.js";
import { renderRequestInbox } from "./requestInbox.js";
import { openPostSession } from "./postSession.js";
import { listMyHomework } from "./homework.js";
import { sortForClient, progress as hwProgress } from "./homeworkModel.js";
import { can } from "./navAccess.js";
import { clientSessions, statusLabel, CANCELLED } from "./sessionModel.js";
import { hasReport, reportHtml } from "./sessionReport.js";
import { weekDays, weekStartOf, addDays, weekCounts, monthDays, addMonths } from "./scheduleWeek.js";
import { clientWeek, clientWeekLine } from "./soccerWeek.js";
import { listMyPlans, savePlan } from "./sessionPlans.js";
import { planKey, planMatches, clientsOf, parseLine, totalMinutes } from "./sessionPlanModel.js";
import { sendBookingRequestEmail, sendBookingCancelledEmail, sendGroupPostedEmail } from "./emailNotify.js";
import { soccerProgress } from "./soccerProgress.js";

let currentUser = null;
let myCoaches = [];
let selectedCoachUid = null;

const signedOutEl = document.getElementById("scheduleSignedOut");
const signedInEl = document.getElementById("scheduleSignedIn");

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatDateShort(dateStr) {
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function formatTime(t) {
    if (!t) return "";
    const [h, m] = t.split(":").map(Number);
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

function typeLabel(value) {
    return SESSION_TYPES.find(t => t.value === value)?.label || value;
}

async function hydrateIcons() {
    await import("./icons.js").then(m => m.hydrate());
}

// ---- Tabs ----
// selectTab is also called on load if the page was opened with
// ?tab=availability (see bottom of file) -- js/coach.html links here
// directly to a specific tab instead of duplicating this page's UI.
function selectTab(tabName) {
    const tab = document.querySelector(`.clients-tab[data-tab="${tabName}"]`);
    if (!tab) return;
    document.querySelectorAll(".clients-tab").forEach(t => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".clients-panel").forEach(panel => {
        panel.hidden = panel.dataset.panel !== tabName;
    });
}

document.querySelectorAll(".clients-tab").forEach(tab => {
    tab.addEventListener("click", () => selectTab(tab.dataset.tab));
});

// Setting open times is a coach job: a client lands straight on
// "Book a Session", a coach on their availability and requests. Uses the role remembered
// on this device (js/role.js) so there's no flash, then confirms it
// against the real profile once that loads.
const introEl = document.getElementById("scheduleIntro");
function setScheduleView(isCoach) {
    // Each account only uses one side: the coach sets times and answers
    // requests, a client books. So no tab bar for either, except a coach
    // who books sessions of their own too.
    document.querySelector(".clients-tabs").hidden = !(isCoach && can("client+sessions"));
    // A client's tab and menus call it Sessions (Phase 8).
    document.getElementById("scheduleTitle").textContent = isCoach ? "Schedule" : "Soccer";
    document.title = `${isCoach ? "Schedule" : "Soccer"} | Southbound Coaching`;
    introEl.textContent = isCoach
        ? "Answer requests, post sessions, and block off dates."
        : "Your next session, and booking another.";
    selectTab(isCoach ? "availability" : "book");
}
setScheduleView(cachedRole() === "coach");

// ==========================================
// Coach: availability
// ==========================================

const eventsList = document.getElementById("eventsList");
const slotsList = document.getElementById("slotsList");
const slotsEmptyMsg = document.getElementById("slotsEmptyMsg");
const blackoutForm = document.getElementById("blackoutForm");
const blackoutList = document.getElementById("blackoutList");
const requestsList = document.getElementById("requestsList");
const waitingList = document.getElementById("waitingList");
const requestsEmptyMsg = document.getElementById("requestsEmptyMsg");

// One posted session: a one-date one, or a weekly time.
function postedHtml(slot, booked) {
    const when = slot.date ? formatDateShort(slot.date) : `${DAY_NAMES[slot.dayOfWeek]}s`;
    return `
        <article class="bk-posted-row${slot.active === false ? " is-paused" : ""}" data-slot-id="${escapeHtml(slot.id)}">
            <div><b>${escapeHtml(joined(when, formatTime(slot.startTime)))}</b>
                <span>${escapeHtml(joined(slot.label || kindText(slot), slot.label ? kindText(slot) : "", lengthText(slot), slot.sessionType === "soccer" ? "" : typeLabel(slot.sessionType)))}</span>
                <span>${escapeHtml(joined(slot.date && isGroup(slot) ? `${booked} of ${slot.capacity} booked` : isGroup(slot) ? `${slot.capacity} spots` : slot.date && booked ? "Booked" : "", slot.place || "No place set", slot.price, slot.isPublic ? "On the website" : "", slot.active === false ? "Paused" : ""))}</span></div>
            <div class="bk-posted-acts"><button type="button" class="clients-btn-secondary" data-do="edit">Edit</button>${slot.date ? "" : `<button type="button" class="clients-btn-secondary" data-do="toggle">${slot.active === false ? "Turn on" : "Pause"}</button>`}<button type="button" class="clients-btn-secondary" data-do="remove">Remove</button></div>
        </article>`;
}

// ---- Coach: the week at a glance ----
// What the coach has so far (open times, days off, requests); the grid
// redraws whenever any of them loads (js/scheduleWeek.js).
const coachWeek = { slots: [], events: [], counts: {}, blackoutDates: [], requests: [], plans: [], start: "", view: "week", month: "", pickedDay: "" };

// Booked sessions of one day, one per open time (a group is one session).
function planGroups(day) {
    const groups = new Map();
    for (const it of day.items) {
        if (it.kind !== "booked") continue;
        const key = planKey({ slotId: it.slotId, bookingId: it.requestId });
        const id = `${key}|${it.startTime}`;
        const g = groups.get(id) || { key, date: day.date, startTime: it.startTime, endTime: it.endTime, label: it.label || "", clientUids: [] };
        if (it.clientUid && !g.clientUids.includes(it.clientUid)) g.clientUids.push(it.clientUid);
        groups.set(id, g);
    }
    return [...groups.values()];
}

// Month view: one tile per day with how many sessions, requests and open
// times it holds. Tap a day to see its list (and its sessions, if any).
function renderCoachMonth(today) {
    const cells = monthDays({ month: coachWeek.month, slots: [...coachWeek.slots, ...coachWeek.events], blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests });
    const inMonth = cells.filter(c => c.inMonth);
    const sum = inMonth.reduce((n, c) => ({ booked: n.booked + c.booked, asked: n.asked + c.asked, open: n.open + c.open }), { booked: 0, asked: 0, open: 0 });
    const name = new Date(`${coachWeek.month}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    document.getElementById("schedWeekSum").textContent = `${name} · ${sum.booked} booked · ${sum.asked} asked · ${sum.open} open`;
    document.getElementById("schedWeekNow").disabled = coachWeek.month === today.slice(0, 7);
    const heads = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<span class="sched-mh">${d}</span>`).join("");
    const tiles = cells.map(c => {
        const bits = [c.booked && `${c.booked} booked`, c.asked && `${c.asked} asked`, c.open && `${c.open} open`].filter(Boolean);
        const kind = c.dayOff ? " is-off" : c.booked ? " has-booked" : c.asked ? " has-asked" : c.open ? " has-open" : "";
        return `<button type="button" class="sched-mday${kind}${c.inMonth ? "" : " is-other"}${c.date === today ? " is-today" : ""}${c.date === coachWeek.pickedDay ? " is-picked" : ""}" data-date="${c.date}" aria-label="${escapeHtml(formatDateShort(c.date))}${bits.length ? ": " + bits.join(", ") : c.dayOff ? ": day off" : ""}"><b>${Number(c.date.slice(8))}</b><span>${c.dayOff ? "Off" : escapeHtml(bits.join(" · "))}</span></button>`;
    }).join("");
    document.getElementById("schedMonth").innerHTML = heads + tiles;
    renderMonthDay();
}

function renderMonthDay() {
    const box = document.getElementById("schedMonthDay");
    const date = coachWeek.pickedDay;
    box.hidden = !date;
    if (!date) return;
    const day = weekDays({ weekStart: weekStartOf(date), slots: [...coachWeek.slots, ...coachWeek.events], blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests }).find(d => d.date === date);
    const label = { soccer: "Soccer", running: "Running", strength: "Strength", general: "Session" };
    const rows = (day?.items || []).map(it => {
        const type = it.label || label[it.sessionType] || typeLabel(it.sessionType) || "";
        const who = it.kind === "open" ? `Open${it.capacity > 1 ? ` · ${it.spotsLeft} of ${it.capacity} left` : ""}` : it.who;
        const body = `<span class="sched-ev-time">${escapeHtml(formatTime(it.startTime))}</span><span class="sched-ev-who">${escapeHtml(who)}</span><span class="sched-ev-type">${escapeHtml(type)}</span>`;
        return it.clientUid && it.kind !== "open" ? `<a class="sched-ev is-${it.kind}" href="client.html?uid=${encodeURIComponent(it.clientUid)}&tab=sessions">${body}</a>` : `<div class="sched-ev is-${it.kind}">${body}</div>`;
    }).join("");
    box.innerHTML = `<h3>${escapeHtml(formatDateShort(date))}</h3>${rows || `<p class="sched-day-none">${day?.dayOff ? "Day off." : "Nothing on this day."}</p>`}`;
}

document.getElementById("schedMonth")?.addEventListener("click", event => {
    const tile = event.target.closest("[data-date]");
    if (!tile) return;
    coachWeek.pickedDay = coachWeek.pickedDay === tile.dataset.date ? "" : tile.dataset.date;
    renderCoachWeek();
});

document.querySelectorAll(".sched-view [data-view]").forEach(btn => btn.addEventListener("click", () => {
    coachWeek.view = btn.dataset.view;
    coachWeek.pickedDay = "";
    renderCoachWeek();
}));

function renderCoachWeek() {
    const el = document.getElementById("schedWeek");
    if (!el) return;
    const today = localToday();
    if (!coachWeek.start) coachWeek.start = weekStartOf(today);
    if (!coachWeek.month) coachWeek.month = today.slice(0, 7);
    const monthView = coachWeek.view === "month";
    el.hidden = monthView;
    document.getElementById("schedMonth").hidden = !monthView;
    document.querySelectorAll(".sched-view [data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === coachWeek.view)));
    document.getElementById("schedPrev").setAttribute("aria-label", monthView ? "Previous month" : "Previous week");
    document.getElementById("schedNext").setAttribute("aria-label", monthView ? "Next month" : "Next week");
    document.getElementById("schedWeekNow").textContent = monthView ? "This month" : "This week";
    document.getElementById("schedWeekTitle").textContent = monthView ? "Your month" : "Your week";
    if (monthView) { renderCoachMonth(today); return; }
    document.getElementById("schedMonthDay").hidden = true;
    const days = weekDays({ weekStart: coachWeek.start, slots: [...coachWeek.slots, ...coachWeek.events], blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests });
    const n = weekCounts(days);
    const end = addDays(coachWeek.start, 6);
    const range = `${formatDateShort(coachWeek.start).replace(/^\w+, /, "")} – ${formatDateShort(end).replace(/^\w+, /, "")}`;
    document.getElementById("schedWeekSum").textContent = `${range} · ${n.booked} booked · ${n.asked} asked · ${n.open} open`;
    document.getElementById("schedWeekNow").disabled = coachWeek.start === weekStartOf(today);
    const label = { soccer: "Soccer", running: "Running", strength: "Strength", general: "Session" };
    el.innerHTML = days.map(day => {
        const dayName = new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" });
        const num = Number(day.date.slice(8));
        const items = day.items.map(it => {
            const type = it.label || label[it.sessionType] || typeLabel(it.sessionType) || "";
            const who = it.kind === "open" ? `Open${it.capacity > 1 ? ` · ${it.spotsLeft} of ${it.capacity} left` : ""}` : it.who;
            const body = `<span class="sched-ev-time">${escapeHtml(formatTime(it.startTime))}</span><span class="sched-ev-who">${escapeHtml(who)}</span><span class="sched-ev-type">${escapeHtml(type)}</span>`;
            return it.clientUid && it.kind !== "open"
                ? `<a class="sched-ev is-${it.kind}" href="client.html?uid=${encodeURIComponent(it.clientUid)}&tab=sessions">${body}</a>`
                : `<div class="sched-ev is-${it.kind}">${body}</div>`;
        }).join("");
        const plans = day.date < today ? "" : planGroups(day).map(g => {
            const has = coachWeek.plans.some(p => planMatches(p, { slotId: g.key, date: g.date }));
            return `<button type="button" class="sched-plan${has ? " has" : ""}" data-plan-key="${escapeHtml(g.key)}" data-plan-date="${escapeHtml(g.date)}" data-plan-time="${escapeHtml(g.startTime || "")}">${has ? "Plan attached" : "Attach plan"} · ${escapeHtml(formatTime(g.startTime))}</button>`;
        }).join("");
        return `
            <div class="sched-day${day.date === today ? " is-today" : ""}${day.dayOff ? " is-off" : ""}${day.date < today ? " is-past" : ""}">
                <div class="sched-day-head"><span>${escapeHtml(dayName)}</span><b>${num}</b>${day.dayOff ? `<em>Day off</em>` : ""}</div>
                ${items || (day.dayOff ? "" : `<p class="sched-day-none">Nothing</p>`)}
                ${plans}
            </div>`;
    }).join("");
}

document.getElementById("schedWeek").addEventListener("click", async event => {
    const btn = event.target.closest("[data-plan-key]");
    if (!btn) return;
    const day = weekDays({ weekStart: coachWeek.start, slots: [...coachWeek.slots, ...coachWeek.events], blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests }).find(d => d.date === btn.dataset.planDate);
    const g = day && planGroups(day).find(x => x.key === btn.dataset.planKey && (x.startTime || "") === btn.dataset.planTime);
    if (!g) return;
    const existing = coachWeek.plans.find(p => planMatches(p, { slotId: g.key, date: g.date })) || null;
    const { openPlanDialog } = await import("./sessionPlanCoach.js");
    const result = await openPlanDialog({ session: { ...g, timeText: `${formatTime(g.startTime)}${g.endTime ? "–" + formatTime(g.endTime) : ""}` }, existing });
    if (result) refreshPlans();
});

async function refreshPlans() {
    if (!currentUser) return;
    try { coachWeek.plans = await listMyPlans("coach"); } catch (error) { console.warn("Southbound: couldn't load session plans.", error); return; }
    renderCoachWeek();
    // Someone booked after the plan was attached? Keep who can see it current.
    const today = localToday();
    for (const p of coachWeek.plans.filter(x => x.date >= today)) {
        const now = clientsOf(coachWeek.requests, p.key, p.date);
        const had = [...(p.clientUids || [])].sort().join(",");
        if (coachWeek.requests.length && now.length && now.slice().sort().join(",") !== had) {
            savePlan({ ...p, clientUids: now }).catch(error => console.warn("Southbound: couldn't update a session plan's guest list.", error));
        }
    }
}

document.querySelectorAll("[data-week-step]").forEach(btn => btn.addEventListener("click", () => {
    const step = Number(btn.dataset.weekStep);
    if (coachWeek.view === "month") {
        coachWeek.month = addMonths(coachWeek.month || localToday().slice(0, 7), step);
        coachWeek.pickedDay = "";
    } else {
        if (!coachWeek.start) coachWeek.start = weekStartOf(localToday());
        coachWeek.start = addDays(coachWeek.start, 7 * step);
    }
    renderCoachWeek();
}));
document.getElementById("schedWeekNow").addEventListener("click", () => {
    coachWeek.start = weekStartOf(localToday());
    coachWeek.month = localToday().slice(0, 7);
    coachWeek.pickedDay = "";
    renderCoachWeek();
});
async function refreshAvailability() {
    if (!currentUser) return;
    const { slots, events, blackoutDates, bookedCounts: counts } = await getCoachAvailability(currentUser.uid);
    const today = localToday();
    coachWeek.slots = slots;
    coachWeek.events = events;
    coachWeek.counts = counts;
    coachWeek.blackoutDates = blackoutDates;
    renderCoachWeek();

    slotsEmptyMsg.hidden = slots.length > 0;
    slotsList.innerHTML = [...slots].sort((a, b) => ((a.dayOfWeek + 6) % 7) - ((b.dayOfWeek + 6) % 7) || a.startTime.localeCompare(b.startTime)).map(slot => postedHtml(slot, 0)).join("");
    const coming = events.filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    document.getElementById("eventsListWrap").hidden = !coming.length;
    eventsList.innerHTML = coming.map(e => postedHtml(e, counts[e.id]?.[e.date] || 0)).join("");

    blackoutList.innerHTML = "";
    for (const dateStr of blackoutDates) {
        const chip = document.createElement("span");
        chip.className = "sched-blackout-chip";
        chip.innerHTML = `${escapeHtml(formatDateShort(dateStr))} <button type="button" aria-label="Remove blackout date"><span data-icon="close"></span></button>`;
        chip.querySelector("button").addEventListener("click", async () => {
            await removeBlackoutDate(dateStr);
            refreshAvailability();
        });
        blackoutList.appendChild(chip);
    }

    await hydrateIcons();
}

// How many are booked on a posted session from today on.
const bookedOn = slot => Object.values(bookedCounts(coachWeek.requests, localToday())[slot.id] || {}).reduce((n, c) => n + c, 0);

async function postSession(slot = null) {
    const posted = [...coachWeek.events, ...coachWeek.slots];
    const result = await openPostSession({
        slot, blackoutDates: coachWeek.blackoutDates, canPublish: can("admin"), booked: slot ? bookedOn(slot) : 0,
        places: [...new Set(posted.map(s => s.place).filter(Boolean).reverse())]
    });
    if (!result) return;
    refreshAvailability();
    if (!result.published) await sbAlert("It's saved and your clients can book it, but the website copy didn't go through. Publish the latest database rules, then open it with Edit and save again.", { title: "Not on the website yet" });
    else toast(slot ? "Saved." : "Posted.");
    if (!slot) tellAboutGroup(result.slot).catch(error => console.warn("Southbound: couldn't email the people waiting for a group.", error));
}

// Clients who tapped "Tell me when there's a date" get one email.
async function tellAboutGroup(slot) {
    if (!isGroup(slot)) return;
    const { listMyClients } = await import("./coachAccess.js");
    const emails = new Map((await listMyClients()).map(l => [l.clientUid, l.clientEmail]));
    const told = await tellGroupNews(slot, uid => emails.get(uid), ({ clientEmail, clientName }) => sendGroupPostedEmail({
        clientEmail, clientName, coachName: currentUser.displayName || "Your coach", name: slot.label || "Group session",
        when: joined(slot.date ? formatDateShort(slot.date) : `${DAY_NAMES[slot.dayOfWeek]}s`, formatTime(slot.startTime)), place: slot.place
    }));
    if (told) { toast(`${told} ${told === 1 ? "client who asked was" : "clients who asked were"} emailed.`); refreshWaitlist(); }
}

document.querySelectorAll("[data-post]").forEach(b => b.addEventListener("click", () => postSession()));
document.querySelectorAll(".bk-posted").forEach(list => list.addEventListener("click", async event => {
    const btn = event.target.closest("[data-do]");
    const slot = btn && [...coachWeek.slots, ...coachWeek.events].find(s => s.id === btn.closest("[data-slot-id]").dataset.slotId);
    if (!slot) return;
    if (btn.dataset.do === "edit") return postSession(slot);
    try {
        if (btn.dataset.do === "toggle") await toggleAvailabilitySlot(slot.id, slot.active === false);
        else {
            const n = bookedOn(slot);
            if (!(await sbConfirm(n ? `${n} booked. Removing it doesn't cancel them or tell them. Cancel each one from their page first if it's off.` : "Nobody is booked on it.", { title: "Remove this session?", confirmLabel: "Remove", danger: true }))) return;
            await (slot.date ? removeEvent : removeAvailabilitySlot)(slot.id);
        }
    } catch (error) { toast(friendlyError(error, "change that"), { type: "error" }); }
    refreshAvailability();
}));

blackoutForm.addEventListener("submit", async event => {
    event.preventDefault();
    const input = document.getElementById("blackoutInput");
    if (!input.value) return;
    await addBlackoutDate(input.value);
    input.value = "";
    refreshAvailability();
});

// ---- Coach: requests inbox ----

async function refreshWaitlist() {
    const wrap = document.getElementById("waitlistWrap");
    const list = document.getElementById("waitlistList");
    if (!wrap || !list) return;
    let items = [];
    try { items = await listWaitlistForCoach(); } catch (error) { console.warn("Southbound: couldn't load the waitlist.", error); }
    const today = localToday();
    items = items.filter(w => w.date >= today);
    wrap.hidden = !items.length;
    document.getElementById("waitlistCount").textContent = items.length ? `(${items.length})` : "";
    list.innerHTML = items.map(w => `<div class="sched-wait" data-id="${escapeHtml(w.id)}"><div class="sched-wait-text"><strong>${escapeHtml(w.clientName || "Client")}</strong><span>${w.slotId === ANY_GROUP.id ? "Wants to hear about the next group session" : `${escapeHtml(formatDateShort(w.date))} \u00b7 ${escapeHtml(formatTime(w.startTime))}`}${w.label && w.slotId !== ANY_GROUP.id ? ` \u00b7 ${escapeHtml(w.label)}` : ""}</span></div><button type="button" class="sb-btn sb-btn-secondary" data-action="clear-wait">Clear</button></div>`).join("");
    list.querySelectorAll('[data-action="clear-wait"]').forEach(btn => btn.addEventListener("click", async () => {
        const id = btn.closest("[data-id]")?.dataset.id;
        if (!id) return;
        try { await leaveWaitlist(id); } catch (error) { toast(friendlyError(error, "clear that"), { type: "error" }); return; }
        refreshWaitlist();
    }));
}

async function refreshRequests() {
    if (!currentUser) return;
    refreshWaitlist();
    const all = await listRequestsForMyClients();
    coachWeek.requests = all;
    renderCoachWeek();
    refreshPlans();
    const waiting = all.filter(r => r.status === "requested");
    // Booked and past: newest first by their first date.
    const requests = all.filter(r => r.status !== "requested")
        .sort((a, b) => String((b.dates || [])[0] || "").localeCompare(String((a.dates || [])[0] || "")));
    // Keep the "what's taken" summary clients book against up to date.
    syncSlotBookings(all).catch(error => console.warn("Southbound: couldn't update booked dates.", error));

    requestsList.innerHTML = "";
    requestsEmptyMsg.hidden = requests.length > 0;
    document.getElementById("waitingWrap").hidden = waiting.length === 0;
    document.getElementById("waitingCount").textContent = waiting.length || "";
    renderRequestInbox(waitingList, all, { coachName: currentUser.displayName || "", onChange: () => { refreshAvailability(); return refreshRequests(); } });

    for (const req of requests) {
        const booked = req.allDates || req.dates || [];
        const datesLabel = booked.length > 1
            ? `${formatDateShort(booked[0])} (+${booked.length - 1} more, weekly)`
            : formatDateShort(booked[0]);

        const row = document.createElement("div");
        row.className = "clients-row sched-request-row";
        row.innerHTML = `
            <div class="clients-row-avatar">${escapeHtml(playerLabel(req).slice(0, 1).toUpperCase())}</div>
            <div class="sched-request-detail">
                <strong>${escapeHtml(playerLabel(req))} &middot; ${escapeHtml(typeLabel(req.sessionType))}${req.label ? ` (${escapeHtml(req.label)})` : ""}</strong>
                <span>${escapeHtml(DAY_NAMES[req.dayOfWeek])}s, ${formatTime(req.startTime)}&ndash;${formatTime(req.endTime)} &middot; ${escapeHtml(datesLabel)}</span>
                ${req.clientNote ? `<div class="sched-request-note">"${escapeHtml(req.clientNote)}"</div>` : ""}
                ${req.status === "approved" && req.coachNote ? `<div class="sched-request-note sched-coach-note">Your notes: "${escapeHtml(req.coachNote)}"</div>` : ""}
                <span class="sched-request-status ${req.status}">${req.status}</span>
            </div>
            <div class="sched-request-actions">
                ${req.status === "approved" ? `
                    <a class="clients-btn-secondary" href="client.html?uid=${encodeURIComponent(req.clientUid)}&tab=sessions">Log sessions</a>
                ` : ""}
            </div>
        `;

        requestsList.appendChild(row);
    }
}

// ==========================================
// Client: book a session
// ==========================================

const coachPickWrap = document.getElementById("coachPickWrap");
const coachOneLine = document.getElementById("coachOneLine");
const noCoachesMsg = document.getElementById("noCoachesMsg");
const comingUpList = document.getElementById("comingUpList");
const myRequestsWrap = document.getElementById("myRequestsWrap");
const myRequestsList = document.getElementById("myRequestsList");
const pastWrap = document.getElementById("pastWrap");
const pastList = document.getElementById("pastList");
const attendanceLine = document.getElementById("attendanceLine");

async function refreshCoachSelect() {
    myCoaches = await listMyCoaches();
    noCoachesMsg.hidden = myCoaches.length > 0;
    document.getElementById("availableSlotsWrap").hidden = myCoaches.length === 0;
    // The usual case is one coach: no picker, just who the times are with.
    coachPickWrap.hidden = myCoaches.length < 2;

    if (myCoaches.length) {
        if (!myCoaches.some(c => c.coachUid === selectedCoachUid)) selectedCoachUid = myCoaches[0].coachUid;
        drawCoachPick();
        refreshAvailableSlots();
        if (myCoaches.length > 1) loadSoonest();
    }
}

// More than one coach: a button each with their next open 1-on-1 time, so the soonest is easy to see.
const soonest = new Map();   // coachUid -> { date, text } | null (nothing open)
function drawCoachPick() {
    coachPickWrap.innerHTML = myCoaches.map(c => {
        const next = soonest.get(c.coachUid);
        return `<button type="button" data-coach-pick="${escapeHtml(c.coachUid)}" aria-pressed="${c.coachUid === selectedCoachUid}"><b>${escapeHtml(c.coachName || "Coach")}</b><small>${escapeHtml(next === undefined ? "" : next ? `1-on-1: ${next}` : "No open 1-on-1 times")}</small></button>`;
    }).join("");
}
async function loadSoonest() {
    const mine = await listMyBookingRequests().catch(() => []);
    const now = new Date();
    await Promise.all(myCoaches.map(async c => {
        try {
            const a = await getCoachAvailability(c.coachUid);
            const days = soloDays({ slots: [...a.slots, ...a.events], fullDates: a.fullDates, bookedCounts: a.bookedCounts, blackoutDates: a.blackoutDates, mine: mine.filter(r => r.coachUid === c.coachUid), waiting: [], today: localToday(), nowHHMM: `${now.getHours()}:${now.getMinutes()}` });
            const open = days.flatMap(d => d.times).find(t => t.state === "open");
            soonest.set(c.coachUid, open ? `${formatDateShort(open.date)}, ${formatTime(open.slot.startTime)}` : null);
        } catch { /* left blank: tapping the coach shows the error */ }
    }));
    drawCoachPick();
}

coachPickWrap.addEventListener("click", event => {
    const uid = event.target.closest("[data-coach-pick]")?.dataset.coachPick;
    if (!uid || uid === selectedCoachUid) return;
    selectedCoachUid = uid;
    drawCoachPick();
    coachPickWrap.querySelector(`[data-coach-pick="${CSS.escape(uid)}"]`)?.focus({ preventScroll: true });
    refreshAvailableSlots();
});

// ---- Booking: the group session first, then one-on-one times ----
const bookUi = { coach: null, avail: null, mine: [], wait: [], moreDays: false, times: new Map() };
const dayEl = id => document.getElementById(id);
const coachFirst = () => (bookUi.coach?.coachName || "Your coach").split(/\s+/)[0] === "Your" ? "Your coach" : (bookUi.coach?.coachName || "Your coach").split(/\s+/)[0];

async function refreshAvailableSlots() {
    if (!selectedCoachUid) return;
    const coach = myCoaches.find(c => c.coachUid === selectedCoachUid);
    let avail, mine, wait;
    try {
        [avail, mine, wait] = await Promise.all([
            getCoachAvailability(selectedCoachUid),
            listMyBookingRequests().catch(() => []),
            listMyWaitlist().catch(() => [])
        ]);
    } catch (error) {
        console.warn("Southbound: couldn't load open times.", error);
        dayEl("bookGroup").innerHTML = `<section class="bk-card"><p class="bk-title">Couldn't load open times</p><button type="button" class="bk-btn" data-book="retry">Try again</button></section>`;
        dayEl("bookSolo").innerHTML = "";
        return;
    }
    bookUi.wait = wait.filter(w => w.coachUid === selectedCoachUid);
    bookUi.coach = coach;
    bookUi.avail = avail;
    bookUi.mine = mine.filter(r => r.coachUid === selectedCoachUid);
    renderBook();
    renderAsked();
}

const allSlots = () => bookUi.avail ? [...bookUi.avail.slots, ...bookUi.avail.events] : [];
function bookInput() {
    const now = new Date();
    return {
        slots: allSlots(), fullDates: bookUi.avail.fullDates, bookedCounts: bookUi.avail.bookedCounts, blackoutDates: bookUi.avail.blackoutDates,
        mine: bookUi.mine, waiting: bookUi.wait, today: localToday(), nowHHMM: `${now.getHours()}:${now.getMinutes()}`
    };
}

// A full date: the client can ask to be told if a spot opens. It books
// nothing; the coach sees the list and approves a fresh request.
async function askWaitlist(time) {
    const label = `${formatDateShort(time.date)} \u00b7 ${formatTime(time.slot.startTime)}`;
    if (!(await sbConfirm(`${label} is full. Your coach will see you're waiting. If a spot opens, they'll let you know and you can book it. Nothing is booked for you.`, { title: "Join the waitlist?", confirmLabel: "Join waitlist", cancelLabel: "Not now" }))) return;
    try {
        await joinWaitlist({ coachUid: bookUi.coach.coachUid, slot: time.slot, date: time.date });
        bookUi.wait = (await listMyWaitlist()).filter(w => w.coachUid === bookUi.coach.coachUid);
        toast("You're on the waitlist.");
    } catch (error) {
        toast(friendlyError(error, "join the waitlist"), { type: "error" });
    }
    renderBook();
}

async function dropWaitlist(time) {
    const entry = bookUi.wait.find(w => w.slotId === time.slot.id && w.date === time.date);
    if (!entry) return;
    if (!(await sbConfirm("Your coach won't be told about this time any more.", { title: "Leave the waitlist?", confirmLabel: "Leave", cancelLabel: "Stay on it", danger: true }))) return;
    try {
        await leaveWaitlist(entry.id);
        bookUi.wait = bookUi.wait.filter(w => w.id !== entry.id);
        toast("Removed from the waitlist.");
    } catch (error) {
        toast(friendlyError(error, "leave the waitlist"), { type: "error" });
    }
    renderBook();
}

// The next group session as a full card.
function groupCardHtml(t) {
    const s = t.slot;
    const taken = s.capacity - t.left;
    const inIt = t.players.filter(Boolean);
    const bar = s.capacity <= 16 ? `<div class="bk-bar" aria-hidden="true">${Array.from({ length: s.capacity }, (_, i) => `<i${i < taken ? ' class="on"' : ""}></i>`).join("")}</div>` : "";
    const btn = t.state === "waiting" ? ["is-quiet", "Leave the waitlist"] : t.left <= 0 || t.state === "full" ? (t.players.length ? null : ["", "Join the waitlist"]) : ["", t.players.length ? "Add another player" : "Save a spot"];
    return `
        <section class="bk-card" data-key="${escapeHtml(t.key)}">
            <p class="bk-kick is-gold">Group session</p>
            <h3 class="bk-title">${escapeHtml(s.label || typeLabel(s.sessionType))}</h3>
            ${factsHtml([["When", `${formatDateShort(t.date)} \u00b7 ${rangeText(s)}`], ["Where", s.place], ["Ages", s.ages], ["Price", s.price], ["Bring", s.bring]])}
            ${bar}<p class="bk-small">${t.left > 0 ? `${taken} of ${s.capacity} spots taken, ${t.left} left` : `All ${s.capacity} spots are taken`}</p>
            ${t.players.length ? `<p class="bk-in">${escapeHtml(inIt.length ? inIt.join(" and ") : "You")} asked for or booked a spot</p>` : ""}
            ${btn ? `<button type="button" class="bk-btn ${btn[0]}" data-book="time">${btn[1]}</button>` : ""}
        </section>`;
}

const slotSub = t => t.state === "full" ? "Join waitlist" : t.state === "waiting" ? "On waitlist" : t.state === "mine" ? "Yours" : "";
const timeButton = t => `<button type="button" class="bk-time is-${t.state}" data-key="${escapeHtml(t.key)}" data-book="time"${t.state === "mine" ? " disabled" : ""}><b>${formatTime(t.slot.startTime)}</b>${slotSub(t) ? `<span>${slotSub(t)}</span>` : ""}</button>`;

function renderBook() {
    const { avail } = bookUi;
    if (!avail) return;
    const input = bookInput();
    const groups = groupTimes(input);
    const days = soloDays(input);
    bookUi.times = new Map([...groups, ...days.flatMap(d => d.times)].map(t => [t.key, t]));

    coachOneLine.hidden = false;
    coachOneLine.textContent = `Tap a time. ${coachFirst()} confirms each one.`;
    dayEl("reschedNote").hidden = !rescheduling;
    dayEl("reschedNote").innerHTML = rescheduling ? `Moving your ${escapeHtml(rescheduling.label)} session. Pick a new time. You keep the old one until you send the request. <button type="button" class="clients-btn-secondary" id="reschedStop">Don't move it</button>` : "";
    if (rescheduling) dayEl("reschedStop").onclick = () => { rescheduling = null; renderBook(); };

    // Group: the soonest as a card, the rest as rows.
    const rest = groups.slice(1, 9);
    const asked = bookUi.wait.some(w => w.slotId === ANY_GROUP.id);
    dayEl("bookGroup").innerHTML = groups.length ? groupCardHtml(groups[0]) + (rest.length ? `
        <section class="bk-card"><p class="bk-kick">More group dates</p>${rest.map(t => `
            <button type="button" class="bk-line" data-key="${escapeHtml(t.key)}" data-book="time"${t.state === "mine" ? " disabled" : ""}><span><b>${escapeHtml(joined(formatDateShort(t.date), formatTime(t.slot.startTime)))}</b><small>${escapeHtml(joined(t.slot.label, t.players.length ? "You're in" : t.state === "open" ? `${t.left} left` : slotSub(t)))}</small></span><i aria-hidden="true">\u203a</i></button>`).join("")}
        </section>` : "") : `
        <section class="bk-card"><p class="bk-kick is-gold">Group sessions</p><h3 class="bk-title is-small">No date set yet</h3>
            <p>${asked ? "You'll get an email when one is posted." : "Tap below and you'll get an email when one is posted."}</p>
            <button type="button" class="bk-btn is-quiet" data-book="${asked ? "news-off" : "news"}">${asked ? "Don't tell me" : "Tell me when there's a date"}</button></section>`;

    // One-on-one: the next three days with times, more on a tap.
    const usual = usualSlot(bookUi.mine, avail.slots.filter(s => !isGroup(s)));
    const usualNext = usual && days.flatMap(d => d.times).find(t => t.slot.id === usual.slot.id && t.state === "open");
    const shown = bookUi.moreDays ? days : days.slice(0, 3);
    const lengths = [...new Set(days.flatMap(d => d.times).map(t => lengthText(t.slot)))];
    dayEl("bookSolo").innerHTML = days.length ? `
        <section class="bk-card"><p class="bk-kick">${escapeHtml(joined("One-on-one", lengths.length === 1 ? lengths[0] : ""))}</p><h3 class="bk-title is-small">Next open times</h3>
            ${usualNext ? `<button type="button" class="bk-line is-usual" data-key="${escapeHtml(usualNext.key)}" data-book="time"><span><small>Your usual</small><b>${escapeHtml(joined(formatDateShort(usualNext.date), formatTime(usualNext.slot.startTime)))}</b></span><i aria-hidden="true">\u203a</i></button>` : ""}
            ${shown.map(d => `<div class="bk-day"><h4>${escapeHtml(formatDateShort(d.date))}</h4><div class="bk-times">${d.times.map(timeButton).join("")}</div></div>`).join("")}
            ${days.length > 3 ? `<button type="button" class="bk-text" data-book="more">${bookUi.moreDays ? "Show fewer days" : "See more days"}</button>` : ""}
        </section>` : `
        <section class="bk-card"><p class="bk-kick">One-on-one</p><h3 class="bk-title is-small">No open times right now</h3>
            <p>Send the days that work and ${escapeHtml(coachFirst())} can find one.</p><a class="bk-btn" href="messages.html">Message ${escapeHtml(coachFirst())}</a></section>`;
}

dayEl("availableSlotsWrap").addEventListener("click", async event => {
    const btn = event.target.closest("[data-book]");
    if (!btn || btn.disabled) return;
    const what = btn.dataset.book;
    if (what === "retry") return refreshAvailableSlots();
    if (what === "more") { bookUi.moreDays = !bookUi.moreDays; return renderBook(); }
    if (what === "news" || what === "news-off") {
        btn.disabled = true;
        try {
            if (what === "news") await joinGroupNews(bookUi.coach.coachUid);
            else await leaveWaitlist(bookUi.wait.find(w => w.slotId === ANY_GROUP.id).id);
            bookUi.wait = (await listMyWaitlist()).filter(w => w.coachUid === bookUi.coach.coachUid);
        } catch (error) { toast(friendlyError(error, "save that"), { type: "error" }); }
        return renderBook();
    }
    const time = bookUi.times.get(btn.closest("[data-key]").dataset.key);
    if (!time) return;
    if (time.state === "waiting") return dropWaitlist(time);
    if (time.state === "full") return askWaitlist(time);
    openBookSheet(time);
});

// ---- Next session with its homework, and the homework list ----
let hwItems = [];
let nextSession = null;
let myPlans = [];
let myRequestsAll = [];
let myRequestsLoaded = false;
let rescheduling = null; // { label: "Thu, Oct 22 · 5:00 PM", req, date } while the client is picking a replacement

function hwOpenItems() {
    const t = localToday();
    return sortForClient(hwItems, t).filter(h => !hwProgress(h, t).complete);
}

// What the coach attached to this session: the plan with times, or just the focus.
function planCardHtml(plan) {
    const lines = (plan.lines || []).map(parseLine);
    const total = totalMinutes(plan.lines || []);
    return `<div class="sb-next-plan"><div class="sb-sec-row"><span class="sb-kick">Today's plan${total ? ` \u00b7 ${total} min` : ""}</span></div>
        <b class="sb-plan-title">${escapeHtml(plan.title)}</b>
        ${plan.focus ? `<p class="sb-plan-focus">Focus: ${escapeHtml(plan.focus)}</p>` : ""}
        ${lines.length ? `<ol class="sb-plan-lines">${lines.map(l => `<li><span>${escapeHtml(l.time)}</span><b>${escapeHtml(l.name)}</b><span>${escapeHtml(l.mins)}</span></li>`).join("")}</ol>` : ""}
        ${plan.bring ? `<p class="sb-plan-bring"><span class="sb-kick">Bring</span> ${escapeHtml(plan.bring)}</p>` : ""}</div>`;
}

// "Your week" (soccer client): Monday to Sunday with the sessions and the
// homework on one strip. Tap a day for what is on it.
const sbWeek = { start: "", picked: "" };

function renderSoccerWeek() {
    const box = dayEl("soccerWeek");
    if (!can("client+homework") || !myRequestsLoaded) { box.hidden = true; return; }
    const t = localToday();
    if (!sbWeek.start) sbWeek.start = weekStartOf(t);
    const days = clientWeek({ requests: myRequestsAll, homework: hwItems, anyDay: sbWeek.start, today: t });
    if (!sbWeek.picked || !days.some(d => d.date === sbWeek.picked)) sbWeek.picked = days.find(d => d.date === t)?.date || days[0].date;
    const line = clientWeekLine(days, t);
    const end = addDays(sbWeek.start, 6);
    const range = `${formatDateShort(sbWeek.start).replace(/^\w+, /, "")} \u2013 ${formatDateShort(end).replace(/^\w+, /, "")}`;
    const picked = days.find(d => d.date === sbWeek.picked);
    const strip = days.map(d => {
        const name = new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" });
        const dots = `${d.sessions.length ? `<i class="d-session"></i>` : ""}${d.homework.some(h => !h.done) ? `<i class="d-hw"></i>` : ""}${d.homework.length && d.homework.every(h => h.done) ? `<i class="d-done"></i>` : ""}`;
        return `<button type="button" class="sb-wday${d.date === t ? " is-today" : ""}${d.date === sbWeek.picked ? " is-picked" : ""}${d.date < t ? " is-past" : ""}" data-day="${d.date}" aria-pressed="${d.date === sbWeek.picked}" aria-label="${escapeHtml(formatDateShort(d.date))}${d.sessions.length ? ", session" : ""}${d.homework.length ? ", homework" : ""}"><small>${escapeHtml(name)}</small><b>${Number(d.date.slice(8))}</b><span class="sb-wdots">${dots}</span></button>`;
    }).join("");
    const sessions = picked.sessions.map(s => `<div class="sb-wrow"><span class="sb-wkind session">Session</span><div><b>${escapeHtml(formatTime(s.startTime))}${s.endTime ? `\u2013${escapeHtml(formatTime(s.endTime))}` : ""}</b><small>${escapeHtml(typeLabel(s.sessionType))}${s.label ? ` \u00b7 ${escapeHtml(s.label)}` : ""}</small></div></div>`).join("");
    const work = picked.homework.map(h => `<a class="sb-wrow" href="homework.html#${escapeHtml(h.id)}"><span class="sb-wkind ${h.done ? "done" : "hw"}">${h.done ? "Done" : "Homework"}</span><div><b>${escapeHtml(h.title)}</b><small>${h.done ? "Logged" : h.due ? "Due today" : "Practice today"}</small></div></a>`).join("");
    box.innerHTML = `
        <div class="sb-sec-row"><h2 class="clients-section-title" id="sbWeekTitle">Your week</h2><span class="sb-kick">${escapeHtml(range)}</span></div>
        <div class="sb-wnav"><button type="button" class="clients-btn-secondary" data-wstep="-1" aria-label="Previous week">\u2039</button><span>${escapeHtml(line || "Nothing planned yet")}</span><button type="button" class="clients-btn-secondary" data-wstep="1" aria-label="Next week">\u203a</button></div>
        <div class="sb-wstrip">${strip}</div>
        <div class="sb-wdetail"><span class="sb-kick tan">${escapeHtml(formatDateShort(picked.date))}</span>${sessions}${work || ""}${!sessions && !work ? `<p class="sb-wnone">Nothing on this day. <a href="#bookTitle">Book a session</a></p>` : ""}</div>
        <p class="sb-wkey"><span class="d-session"></span>Session<span class="d-hw"></span>Homework<span class="d-done"></span>Done</p>`;
    box.hidden = false;
}

dayEl("soccerWeek").addEventListener("click", event => {
    const step = event.target.closest("[data-wstep]");
    if (step) { sbWeek.start = addDays(sbWeek.start, 7 * Number(step.dataset.wstep)); sbWeek.picked = ""; renderSoccerWeek(); return; }
    const day = event.target.closest("[data-day]");
    if (day) { sbWeek.picked = day.dataset.day; renderSoccerWeek(); }
});

function renderNextCard() {
    renderSoccerWeek();
    const box = dayEl("soccerNext");
    const s = nextSession;
    box.hidden = !s;
    if (!s) return;
    const t = localToday();
    const rel = s.date === t ? "Today" : formatDateShort(s.date);
    const plan = myPlans.find(p => planMatches(p, s)) || null;
    const weekly = hwOpenItems().filter(h => ["week", "once"].includes(hwProgress(h, t).kind)).slice(0, 3);
    const left = weekly.reduce((n, h) => { const p = hwProgress(h, t); return n + Math.max(0, p.target - p.done); }, 0);
    box.innerHTML = `
        <div class="sb-next-top"><span class="sb-kick tan">Next session \u00b7 ${escapeHtml(rel)}</span><span class="sb-chip">Booked</span></div>
        <div class="sb-next-when"><b>${escapeHtml(formatTime(s.startTime))}</b><span>${escapeHtml(formatDateShort(s.date))} \u00b7 ${escapeHtml(typeLabel(s.sessionType))}${s.label ? ` \u00b7 ${escapeHtml(s.label)}` : ""}</span></div>
        ${factsHtml([["Player", s.playerName], ["Where", s.place], ["Bring", s.bring]])}
        <div class="bk-acts">
            <button type="button" class="bk-btn" id="nextCalendar">Add to calendar</button>
            ${s.place ? `<a class="bk-btn is-quiet" href="${escapeHtml(mapsUrl(s.place))}" target="_blank" rel="noopener">Directions</a>` : ""}
            <button type="button" class="bk-btn is-quiet" id="reschedBtn">Change time</button>
        </div>
        <button type="button" class="bk-text" id="nextCancel">Cancel this session</button>
        ${plan ? planCardHtml(plan) : ""}
        ${weekly.length ? `<div class="sb-next-hw"><div class="sb-sec-row"><span class="sb-kick">Before this session</span><span class="sb-kick tan">${left} practice${left === 1 ? "" : "s"} left</span></div>
            ${weekly.map(h => { const p = hwProgress(h, t); return `<a class="sb-bar-row" href="homework.html#${escapeHtml(h.id)}"><span>${escapeHtml(h.title)}</span><span class="sb-bar"><i style="width:${Math.min(100, p.done / p.target * 100)}%"></i></span><b>${p.done}/${p.target}</b></a>`; }).join("")}
            <a class="sb-next-btn" href="homework.html">Practice now</a></div>` : ""}`;
    dayEl("reschedBtn").onclick = () => rescheduleSession(s);
    dayEl("nextCancel").onclick = () => cancelSession(s);
    dayEl("nextCalendar").onclick = () => import("./calendarButton.js").then(m => m.downloadSession({
        ...s, title: `${s.label || typeLabel(s.sessionType)}${s.playerName ? ` (${s.playerName})` : ""}`, description: s.bring ? `Bring: ${s.bring}` : ""
    })).catch(error => toast(friendlyError(error, "make that file"), { type: "error" }));
}

// Cancel one booked session. One week of a series goes through the coach
// (a client may only cancel a whole request).
async function cancelSession(s) {
    const req = myRequestsAll.find(r => r.id === s.bookingId);
    if (!req) return;
    const label = `${formatDateShort(s.date)} \u00b7 ${formatTime(s.startTime)}`;
    if ((req.allDates || req.dates || []).length > 1) {
        if (await sbConfirm(`${label} is part of a weekly series. Message your coach and they'll cancel that week.`, { title: "Cancel one week?", confirmLabel: "Message coach", cancelLabel: "Not now" })) window.location.href = "messages.html";
        return;
    }
    const hrs = bookUi.avail?.cancelNoticeHours;
    const late = isLateCancel(s.date, s.startTime, hrs) ? ` This is inside your coach's ${hrs}-hour notice, so they may count it as a late cancel.` : "";
    if (!(await sbConfirm(`${label}. Your coach gets an email.${late}`, { title: "Cancel this session?", confirmLabel: "Cancel session", cancelLabel: "Keep it", danger: true }))) return;
    try { await cancelBookingRequest(req.id); }
    catch (error) { toast(friendlyError(error, "cancel that session"), { type: "error" }); return; }
    tellCancelled(req, s.date);
    toast("Session cancelled.");
    await refreshMyRequests();
    refreshAvailableSlots();
}

function tellCancelled(req, date) {
    sendBookingCancelledEmail({
        coachUid: req.coachUid, coachName: req.coachName,
        clientName: playerLabel(req), sessionType: typeLabel(req.sessionType), label: req.label, dayLabel: DAY_NAMES[req.dayOfWeek],
        startTime: formatTime(req.startTime), endTime: formatTime(req.endTime), dates: [date]
    }).catch(() => {});
}

// Reschedule one session. The client picks a new time (a new request, noted
// as a reschedule); the old booking is cancelled only once that request is
// sent, so leaving halfway loses nothing. A weekly series
// can't be moved one week from here (a client may only cancel a whole
// request), so that one goes to the coach by message.
async function rescheduleSession(s) {
    const req = myRequestsAll.find(r => r.id === s.bookingId);
    const label = `${formatDateShort(s.date)} \u00b7 ${formatTime(s.startTime)}`;
    if (!req) return;
    if ((req.allDates || req.dates || []).length > 1) {
        if (await sbConfirm(`${label} is part of a weekly series. Message your coach and they'll move that week.`, { title: "Move one week?", confirmLabel: "Message coach", cancelLabel: "Not now" })) window.location.href = "messages.html";
        return;
    }
    const late = isLateCancel(s.date, s.startTime, bookUi.avail?.cancelNoticeHours);
    const lateNote = late ? ` This is inside your coach's ${bookUi.avail.cancelNoticeHours}-hour notice, so they may count it as a late cancel.` : "";
    if (!(await sbConfirm(`Pick the new time below. When you send it, ${label} is cancelled and your coach is told.${lateNote}`, { title: "Reschedule this session?", confirmLabel: "Pick a new time", cancelLabel: "Keep it" }))) return;
    rescheduling = { label, req, date: s.date };
    renderBook();
    dayEl("bookTitle").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderHomeworkRows() {
    const wrap = dayEl("hwWrap");
    const t = localToday();
    const open = hwOpenItems();
    wrap.hidden = !open.length;
    if (!open.length) return;
    dayEl("hwRows").innerHTML = open.map(h => {
        const p = hwProgress(h, t);
        const due = h.dueDate && h.dueDate >= t ? ` \u00b7 due ${escapeHtml(formatDateShort(h.dueDate))}` : "";
        return `<a class="sb-hw-row" href="homework.html#${escapeHtml(h.id)}"><span class="sb-hw-main"><b>${escapeHtml(h.title)}</b><small>${escapeHtml(p.label)}${due}</small></span><span class="sb-hw-count">${p.kind === "goal" ? p.done : `${p.done}/${p.target}`}</span></a>`;
    }).join("");
}

async function loadHomework() {
    if (!can("homework")) return;
    try { hwItems = await listMyHomework(); } catch (error) { console.warn("Southbound: couldn't load homework.", error);
        // Say so, or an empty week reads as "nothing to practice".
        dayEl("hwWrap").hidden = false;
        dayEl("hwRows").innerHTML = `<a class="sb-hw-row" href="homework.html"><span class="sb-hw-main"><b>Homework didn't load</b><small>Check your connection, then open Homework.</small></span></a>`;
        return;
    }
    renderNextCard();
    renderHomeworkRows();
    renderProgress();
}

const localToday = () => new Date().toLocaleDateString("en-CA");

// "Your progress": sessions done, practices logged, and what you worked on last (only the player's own, already visible, data).
function renderProgress() {
    const wrap = dayEl("progressWrap");
    const p = soccerProgress(myRequestsAll, hwItems, localToday());
    wrap.hidden = !p.show;
    if (!p.show) return;
    dayEl("progSessions").textContent = String(p.sessions);
    dayEl("progPractices").textContent = String(p.practices);
    const last = dayEl("progLast");
    last.hidden = !p.last;
    if (p.last) {
        const bits = [p.last.workedOn && `Worked on: ${escapeHtml(p.last.workedOn)}`, p.last.nextTime && `Next time: ${escapeHtml(p.last.nextTime)}`].filter(Boolean);
        last.innerHTML = `<span class="sb-kick">Last time \u00b7 ${escapeHtml(formatDateShort(p.last.date))}</span><p>${bits.join("<br>")}</p>`;
    }
}

// One session date: when, what, and (once your coach logs it) what you
// worked on. `note` = an older booking's single note from the coach.
function sessionRowHtml(s, note = "", earlier = []) {
    const off = s.log && (CANCELLED.includes(s.log.status) || s.log.status === "no-show");
    const chip = s.log ? `<span class="sched-request-status ${s.log.status === "completed" ? "approved" : "cancelled"}">${escapeHtml(statusLabel(s.log.status))}</span>`
        : s.date === localToday() ? `<span class="sched-request-status requested">Today</span>` : "";
    if (hasReport(s.log) && s.log.status === "completed") {
        return `
        <article class="sched-report">
            <div class="rep-kicker tan">${escapeHtml(formatDateShort(s.date))} &middot; ${formatTime(s.startTime)}${s.endTime ? `&ndash;${formatTime(s.endTime)}` : ""}</div>
            ${reportHtml(s.log, earlier)}
            ${s.log.workedOn ? `<div class="rep-note"><span class="rep-kicker">Coach</span>${escapeHtml(s.log.workedOn)}</div>` : ""}
            ${s.log.nextTime ? `<div class="rep-note"><span class="rep-kicker tan">Next time</span>${escapeHtml(s.log.nextTime)}</div>` : ""}
        </article>`;
    }
    return `
        <div class="clients-row sched-request-row sched-session-row${off ? " is-off" : ""}">
            <div class="sched-request-detail">
                <strong>${escapeHtml(formatDateShort(s.date))} &middot; ${formatTime(s.startTime)}${s.endTime ? `&ndash;${formatTime(s.endTime)}` : ""}</strong>
                <span>${escapeHtml(typeLabel(s.sessionType))}${s.label ? ` &middot; ${escapeHtml(s.label)}` : ""}</span>
                ${s.log?.workedOn ? `<span class="sched-session-words">Worked on: ${escapeHtml(s.log.workedOn)}</span>` : ""}
                ${s.log?.nextTime ? `<span class="sched-session-words">For next time: ${escapeHtml(s.log.nextTime)}</span>` : ""}
                ${note ? `<span class="sched-session-words">Notes from your coach: "${escapeHtml(note)}"</span>` : ""}
                ${chip}
            </div>
        </div>`;
}

// A request still waiting on the coach (cancel it), or one turned down.
function requestRowHtml(req, offer = null) {
    const booked = req.allDates || req.dates || [];
    const waiting = req.status === "requested";
    return `
        <div class="clients-row sched-request-row" data-id="${escapeHtml(req.id)}">
            <div class="sched-request-detail">
                <strong>${escapeHtml(joined(booked[0] ? formatDateShort(booked[0]) : "", formatTime(req.startTime)))}</strong>
                <span>${escapeHtml(joined(req.playerName, req.label || kindText(req), booked.length > 1 ? `${booked.length} weeks` : ""))}</span>
                ${req.coachNote ? `<div class="sched-request-note sched-coach-note">Coach: "${escapeHtml(req.coachNote)}"</div>` : ""}
                ${offer ? `<div class="bk-offered"><p>${escapeHtml((req.coachName || "Your coach").split(/\s+/)[0])} can do ${escapeHtml(joined(formatDateShort(offer.date), rangeText(offer.slot)))}.</p><button type="button" class="bk-btn" data-action="take">Take this time</button></div>` : ""}
                <span class="sched-request-status ${waiting ? "requested" : "denied"}">${waiting ? "Waiting" : "Not booked"}</span>
            </div>
            <div class="sched-request-actions">
                ${waiting ? `<button type="button" class="clients-btn-icon" data-action="cancel" aria-label="Cancel request"><span data-icon="trash"></span></button>` : ""}
            </div>
        </div>`;
}

// Waiting and turned-down requests. One the coach answered with another time
// offers it as a button while that time is still open.
let askedRows = [];
function renderAsked() {
    const now = new Date();
    const offerOf = r => {
        if (r.status !== "denied" || !r.offer || !bookUi.avail || r.coachUid !== selectedCoachUid) return null;
        const slot = allSlots().find(x => x.id === r.offer.slotId && slotOn(x, r.offer.date));
        if (!slot || r.offer.date < localToday()) return null;
        const days = Math.round((new Date(`${r.offer.date}T00:00:00`) - new Date(`${localToday()}T00:00:00`)) / 864e5) + 1;
        return datedTimes({ ...bookInput(), slots: [slot], days, nowHHMM: `${now.getHours()}:${now.getMinutes()}` }).find(t => t.date === r.offer.date && t.state === "open") || null;
    };
    const rows = askedRows.map(r => ({ r, offer: offerOf(r) }));
    myRequestsWrap.hidden = !rows.length;
    myRequestsList.innerHTML = rows.map(({ r, offer }) => requestRowHtml(r, offer)).join("");
    myRequestsList.querySelectorAll('[data-action="take"]').forEach(btn => btn.addEventListener("click", () => {
        const row = rows.find(x => x.r.id === btn.closest("[data-id]").dataset.id);
        openBookSheet(row.offer, row.r);
    }));
    myRequestsList.querySelectorAll('[data-action="cancel"]').forEach(btn => btn.addEventListener("click", async () => {
        const id = btn.closest("[data-id]")?.dataset.id;
        if (!id) return;
        if (!(await sbConfirm("Your coach will see it was cancelled.", { title: "Cancel this request?", confirmLabel: "Cancel request", cancelLabel: "Keep it", danger: true }))) return;
        try { await cancelBookingRequest(id); } catch (error) { toast(friendlyError(error, "cancel that"), { type: "error" }); return; }
        await refreshMyRequests();
        refreshAvailableSlots();
    }));
    hydrateIcons();
}

// Phase 8: the client's Schedule reads as what's booked, what's waiting,
// book another, and what happened (js/sessionModel.js clientSessions).
async function refreshMyRequests() {
    const requests = await listMyBookingRequests();
    // The coach's plan for the next session (best effort: the card works without it).
    try { myPlans = await listMyPlans("client"); } catch (error) { console.warn("Southbound: couldn't load session plans.", error); }
    myRequestsAll = requests;
    myRequestsLoaded = true;
    const today = localToday();
    const { upcoming, past, waiting, declined, attendance, next } = clientSessions(requests, today);

    // The next session gets its own card (with its homework); the rest are rows.
    nextSession = next;
    const others = upcoming.filter(s => s !== next);
    renderNextCard();
    comingUpList.innerHTML = others.slice(0, 5).map(s => sessionRowHtml(s)).join("");
    dayEl("comingUpWrap").hidden = !others.length;
    dayEl("comingUpTitle").textContent = next ? "Also coming up" : "Coming up";

    askedRows = [...waiting, ...declined];
    renderAsked();

    // An older booking's single note (from before session logs) shows on
    // its newest past date.
    const noted = new Set();
    const byId = new Map(requests.map(r => [r.id, r]));
    pastWrap.hidden = !past.length;
    pastList.innerHTML = past.map((s, i) => {
        const r = byId.get(s.bookingId);
        const old = r && !Object.keys(r.logs || {}).length && r.coachNote && !noted.has(r.id) ? r.coachNote : "";
        if (old) noted.add(r.id);
        return sessionRowHtml(s, old, past.slice(i + 1).map(x => x.log).filter(Boolean));
    }).join("");
    attendanceLine.hidden = !attendance.line;
    attendanceLine.textContent = attendance.line;

    renderProgress();
    await hydrateIcons();
}

// The new time is asked for, so the old booking goes. If that fails the
// client still has both, and is told to cancel through their coach.
async function cancelMoved({ req, label, date }) {
    try {
        await cancelBookingRequest(req.id);
    } catch (error) {
        console.warn("Southbound: couldn't cancel the old session.", error);
        await sbAlert(`Your new request was sent, but ${label} is still booked. Message your coach to cancel it.`, { title: "The old session is still booked" });
        return;
    }
    tellCancelled(req, date);
}

// ---- Book overlay ----

const bookOverlay = document.getElementById("bookOverlay");
const bookSlotMeta = document.getElementById("bookSlotMeta");
const bookSlotTitle = document.getElementById("bookSlotTitle");
const bookForm = document.getElementById("bookForm");
const bookWeeksField = document.getElementById("bookWeeksField");
const bookWeeks = document.getElementById("bookWeeks");
const bookNote = document.getElementById("bookNote");
const bookSubmitBtn = document.getElementById("bookSubmitBtn");
const bookMsg = document.getElementById("bookMsg");
const bookCloseBtn = document.getElementById("bookCloseBtn");

let bookState = null;
const showBookError = words => { bookMsg.textContent = words; bookMsg.hidden = false; };

// `from` = the declined request this time was offered for: same player.
function openBookSheet(time, from = null) {
    const { slot, date } = time;
    const group = isGroup(slot);
    bookState = { coach: bookUi.coach, slot, date };
    bookSlotMeta.textContent = group ? slot.label || "Group session" : slot.label || "One-on-one";
    bookSlotTitle.textContent = joined(formatDateShort(date), formatTime(slot.startTime));
    dayEl("bookFacts").innerHTML = factsHtml([["Length", lengthText(slot)], ["Where", slot.place], ["Ages", slot.ages], ["Price", slot.price]]);

    const moving = rescheduling?.req || from;
    const known = knownPlayers(moving ? [{ ...moving, dates: ["9999"] }, ...bookUi.mine] : bookUi.mine).slice(0, 5);
    bookState.players = known;
    dayEl("bookPlayers").innerHTML = [...known.map((p, i) => [String(i), p.name]), ["new", "Add a player"]]
        .map(([v, label], i) => `<label class="bk-pick"><input type="radio" name="bookPlayer" value="${v}"${i === 0 ? " checked" : ""}><span>${escapeHtml(label)}</span></label>`).join("");
    dayEl("bookPlayers").hidden = !known.length;
    dayEl("bookPlayerName").value = "";
    dayEl("bookPlayerAge").value = "";

    dayEl("bookOften").hidden = Boolean(slot.date) || Boolean(rescheduling);
    dayEl("bookEvery").textContent = `Every ${DAY_NAMES[slot.dayOfWeek]}`;
    bookForm.bookMode.value = "single";
    bookWeeks.value = "6";
    bookNote.value = "";
    dayEl("bookNoteWrap").open = false;
    bookMsg.hidden = true;
    bookSubmitBtn.textContent = group ? "Ask for a spot" : "Ask for this time";
    const hrs = bookUi.avail.cancelNoticeHours || 0;
    dayEl("noticeNote").textContent = `${coachFirst()} answers each request, and you get an email.${hrs ? ` Please cancel at least ${hrs} hour${hrs === 1 ? "" : "s"} before.` : ""}`;
    syncBookSheet();

    bookOverlay.hidden = false;
    bookCloseBtn.focus();
}

function pickedPlayer() {
    const v = bookState.players.length ? bookForm.bookPlayer.value : "new";
    return v === "new" ? cleanPlayer({ name: dayEl("bookPlayerName").value, age: dayEl("bookPlayerAge").value }) : bookState.players[Number(v)];
}

// The dates this request would ask for: full weeks and days off are skipped.
function pickedDates(player) {
    const { slot, date } = bookState;
    const weeks = !slot.date && bookForm.bookMode.value === "recurring" ? Number(bookWeeks.value) : 1;
    const all = weeks > 1 ? generateWeeklyDates(date, slot.dayOfWeek, weeks) : [date];
    const dates = openDates(slot, all, { fullDates: bookUi.avail.fullDates, blackoutDates: bookUi.avail.blackoutDates, mine: bookUi.mine, player: player.name });
    return { all, dates, skipped: all.filter(d => !dates.includes(d)) };
}

function syncBookSheet() {
    if (!bookState) return;
    dayEl("bookNewPlayer").hidden = Boolean(bookState.players.length) && bookForm.bookPlayer.value !== "new";
    const weekly = bookForm.bookMode.value === "recurring";
    bookWeeksField.hidden = !weekly;
    if (weekly) {
        const { dates, skipped } = pickedDates(pickedPlayer());
        dayEl("bookWeeksNote").textContent = [dates.length ? `Until ${formatDateShort(dates.at(-1))}.` : "", skipped.length ? `Skips ${skipped.map(formatDateShort).join(", ")} (not open).` : ""].filter(Boolean).join(" ");
    }
}
bookForm.addEventListener("change", syncBookSheet);

bookForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!bookState) return;

    const player = pickedPlayer();
    if (!player.name) {
        showBookError("Add the player's first name.");
        dayEl("bookPlayerName").focus();
        return;
    }
    const { dates } = pickedDates(player);
    if (!dates.length) {
        showBookError(isGroup(bookState.slot) ? `${player.name} already has a spot in this one.` : "That time isn't open any more. Close this and pick another.");
        return;
    }
    const weeks = dates.length;

    bookSubmitBtn.disabled = true;
    bookMsg.hidden = true;
    try {
        const created = await requestBooking({
            coachUid: bookState.coach.coachUid,
            coachName: bookState.coach.coachName,
            slot: bookState.slot,
            dates,
            weeks,
            player,
            clientNote: rescheduling ? `Reschedule of ${rescheduling.label}. ${bookNote.value}`.trim() : bookNote.value
        });
        sendBookingRequestEmail({
            coachUid: bookState.coach.coachUid,
            coachName: bookState.coach.coachName,
            clientName: created.clientName,
            sessionType: typeLabel(created.sessionType),
            label: created.label,
            dayLabel: DAY_NAMES[created.dayOfWeek],
            startTime: formatTime(created.startTime),
            endTime: formatTime(created.endTime),
            dates: created.dates,
            clientNote: created.clientNote,
            playerName: created.playerName,
            link: window.location.origin + window.location.pathname
        }).catch(() => {});
        const moved = rescheduling;
        rescheduling = null;
        if (moved) await cancelMoved(moved);
        toast("Request sent. You'll get an email when your coach answers.");
        setTimeout(() => {
            bookOverlay.hidden = true;
            bookState = null;
            refreshMyRequests();
            refreshAvailableSlots();
        }, 900);
    } catch (error) {
        console.error("Booking request failed:", error);
        // The rules refuse a date that filled up since this page loaded.
        showBookError(error?.code === "permission-denied"
            ? "Couldn't send that request. That time may have just been taken, so close this and pick another."
            : "Couldn't send that request. Try again.");
        if (error?.code === "permission-denied") refreshAvailableSlots();
    } finally {
        bookSubmitBtn.disabled = false;
    }
});

bookCloseBtn.addEventListener("click", () => { bookOverlay.hidden = true; bookState = null; });
bookOverlay.addEventListener("click", event => { if (event.target === bookOverlay) { bookOverlay.hidden = true; bookState = null; } });

// ---- Auth gate ----

listenForAuth(user => {
    currentUser = user;
    signedOutEl.hidden = Boolean(user);
    signedInEl.hidden = !user;
    if (user) {
        refreshAvailability();
        refreshRequests();
        refreshCoachSelect();
        refreshMyRequests();
        loadHomework();

        // js/coach.html deep-links here with ?tab=availability instead
        // of duplicating this page's UI.
        const requestedTab = new URLSearchParams(window.location.search).get("tab");
        if (requestedTab && cachedRole() === "coach") selectTab(requestedTab);

        const guessedCoach = cachedRole() === "coach";
        import("./userProfile.js")
            .then(({ getMyProfile }) => getMyProfile())
            .then(profile => {
                const isCoach = Boolean(profile?.isCoachApproved);
                if (profile && isCoach !== guessedCoach) setScheduleView(isCoach);
            })
            .catch(() => {});
    }
});
