/* ==========================================
   Southbound: Get started for soccer (start.html)

   Five short screens, then it sends. No account and no password. The answers
   and what gets saved are js/soccerRequest.js (pure, tested). They wait in
   this tab only (sessionStorage) until they're sent.
   The phone's back button goes one screen back, and from the first screen
   back to the page they came from.
========================================== */
import {
    REQUEST_KEY, STEPS, WHO_TRAINS, KINDS, FOCUS, LEVELS, NOTE_MAX,
    agesFor, cleanRequest, stepProblem, lastOpenStep, toApplication, toStartAnswers, requestRows, kindFromLink, sessionFromLink
} from "./soccerRequest.js";
import { START_WHEN, COACHED_BEFORE, HEARD_FROM, LIMITS } from "./applicationForm.js";
import { DAY_LABELS, START_KEY, accentFor } from "./startFlow.js";

const PHONE = { href: "tel:+12054908943", text: "(205) 490-8943" };
const root = document.getElementById("startRoot");
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const openedAt = Date.now();

let a = read();
let index = 0;
let sending = false;
let sent = false;

function read() {
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem(REQUEST_KEY) || "{}"); } catch { /* start clean */ }
    const kind = kindFromLink(location.search);
    const session = sessionFromLink(location.search);
    return { ...cleanRequest(saved), ...(kind ? { kind } : {}), session };
}
function save() {
    try { sessionStorage.setItem(REQUEST_KEY, JSON.stringify(a)); } catch { /* it just won't survive a reload */ }
}

// ---- Pieces ----
const card = (field, o) => `<button type="button" class="st-opt st-glass ${a[field] === o.value ? "on" : ""}" data-pick="${field}" data-v="${o.value}" aria-pressed="${a[field] === o.value}"><span>${esc(o.label)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</button>`;
const chip = (field, o) => `<button type="button" class="st-chip st-glass ${a[field] === o.value ? "on" : ""}" data-pick="${field}" data-v="${o.value}" aria-pressed="${a[field] === o.value}">${esc(o.label)}</button>`;
const chips = (field, title, list) => `<div class="st-sec" data-field="${field}"><h2 id="q-${field}">${title}</h2><div class="st-chips" role="group" aria-labelledby="q-${field}">${list.map(o => chip(field, o)).join("")}</div></div>`;
const cards = (field, title, list, cls = "st-opts") => `<div class="${cls}" role="group" aria-label="${title}" data-field="${field}">${list.map(o => card(field, o)).join("")}</div>`;
const input = (field, label, attrs, hint = "") => `<div class="st-sec" data-field="${field}"><label for="f-${field}">${label}${hint ? ` <span>${hint}</span>` : ""}</label><input class="st-field st-glass" id="f-${field}" data-in="${field}" value="${esc(a[field])}" ${attrs}></div>`;

const child = () => a.who !== "self";
const agesBlock = () => (a.who ? chips("age", child() ? "How old are they?" : "How old are you?", agesFor(a.who)) : "");

