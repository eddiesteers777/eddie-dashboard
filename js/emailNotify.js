/* ==========================================
   Southbound — Email Notifications (EmailJS)

   A static site has no server, so emails go out through EmailJS from
   the browser: a public key (meant to be exposed, like the Firebase
   config) plus a service and two templates set up in Eddie's EmailJS
   account. The free plan allows 200 emails a month and 2 templates,
   so everything is built on exactly two:

   1. "Coach alert" -- the recipient is fixed to Eddie's own address
      INSIDE EmailJS (never in this public repo), so these can only
      ever reach him. Used for booking requests, new applications,
      website questions and submitted check-ins.
   2. "Client update" -- sent to the client ({{to_email}}). Used for
      booking approvals/denials and check-in feedback.

   Both templates use the same variables: {{subject}}, {{headline}},
   {{details}}, {{link}}; the client one also uses {{to_name}}.

   Until the values below are filled in, emails are skipped quietly
   (logged to the console) -- bookings, applications and check-ins
   all work fully without them; this only adds the email on top. The
   Coach Dashboard's "Still to set up" card shows which are off.
========================================== */
import { emojiPlainText } from "./emoji.js";
import { applicationLines } from "./applicationForm.js";

const SERVICE_ID = "service_vgrqpxp";
const TEMPLATE_COACH_ALERT_ID = "template_09f1ynl";
const TEMPLATE_CLIENT_UPDATE_ID = "template_y44xbx1";
const PUBLIC_KEY = "LmASOr5Jpz-ykYRgm";

const isSet = value => !value.startsWith("YOUR_");
const coreConfigured = () => isSet(SERVICE_ID) && isSet(PUBLIC_KEY);

export function isEmailConfigured() {
    return coreConfigured() && isSet(TEMPLATE_COACH_ALERT_ID) && isSet(TEMPLATE_CLIENT_UPDATE_ID);
}

// Which email features are live -- shown on the Coach Dashboard so an
// unconfigured feature is visible instead of silently doing nothing.
export function getEmailSetupStatus() {
    return {
        coachAlerts: coreConfigured() && isSet(TEMPLATE_COACH_ALERT_ID),
        clientUpdates: coreConfigured() && isSet(TEMPLATE_CLIENT_UPDATE_ID)
    };
}

// Absolute link to a page of this site, wherever it's hosted.
function pageUrl(page) {
    return new URL(page, window.location.href).href;
}

let loadPromise = null;
function loadEmailJs() {
    if (window.emailjs) return Promise.resolve(window.emailjs);
    if (loadPromise) return loadPromise;
    loadPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js";
        script.onload = () => {
            try {
                window.emailjs.init({ publicKey: PUBLIC_KEY });
                resolve(window.emailjs);
            } catch (error) { reject(error); }
        };
        script.onerror = () => reject(new Error("emailjs-load-failed"));
        document.head.appendChild(script);
    });
    return loadPromise;
}

// Emails asked for while the phone is offline (a pain flag logged on a
// run, a check-in) wait here, on this device only, and go out when the
// connection comes back (js/netStatus.js calls flushEmailOutbox), at
// most 20 and for up to 3 days.
const OUTBOX_KEY = "sb-email-outbox";
function readOutbox() {
    try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]") || []; } catch { return []; }
}
function writeOutbox(items) {
    try {
        if (items.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
        else localStorage.removeItem(OUTBOX_KEY);
    } catch { /* storage unavailable: the email is lost, as before */ }
}
function queueEmail(templateId, params) {
    writeOutbox([...readOutbox(), { templateId, params, at: Date.now() }].slice(-20));
}
let flushing = false;
export async function flushEmailOutbox() {
    if (flushing || navigator.onLine === false) return 0;
    flushing = true;
    let sent = 0;
    try {
        const all = readOutbox().filter(item => Date.now() - item.at < 3 * 86400000);
        // One still inside its Undo time stays (holdBookingResponseEmail).
        const fresh = all.filter(item => !(item.after > Date.now()));
        writeOutbox(all.filter(item => item.after > Date.now()));
        for (const item of fresh) {
            if (await send(item.templateId, item.params)) sent++;
        }
    } finally {
        flushing = false;
    }
    return sent;
}

async function send(templateId, params) {
    if (!coreConfigured() || !isSet(templateId)) {
        console.warn("Southbound: this email isn't set up yet (js/emailNotify.js) — skipped it; everything else still went through.");
        return false;
    }
    if (navigator.onLine === false) {
        queueEmail(templateId, params);
        return false;
    }
    try {
        const emailjs = await loadEmailJs();
        // Emails can't draw Southbound reactions: ":sb_pr:" goes out as "[PR]".
        const plain = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === "string" ? emojiPlainText(v) : v]));
        await emailjs.send(SERVICE_ID, templateId, plain);
        return true;
    } catch (error) {
        if (navigator.onLine === false) queueEmail(templateId, params);
        else console.warn("Southbound: email notification failed to send.", error);
        return false;
    }
}

