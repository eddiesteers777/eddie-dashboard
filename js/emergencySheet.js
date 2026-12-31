/* ==========================================
   Southbound — the emergency info sheet

   Opened by a coach at the field (js/soccerCoach.js, js/soccerPlayers.js):
   tap to call, then what to know. Reads only the coach's own players'
   profiles (the rules allow no others). primeEmergency reads today's
   players ahead of time so the sheet still opens with no signal.
========================================== */

import { getClientRecord } from "./clientRecords.js";
import { emergencyInfo } from "./emergencyInfo.js";
import { withTimeout } from "./syncTimeout.js";
import { esc } from "./homeworkView.js";
import { icon } from "./icons.js";

const records = new Map();   // uid -> record or null, for this page view
async function read(uid) {
    if (!records.has(uid)) records.set(uid, await withTimeout(getClientRecord(uid), 8000, "emergency-timeout"));
    return records.get(uid);
}
export const primeEmergency = uids => { for (const u of new Set(uids)) read(u).catch(() => {}); };

function playerHtml(p, result) {
    const head = `<h3>${esc(p.name)}</h3>`;
    if (result.status === "rejected") return `<section class="em-p">${head}<p class="hs-lead">Couldn't load this. Check your signal and open it again.</p></section>`;
    const info = emergencyInfo(result.value);
    const calls = info.calls.map(c => {
        const words = `<span class="hs-main"><b>${esc(c.who)}</b><small>${esc([c.role, c.phone || "No number"].filter(Boolean).join(" · "))}</small></span>`;
        return c.href ? `<a class="em-call" href="${esc(c.href)}">${words}<span class="sb-btn sb-btn-primary" aria-hidden="true">Call</span></a>` : `<div class="em-call">${words}</div>`;
    }).join("");
    const know = info.know.length ? `<ul class="em-know">${info.know.map(k => `<li>${esc(k)}</li>`).join("")}</ul>`
        : `<p class="hs-lead">${info.answered ? "No injuries or health answers to know about." : "They haven't answered the health questions."}</p>`;
    const missing = info.filled ? "" : `<p class="hs-lead">No emergency number yet. <a href="client.html?uid=${encodeURIComponent(p.uid)}&tab=messages">Message them to ask for one</a></p>`;
    return `<section class="em-p">${head}${missing}${calls}${know}</section>`;
}

// players: [{ uid, name }]
export async function openEmergency(players) {
    const dialog = document.createElement("dialog");
    dialog.className = "sb-dialog hs-dialog";
    dialog.setAttribute("aria-labelledby", "emTitle");
    dialog.innerHTML = `<div class="hs-sheet"><div class="hs-head"><h2 id="emTitle" tabindex="-1">Emergency info</h2><button type="button" class="hs-x" data-close aria-label="Close">${icon("close")}</button></div>
        <div class="hs-body"><p class="hs-lead">If it's serious, call 911 first.</p><div class="em-list"><div class="sb-loading" role="status"><span class="sr-only">Loading…</span><span class="sb-skeleton" style="width:80%"></span><span class="sb-skeleton" style="width:60%"></span></div></div></div></div>`;
    dialog.addEventListener("click", e => { if (e.target === dialog || e.target.closest("[data-close]")) dialog.close(); });
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector("h2").focus();
    const results = await Promise.allSettled(players.map(p => read(p.uid)));
    dialog.querySelector(".em-list").innerHTML = players.map((p, i) => playerHtml(p, results[i])).join("");
}