const SCREENS = {
    who: () => ({
        title: "Who's training?", sub: "A few quick questions, then I'll get back to you. No account needed.",
        html: `${cards("who", "Who's training", WHO_TRAINS)}<div id="stAges">${agesBlock()}</div>`,
        foot: `Here for running or strength? <a class="st-link" href="start.html?other=1">Start here</a>`
    }),
    kind: () => ({
        title: "What kind of training?", sub: "You can change this later.",
        html: `${cards("kind", "Kind of training", KINDS, "st-list")}${chips("coached", child() ? "Have they had a private coach before?" : "Have you had a private coach before?", COACHED_BEFORE)}`
    }),
    focus: () => ({
        title: "What are we working on?", sub: "Pick the main one.",
        html: `${cards("focus", "What to work on", FOCUS)}${chips("level", child() ? "Where do they play now?" : "Where do you play now?", LEVELS)}`
    }),
    when: () => ({
        title: "Which days work?", sub: "Pick every day that could work. We'll settle on a time together.",
        html: `<div class="st-days" role="group" aria-label="Days that work" data-field="days">${DAY_LABELS.map(([id, name]) => `<button type="button" class="st-day st-glass ${a.days.includes(id) ? "on" : ""}" data-day="${id}" aria-pressed="${a.days.includes(id)}">${name}</button>`).join("")}</div>${chips("start", "When do you want to start?", START_WHEN)}`
    }),
    contact: () => ({
        title: "How do I reach you?", sub: "A phone number or an email is enough.",
        html: `${input("name", "Your name", `type="text" maxlength="${LIMITS.name}" autocomplete="name" enterkeyhint="next"`)}
            ${child() ? input("player", "Player's first name", `type="text" maxlength="${LIMITS.athleteName}" autocomplete="off" enterkeyhint="next"`, "optional") : ""}
            <div class="st-two">${input("phone", "Phone", `type="tel" maxlength="${LIMITS.phone}" autocomplete="tel" inputmode="tel" enterkeyhint="next"`)}${input("email", "Email", `type="email" maxlength="${LIMITS.email}" autocomplete="email" inputmode="email" enterkeyhint="next"`)}</div>
            <div class="st-sec" data-field="heard"><label for="f-heard">How did you hear about me?</label><select class="st-field st-glass" id="f-heard" data-in="heard"><option value="">Pick one</option>${HEARD_FROM.map(o => `<option value="${o.value}" ${a.heard === o.value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></div>
            <div class="st-sec" data-field="note"><label for="f-note">Anything else? <span>optional</span></label><textarea class="st-field st-area st-glass" id="f-note" data-in="note" rows="3" maxlength="${NOTE_MAX}" placeholder="Position, team, questions">${esc(a.note)}</textarea></div>
            <div class="st-trap" aria-hidden="true"><label for="sbLeaveEmpty">Leave this empty</label><input type="text" id="sbLeaveEmpty" tabindex="-1" autocomplete="off" data-lpignore="true" data-1p-ignore data-bwignore></div>`,
        cta: "Send it",
        foot: `Your details are only used to answer you. <a href="privacy.html">Privacy</a>`
    })
};

const summary = (title, tag) => `<div class="st-prev st-glass">
    <div class="st-prev-h"><span class="st-prev-t">${title}</span>${tag ? `<span class="st-tag">${tag}</span>` : ""}</div>
    <dl class="st-rows">${requestRows(a).map(r => `<div class="${r.value ? "" : "is-empty"}"><dt>${r.label}</dt><dd>${esc(r.value || "Not picked yet")}</dd></div>`).join("")}</dl></div>`;

const side = () => `<aside class="st-side" aria-label="Your answers"><img class="st-photo" src="images/soccer-one-on-one.jpg" alt="" decoding="async" onerror="this.remove()"><div id="stSum">${summary("Your session")}</div></aside>`;

function top() {
    return `<div class="st-top">
        <button type="button" class="st-back" data-go="back" aria-label="Back">‹</button>
        <a class="st-brand" href="home.html">Southbound</a>
        <span class="st-count" aria-hidden="true">${sent ? "" : `${index + 1}/${STEPS.length}`}</span>
    </div>`;
}

function render({ focus = true } = {}) {
    const s = SCREENS[STEPS[index]]();
    root.innerHTML = `${top()}
        <form class="st-main" novalidate>
            <div class="st-bar" role="progressbar" aria-label="Step ${index + 1} of ${STEPS.length}" aria-valuemin="1" aria-valuemax="${STEPS.length}" aria-valuenow="${index + 1}">${STEPS.map((_, i) => `<i class="${i <= index ? "on" : ""}"></i>`).join("")}</div>
            <h1 class="st-h1" tabindex="-1">${s.title}</h1><p class="st-sub">${s.sub}</p>
            ${s.html}
            <div class="st-spacer"></div>
            <p class="st-err" id="stErr" role="alert" hidden></p>
            <button type="submit" class="st-cta">${s.cta || "Continue"}</button>
            ${s.foot ? `<p class="st-note">${s.foot}</p>` : ""}
        </form>${side()}`;
    if (focus) root.querySelector("h1").focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (STEPS[index] === "contact") Promise.all([import("./applications.js"), import("./emailNotify.js")]).catch(() => {});
}

function renderSent() {
    const via = a.phone && a.email ? "by phone or email" : a.phone ? "by phone" : "by email";
    root.innerHTML = `<div class="st-top"><span style="width:44px"></span><a class="st-brand" href="home.html">Southbound</a><span style="width:44px"></span></div>
        <div class="st-main">
            <div class="st-tile st-tile-lg"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
            <h1 class="st-h1" tabindex="-1">Got it, ${esc(a.name.split(" ")[0])}</h1>
            <p class="st-sub">Your request is in. I'll get back to you ${via} to set a time.</p>
            ${summary("Your session", "Sent")}
            <div class="st-spacer"></div>
            <a class="st-cta" href="home.html">Back to the site</a>
            <p class="st-note">Need me sooner? <a href="${PHONE.href}">Call or text ${PHONE.text}</a></p>
            <p class="st-note">Want an account ready for booking? <button type="button" class="st-link" data-go="google">Continue with Google</button></p>
            <p class="st-err" id="stErr" role="alert" hidden></p>
        </div><aside class="st-side" aria-hidden="true"><img class="st-photo st-photo-tall" src="images/soccer-one-on-one.jpg" alt="" decoding="async" onerror="this.remove()"></aside>`;
    root.querySelector("h1").focus({ preventScroll: true });
    window.scrollTo(0, 0);
}

function showError(html, field = "") {
    const el = document.getElementById("stErr");
    if (!el) return;
    el.innerHTML = html;
    el.hidden = false;
    root.querySelectorAll("[aria-invalid]").forEach(x => { x.removeAttribute("aria-invalid"); x.removeAttribute("aria-describedby"); });
    const box = field && root.querySelector(`[data-field="${field}"]`);
    const target = box?.querySelector("[data-in]");
    // Say it where it's wrong, not only at the bottom.
    if (box) box.append(el); else root.querySelector(".st-cta")?.before(el);
    if (target) { target.setAttribute("aria-invalid", "true"); target.setAttribute("aria-describedby", "stErr"); target.focus(); }
    else box?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
}
function clearError() {
    const el = document.getElementById("stErr");
    if (el) { el.hidden = true; el.textContent = ""; }
}

// Tapping an answer changes only that button, so the keyboard's place is never lost.
function refreshPicks(field) {
    root.querySelectorAll(`[data-pick="${field}"]`).forEach(b => {
        const on = a[field] === b.dataset.v;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on);
    });
}
const refreshSide = () => { const box = document.getElementById("stSum"); if (box) box.innerHTML = summary("Your session"); };

// ---- Moving between screens: one history entry each, so back and forward just work ----
function goTo(i, { push = true } = {}) {
    index = Math.max(0, Math.min(i, lastOpenStep(a)));
    if (push) try { history.pushState({ step: index }, ""); } catch { /* fine */ }
    render();
}
try { history.replaceState({ step: 0 }, ""); } catch { /* fine */ }
window.addEventListener("popstate", event => {
    if (sent) { location.replace("home.html"); return; }
    if (typeof event.state?.step === "number") goTo(event.state.step, { push: false });
});

const timeout = ms => new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));

async function send() {
    if (sending) return;
    // A bot filled the hidden box, or answered five screens faster than anyone could: act done, save nothing.
    const bot = document.getElementById("sbLeaveEmpty")?.value || Date.now() - openedAt < 4000;
    const btn = root.querySelector(".st-cta");
    sending = true; btn.disabled = true; btn.textContent = "Sending…";
    try {
        if (!bot) {
            const application = toApplication(a);
            const mail = () => import("./emailNotify.js").then(m => m.sendApplicationEmail(application)).catch(() => false);
            try {
                const { sendApplication } = await Promise.race([import("./applications.js"), timeout(15000)]);
                await Promise.race([sendApplication(application), timeout(15000)]);
                mail();
            } catch (error) {
                // The save didn't go through: the alert email carries every answer, so it still counts if that lands.
                if (!(await Promise.race([mail(), timeout(10000)]))) throw error;
            }
        }
        sent = true;
        try { sessionStorage.removeItem(REQUEST_KEY); } catch { /* fine */ }
        renderSent();
    } catch (error) {
        console.error("Southbound: the soccer request didn't send.", error);
        btn.disabled = false; btn.textContent = "Try again";
        showError(`That didn't send. Your answers are still here. Try again, or <a href="${PHONE.href}">call or text ${PHONE.text}</a>.`);
    } finally { sending = false; }
}

async function google() {
    // js/auth.js picks these up at first sign-in, so they don't answer twice.
    try { localStorage.setItem(START_KEY, JSON.stringify(toStartAnswers(a))); } catch { /* fine */ }
    try {
        const { login } = await import("./auth.js");
        if (await login()) { location.href = "index.html"; return; }
    } catch (error) { console.warn("Southbound: sign-in after the request failed.", error); }
    showError("Sign-in didn't finish. Your request is still sent.");
}

root.addEventListener("click", event => {
    const el = event.target.closest("[data-pick],[data-day],[data-go]");
    if (!el) return;
    if (el.dataset.go === "back") { if (index > 0) history.back(); else if (document.referrer.startsWith(location.origin)) history.back(); else location.href = "home.html"; return; }
    if (el.dataset.go === "google") { google(); return; }
    clearError();
    try { navigator.vibrate?.(8); } catch { /* not every phone */ }
    if (el.dataset.day) {
        const id = el.dataset.day, on = !a.days.includes(id);
        a.days = on ? [...a.days, id] : a.days.filter(d => d !== id);
        el.classList.toggle("on", on); el.setAttribute("aria-pressed", on);
    } else {
        const field = el.dataset.pick;
        a[field] = el.dataset.v;
        refreshPicks(field);
        if (field === "who") { a = cleanRequest(a); document.getElementById("stAges").innerHTML = agesBlock(); }
    }
    save(); refreshSide();
});
root.addEventListener("input", event => {
    const field = event.target.dataset?.in;
    if (!field) return;
    a[field] = event.target.value;
    event.target.removeAttribute("aria-invalid");
    save(); refreshSide(); clearError();
});
root.addEventListener("submit", event => {
    event.preventDefault();
    const problem = stepProblem(STEPS[index], a);
    if (problem) { showError(esc(problem.message), problem.field); return; }
    if (index < STEPS.length - 1) goTo(index + 1); else send();
});

const { ac, glow } = accentFor({ sport: "soccer" });
document.body.style.setProperty("--ac", ac);
document.body.style.setProperty("--st-glow", glow);

// Someone already signed in books inside the app.
import("./auth.js").then(({ listenForAuth }) => listenForAuth(user => { if (user && !sending && !sent) location.replace("index.html"); })).catch(() => {});

render({ focus: false });
