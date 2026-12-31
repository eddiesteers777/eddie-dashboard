/* ==========================================
   Southbound — the coach's Today for soccer (soccer-coach.html)

   A soccer coach's home, and the admin's Soccer page. One session card
   that changes with the clock (plan, who's here, wrap up), the rest of the
   day, what needs the coach, and the week. A coach nobody has booked yet
   gets three steps instead. Players and sending homework: js/soccerSend.js.
   What shows when is js/soccerToday.js (pure).
========================================== */

import { listenForAuth } from "./auth.js";
import { listRequestsForMyClients, syncSlotBookings, getCoachAvailability } from "./scheduling.js";
import { listHomeworkIAssigned } from "./homework.js";
import { listMyClients } from "./coachAccess.js";
import { listCoachInbox } from "./messages.js";
import { listMyPlans, listWraps, saveAttendance } from "./sessionPlans.js";
import { sessionHref } from "./sessionBuild.js";
import { answerRequest, requestCardHtml } from "./requestInbox.js";
import { dayText, timeText, joined } from "./bookingWords.js";
import { profileAccess } from "./navAccess.js";
import { isAdminScope } from "./services.js";
import { QUEUED_NOTE } from "./offlineWrite.js";
import { esc } from "./homeworkView.js";
import { friendlyError, toast } from "./ui.js";
import {
    coachSessions, focusNow, comingUp, untilText, headcount, sessionName, rowName, hereNow, hereCount, missedAfterTap,
    needsYou, leadLine, weekStrip, firstSteps, wrapKey, isoDay, clock
} from "./soccerToday.js";

const $ = id => document.getElementById(id);
const NEEDS_SHOWN = 5, FACES_SHOWN = 12, STALE_MS = 2 * 60 * 1000;
const st = { user: null, admin: false, requests: [], homework: [], links: [], messages: [], plans: new Set(), wraps: new Map(), names: new Map(), avail: null, sessions: [], focus: null, needs: [], open: "", all: false, drawn: "", loadedAt: 0, players: null };

