/* ==========================================
   Southbound — Scheduling

   Lets a coach publish recurring weekly availability (day, time,
   session type, capacity -- 1 for 1:1, more for group) and lets a
   linked client request time on it, single-date or recurring across
   a chosen number of weeks. Every request needs the coach's manual
   approval -- there's no instant-book here.

   Reuses the same coachLinks trust relationship plan-sharing already
   established: a client can only see or book a coach's availability
   once that coach has accepted their invite code. See
   firestore.rules for the actual enforcement.
========================================== */

import { db } from "./firebase.js";
import { waitForUser } from "./auth.js";
import {
    doc, getDoc, setDoc,
    collection, query, where, getDocs, addDoc, updateDoc, deleteDoc,
    serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { attachLogs } from "./sessionModel.js";
import { waitId, cleanNotice, publicSession, isGroup, ANY_GROUP, ANY_DATE } from "./soccerBooking.js";
import { generateWeeklyDates, slotBookingFields, fullDatesBySlot } from "./slotBookings.js";

// Session logs (js/sessionLogs.js) ride along with the requests: each
// request gets `logs` and `allDates`, and cancelled dates leave `dates`.
// Logs that can't be read (rules not published yet, offline with nothing
// cached) = the requests exactly as before, with no `logs` at all, so
// nothing nags about sessions that can't be logged.
async function withLogs(requests, role) {
    try {
        const { listSessionLogs } = await import("./sessionLogs.js");
        return attachLogs(requests, await listSessionLogs(role));
    } catch (error) {
        if (error?.code !== "permission-denied") console.warn("Southbound: session logs unavailable.", error);
        return requests;
    }
}

export const SESSION_TYPES = [
    { value: "soccer", label: "Soccer" },
    { value: "running", label: "Running" },
    { value: "strength", label: "Strength" },
    { value: "general", label: "General" }
];

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function availabilityDoc(coachUid) {
    return doc(db, "coachAvailability", coachUid);
}

function uid() {
    return window.crypto?.randomUUID ? window.crypto.randomUUID() : `slot-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

// ---- Coach availability ----

export async function getCoachAvailability(coachUid) {
    const snap = await getDoc(availabilityDoc(coachUid));
    if (!snap.exists()) return { slots: [], events: [], blackoutDates: [], paymentNote: "", cancelNoticeHours: 0, fullDates: {}, bookedCounts: {} };
    const data = snap.data();
    return {
        // One-date sessions sit beside the weekly slots, not in them: an app from
        // before they existed would offer one every week.
        slots: data.slots || [], events: data.events || [], blackoutDates: data.blackoutDates || [], paymentNote: String(data.paymentNote || ""), cancelNoticeHours: cleanNotice(data.cancelNoticeHours),
        // Dates with no spot left, per slot (js/slotBookings.js).
        fullDates: data.fullDates || {},
        // Approved bookings per slot and date, for "3 spots left" on a group.
        bookedCounts: data.bookedCounts || {}
    };
}

// How clients pay the coach (Venmo, Zelle, cash...), shown on a client's
// package card while a payment is due (Phase 9). Kept on the availability
// doc: only the coach writes it and only linked clients read it, which is
// exactly who should see it (no rules change).
export const PAYMENT_NOTE_MAX = 500;
export async function savePaymentNote(text) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const paymentNote = String(text || "").replace(/\r/g, "").trim().slice(0, PAYMENT_NOTE_MAX);
    await setDoc(availabilityDoc(user.uid), { paymentNote, updatedAt: serverTimestamp() }, { merge: true });
    return paymentNote;
}

export async function saveCoachAvailability(slots, blackoutDates) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    await setDoc(availabilityDoc(user.uid), { slots, blackoutDates, updatedAt: serverTimestamp() }, { merge: true });
}

export async function removeAvailabilitySlot(slotId) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const current = await getCoachAvailability(user.uid);
    await saveCoachAvailability(current.slots.filter(s => s.id !== slotId), current.blackoutDates);
}

export async function toggleAvailabilitySlot(slotId, active) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const current = await getCoachAvailability(user.uid);
    await saveCoachAvailability(
        current.slots.map(s => s.id === slotId ? { ...s, active } : s),
        current.blackoutDates
    );
}

// Coach: post a session, or save changes to one (same id, so its bookings
// stay counted). A slot with `date` is a one-date session, else weekly.
export async function savePostedSession(slot, id = "") {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const ref = availabilityDoc(user.uid);
    const current = await getCoachAvailability(user.uid);
    const old = [...current.slots, ...current.events].find(s => s.id === id);
    const saved = { ...old, id: id || uid(), ...slot };
    const swap = list => list.some(s => s.id === saved.id) ? list.map(s => s.id === saved.id ? saved : s) : [...list, saved];
    // Sessions long past are dropped so the doc doesn't grow for ever.
    const keep = new Date(Date.now() - 30 * 864e5).toLocaleDateString("en-CA");
    const patch = saved.date ? { events: swap(current.events).filter(e => e.date >= keep) } : { slots: swap(current.slots) };
    await setDoc(ref, { blackoutDates: current.blackoutDates, ...patch, updatedAt: serverTimestamp() }, { merge: true });
    // The website's copy can be refused (rules not published yet) without losing the session.
    let published = true;
    try { await publishSession({ ...saved, wasPublic: Boolean(old?.isPublic) }, current.bookedCounts, user.uid); }
    catch (error) { published = false; console.warn("Southbound: couldn't update the website.", error); }
    return { slot: saved, published };
}

export async function removeEvent(id) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const current = await getCoachAvailability(user.uid);
    const event = current.events.find(e => e.id === id);
    // Off the website first: a session that's gone must not still be advertised.
    if (event?.isPublic) await deleteDoc(doc(db, "publicSessions", id));
    await setDoc(availabilityDoc(user.uid), { events: current.events.filter(e => e.id !== id), updatedAt: serverTimestamp() }, { merge: true });
}

// The website's copy of a one-date group session (publicSessions, readable
// by anyone). Written when it's posted or changed and when a spot fills.
async function publishSession(slot, counts, coachUid) {
    if (!slot.date) return;
    const ref = doc(db, "publicSessions", slot.id);
    if (slot.isPublic) await setDoc(ref, { ...publicSession(slot, coachUid, counts?.[slot.id]?.[slot.date] || 0), updatedAt: serverTimestamp() });
    else if (slot.wasPublic) await deleteDoc(ref);
}
// A spot filled or freed. Never blocks an approval: the site just catches up later.
function publishSpots(events, counts, coachUid) {
    for (const e of events || []) {
        if (e.isPublic && e.date >= localToday()) publishSession(e, counts, coachUid).catch(error => console.warn("Southbound: couldn't update the website's spots.", error));
    }
}

export async function addBlackoutDate(dateStr) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const current = await getCoachAvailability(user.uid);
    if (current.blackoutDates.includes(dateStr)) return;
    await saveCoachAvailability(current.slots, [...current.blackoutDates, dateStr]);
}

export async function removeBlackoutDate(dateStr) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const current = await getCoachAvailability(user.uid);
    await saveCoachAvailability(current.slots, current.blackoutDates.filter(d => d !== dateStr));
}

// Date math lives in js/slotBookings.js (pure, unit-tested).
export { generateWeeklyDates };

// ---- Booking requests ----

export async function requestBooking({ coachUid, coachName, slot, dates, weeks, clientNote, player = {} }) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    if (!dates?.length) throw new Error("no-dates");

    const payload = {
        coachUid,
        coachName: coachName || "Coach",
        clientUid: user.uid,
        clientName: user.displayName || "Client",
        clientEmail: user.email || "",
        playerName: player.name || "",
        playerAge: player.age || null,
        place: slot.place || "",
        price: slot.price || "",
        bring: slot.bring || "",
        slotId: slot.id,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        sessionType: slot.sessionType,
        label: slot.label || "",
        capacity: slot.capacity || 1,
        recurring: weeks > 1 ? { weeks } : false,
        dates,
        status: "requested",
        clientNote: clientNote || "",
        coachNote: "",
        createdAt: serverTimestamp(),
        respondedAt: null
    };
    const ref = await addDoc(collection(db, "bookingRequests"), payload);
    return { id: ref.id, ...payload };
}

export async function listMyBookingRequests() {
    const user = await waitForUser();
    if (!user) return [];
    const snap = await getDocs(query(collection(db, "bookingRequests"), where("clientUid", "==", user.uid)));
    return withLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })), "client");
}

export async function listRequestsForMyClients() {
    const user = await waitForUser();
    if (!user) return [];
    const snap = await getDocs(query(collection(db, "bookingRequests"), where("coachUid", "==", user.uid)));
    return withLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })), "coach");
}

// Undo an approval: it goes back to waiting and its spot opens again.
export async function undoApproval(requestId) {
    await updateDoc(doc(db, "bookingRequests", requestId), { status: "requested", coachNote: "", respondedAt: null });
    await syncSlotBookings().catch(error => console.warn("Southbound: couldn't free that time.", error));
}

// Decline, but offer another time ({ slotId, date }) the client can take.
export async function offerTime(requestId, offer) {
    await updateDoc(doc(db, "bookingRequests", requestId), { status: "denied", coachNote: "", offer, respondedAt: serverTimestamp() });
}

// Decline or cancel. Approving goes through approveRequest, which
// checks the slot still has room.
export async function respondToRequest(requestId, status, coachNote) {
    if (status === "approved") return approveRequest(requestId, coachNote);
    await updateDoc(doc(db, "bookingRequests", requestId), {
        status,
        coachNote: coachNote || "",
        respondedAt: serverTimestamp()
    });
}

const localToday = () => new Date().toLocaleDateString("en-CA");

// Coach: rebuild the "what's taken" summary on the availability doc
// from the approved bookings (cancelled sessions free their dates).
// Runs whenever the coach's Schedule loads and before each approval, so
// it also catches bookings from before the summary existed. Writes only
// when something changed.
export async function syncSlotBookings(requests) {
    const user = await waitForUser();
    // Offline, the list may be an old copy: never write a summary from it.
    if (!user || navigator.onLine === false) return null;
    const list = requests || await listRequestsForMyClients();
    const ref = availabilityDoc(user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    const fields = slotBookingFields(list, [...(data.slots || []), ...(data.events || [])], localToday());
    const same = JSON.stringify(fields.bookedCounts) === JSON.stringify(data.bookedCounts || {})
        && JSON.stringify(fields.fullDates) === JSON.stringify(data.fullDates || {});
    // updateDoc replaces each map whole (a merge would keep stale dates).
    if (!same) {
        await updateDoc(ref, fields);
        publishSpots(data.events, fields.bookedCounts, user.uid);
    }
    return fields;
}

// Coach: approve a request, in one transaction with the slot's booked
// counts, so a date that's already full (1:1 already taken, a group at
// capacity) can't be approved twice, even from two devices at once.
// Throws { code: "slot-full", dates } when a date has no spot left,
// { code: "day-off", dates } when a date is one of the coach's days off, and
// { code: "not-waiting" } when the request was already answered.
export async function approveRequest(requestId, coachNote) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const requestRef = doc(db, "bookingRequests", requestId);
    const availRef = availabilityDoc(user.uid);
    const today = localToday();
    const done = await runTransaction(db, async tx => {
        const requestSnap = await tx.get(requestRef);
        const availSnap = await tx.get(availRef);
        const req = requestSnap.data() || {};
        if (req.status !== "requested") throw Object.assign(new Error("not-waiting"), { code: "not-waiting" });

        const avail = availSnap.exists() ? availSnap.data() : {};
        const slots = [...(avail.slots || []), ...(avail.events || [])];
        const slot = slots.find(s => s.id === req.slotId);
        const cap = Math.max(1, Number(slot?.capacity ?? req.capacity) || 1);
        const counts = { ...(avail.bookedCounts || {}) };
        const slotCounts = { ...(counts[req.slotId] || {}) };
        const dates = [...new Set(req.dates || [])].filter(d => d >= today);
        const off = dates.filter(d => (avail.blackoutDates || []).includes(d));
        if (off.length) throw Object.assign(new Error("day-off"), { code: "day-off", dates: off });
        const full = dates.filter(d => (slotCounts[d] || 0) >= cap);
        if (full.length) throw Object.assign(new Error("slot-full"), { code: "slot-full", dates: full });

        tx.update(requestRef, { status: "approved", coachNote: coachNote || "", respondedAt: serverTimestamp() });
        if (availSnap.exists() && req.slotId && dates.length) {
            for (const d of dates) slotCounts[d] = (slotCounts[d] || 0) + 1;
            counts[req.slotId] = slotCounts;
            tx.update(availRef, { bookedCounts: counts, fullDates: fullDatesBySlot(counts, slots) });
        }
        return { events: (avail.events || []).filter(e => e.id === req.slotId), counts };
    });
    publishSpots(done.events, done.counts, user.uid);
}

// Coach: add or change notes on an approved session after it happens
// (what you worked on, homework). firestore.rules already allow this --
// the status stays "approved" and only coachNote/respondedAt change.
export async function setSessionNotes(requestId, coachNote) {
    await updateDoc(doc(db, "bookingRequests", requestId), {
        coachNote: coachNote || "",
        respondedAt: serverTimestamp()
    });
}

export async function cancelBookingRequest(requestId) {
    await updateDoc(doc(db, "bookingRequests", requestId), { status: "cancelled", respondedAt: serverTimestamp() });
}

// How many hours before a session a client should cancel (0 = no rule).
// Kept on the availability doc like the payment note: no rules change.
export async function saveCancelNotice(hours) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const cancelNoticeHours = cleanNotice(hours);
    await setDoc(availabilityDoc(user.uid), { cancelNoticeHours, updatedAt: serverTimestamp() }, { merge: true });
    return cancelNoticeHours;
}

// ---- Waitlist (bookingWaitlist, Phase D) ----
export async function joinWaitlist({ coachUid, slot, date }) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    const id = waitId(coachUid, user.uid, slot.id, date);
    await setDoc(doc(db, "bookingWaitlist", id), {
        coachUid, clientUid: user.uid, clientName: user.displayName || "Client",
        slotId: slot.id, date, startTime: slot.startTime, label: slot.label || "",
        createdAt: serverTimestamp()
    });
    return id;
}

export async function leaveWaitlist(id) {
    await deleteDoc(doc(db, "bookingWaitlist", id));
}

export async function listMyWaitlist() {
    const user = await waitForUser();
    if (!user) return [];
    const snap = await getDocs(query(collection(db, "bookingWaitlist"), where("clientUid", "==", user.uid)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function listWaitlistForCoach() {
    const user = await waitForUser();
    if (!user) return [];
    const snap = await getDocs(query(collection(db, "bookingWaitlist"), where("coachUid", "==", user.uid)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.date.localeCompare(b.date));
}

// "Tell me when there's a date": one entry for any group session to come.
export const joinGroupNews = coachUid => joinWaitlist({ coachUid, slot: ANY_GROUP, date: ANY_DATE });

// Coach: a group session was posted. Email everyone who asked to hear, once.
// Returns how many. `emailOf(clientUid)` finds the address.
export async function tellGroupNews(slot, emailOf, send) {
    if (!isGroup(slot)) return 0;
    const asked = (await listWaitlistForCoach()).filter(w => w.slotId === ANY_GROUP.id);
    let told = 0;
    for (const w of asked) {
        const email = emailOf(w.clientUid);
        if (!email || !(await send({ clientEmail: email, clientName: w.clientName, slot }))) continue;
        told++;
        await leaveWaitlist(w.id).catch(() => {});
    }
    return told;
}