// An alert about another coach's client goes to that coach, at the address their own app keeps
// (js/coachAlerts.js). No address, or it can't be read: it goes to Eddie, so nothing is lost.
async function coachAlert({ coachUid, coachName, subject, headline, details, page }) {
    if (coachUid) {
        const { alertEmailOf } = await import("./coachAlerts.js");
        const toEmail = await alertEmailOf(coachUid);
        if (toEmail) return clientUpdate({ toEmail, toName: String(coachName || "").split(" ")[0] || "Coach", subject, headline, details, page });
    }
    return send(TEMPLATE_COACH_ALERT_ID, { subject, headline, details, link: pageUrl(page) });
}

function clientUpdate({ toEmail, toName, subject, headline, details, page }) {
    if (!toEmail) return Promise.resolve(false);
    return send(TEMPLATE_CLIENT_UPDATE_ID, {
        to_email: toEmail,
        to_name: toName || "there",
        subject, headline, details,
        link: pageUrl(page)
    });
}

const lines = (...parts) => parts.filter(Boolean).join("\n");

// "2026-09-21" -> "Sep 21"
function niceDate(isoDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || "")) return isoDate || "";
    const [y, m, d] = isoDate.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function sessionLine({ sessionType, label, dayLabel, startTime, endTime }) {
    return `${sessionType || "Session"}${label ? ` (${label})` : ""}: ${dayLabel || ""}s, ${startTime || ""}–${endTime || ""}`;
}

// "Tue, Jan 5", and for a weekly booking how many and until when.
function datesLine(dates = []) {
    const list = [...dates].sort();
    if (!list.length) return "";
    const day = iso => new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    return list.length === 1 ? `Date: ${day(list[0])}` : `${list.length} sessions: ${day(list[0])} to ${day(list[list.length - 1])}`;
}

// ---- To the coach ----

export function sendBookingRequestEmail({ coachUid, coachName, playerName, clientName, dates, clientNote, ...session }) {
    const count = dates?.length || 1;
    return coachAlert({
        coachUid, coachName,
        subject: `New session request from ${clientName || "a client"}`,
        headline: `${clientName || "A client"} requested ${count === 1 ? "a session" : `${count} sessions`}.`,
        details: lines(sessionLine(session), datesLine(dates), playerName ? `Player: ${playerName}` : "", clientNote ? `Note: ${clientNote}` : ""),
        page: "schedule.html?tab=availability"
    });
}

// A client cancelled a session that was already booked.
export function sendBookingCancelledEmail({ coachUid, coachName, clientName, dates, ...session }) {
    return coachAlert({
        coachUid, coachName,
        subject: `${clientName || "A client"} cancelled a session`,
        headline: `${clientName || "A client"} cancelled a booked session.`,
        details: lines(sessionLine(session), datesLine(dates)),
        page: "schedule.html?tab=availability"
    });
}

// Someone signed in for the first time and is waiting to be approved.
export function sendSignupEmail({ name, email, invitedBy = "" }) {
    return coachAlert({
        subject: `New sign-up: ${name || "someone new"}`,
        headline: `${name || "Someone new"} signed up and is waiting for you to approve them.`,
        details: lines(email ? `Email: ${email}` : "", invitedBy ? `Invited by: ${invitedBy}` : ""),
        page: "clients.html?tab=pending"
    });
}

// An application from the open Apply form (js/applicationForm.js shape).
export function sendApplicationEmail(app) {
    const name = app?.name || "someone new";
    return coachAlert({
        subject: `New application: ${name}`,
        headline: `${app?.name || "Someone"} applied to train with you.`,
        details: lines(
            app?.email ? `Email: ${app.email}` : "",
            app?.phone ? `Phone: ${app.phone}` : "",
            ...applicationLines(app || {})
        ),
        page: "coach.html#applications"
    });
}

export function sendInquiryEmail({ name, email, phone, interest, who, athleteAge, message }) {
    return coachAlert({
        subject: `New question from ${name || "the website"}`,
        headline: `${name || "Someone"} sent a question through the website.`,
        details: lines(
            `About: ${interest}`,
            who === "child" ? `For their child${athleteAge ? ` (age ${athleteAge})` : ""}` : "",
            email ? `Email: ${email}` : "",
            phone ? `Phone: ${phone}` : "",
            `Message: ${message}`
        ),
        page: "coach.html#inquiries"
    });
}

