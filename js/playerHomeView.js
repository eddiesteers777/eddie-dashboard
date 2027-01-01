/* ==========================================
   Southbound — a soccer player's page, first screen (coach side)

   Draws js/playerHome.js into the Client Hub's Overview: next session with
   what to know and Emergency, last session, homework. The hub
   (js/clientHub.js) says who the player is and when to draw again. Homework
   and "is there a plan" load here and can fail without losing the page.
========================================== */

import { playerSessions, whenDay, lastLine, playerHomework } from "./playerHome.js";
import { emergencyInfo } from "./emergencyInfo.js";
import { clock, isoDay } from "./soccerToday.js";
import { sessionHref } from "./sessionBuild.js";
import { joined } from "./bookingWords.js";
import { esc, dueText } from "./homeworkView.js";
import { listHomeworkForClient, listHomeworkIAssigned } from "./homework.js";
import { toast, friendlyError } from "./ui.js";

// get() -> { uid, name, firstName, email, requests, record, healthToReview }
export function mountPlayerHome(root, { get, openHomework, onSent = () => {} }) {
    const el = name => root.querySelector(`[data-ph="${name}"]`);
    let homework = null, failed = false, plans = new Set();   // homework null = still loading

    function nextHtml(s, now) {
        const { firstName, record, healthToReview } = get();
        const info = emergencyInfo(record);
        const know = [...info.know, record !== undefined && !info.filled ? "No emergency number yet" : ""].filter(Boolean);
        const warn = know.length ? `<ul class="ph-know">${know.map(k => `<li>${esc(k)}</li>`).join("")}</ul>` : "";
        const emergency = `<button type="button" class="sb-btn sb-btn-secondary" data-ph-emergency>Emergency</button>`;
        const review = healthToReview ? `<button type="button" class="ph-link" data-act="health-reviewed">Mark health answers as reviewed</button>` : "";
        if (!s) return `<h2>Next session</h2><p class="ph-sub">Nothing booked.</p>${warn}<div class="ph-acts"><button type="button" class="sb-btn sb-btn-primary" data-go-tab="messages">Message ${esc(firstName)}</button>${emergency}</div>${review}`;
        return `<h2>Next session</h2><p class="ph-when">${esc(joined(whenDay(s.date, now)))}${s.startTime ? `, ${esc(clock(s.startTime))}` : ""}</p>
            <p class="ph-sub">${esc(joined(s.label || "Soccer", s.endTime ? `until ${clock(s.endTime)}` : "", s.place))}</p>${warn}
            <div class="ph-acts"><a class="sb-btn sb-btn-primary" href="${sessionHref(s)}">${plans.has(`${s.key}|${s.date}`) ? "Open plan" : "Plan it"}</a>${emergency}</div>${review}`;
    }

    function lastHtml(list, now) {
        if (!list.length) return `<h2>Last session</h2><p class="ph-sub">No sessions yet. Your notes show here after the first one.</p>`;
        return `<h2>Last session</h2>${list.map(s => {
            const { text, owed } = lastLine(s);
            return `<div class="ph-row"><div><b>${esc(whenDay(s.date, now))}</b><small>${esc(joined(s.label || "Soccer", text))}</small></div>${owed ? `<a class="sb-btn sb-btn-secondary" href="${sessionHref(s)}&tab=wrap" aria-label="Wrap up ${esc(whenDay(s.date, now))}">Wrap up</a>` : ""}</div>`;
        }).join("")}<button type="button" class="ph-link" data-go-tab="sessions">All sessions</button>`;
    }

    function homeworkHtml(today) {
        const { firstName } = get();
        const send = `<div class="ph-acts"><button type="button" class="sb-btn sb-btn-secondary" data-ph-send>Send homework</button></div>`;
        if (failed) return `<h2>Homework</h2><p class="ph-sub">Couldn't load homework. Check your signal and open this page again.</p>`;
        if (!homework) return `<h2>Homework</h2><div class="sb-loading" role="status"><span class="sr-only">Loading…</span><span class="sb-skeleton" style="width:80%"></span><span class="sb-skeleton" style="width:60%"></span></div>`;
        const { rows, more, caughtUp } = playerHomework(homework, today);
        const body = rows.map(r => `<div class="ph-row"><div><b>${esc(r.title)}</b><small>${esc(joined(r.line, r.dueDate ? `${r.late ? "was due" : "due"} ${dueText(r.dueDate)}` : ""))}</small></div><button type="button" class="sb-btn sb-btn-secondary" data-ph-hw="${esc(r.id)}" aria-label="${r.fresh ? "Look at" : "Open"} ${esc(r.title)}">${r.fresh ? "Look" : "Open"}</button></div>`).join("")
            || `<p class="ph-sub">${caughtUp ? `${esc(firstName)} is caught up.` : `Nothing sent to ${esc(firstName)} yet.`}</p>`;
        return `<h2>Homework</h2>${body}${more ? `<button type="button" class="ph-link" data-go-tab="homework">${more} more</button>` : ""}${send}`;
    }

    function draw(now = Date.now()) {
        const { next, last } = playerSessions(get().requests, now);
        el("next").innerHTML = nextHtml(next, now);
        el("last").innerHTML = lastHtml(last, now);
        el("homework").innerHTML = homeworkHtml(isoDay(now));
        // Read ahead on the day, so it opens at a field with no signal.
        if (next?.date === isoDay(now)) import("./emergencySheet.js").then(m => m.primeEmergency([get().uid])).catch(() => {});
    }

    async function loadHomework() {
        try { homework = await listHomeworkForClient(get().uid); failed = false; }
        catch (error) { console.warn("Southbound: homework unavailable.", error?.code || error); failed = !homework; }
        el("homework").innerHTML = homeworkHtml(isoDay(Date.now()));
    }

    async function send(button) {
        const { uid, firstName, email } = get();
        button.disabled = true;
        try {
            const [{ openSend }, { library }, all] = await Promise.all([import("./homeworkSend.js"), import("./homeworkOverview.js"), listHomeworkIAssigned().catch(() => homework || [])]);
            const result = await openSend({ players: [{ uid, name: firstName, email }], sent: library(all) });
            if (result?.sent) { await loadHomework(); onSent(); }
        } catch (error) { toast(friendlyError(error, "open the homework sheet"), { type: "error" }); }
        finally { button.disabled = false; }
    }

    root.addEventListener("click", event => {
        const hit = sel => event.target.closest(sel);
        const row = hit("[data-ph-hw]"), sendButton = hit("[data-ph-send]");
        if (row) openHomework(row.dataset.phHw);
        else if (sendButton) send(sendButton);
        else if (hit("[data-ph-emergency]")) import("./emergencySheet.js").then(m => m.openEmergency([{ uid: get().uid, name: get().name }]));
    });

    draw();
    loadHomework();
    import("./sessionPlans.js").then(m => m.listMyPlans("coach")).then(list => { plans = new Set(list.map(p => `${p.key}|${p.date}`)); draw(); }).catch(() => {});
    return { draw, reload: loadHomework };
}
