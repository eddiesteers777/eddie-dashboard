/* ==========================================
   Southbound — Schedule

   Two roles on one page, same pattern as clients.js: "My
   Availability" (this account as a coach, publishing weekly slots
   and responding to requests) and "Book a Session" (this account as
   a client, requesting time from a coach who's already linked them).
========================================== */

import { listenForAuth } from "./auth.js";
import { sbAlert, sbConfirm, sbPrompt, toast, friendlyError } from "./ui.js";
import { listMyCoaches } from "./coachAccess.js";
import { cachedRole } from "./role.js";
import {
    SESSION_TYPES, DAY_NAMES,
    getCoachAvailability, addAvailabilitySlot, removeAvailabilitySlot, toggleAvailabilitySlot,
    addBlackoutDate, removeBlackoutDate,
    generateWeeklyDates, requestBooking, listMyBookingRequests, listRequestsForMyClients,
    respondToRequest, cancelBookingRequest, syncSlotBookings,
    joinWaitlist, leaveWaitlist, listMyWaitlist, listWaitlistForCoach
} from "./scheduling.js";
import { bookedCounts, takenDates, startDateProblem } from "./slotBookings.js";
import { datedTimes, daySummaries, groupByPart, firstDayWithOpen, matchesKind, usualSlot, isGroup, isLateCancel, KINDS } from "./soccerBooking.js";
import { listMyHomework } from "./homework.js";
import { sortForClient, progress as hwProgress } from "./homeworkModel.js";
import { can } from "./navAccess.js";
import { clientSessions, statusLabel, CANCELLED } from "./sessionModel.js";
import { hasReport, reportHtml } from "./sessionReport.js";
import { weekDays, weekStartOf, addDays, weekCounts, monthDays, addMonths } from "./scheduleWeek.js";
import { clientWeek, clientWeekLine } from "./soccerWeek.js";
import { listMyPlans, savePlan } from "./sessionPlans.js";
import { planKey, planMatches, clientsOf, parseLine, totalMinutes } from "./sessionPlanModel.js";
import { sendBookingRequestEmail, sendBookingResponseEmail, sendBookingCancelledEmail } from "./emailNotify.js";
import { soccerProgress } from "./soccerProgress.js";

let currentUser = null;
let myCoaches = [];
let selectedCoachUid = null;

const signedOutEl = document.getElementById("scheduleSignedOut");
const signedInEl = document.getElementById("scheduleSignedIn");

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function showMsg(el, text, isError = false) {
    el.textContent = text;
    el.classList.toggle("clients-msg-error", isError);
    el.hidden = false;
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
    // requests, a client books. So no tab bar for either.
    document.querySelector(".clients-tabs").hidden = true;
    // A client's tab and menus call it Sessions (Phase 8).
    document.getElementById("scheduleTitle").textContent = isCoach ? "Schedule" : "Soccer";
    document.title = `${isCoach ? "Schedule" : "Soccer"} | Southbound Coaching`;
    introEl.textContent = isCoach
        ? "Set your open times, block off dates, and answer booking requests."
        : "Your next session, the homework before it, and booking another.";
    selectTab(isCoach ? "availability" : "book");
}
setScheduleView(cachedRole() === "coach");

// ---- Populate static selects ----
document.getElementById("slotDay").innerHTML = DAY_NAMES.map((name, i) => `<option value="${i}">${name}</option>`).join("");
document.getElementById("slotType").innerHTML = SESSION_TYPES.map(t => `<option value="${t.value}">${t.label}</option>`).join("");

// ==========================================
// Coach: availability
// ==========================================

const slotForm = document.getElementById("slotForm");
const slotMsg = document.getElementById("slotMsg");
const slotsList = document.getElementById("slotsList");
const slotsEmptyMsg = document.getElementById("slotsEmptyMsg");
const blackoutForm = document.getElementById("blackoutForm");
const blackoutList = document.getElementById("blackoutList");
const requestsList = document.getElementById("requestsList");
const waitingList = document.getElementById("waitingList");
const requestsEmptyMsg = document.getElementById("requestsEmptyMsg");

