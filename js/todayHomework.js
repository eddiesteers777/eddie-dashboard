/* ==========================================
   Southbound — Your homework (#todayHomework on a client's Today)

   The next homework to practice, with one button to it, and the coach's
   latest reply. Only for clients with soccer; hidden when there is nothing
   to do. What to show: homeworkForToday in js/homeworkModel.js.
========================================== */

import { homeworkForToday, dueLabel, isoOf } from "./homeworkModel.js";
import { esc, dueText } from "./homeworkView.js";

const today = () => isoOf(new Date());

export function todayHomeworkHtml(view, day) {
    const { hw, fresh, label, more, reply } = view;
    const line = hw && [hw.minutes ? `${hw.minutes} min` : "", label, dueLabel(hw, day, dueText)].filter(Boolean).join(" \u00b7 ");
    return `${hw ? `<div class="thw"><div class="thw-main"><span class="thw-k">${fresh ? "New homework" : "Homework"}</span><h2>${esc(hw.title)}</h2>
            <p>${esc(line)}${more ? ` <a href="homework.html">+${more} more</a>` : ""}</p></div>
            <a class="sb-btn sb-btn-primary" href="homework.html#${esc(hw.id)}" aria-label="Start ${esc(hw.title)}">Start</a></div>` : ""}
        ${reply ? `<p class="thw-reply"><a href="homework.html#${esc(reply.id)}"><b>Your coach on ${esc(reply.title)}:</b> ${esc(reply.text)}</a></p>` : ""}`;
}

async function init() {
    const el = document.getElementById("todayHomework");
    if (!el) return;
    const [{ profileAccess, meets }, { listMyHomework }] = await Promise.all([import("./navAccess.js"), import("./homework.js")]);
    const access = await profileAccess();
    if (!access || access.isCoach || !meets("homework", access)) return;
    const day = today();
    const view = homeworkForToday(await listMyHomework(), day);
    if (!view) return;
    el.innerHTML = todayHomeworkHtml(view, day);
    el.classList.remove("thw-off");
}

if (typeof document !== "undefined") init().catch(error => console.warn("Southbound: homework isn't on Today.", error?.code || error));