export function sendCheckinSubmittedEmail({ coachUid, coachName, clientName, weekOf, rating, notes }) {
    return coachAlert({
        coachUid, coachName,
        subject: `${clientName || "A client"} checked in`,
        headline: `${clientName || "A client"} submitted their check-in for the week of ${niceDate(weekOf) || "this week"}.`,
        details: lines(rating ? `Rating: ${rating}/5` : "", notes ? `Notes: ${notes}` : ""),
        page: "checkin.html?tab=review"
    });
}

// Eddie approved someone who came through this coach's invite link.
export function sendNewPlayerEmail({ coachEmail, coachName, scope, clientName }) {
    return clientUpdate({
        toEmail: coachEmail,
        toName: String(coachName || "").split(" ")[0] || "Coach",
        subject: `${scope === "soccer" ? "New player" : "New client"}: ${clientName || "someone you invited"}`,
        headline: `${clientName || "Someone you invited"} is approved and on your list now.`,
        details: "",
        page: scope === "soccer" ? "soccer-players.html" : "clients.html"
    });
}

// ---- To the client ----

export const sendBookingResponseEmail = args => clientUpdate(bookingResponse(args));

// The same email after a few seconds, so Undo can stop it. It waits in the
// outbox, so closing the page doesn't lose it: the next page load sends it.
export function holdBookingResponseEmail(args, ms) {
    const m = bookingResponse(args);
    if (!m.toEmail) return () => {};
    const hold = `h${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    writeOutbox([...readOutbox(), {
        templateId: TEMPLATE_CLIENT_UPDATE_ID, at: Date.now(), after: Date.now() + ms, hold,
        params: { to_email: m.toEmail, to_name: m.toName || "there", subject: m.subject, headline: m.headline, details: m.details, link: pageUrl(m.page) }
    }].slice(-20));
    // Another email may be going out at that moment: look again until it's gone.
    let timer = setTimeout(async function go() {
        await flushEmailOutbox();
        if (navigator.onLine !== false && readOutbox().some(item => item.hold === hold)) timer = setTimeout(go, 3000);
    }, ms + 100);
    return () => { clearTimeout(timer); writeOutbox(readOutbox().filter(item => item.hold !== hold)); };
}

function bookingResponse({ clientEmail, clientName, coachName, playerName, status, coachNote, dates, place, bring, offer, ...session }) {
    const approved = status === "approved";
    const who = playerName ? ` for ${playerName}` : "";
    return {
        toEmail: clientEmail,
        toName: clientName,
        subject: approved ? "Your session is booked" : offer ? "Can you do another time?" : "About your session request",
        headline: offer ? `${coachName || "Your coach"} can't make the time you asked for${who}, but can do ${offer}. Open the app to take it.`
            : `${coachName || "Your coach"} ${approved ? "approved" : "couldn't make"} your session request${who}.`,
        details: lines(sessionLine(session), datesLine(dates), approved && place ? `Where: ${place}` : "", approved && bring ? `Bring: ${bring}` : "", coachNote ? `Note: ${coachNote}` : ""),
        page: "schedule.html?tab=book"
    };
}

// The coach cancelled one session (Client Hub > Sessions).
export function sendSessionCancelledEmail({ clientEmail, clientName, coachName, date, ...session }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "Your session was cancelled",
        headline: `Your session with ${coachName || "your coach"} was cancelled.`,
        details: lines(sessionLine(session), datesLine([date])),
        page: "schedule.html?tab=book"
    });
}

// A group session was posted and this client asked to hear about it.
export function sendGroupPostedEmail({ clientEmail, clientName, coachName, name, when, place }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "A group session is open",
        headline: `${coachName || "Your coach"} posted a group session: ${name}, ${when}.`,
        details: lines(place ? `Where: ${place}` : "", "Open the app to save a spot."),
        page: "schedule.html?tab=book"
    });
}

// The account was approved: they can use the app now.
export function sendApprovedEmail({ clientEmail, clientName, canBook }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "You're in",
        headline: "Your Southbound account is approved.",
        details: canBook ? "Open the app to pick a time for your first session." : "Open the app to get started.",
        page: canBook ? "schedule.html?tab=book" : "index.html"
    });
}

export function sendCheckinReviewedEmail({ clientEmail, clientName, coachName, weekOf, feedback }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "Your coach replied to your check-in",
        headline: `${coachName || "Your coach"} reviewed your check-in for the week of ${niceDate(weekOf) || "this week"}.`,
        details: feedback ? `Feedback: ${feedback}` : "",
        page: "checkin.html"
    });
}