const initials = name => String(name || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
const first = name => String(name || "Player").split(/\s+/)[0];
const face = name => `<span class="cd-av" aria-hidden="true">${esc(initials(name))}</span>`;
const people = n => `${n} ${n === 1 ? "player" : "players"}`;
const planOf = s => st.plans.has(wrapKey(s));
const wrapHref = s => `${sessionHref(s)}&tab=wrap`;
const big = t => { const [time, half] = clock(t).split(" "); return `${esc(time || "Any time")}${half ? `<small>${half}</small>` : ""}`; };
const about = s => joined(s.label || "Soccer", s.endTime ? `until ${clock(s.endTime)}` : "", s.place);

// ---- The session card ----

function facesHtml(s) {
    const shown = s.players.length > FACES_SHOWN ? s.players.slice(0, FACES_SHOWN - 1) : s.players;
    const more = s.players.length - shown.length;
    return `<ul class="cd-faces">${shown.map(p => `<li>${face(p.name)}<span>${esc(p.names.map(first).join(" + "))}</span></li>`).join("")}${more ? `<li><span class="cd-av">+${more}</span><span>more</span></li>` : ""}</ul>`;
}

const hereText = s => `${hereCount(s, st.wraps.get(wrapKey(s)))} of ${headcount(s.players)} here`;
function tilesHtml(s) {
    const here = hereNow(s, st.wraps.get(wrapKey(s)));
    return `<div class="cd-here" role="group" aria-label="Who's here">${s.players.map(p => `<button type="button" data-here="${esc(p.clientUid)}" aria-pressed="${here.has(p.clientUid)}"><i aria-hidden="true"></i><span>${esc(p.names.map(first).join(" + "))}</span></button>`).join("")}</div>`;
}

function focusHtml({ mode, session: s }, now) {
    if (mode === "none") return `<div class="cd-card cd-first"><span class="cd-k gold">Next session</span><p class="cd-title">Nothing booked</p><p class="cd-s">Post a session and your families can book it from their app.</p><div class="cd-acts"><button type="button" class="sb-btn sb-btn-primary" data-post>Post a session</button></div></div>`;
    const top = (kicker, chip, ok) => `<div class="cd-top"><span class="cd-k gold">${esc(kicker)}</span><span class="cd-chip${ok ? " ok" : ""}" id="cdChip">${esc(chip)}</span></div>`;
    if (mode === "during") {
        const early = s.startMs > now;
        return `<div class="cd-card cd-first">${top(early ? `Starts ${untilText(s, now)}` : s.endTime ? `Now · until ${clock(s.endTime)}` : "Now", hereText(s), true)}
            <p class="cd-title">Who’s here?</p><p class="cd-s">${esc(sessionName(s))}. Tap a name. <span id="cdSaved" role="status">It saves by itself.</span></p>
            ${tilesHtml(s)}
            <div class="cd-acts"><a class="sb-btn sb-btn-primary" href="${sessionHref(s)}">${planOf(s) ? "Open plan" : "Plan it"}</a>${early ? "" : `<a class="sb-btn sb-btn-secondary" href="${wrapHref(s)}">Wrap up</a>`}</div>${emergencyLink}</div>`;
    }
    if (mode === "after") {
        const wrap = st.wraps.get(wrapKey(s)), n = headcount(s.players);
        return `<div class="cd-card cd-first">${top("Just finished", wrap ? `${hereCount(s, wrap)} of ${n} came` : `${n} booked`, Boolean(wrap))}
            <p class="cd-title">Wrap up</p><p class="cd-s">${esc(sessionName(s))}. ${wrap ? "Who came is filled in." : "Mark who came."} Say how it went and pick homework. Families get one note.</p>
            <div class="cd-acts"><a class="sb-btn sb-btn-primary" href="${wrapHref(s)}">Wrap up · 1 min</a></div></div>`;
    }
    return `<div class="cd-card cd-first">${top(`Next · ${untilText(s, now)}`, `${headcount(s.players)} booked`)}
        <p class="cd-time">${big(s.startTime)}</p><p class="cd-s">${esc(about(s))}</p>${facesHtml(s)}
        <div class="cd-acts"><a class="sb-btn sb-btn-primary" href="${sessionHref(s)}">${planOf(s) ? "Open plan" : "Plan it"}</a><button type="button" class="sb-btn sb-btn-secondary" data-send>Send homework</button></div>${emergencyLink}</div>`;
}
const emergencyLink = `<button type="button" class="cd-all cd-em" data-emergency>Emergency info</button>`;

const step = (n, done, title, text, action) => `<li class="cd-row"><span class="cd-n" aria-hidden="true">${n}</span><div class="cd-x"><b>${title}</b><small>${text}</small></div>${done ? `<span class="cd-chip ok">Done</span>` : action}</li>`;
const stepsHtml = s => `<div class="cd-card cd-first"><ol class="cd-list cd-steps">
    ${step(1, s.times, "Set your open times", "When families can book you", `<a class="sb-btn sb-btn-primary" href="schedule.html?tab=availability">Set times</a>`)}
    ${step(2, s.group, "Post a group session", "Day, time and how many spots", `<button type="button" class="sb-btn sb-btn-secondary" data-post>Post</button>`)}
    ${step(3, s.players > 0, "Your players", st.admin ? "Approve or add them in Clients" : "Send a link. They show up once Eddie approves them.", st.admin ? `<a class="sb-btn sb-btn-secondary" href="clients.html">Clients</a>` : `<button type="button" class="sb-btn sb-btn-secondary" data-invite>Invite</button>`)}
</ol></div>`;

// ---- Rows ----

const sessionRow = (s, now, dated) => `<div class="cd-row"><div class="cd-x"><span class="cd-k">${esc(joined(dated ? dayText(s.date) : "", s.startMs <= now ? "Now" : clock(s.startTime)))}</span><b>${esc(rowName(s))}</b><small>${esc(joined(s.players.length === 1 ? s.label || "Soccer" : people(headcount(s.players)), planOf(s) ? "Plan is ready" : "No plan yet"))}</small></div><a class="sb-btn sb-btn-secondary" href="${sessionHref(s)}" aria-label="${planOf(s) ? "Open plan" : "Plan it"}, ${esc(dayText(s.date))} ${esc(clock(s.startTime))}">${planOf(s) ? "Open plan" : "Plan it"}</a></div>`;

function needRow(n) {
    const hub = tab => `client.html?uid=${encodeURIComponent(n.uid)}&tab=${tab}`;
    const row = (sub, action) => `<div class="cd-row">${face(n.name)}<div class="cd-x"><b>${esc(n.name)}</b><small>${esc(sub)}</small></div>${action}</div>`;
    const link = (href, text) => `<a class="sb-btn sb-btn-secondary" href="${href}" aria-label="${esc(`${text}, ${n.name}`)}">${text}</a>`;
    if (n.type === "message") return row(n.text ? `“${n.text}”` : `${n.unread} new messages`, link(hub("messages"), "Reply"));
    if (n.type === "homework") return row(joined(`${n.fresh} new practice ${n.fresh === 1 ? "log" : "logs"}`, n.title), link(hub("homework"), "Look"));
    if (n.type === "wrap") return row(joined("Not wrapped up", dayText(n.session.date), clock(n.session.startTime)), link(wrapHref(n.session), "Wrap up"));
    // A request: Approve is right here; the name opens the rest (their note, an overlap, Offer a time, Decline).
    const r = n.request, open = st.open === r.id, date = [...(r.dates || [])].sort()[0];
    return `<div class="cd-req" data-request="${esc(r.id)}"><div class="cd-row"><button type="button" class="cd-who" data-more aria-expanded="${open}">${face(n.name)}<span class="cd-x"><b>${esc(n.name)}</b><small>${esc(joined(Number(r.capacity) > 1 ? r.label || "Group" : "1-on-1", date ? dayText(date) : "", timeText(r.startTime)))}</small><small class="cd-link">${open ? "Close" : "See details"}</small></span></button>${open ? "" : `<button type="button" class="sb-btn sb-btn-primary" data-do="approve" aria-label="Approve ${esc(n.name)}">Approve</button>`}</div>${open ? `<div class="bk-inbox">${requestCardHtml(r, st.requests)}</div>` : ""}</div>`;
}

// ---- Drawing ----

function draw(now = Date.now()) {
    const steps = firstSteps({ requests: st.requests, slots: st.avail?.slots, events: st.avail?.events, players: st.links.length });
    st.sessions = coachSessions(st.requests, now);
    st.focus = focusNow(st.sessions, st.wraps, now);
    st.needs = needsYou({ ...st, now, focus: st.focus.session });
    const up = comingUp(st.sessions, now, st.focus.session);
    const setup = steps && !(steps.times && steps.group && steps.players);

    $("cdDay").textContent = new Date(now).toLocaleDateString("en-US", { weekday: "long" });
    $("scLead").textContent = setup ? "Three steps and you’re ready to coach." : leadLine(st.sessions, st.needs.length, now);
    $("cdFocus").innerHTML = setup ? stepsHtml(steps) : focusHtml(st.focus, now);
    for (const [id, list, dated] of [["cdLater", up.today, false], ["cdAhead", up.ahead, true]]) {
        $(id).hidden = !list.length;
        $(id).querySelector(".cd-list").innerHTML = list.map(s => sessionRow(s, now, dated)).join("");
    }
    const shown = st.all ? st.needs : st.needs.slice(0, NEEDS_SHOWN);
    $("cdNeedsWrap").hidden = setup && !st.needs.length;
    $("cdNeeds").innerHTML = st.needs.length ? shown.map(needRow).join("") + (st.needs.length > shown.length ? `<button type="button" class="cd-all" data-all>Show all ${st.needs.length}</button>` : "")
        : `<p class="cd-none">Nothing is waiting on you. Requests, messages and new practice logs show up here.</p>`;
    $("cdWeek").innerHTML = weekStrip(st.sessions, now).map(d => `<div role="listitem"${d.today ? ` class="now" aria-current="date"` : ""}><small>${d.weekday}</small><b>${d.day}</b><span aria-hidden="true">${"<i></i>".repeat(Math.min(3, d.count))}</span><span class="sr-only">${d.count ? `${d.count} ${d.count === 1 ? "session" : "sessions"}` : "No sessions"}</span></div>`).join("");
    st.drawn = stamp(now);
    // Today's players' emergency info is read ahead, so it opens at a field with no signal.
    const f = st.focus.session;
    if (f && f.date === isoDay(now)) import("./emergencySheet.js").then(m => m.primeEmergency(f.players.map(p => p.clientUid))).catch(() => {});
}

// What the clock can change. The page redraws only when this does, so a tap is never pulled out from under a finger.
const stamp = now => {
    const f = focusNow(st.sessions, st.wraps, now);
    return [isoDay(now), f.mode, f.session && wrapKey(f.session), f.session && f.mode !== "after" ? untilText(f.session, now) : "", f.session?.startMs > now, comingUp(st.sessions, now, f.session).today.map(s => `${wrapKey(s)}${s.startMs <= now}`)].join("|");
};
function tick() {
    if ($("scBody").hidden || document.hidden || document.querySelector("dialog[open]")) return;
    if (stamp(Date.now()) !== st.drawn) draw();
}

// ---- Who's here ----

let writes = 0;
async function tapHere(uid) {
    const s = st.focus.session, id = wrapKey(s), before = st.wraps.get(id);
    const missed = missedAfterTap(s, before, uid);
    st.wraps.set(id, { ...before, key: s.key, date: s.date, missed });
    paintHere(s);
    const mine = ++writes;
    try {
        const { queued } = await saveAttendance(s.key, s.date, missed, { exists: Boolean(before) });
        if (mine === writes && $("cdSaved")) $("cdSaved").textContent = queued ? QUEUED_NOTE : "Saved.";
    } catch (error) {
        console.warn("Southbound: attendance not saved.", error);
        toast(friendlyError(error, "save who's here"), { type: "error" });
        await load().catch(() => {});
    }
}
function paintHere(s) {
    const here = hereNow(s, st.wraps.get(wrapKey(s)));
    document.querySelectorAll("#cdFocus [data-here]").forEach(b => b.setAttribute("aria-pressed", String(here.has(b.dataset.here))));
    if ($("cdChip")) $("cdChip").textContent = hereText(s);
}

// ---- Actions ----

async function send(button) {
    const s = st.focus.session;
    button.disabled = true;
    try {
        const { loadCoachPlayers, sendHomework } = await import("./soccerSend.js");
        st.players ||= await loadCoachPlayers({ user: st.user, requests: st.requests, links: st.links, homework: st.homework });
        await sendHomework(st.players, s.players.map(p => p.clientUid), s.players.map(p => ({ uid: p.clientUid, name: p.name })));
    } catch (error) { toast(friendlyError(error, "open the homework sheet"), { type: "error" }); }
    finally { button.disabled = false; }
}

async function post() {
    try {
        const avail = await getCoachAvailability(st.user.uid);
        const { openPostSession } = await import("./postSession.js");
        const places = [...new Set([...avail.events, ...avail.slots].map(s => s.place).filter(Boolean).reverse())];
        const result = await openPostSession({ blackoutDates: avail.blackoutDates, canPublish: st.admin, places });
        if (!result) return;
        toast("Posted. Your families can book it now.");
        await load();
    } catch (error) { toast(friendlyError(error, "post that session"), { type: "error" }); }
}

// The same numbers Eddie sees. The requests already carry their logs; asked for again so "couldn't read them" shows.
async function openCount() {
    try {
        const [{ openSessionCount }, { listSessionLogs }] = await Promise.all([import("./sessionCountSheet.js"), import("./sessionLogs.js")]);
        const logs = await listSessionLogs("coach").catch(() => null);
        openSessionCount({ name: st.user.displayName || "You", requests: st.requests, logs });
    } catch (error) { toast(friendlyError(error, "count your sessions"), { type: "error" }); }
}

async function answer(button) {
    const r = st.requests.find(x => x.id === button.closest("[data-request]").dataset.request);
    if (!r) return;
    const buttons = [...button.closest(".cd-req").querySelectorAll("button")];
    buttons.forEach(b => { b.disabled = true; });
    try { if (await answerRequest(button.dataset.do, r, st.requests, { coachName: st.user.displayName || "", onChange: load })) { st.open = ""; await load(); } }
    finally { buttons.forEach(b => { b.disabled = false; }); }
}

function wire() {
    $("scBody").addEventListener("click", e => {
        const hit = sel => e.target.closest(sel);
        let b;
        if ((b = hit("[data-here]"))) tapHere(b.dataset.here);
        else if ((b = hit("[data-send]"))) send(b);
        else if (hit("[data-post]")) post();
        else if (hit("[data-emergency]")) import("./emergencySheet.js").then(m => m.openEmergency(st.focus.session.players.map(p => ({ uid: p.clientUid, name: p.name }))));
        else if (hit("[data-count]")) openCount();
        else if (hit("[data-invite]")) import("./inviteSheet.js").then(m => m.openInvite({ coach: { uid: st.user.uid, name: st.user.displayName } }));
        else if ((b = hit("[data-do]"))) answer(b);
        else if ((b = hit("[data-more]"))) {
            const id = b.closest("[data-request]").dataset.request;
            st.open = st.open === id ? "" : id;
            draw();
            document.querySelector(`#cdNeeds [data-request="${CSS.escape(id)}"] [data-more]`)?.focus({ preventScroll: true });
        } else if (hit("[data-all]")) { st.all = true; draw(); $("cdNeeds").children[NEEDS_SHOWN]?.querySelector("a,button")?.focus({ preventScroll: true }); }
    });
    setInterval(tick, 15000);
    // Coming back to the page (from a wrap up, or the phone's lock screen): the clock, then anything new.
    const back = force => { if (document.hidden) return; tick(); if (force || Date.now() - st.loadedAt > STALE_MS) load().catch(() => {}); };
    document.addEventListener("visibilitychange", () => back(false));
    window.addEventListener("pageshow", e => { if (e.persisted) back(true); });
}

// ---- Loading ----

// The card needs the bookings; everything else can be missing without losing the page.
async function load() {
    const soft = (promise, what, keep) => promise.catch(error => { console.warn(`Southbound: ${what} unavailable.`, error?.code || error); return keep; });
    const [requests, homework, links, plans, wraps, messages] = await Promise.all([
        listRequestsForMyClients(), soft(listHomeworkIAssigned(), "homework", st.homework), soft(listMyClients(), "players", st.links),
        soft(listMyPlans("coach"), "plans", null), soft(listWraps(), "wrap ups", null), soft(listCoachInbox(), "messages", st.messages)
    ]);
    Object.assign(st, { requests, homework, links, messages, players: null, loadedAt: Date.now() });
    if (plans) st.plans = new Set(plans.map(p => `${p.key}|${p.date}`));
    if (wraps) st.wraps = new Map(wraps.map(w => [`${w.key}|${w.date}`, w]));
    st.names = new Map(links.map(l => [l.clientUid, l.clientName]));
    for (const r of requests) if (r.clientUid && r.clientName && !st.names.get(r.clientUid)) st.names.set(r.clientUid, r.clientName);
    if (!requests.length) st.avail = await soft(getCoachAvailability(st.user.uid), "open times", st.avail);
    draw();
    return requests;
}

listenForAuth(async user => {
    if (!user) return;
    // Who may open this page is decided by PAGE_REQUIRES in js/navAccess.js (coach + sessions).
    st.user = user;
    try {
        st.admin = isAdminScope((await profileAccess()).coachScope);
        const requests = await load();
        // A client who cancelled since freed a spot: open it for others.
        syncSlotBookings(requests).catch(e => console.warn("Southbound: couldn't update booked dates.", e));
        wire();
        $("scLoading").hidden = true;
        $("scBody").hidden = false;
    } catch (error) {
        console.warn("Southbound: couldn't load the coach's Today.", error);
        $("scLoading").hidden = true;
        $("scError").hidden = false;
        $("scError").innerHTML = `<p>${esc(friendlyError(error, "open your day"))}</p><button type="button" class="clients-btn-primary" onclick="location.reload()">Try again</button>`;
    }
});