function slotCardHtml(slot, actionsHtml) {
    return `
        <div class="sched-slot-card ${slot.active === false ? "inactive" : ""}" data-slot-id="${escapeHtml(slot.id)}">
            <div class="sched-slot-day">${DAY_NAMES[slot.dayOfWeek].slice(0, 3)}</div>
            <div class="sched-slot-info">
                <div class="sched-slot-time">${formatTime(slot.startTime)} &ndash; ${formatTime(slot.endTime)}</div>
                <div class="sched-slot-meta">
                    <span class="sched-slot-tag">${escapeHtml(typeLabel(slot.sessionType))}</span>
                    ${slot.label ? `<span>${escapeHtml(slot.label)}</span>` : ""}
                    <span>${slot.capacity > 1 ? `${slot.capacity} spots` : "1:1"}</span>
                </div>
            </div>
            <div class="sched-slot-actions">${actionsHtml}</div>
        </div>
    `;
}

// ---- Coach: the week at a glance ----
// What the coach has so far (open times, days off, requests); the grid
// redraws whenever any of them loads (js/scheduleWeek.js).
const coachWeek = { slots: [], blackoutDates: [], requests: [], plans: [], start: "", view: "week", month: "", pickedDay: "" };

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
    const cells = monthDays({ month: coachWeek.month, slots: coachWeek.slots, blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests });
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
    const day = weekDays({ weekStart: weekStartOf(date), slots: coachWeek.slots, blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests }).find(d => d.date === date);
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
    const days = weekDays({ weekStart: coachWeek.start, slots: coachWeek.slots, blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests });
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
    const day = weekDays({ weekStart: coachWeek.start, slots: coachWeek.slots, blackoutDates: coachWeek.blackoutDates, requests: coachWeek.requests }).find(d => d.date === btn.dataset.planDate);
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
document.getElementById("addSlotLink").addEventListener("click", event => {
    event.preventDefault();
    const box = document.getElementById("addSlotBox");
    box.open = true;
    box.scrollIntoView({ behavior: "smooth", block: "start" });
});