// Coach sent the client an update (js/clientNotes.js). The client
// template is fixed text ("your coach sent you something, open the
// app"), so the update itself is only ever read in the app.
export function sendCoachUpdateEmail({ clientEmail, clientName, coachName, text }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "An update from your coach",
        headline: `${coachName || "Your coach"} sent you an update.`,
        details: text ? `"${text}"` : "",
        page: "updates.html"
    });
}

// Coach sent the session summary (js/soccerSession.js Wrap up). Only what
// the player also reads in the app; no private notes.
export function sendSessionSummaryEmail({ clientEmail, clientName, coachName, dateLabel, text }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "Your session summary",
        headline: `${coachName || "Your coach"} sent the summary of your session${dateLabel ? ` on ${dateLabel}` : ""}.`,
        details: text || "",
        page: "schedule.html"
    });
}

// Coach sent homework (js/homeworkDeliver.js). It goes to the account's email,
// which is the parent's for a kid. `text` is the drill, how often and by when.
export function sendHomeworkEmail({ clientEmail, clientName, coachName, text }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "New soccer homework",
        headline: `${coachName || "Your coach"} sent new homework.`,
        details: text || "",
        page: "homework.html"
    });
}

// Coach asked the client to check some profile answers (Client Hub).
export function sendProfileAskEmail({ clientEmail, clientName, coachName, items = [] }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "A quick question from your coach",
        headline: `${coachName || "Your coach"} asked you to check your profile.`,
        details: items.length ? `Can you check: ${items.join(", ")}? It's on your Today screen and takes a few seconds.` : "",
        page: "index.html"
    });
}

// Coach published a plan or a new version of one (js/coachingPlans.js).
export function sendPlanPublishedEmail({ clientEmail, clientName, coachName, planName, firstVersion }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: firstVersion ? "Your training plan is ready" : "Your training plan was updated",
        headline: `${coachName || "Your coach"} ${firstVersion ? "published your plan" : "updated your plan"}${planName ? `: ${planName}` : ""}.`,
        details: "Open the app to see what's changed.",
        page: "plan.html"
    });
}

// A client flagged pain or discomfort on a workout (js/workoutResults.js).
export function sendPainFlagEmail({ coachUid, coachName, clientName, date, title, painNote }) {
    return coachAlert({
        coachUid, coachName,
        subject: `${clientName || "A client"} flagged pain on a workout`,
        headline: `${clientName || "A client"} flagged pain or discomfort on ${title || "a workout"} (${date}).`,
        details: painNote ? `"${painNote}"` : "No details given.",
        page: "clients.html"
    });
}

export function sendChangeRequestEmail({ coachUid, coachName, clientName, reasonLabel, date, message }) {
    return coachAlert({
        coachUid, coachName,
        subject: `${clientName || "A client"} asked for a plan change`,
        headline: `${clientName || "A client"} asked for a change${date ? ` for ${date}` : ""} (${reasonLabel || "other"}).`,
        details: message ? `"${message}"` : "",
        page: "coach.html"
    });
}

export function sendChangeReplyEmail({ clientEmail, clientName, coachName, text }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "Your coach answered your change request",
        headline: `${coachName || "Your coach"} answered your change request.`,
        details: text ? `"${text}"` : "",
        page: "plan.html"
    });
}

// ---- Messages (js/messages.js; only the first unread message of a run) ----

export function sendClientMessageEmail({ coachUid, coachName, clientName, clientUid, text }) {
    return coachAlert({
        coachUid, coachName,
        subject: `${clientName || "A client"} sent you a message`,
        headline: `${clientName || "A client"} sent you a message.`,
        details: text ? `"${text}"` : "",
        page: clientUid ? `client.html?uid=${encodeURIComponent(clientUid)}&tab=messages` : "coach.html"
    });
}

// A parent's copy of a message to a player under 18 (js/parentCopy.js).
export function sendParentCopyEmail({ parentEmail, parentName, coachName, playerName, text }) {
    return clientUpdate({
        toEmail: parentEmail,
        toName: String(parentName || "").split(" ")[0] || "there",
        subject: `Copy: ${coachName || "Coach"}'s message to ${playerName || "your player"}`,
        headline: `${coachName || "Their coach"} sent ${playerName || "your player"} this message.`,
        details: `"${text}"\n\nYou get this copy because your email is on their profile as a parent or guardian.`,
        page: "contact.html"
    });
}

export function sendCoachMessageEmail({ clientEmail, clientName, coachName, text }) {
    return clientUpdate({
        toEmail: clientEmail,
        toName: clientName,
        subject: "A message from your coach",
        headline: `${coachName || "Your coach"} sent you a message.`,
        details: text ? `"${text}"` : "",
        page: "messages.html"
    });
}