async function refreshAvailability() {
    if (!currentUser) return;
    const { slots, blackoutDates } = await getCoachAvailability(currentUser.uid);
    coachWeek.slots = slots;
    coachWeek.blackoutDates = blackoutDates;
    renderCoachWeek();

    slotsList.innerHTML = "";
    slotsEmptyMsg.hidden = slots.length > 0;
    for (const slot of slots) {
        const wrap = document.createElement("div");
        wrap.innerHTML = slotCardHtml(slot, `
            <button type="button" class="clients-btn-secondary" data-action="toggle">${slot.active === false ? "Enable" : "Pause"}</button>
            <button type="button" class="clients-btn-icon" data-action="remove" aria-label="Remove slot"><span data-icon="trash"></span></button>
        `);
        const card = wrap.firstElementChild;
        card.querySelector('[data-action="toggle"]').addEventListener("click", async () => {
            await toggleAvailabilitySlot(slot.id, slot.active === false);
            refreshAvailability();
        });
        card.querySelector('[data-action="remove"]').addEventListener("click", async () => {
            if (!(await sbConfirm("Sessions you've already approved aren't affected.", { title: "Remove this slot?", confirmLabel: "Remove", danger: true }))) return;
            await removeAvailabilitySlot(slot.id);
            refreshAvailability();
        });
        slotsList.appendChild(card);
    }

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

slotForm.addEventListener("submit", async event => {
    event.preventDefault();
    const start = document.getElementById("slotStart").value;
    const end = document.getElementById("slotEnd").value;
    if (!start || !end || end <= start) {
        showMsg(slotMsg, "End time must be after start time.", true);
        return;
    }
    const submitBtn = slotForm.querySelector("button");
    submitBtn.disabled = true;
    try {
        await addAvailabilitySlot({
            dayOfWeek: Number(document.getElementById("slotDay").value),
            startTime: start,
            endTime: end,
            sessionType: document.getElementById("slotType").value,
            label: document.getElementById("slotLabel").value.trim(),
            capacity: Math.max(1, Number(document.getElementById("slotCapacity").value) || 1)
        });
        slotForm.reset();
        document.getElementById("slotCapacity").value = 1;
        slotMsg.hidden = true;
        refreshAvailability();
    } catch (error) {
        console.error("Adding slot failed:", error);
        showMsg(slotMsg, "Couldn't add that slot. Try again.", true);
    } finally {
        submitBtn.disabled = false;
    }
});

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
    list.innerHTML = items.map(w => `<div class="sched-wait" data-id="${escapeHtml(w.id)}"><div class="sched-wait-text"><strong>${escapeHtml(w.clientName || "Client")}</strong><span>${escapeHtml(formatDateShort(w.date))} \u00b7 ${escapeHtml(formatTime(w.startTime))}${w.label ? ` \u00b7 ${escapeHtml(w.label)}` : ""}</span></div><button type="button" class="sb-btn sb-btn-secondary" data-action="clear-wait">Clear</button></div>`).join("");
    list.querySelectorAll('[data-action="clear-wait"]').forEach(btn => btn.addEventListener("click", async () => {
        const id = btn.closest("[data-id]")?.dataset.id;
        if (!id) return;
        try { await leaveWaitlist(id); } catch (error) { toast(friendlyError(error, "clear that"), "error"); return; }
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
    const counts = bookedCounts(all, localToday());

    requestsList.innerHTML = "";
    waitingList.innerHTML = "";
    requestsEmptyMsg.hidden = requests.length > 0;
    document.getElementById("waitingWrap").hidden = waiting.length === 0;
    document.getElementById("waitingCount").textContent = waiting.length || "";

    for (const req of [...waiting, ...requests]) {
        const booked = req.allDates || req.dates || [];
        const datesLabel = booked.length > 1
            ? `${formatDateShort(booked[0])} (+${booked.length - 1} more, weekly)`
            : formatDateShort(booked[0]);

        let capacityNote = "";
        if (req.status === "requested") {
            const already = counts[req.slotId]?.[req.dates[0]] || 0;
            const cap = req.capacity || 1;
            if (cap > 1 || already > 0) {
                capacityNote = `<div class="sched-request-note${already >= cap ? " is-full" : ""}">${already}/${cap} already booked for ${escapeHtml(formatDateShort(req.dates[0]))}${already >= cap ? " — full" : ""}</div>`;
            }
        }

        const row = document.createElement("div");
        row.className = "clients-row sched-request-row";
        row.innerHTML = `
            <div class="clients-row-avatar">${escapeHtml((req.clientName || "?").slice(0, 1).toUpperCase())}</div>
            <div class="sched-request-detail">
                <strong>${escapeHtml(req.clientName)} &middot; ${escapeHtml(typeLabel(req.sessionType))}${req.label ? ` (${escapeHtml(req.label)})` : ""}</strong>
                <span>${escapeHtml(DAY_NAMES[req.dayOfWeek])}s, ${formatTime(req.startTime)}&ndash;${formatTime(req.endTime)} &middot; ${escapeHtml(datesLabel)}</span>
                ${req.clientNote ? `<div class="sched-request-note">"${escapeHtml(req.clientNote)}"</div>` : ""}
                ${req.status === "approved" && req.coachNote ? `<div class="sched-request-note sched-coach-note">Your notes: "${escapeHtml(req.coachNote)}"</div>` : ""}
                ${capacityNote}
                <span class="sched-request-status ${req.status}">${req.status}</span>
            </div>
            <div class="sched-request-actions">
                ${req.status === "requested" ? `
                    <button type="button" class="clients-btn-primary" data-action="approve">Approve</button>
                    <button type="button" class="clients-btn-secondary" data-action="deny">Deny</button>
                ` : ""}
                ${req.status === "approved" ? `
                    <a class="clients-btn-secondary" href="client.html?uid=${encodeURIComponent(req.clientUid)}&tab=sessions">Log sessions</a>
                ` : ""}
            </div>
        `;

        row.querySelector('[data-action="approve"]')?.addEventListener("click", () => respond(req, "approved"));
        row.querySelector('[data-action="deny"]')?.addEventListener("click", () => respond(req, "denied"));

        (req.status === "requested" ? waitingList : requestsList).appendChild(row);
    }
}

async function respond(req, status) {
    const note = await sbPrompt("Optional. It goes in the email and shows on their booking.", {
        title: `${status === "approved" ? "Approve" : "Decline"} ${req.clientName}'s request`,
        placeholder: status === "approved" ? "See you there!" : "Can we try another time?",
        multiline: true,
        maxLength: 1000,
        confirmLabel: status === "approved" ? "Approve" : "Decline"
    });
    if (note === null) return;
    try {
        // Approving checks, in one transaction, that every date still has
        // a spot (js/scheduling.js approveRequest): a 1:1 time already
        // given to someone else can't be given again.
        if (status === "approved") await syncSlotBookings();
        await respondToRequest(req.id, status, note);
    } catch (error) {
        if (error?.code === "slot-full") {
            await sbAlert(`Someone is already booked on ${error.dates.map(formatDateShort).join(", ")}. Decline this request so ${req.clientName} can pick another time.`, { title: "That time is taken" });
        } else if (error?.code === "day-off") {
            await sbAlert(`${error.dates.map(formatDateShort).join(", ")} is on your days off list. Take it off the list to approve this, or decline so ${req.clientName} can pick another time.`, { title: "You marked that day off" });
        } else if (error?.code === "not-waiting") {
            toast("That request was already answered.");
        } else {
            toast(friendlyError(error, "answer that request"));
        }
        refreshRequests();
        return;
    }
    sendBookingResponseEmail({
        clientEmail: req.clientEmail,
        clientName: req.clientName,
        coachName: currentUser.displayName || "Your coach",
        status,
        sessionType: typeLabel(req.sessionType),
        label: req.label,
        dayLabel: DAY_NAMES[req.dayOfWeek],
        startTime: formatTime(req.startTime),
        endTime: formatTime(req.endTime),
        dates: req.dates,
        coachNote: note,
        link: window.location.origin + window.location.pathname
    }).catch(() => {});
    toast(status === "approved" ? `Approved. ${req.clientName} gets an email.` : `Declined. ${req.clientName} gets an email.`);
    refreshRequests();
}

// ==========================================
// Client: book a session
// ==========================================

const coachSelect = document.getElementById("coachSelect");
const coachPickWrap = document.getElementById("coachPickWrap");
const coachOneLine = document.getElementById("coachOneLine");
const noCoachesMsg = document.getElementById("noCoachesMsg");
const availableSlotsEmptyMsg = document.getElementById("availableSlotsEmptyMsg");
const comingUpList = document.getElementById("comingUpList");
const comingUpEmptyMsg = document.getElementById("comingUpEmptyMsg");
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

    coachSelect.innerHTML = myCoaches.map(c => `<option value="${escapeHtml(c.coachUid)}">${escapeHtml(c.coachName || "Coach")}</option>`).join("");
    if (myCoaches.length) {
        selectedCoachUid = coachSelect.value || myCoaches[0].coachUid;
        coachSelect.value = selectedCoachUid;
        refreshAvailableSlots();
    }
}

coachSelect.addEventListener("change", () => {
    selectedCoachUid = coachSelect.value;
    refreshAvailableSlots();
});

// ---- Booking: usual time, day strip, one day's times ----
const bookUi = { kind: "all", day: "", coach: null, avail: null, mine: [], wait: [] };
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayEl = id => document.getElementById(id);

async function refreshAvailableSlots() {
    if (!selectedCoachUid) return;
    const coach = myCoaches.find(c => c.coachUid === selectedCoachUid);
    coachOneLine.hidden = myCoaches.length !== 1;
    coachOneLine.textContent = `Open times with ${coach?.coachName || "your coach"}.`;
    const [avail, mine, wait] = await Promise.all([
        getCoachAvailability(selectedCoachUid),
        listMyBookingRequests().catch(() => []),
        listMyWaitlist().catch(() => [])
    ]);
    bookUi.wait = wait.filter(w => w.coachUid === selectedCoachUid);
    bookUi.coach = coach;
    bookUi.avail = avail;
    bookUi.mine = mine.filter(r => r.coachUid === selectedCoachUid);
    bookUi.day = "";
    renderBook();
}

function bookTimes() {
    const now = new Date();
    return datedTimes({
        slots: bookUi.avail.slots, fullDates: bookUi.avail.fullDates, bookedCounts: bookUi.avail.bookedCounts, blackoutDates: bookUi.avail.blackoutDates,
        mine: bookUi.mine, waiting: bookUi.wait, today: localToday(), nowHHMM: `${now.getHours()}:${now.getMinutes()}`
    });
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
        toast(friendlyError(error, "join the waitlist"), "error");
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
        toast(friendlyError(error, "leave the waitlist"), "error");
    }
    renderBook();
}

function openFor(time) {
    const ctx = { fullDates: bookUi.avail.fullDates, blackoutDates: bookUi.avail.blackoutDates, mine: bookUi.mine, next: time.date };
    openBookOverlay(bookUi.coach, time.slot, ctx);
}

function renderBook() {
    const { avail } = bookUi;
    const slots = avail.slots.filter(s => s.active !== false);
    availableSlotsEmptyMsg.hidden = slots.length > 0;
    for (const id of ["usualCard", "bookKinds", "dayStrip", "dayTimes"]) dayEl(id).hidden = slots.length === 0;
    dayEl("bookCount").textContent = "";
    if (!slots.length) { dayEl("usualCard").hidden = true; return; }

    const today = localToday();
    const times = bookTimes();
    const days = daySummaries(times, { today, kind: bookUi.kind });
    if (!bookUi.day || !days.some(d => d.date === bookUi.day)) bookUi.day = firstDayWithOpen(days);
    const openCount = times.filter(t => t.state === "open" && matchesKind(t, bookUi.kind)).length;
    dayEl("reschedNote").hidden = !rescheduling;
    dayEl("reschedNote").innerHTML = rescheduling ? `Moving your ${escapeHtml(rescheduling.label)} session. Pick a new time. You keep the old one until you send the request. <button type="button" class="clients-btn-secondary" id="reschedStop">Don't move it</button>` : "";
    if (rescheduling) dayEl("reschedStop").onclick = () => { rescheduling = null; renderBook(); };
    dayEl("bookCount").textContent = `${openCount} open \u00b7 next 2 weeks`;
    const hrs = avail.cancelNoticeHours || 0;
    dayEl("noticeNote").hidden = !hrs;
    dayEl("noticeNote").textContent = hrs ? `Please cancel at least ${hrs} hour${hrs === 1 ? "" : "s"} before a session.` : "";

    // Your usual: the weekly time booked most, one tap.
    const usual = usualSlot(bookUi.mine, slots);
    const usualNext = usual && times.find(t => t.slot.id === usual.slot.id && t.state === "open");
    const card = dayEl("usualCard");
    card.hidden = !usualNext;
    if (usualNext) {
        card.innerHTML = `<span class="sb-usual-ic" data-icon="refresh"></span><span class="sb-usual-text"><span class="sb-kick tan">Your usual</span><b>${DAY_NAMES[usual.slot.dayOfWeek]}s \u00b7 ${formatTime(usual.slot.startTime)}</b><small>Next open ${escapeHtml(formatDateShort(usualNext.date))}. You've booked it ${usual.count} times.</small></span><span class="sb-usual-go">Book</span>`;
        card.onclick = () => openFor(usualNext);
    }

    dayEl("bookKinds").innerHTML = KINDS.map(k => `<button type="button" data-kind="${k.value}" class="${k.value === bookUi.kind ? "on" : ""}" aria-pressed="${k.value === bookUi.kind}">${k.label}</button>`).join("");

    dayEl("dayStrip").innerHTML = days.map((d, i) => {
        const dt = new Date(`${d.date}T00:00:00`);
        const note = d.mine ? "Yours" : d.open ? `${d.open} open` : d.full ? "Full" : "None";
        return `<button type="button" class="sb-day${d.date === bookUi.day ? " on" : ""}${!d.open && !d.mine && !d.full ? " none" : ""}" data-day="${d.date}" aria-pressed="${d.date === bookUi.day}"><span>${i === 0 ? "Today" : WEEKDAY[dt.getDay()]}</span><b>${dt.getDate()}</b><small>${note}</small>${d.mine ? `<i class="sb-dot"></i>` : ""}</button>`;
    }).join("");

    const list = times.filter(t => t.date === bookUi.day && matchesKind(t, bookUi.kind));
    const title = new Date(`${bookUi.day}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    dayEl("dayTimes").innerHTML = `<div class="sb-day-title">${escapeHtml(title)}</div>` + (list.length
        ? groupByPart(list).map(g => `<div class="sb-tg"><span class="sb-kick">${g.part}</span><div class="sb-tg-grid">${g.times.map(t => {
            const sub = t.state === "full" ? "Full \u00b7 join waitlist" : t.state === "waiting" ? "On waitlist" : t.state === "mine" ? "Yours" : isGroup(t.slot) ? `Group \u00b7 ${t.left} left` : (t.slot.label ? escapeHtml(t.slot.label) : "1-on-1");
            return `<button type="button" class="sb-slot${isGroup(t.slot) ? " grp" : ""}${t.state !== "open" ? ` is-${t.state}` : ""}" data-key="${escapeHtml(t.key)}"${t.state === "mine" ? " disabled" : ""}><b>${formatTime(t.slot.startTime)}</b><span>${sub}</span></button>`;
        }).join("")}</div></div>`).join("")
        : `<p class="clients-card-note">Nothing on this day. Try another.</p>`);
    hydrateIcons();
}

dayEl("bookKinds").addEventListener("click", event => {
    const btn = event.target.closest("[data-kind]");
    if (!btn) return;
    bookUi.kind = btn.dataset.kind;
    renderBook();
});
dayEl("dayStrip").addEventListener("click", event => {
    const btn = event.target.closest("[data-day]");
    if (!btn) return;
    bookUi.day = btn.dataset.day;
    renderBook();
});
dayEl("dayTimes").addEventListener("click", event => {
    const btn = event.target.closest("[data-key]");
    if (!btn || btn.disabled) return;
    const time = bookTimes().find(t => t.key === btn.dataset.key);
    if (!time) return;
    if (time.state === "full") return askWaitlist(time);
    if (time.state === "waiting") return dropWaitlist(time);
    openFor(time);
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
    if (!can("homework") || cachedRole() === "coach" || !myRequestsLoaded) { box.hidden = true; return; }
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
        <div class="sb-wdetail"><span class="sb-kick tan">${escapeHtml(formatDateShort(picked.date))}</span>${sessions}${work || ""}${!sessions && !work ? `<p class="sb-wnone">Nothing on this day. <a href="#availableSlotsWrap">Book a session</a></p>` : ""}</div>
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
    const weekly = hwOpenItems().filter(h => hwProgress(h, t).kind !== "goal").slice(0, 3);
    const left = weekly.reduce((n, h) => { const p = hwProgress(h, t); return n + Math.max(0, p.target - p.done); }, 0);
    box.innerHTML = `
        <div class="sb-next-top"><span class="sb-kick tan">Next session \u00b7 ${escapeHtml(rel)}</span><span class="sb-chip">Booked</span></div>
        <div class="sb-next-when"><b>${escapeHtml(formatTime(s.startTime))}</b><span>${escapeHtml(formatDateShort(s.date))} \u00b7 ${escapeHtml(typeLabel(s.sessionType))}${s.label ? ` \u00b7 ${escapeHtml(s.label)}` : ""}</span></div>
        <button type="button" class="sb-resched" id="reschedBtn">Reschedule</button>
        ${plan ? planCardHtml(plan) : ""}
        ${weekly.length ? `<div class="sb-next-hw"><div class="sb-sec-row"><span class="sb-kick">Before this session</span><span class="sb-kick tan">${left} practice${left === 1 ? "" : "s"} left</span></div>
            ${weekly.map(h => { const p = hwProgress(h, t); return `<a class="sb-bar-row" href="homework.html#${escapeHtml(h.id)}"><span>${escapeHtml(h.title)}</span><span class="sb-bar"><i style="width:${Math.min(100, p.done / p.target * 100)}%"></i></span><b>${p.done}/${p.target}</b></a>`; }).join("")}
            <a class="sb-next-btn" href="homework.html">Practice now</a></div>` : ""}`;
    dayEl("reschedBtn").onclick = () => rescheduleSession(s);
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
    dayEl("availableSlotsWrap").scrollIntoView({ behavior: "smooth", block: "start" });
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
    try { hwItems = await listMyHomework(); } catch (error) { console.warn("Southbound: couldn't load homework.", error); return; }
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
function requestRowHtml(req) {
    const booked = req.allDates || req.dates || [];
    const datesLabel = booked.length > 1
        ? `${formatDateShort(booked[0])} (+${booked.length - 1} more, weekly)`
        : formatDateShort(booked[0]);
    const waiting = req.status === "requested";
    return `
        <div class="clients-row sched-request-row" data-id="${escapeHtml(req.id)}">
            <div class="sched-request-detail">
                <strong>${escapeHtml(typeLabel(req.sessionType))}${req.label ? ` (${escapeHtml(req.label)})` : ""} &middot; ${escapeHtml(DAY_NAMES[req.dayOfWeek])}s, ${formatTime(req.startTime)}&ndash;${formatTime(req.endTime)}</strong>
                <span>${escapeHtml(datesLabel)}${req.coachName ? ` &middot; with ${escapeHtml(req.coachName)}` : ""}</span>
                ${req.coachNote ? `<div class="sched-request-note sched-coach-note">Coach: "${escapeHtml(req.coachNote)}"</div>` : ""}
                <span class="sched-request-status ${waiting ? "requested" : "denied"}">${waiting ? "Waiting" : "Not booked"}</span>
            </div>
            <div class="sched-request-actions">
                ${waiting ? `<button type="button" class="clients-btn-icon" data-action="cancel" aria-label="Cancel request"><span data-icon="trash"></span></button>` : ""}
            </div>
        </div>`;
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
    comingUpEmptyMsg.hidden = upcoming.length > 0;
    dayEl("comingUpWrap").hidden = upcoming.length > 0 && !others.length;
    dayEl("comingUpTitle").textContent = next ? "Also coming up" : "Coming up";

    const asked = [...waiting, ...declined];
    myRequestsWrap.hidden = !asked.length;
    myRequestsList.innerHTML = asked.map(requestRowHtml).join("");
    myRequestsList.querySelectorAll('[data-action="cancel"]').forEach(btn => btn.addEventListener("click", async () => {
        const id = btn.closest("[data-id]")?.dataset.id;
        if (!id) return;
        if (!(await sbConfirm("Your coach will see it was cancelled.", { title: "Cancel this request?", confirmLabel: "Cancel request", cancelLabel: "Keep it", danger: true }))) return;
        await cancelBookingRequest(id);
        refreshMyRequests();
    }));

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
    sendBookingCancelledEmail({
        clientName: req.clientName, sessionType: typeLabel(req.sessionType), label: req.label, dayLabel: DAY_NAMES[req.dayOfWeek],
        startTime: formatTime(req.startTime), endTime: formatTime(req.endTime), dates: [date]
    }).catch(() => {});
}

// ---- Book overlay ----

const bookOverlay = document.getElementById("bookOverlay");
const bookSlotMeta = document.getElementById("bookSlotMeta");
const bookSlotTitle = document.getElementById("bookSlotTitle");
const bookForm = document.getElementById("bookForm");
const bookStartDate = document.getElementById("bookStartDate");
const bookWeeksField = document.getElementById("bookWeeksField");
const bookWeeks = document.getElementById("bookWeeks");
const bookNote = document.getElementById("bookNote");
const bookSubmitBtn = document.getElementById("bookSubmitBtn");
const bookMsg = document.getElementById("bookMsg");
const bookCloseBtn = document.getElementById("bookCloseBtn");

let bookState = null;

function openBookOverlay(coach, slot, taken) {
    bookState = { coach, slot, taken };
    bookSlotMeta.textContent = coach.coachName || "Coach";
    bookSlotTitle.textContent = `${DAY_NAMES[slot.dayOfWeek]}s, ${formatTime(slot.startTime)}–${formatTime(slot.endTime)}`;

    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    bookStartDate.min = todayIso;
    bookStartDate.value = taken.next || generateWeeklyDates(todayIso, slot.dayOfWeek, 1)[0];
    bookForm.bookMode.value = "single";
    bookWeeksField.hidden = true;
    bookWeeks.value = 6;
    bookNote.value = "";
    bookMsg.hidden = true;

    bookOverlay.hidden = false;
}

document.querySelectorAll('input[name="bookMode"]').forEach(radio => {
    radio.addEventListener("change", () => {
        bookWeeksField.hidden = bookForm.bookMode.value !== "recurring";
    });
});

bookForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!bookState) return;

    const weeks = bookForm.bookMode.value === "recurring" ? Math.max(2, Number(bookWeeks.value) || 2) : 1;
    const problem = startDateProblem(bookState.slot, bookStartDate.value, localToday());
    if (problem) {
        showMsg(bookMsg, problem === "past" ? "That date has passed. Pick a later one." : `This time is on ${DAY_NAMES[bookState.slot.dayOfWeek]}s. Pick a ${DAY_NAMES[bookState.slot.dayOfWeek]}.`, true);
        return;
    }
    const dates = generateWeeklyDates(bookStartDate.value, bookState.slot.dayOfWeek, weeks);
    const taken = takenDates(bookState.slot, dates, bookState.taken.fullDates, bookState.taken.mine);
    if (taken.length) {
        showMsg(bookMsg, `Already taken: ${taken.map(formatDateShort).join(", ")}. Pick another start date${weeks > 1 ? " or fewer weeks" : ""}.`, true);
        return;
    }

    const off = dates.filter(d => (bookState.taken.blackoutDates || []).includes(d));
    if (off.length) {
        showMsg(bookMsg, `Your coach is off ${off.map(formatDateShort).join(", ")}. Pick another start date${weeks > 1 ? " or fewer weeks" : ""}.`, true);
        return;
    }

    bookSubmitBtn.disabled = true;
    bookMsg.hidden = true;
    try {
        const created = await requestBooking({
            coachUid: bookState.coach.coachUid,
            coachName: bookState.coach.coachName,
            slot: bookState.slot,
            dates,
            weeks,
            clientNote: rescheduling ? `Reschedule of ${rescheduling.label}. ${bookNote.value}`.trim() : bookNote.value
        });
        sendBookingRequestEmail({
            coachEmail: bookState.coach.coachEmail,
            coachName: bookState.coach.coachName,
            clientName: created.clientName,
            sessionType: typeLabel(created.sessionType),
            label: created.label,
            dayLabel: DAY_NAMES[created.dayOfWeek],
            startTime: formatTime(created.startTime),
            endTime: formatTime(created.endTime),
            dates: created.dates,
            clientNote: created.clientNote,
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
        showMsg(bookMsg, error?.code === "permission-denied"
            ? "Couldn't send that request. That time may have just been taken, so close this and pick another."
            : "Couldn't send that request. Try again.", true);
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
