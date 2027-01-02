/* ==========================================
   Southbound — how a workout / a week looks (client side)

   Shared by Today (js/todayClient.js) and My Plan (js/myPlan.js), so a
   workout looks and behaves the same everywhere:
     workoutCardHtml(item)    today's workout: the ribbon, Mark done, no Start
     weekListHtml(week)       seven days, each with its workouts
     bindWeekActions(root, { getItem, onChange })
                              Mark done / undo (js/weekData.js toggleDone)
   Items come from js/weekModel.js.
========================================== */

import { icon } from "./icons.js";
import { ribbonSegments, ribbonHtml } from "./workoutRibbon.js";
import { toggleDone, workoutLink, fuelForItem } from "./weekData.js";
import { shortDay, isoDate } from "./coachingPlanModel.js";
import { toast, friendlyError } from "./ui.js";
import { celebrateRun } from "./celebrate.js";
import { weekProgressNow } from "./celebrateWeek.js";
import { itemActions, canShareRun } from "./weekChanges.js";
import { canMarkDone } from "./weekModel.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const KIND = {
    run: { icon: "activity", color: "var(--primary)" },
    strength: { icon: "dumbbell", color: "var(--orange)" },
    cross: { icon: "bike", color: "var(--cyan)" },
    session: { icon: "users", color: "var(--purple)" }
};
// A cross session that isn't a ride gets its own sport's icon.
const OTHER_ICON = { swim: "swim", row: "row", hike: "footprint", walk: "footprint" };
const kindLook = item => item.kind === "cross" && item.sportGroup === "other"
    ? { icon: OTHER_ICON[item.sport] || "stretch", color: "var(--purple)" }
    : KIND[item.kind] || KIND.run;

/* ---------- sports: the chips and weekly totals on My Plan ---------- */

export const SPORTS = [
    { id: "all", label: "All" },
    { id: "run", label: "Run", icon: "activity" },
    { id: "bike", label: "Bike", icon: "bike" },
    { id: "lift", label: "Lift", icon: "dumbbell" },
    { id: "other", label: "Other", icon: "stretch" }
];

/** The week with only one sport's items ("all" = as is). Days keep their dates. */
export function filterWeek(week, sport = "all") {
    if (sport === "all") return week;
    return { ...week, days: week.days.map(day => ({ ...day, items: day.items.filter(i => i.sportGroup === sport), status: day.items.some(i => i.sportGroup === sport) ? day.status : "rest" })) };
}

/** Chips: All · Run · Bike · Lift · Other (Other only when the week has some). */
export function sportChipsHtml(week, sport = "all") {
    const has = id => id === "all" || week.days.some(d => d.items.some(i => i.sportGroup === id));
    return `<div class="wk-sports" role="group" aria-label="Show one sport">${SPORTS.filter(s => s.id !== "other" || has("other")).map(s =>
        `<button type="button" class="wk-sport is-${s.id}${s.id === sport ? " is-on" : ""}" data-sport="${s.id}" aria-pressed="${s.id === sport}"${has(s.id) ? "" : " disabled"}>${s.icon ? icon(s.icon) : ""}${esc(s.label)}</button>`).join("")}</div>`;
}

/** The week's totals by sport: run miles, bike minutes (and miles), lifts. */
export function sportTotalsHtml(summary) {
    const b = summary.bike || { planned: 0, minutes: 0, miles: 0 };
    const tile = (id, big, unit, sub) => `<div class="wk-total is-${id}"><span class="wk-total-label">${icon(SPORTS.find(s => s.id === id).icon)}${esc(SPORTS.find(s => s.id === id).label)}</span><b>${esc(big)}<small>${esc(unit)}</small></b><span class="wk-total-sub">${esc(sub)}</span></div>`;
    const tiles = [tile("run", summary.miles || 0, " mi", `${summary.milesDone || 0} done`)];
    if (b.planned) tiles.push(b.minutes ? tile("bike", b.minutes, " min", b.miles ? `${b.miles} mi` : `${b.done} of ${b.planned} done`) : tile("bike", b.miles, " mi", `${b.done} of ${b.planned} done`));
    if (summary.strength?.planned) tiles.push(tile("lift", summary.strength.planned, summary.strength.planned === 1 ? " lift" : " lifts", `${summary.strength.done} done`));
    return `<div class="wk-totals">${tiles.join("")}</div>`;
}

// A logged coach-plan workout is done or skipped by its log (edit it on the workout page), not a tap.
// (Exported: Today's week row taps a day's one workout done by the same rule.)
export const canToggle = canMarkDone;

function doneButton(item, compact = false, secondary = false, glass = false) {
    if (!canToggle(item)) return "";
    return `<button type="button" class="wk-done${item.done ? " is-done" : ""}${compact ? " is-compact" : ""}${secondary ? " is-secondary" : ""}${glass ? " is-glass" : ""}" data-toggle="${esc(item.id)}"
        aria-pressed="${item.done}" aria-label="${compact ? (item.done ? `Mark ${esc(item.title)} not done` : `Mark ${esc(item.title)} done`) : (item.done ? `Done: ${esc(item.title)}` : `Mark done: ${esc(item.title)}`)}">
        ${icon(item.done ? "checkCircle" : "check")}${compact ? "" : `<span>${item.done ? "Done" : "Mark done"}</span>`}
    </button>`;
}

// The ⋮ that opens Move / Skip / Share workout (js/weekChangeDialogs.js). It stays after Mark done, for Share.
function changeButton(item, compact = false) {
    const change = itemActions(item).length > 0, share = canShareRun(item, isoDate(new Date()));
    if (!change && !share) return "";
    return `<button type="button" class="wk-change${compact ? " is-compact" : ""}" data-change="${esc(item.id)}"
        aria-label="${esc(item.title)}: ${[change ? "move or skip it" : "", share ? "share it" : ""].filter(Boolean).join(", ")}">${icon("moreVertical")}${compact ? "" : "<span>Change</span>"}</button>`;
}

// "Skipped · Too busy" / "Eased off · was 10 mi Long run"
function changeNote(item) {
    if (item.state === "skipped" && item.skipReason) return `<small class="wk-change-note">Skipped · ${esc(item.skipReason)}</small>`;
    if (item.adjusted && !item.done) return `<small class="wk-change-note">Eased off · was ${esc(item.adjusted)}</small>`;
    return "";
}

// "Fuel: 3 gels, first at 0:30 · 21 oz/hr" on a run that needs fueling.
function fuelLine(item) {
    if (item.done || item.skipped) return "";
    const fuel = fuelForItem(item);
    if (!fuel?.summary) return "";
    return `<p class="wk-fuel">${icon("fuel")} Fuel: ${esc(fuel.summary)}${fuel.coachNote ? ` · ${esc(fuel.coachNote)}` : ""}</p>`;
}

// Today's workout, front and center (the card chosen 2026-10-15): the title and the miles, the run as a
// glass ribbon (js/workoutRibbon.js), the coach's cue, and one quiet glass Mark done with the ⋮ beside it.
// There is no Start button: the title opens the workout page (workout mode, steps, fuel).
const KIND_WORD = { run: "Run", strength: "Strength", cross: "Cross-training", session: "Session" };

// The coach's one line for this workout, as a quote under the details (the workout page shows it too).
function cueBlock(item) {
    const cue = String(item.workout?.cue || "").trim();
    return cue ? `<blockquote class="wk-cue">“${esc(cue)}”<cite>${esc(item.fromCoach ? "Your coach" : "Coach cue")}</cite></blockquote>` : "";
}

// A detail line that only repeats the title ("Easy run" under "Easy run" or "5 mi Easy run") is left out.
function detailText(item, shown = item.title) {
    const d = String(item.detail || "").trim();
    if (!d) return "";
    return String(shown || "").toLowerCase().includes(d.toLowerCase()) ? "" : d;
}

export function workoutCardHtml(item) {
    const k = kindLook(item);
    const link = workoutLink(item);
    const ribbon = ribbonHtml(item.kind === "run" ? ribbonSegments(item.workout) : []);
    const bigNumber = item.kind === "run" && item.miles ? `<span class="wk-big">${item.miles}<small> mi</small></span>` : "";
    const kicker = [KIND_WORD[item.kind] || "", item.kind === "session" ? "" : item.planName || (item.fromCoach ? "From your coach" : "")].filter(Boolean).join(" · ");
    const name = `<strong>${esc(item.title)}</strong>`;
    const title = link?.href ? `<a class="wk-card-open" href="${esc(link.href)}">${name}</a>` : name;
    return `
        <div class="wk-card is-${item.kind}${item.done ? " is-done" : ""}${ribbon ? " has-ribbon" : ""}">
            <div class="wk-card-top">
                <div class="wk-card-title">
                    ${ribbon ? "" : `<span class="wk-kicker" style="--kind:${k.color}">${icon(k.icon)}${esc(kicker)}</span>`}
                    ${title}
                </div>
                ${bigNumber}
            </div>
            ${ribbon}
            ${!ribbon && detailText(item) ? `<p class="wk-detail">${esc(detailText(item))}</p>` : ""}
            ${cueBlock(item)}
            ${changeNote(item) ? `<p class="wk-detail">${changeNote(item)}</p>` : ""}
            ${fuelLine(item)}
            ${item.kind === "strength" && item.actual && item.done ? `<p class="wk-logged">${icon("checkCircle")} Logged${item.actual.rpe ? ` · effort ${item.actual.rpe}/10` : ""}${item.actual.pain ? " · pain flagged" : ""}</p>`
                : item.actual?.distance ? `<p class="wk-logged">${icon("checkCircle")} You ran ${item.actual.distance} mi${item.actual.rpe ? ` · effort ${item.actual.rpe}/10` : ""}${item.actual.pain ? " · pain flagged" : ""}</p>`
                : item.logged ? `<p class="wk-logged">${icon("activity")} You logged ${item.logged} mi${item.autoDone ? " — counts as done" : ""}</p>` : ""}
            <div class="wk-actions-row">${doneButton(item, false, false, true)}${changeButton(item, true)}${item.source?.type === "planned" && item.kind === "run" && !item.done ? `<a class="sb-btn sb-btn-primary" href="running.html">Log this run</a>` : ""}</div>
        </div>`;
}

// The coach's own run for today (the marathon plan), in the same card as a client's: the picture and its
// labels first, the name with the miles, the details, one full-width button, and a quiet Mark done. The marathon
// plan keeps its own done record, so the button carries the week and the day (js/app.js ticks it).
export function coachRunCardHtml(item, { href = "running.html#my-plan" } = {}) {
    const ribbon = ribbonHtml(ribbonSegments(item.workout));
    const done = Boolean(item.done);
    const bigNumber = item.miles ? `<span class="wk-big">${item.miles}<small> mi</small></span>` : "";
    const mark = `<button type="button" class="wk-done is-glass${done ? " is-done" : ""}" data-complete-week="${esc(item.week)}" data-complete-day="${esc(item.dayKey)}"
        aria-pressed="${done}" aria-label="${done ? `Done: ${esc(item.title)}` : `Mark done: ${esc(item.title)}`}">
        ${icon(done ? "checkCircle" : "check")}<span>${done ? "Done" : "Mark done"}</span>
    </button>`;
    return `
        <div class="wk-card is-run${done ? " is-done" : ""}${ribbon ? " has-ribbon" : ""}">
            <div class="wk-card-top">
                <div class="wk-card-title">
                    ${ribbon ? "" : `<span class="wk-kicker" style="--kind:${KIND.run.color}">${icon(KIND.run.icon)}Run · Marathon plan</span>`}
                    <a class="wk-card-open" href="${esc(href)}"><strong>${esc(item.title)}</strong></a>
                </div>
                ${bigNumber}
            </div>
            ${ribbon}
            ${!ribbon && detailText(item) ? `<p class="wk-detail">${esc(detailText(item))}</p>` : ""}
            ${cueBlock(item)}
            <div class="wk-actions-row">${mark}</div>
        </div>`;
}

function itemLine(item) {
    const k = kindLook(item);
    const miles = item.kind === "run" && item.miles && item.title !== "Logged run" ? `${item.miles} mi ` : "";
    const text = item.title === "Logged run" ? `Logged run · ${item.miles} mi` : `${miles}${item.title}`;
    return `
        <li class="wk-item is-${item.state}">
            <span class="wk-dot" style="color:${k.color}">${icon(k.icon)}</span>
            <span class="wk-item-text">
                ${(item.kind === "run" && item.source?.type === "plan") || item.source?.strength ? `<a class="wk-item-link" href="${esc(workoutLink(item).href)}">${esc(text)}</a>` : `<span>${esc(text)}</span>`}
                ${detailText(item, text) ? `<small>${esc(detailText(item, text))}</small>` : ""}
                ${changeNote(item)}
                ${item.kind === "strength" && item.actual && item.done ? `<small class="wk-logged-inline">Logged${item.actual.rpe ? ` · effort ${item.actual.rpe}/10` : ""}${item.actual.pain ? " · pain flagged" : ""}</small>`
                    : item.actual?.distance ? `<small class="wk-logged-inline">You ran ${item.actual.distance} mi${item.actual.rpe ? ` · effort ${item.actual.rpe}/10` : ""}${item.actual.pain ? " · pain flagged" : ""}</small>`
                    : item.logged && item.title !== "Logged run" ? `<small class="wk-logged-inline">Logged ${item.logged} mi</small>` : ""}
            </span>
            ${item.state === "missed" ? `<span class="wk-missed">Not done</span>` : item.state === "skipped" ? `<span class="wk-skipped">Skipped</span>` : ""}
            ${(item.autoDone || item.actual) && item.done ? `<span class="wk-status is-done" title="Logged">${icon("checkCircle")}<span class="sr-only">Done (logged)</span></span>` : doneButton(item, true)}
            ${changeButton(item, true)}
        </li>`;
}

// Seven days. `compact` = the Today strip (one line per day); `busyOnly`
// leaves out days with nothing on (someone who only books sessions).
export function weekListHtml(week, { compact = false, busyOnly = false, skipToday = false } = {}) {
    let days = busyOnly ? week.days.filter(d => d.items.length) : week.days;
    if (skipToday) days = days.filter(d => !(d.isToday && d.items.length));
    return `<ol class="wk-days${compact ? " is-compact" : ""}">${days.map(day => {
        const [dow, date] = [shortDay(day.date).split(",")[0], shortDay(day.date).split(", ")[1] || ""];
        const statusIcon = day.status === "done" ? `<span class="wk-status is-done">${icon("checkCircle")}<span class="sr-only">Done</span></span>`
            : day.status === "missed" ? `<span class="wk-status is-missed">${icon("minus")}<span class="sr-only">Not done</span></span>` : "";
        if (compact) {
            const summary = day.items.length
                ? day.items.map(i => i.kind === "run" && i.miles && i.title !== "Logged run" ? `${i.miles} mi ${i.title.toLowerCase()}` : i.title).join(" + ")
                : "Rest";
            return `
                <li class="wk-day is-${day.status}${day.isToday ? " is-today" : ""}">
                    <span class="wk-day-date">${esc(dow)}</span>
                    <span class="wk-day-summary${day.items.length ? "" : " is-rest"}">${esc(summary)}</span>
                    ${day.isToday ? `<span class="wk-today">Today</span>` : statusIcon}
                </li>`;
        }
        return `
            <li class="wk-day is-${day.status}${day.isToday ? " is-today" : ""}">
                <div class="wk-day-head">
                    <span class="wk-day-date">${esc(dow)}<small>${esc(date)}</small></span>
                    ${day.isToday ? `<span class="wk-today">Today</span>` : ""}
                </div>
                ${day.items.length ? `<ul class="wk-items">${day.items.map(itemLine).join("")}</ul>` : `<p class="wk-rest">Rest</p>`}
            </li>`;
    }).join("")}</ol>`;
}

export function summaryLine(summary, { miles = true } = {}) {
    const parts = [];
    if (summary.planned) parts.push(`${summary.done} of ${summary.planned} done`);
    if (miles && summary.miles) parts.push(`${summary.milesDone} / ${summary.miles} mi`);
    if (summary.strength.planned) parts.push(`Strength ${summary.strength.done} of ${summary.strength.planned}`);
    if (summary.sessions) parts.push(`${summary.sessions} session${summary.sessions === 1 ? "" : "s"}`);
    return parts.join(" · ");
}

// Mark done / undo anywhere inside `root`; ⋮ opens `onChangeItem(item)`.
export function bindWeekActions(root, { getItem, onChange, onChangeItem }) {
    root.addEventListener("click", async event => {
        const change = event.target.closest("[data-change]");
        if (change) {
            const item = getItem(change.dataset.change);
            if (item && onChangeItem) onChangeItem(item);
            return;
        }
        const btn = event.target.closest("[data-toggle]");
        if (!btn) return;
        const item = getItem(btn.dataset.toggle);
        if (!item) return;
        btn.disabled = true;
        try {
            const done = await toggleDone(item);
            if (done === null) throw new Error("not-found");
            const asksEffort = done && item.kind === "run" && item.source?.date;
            const moment = done ? celebrateRun({ kind: item.kind, title: item.title, miles: item.miles, week: item.kind === "run" ? weekProgressNow() : null, next: asksEffort ? "How did it feel?" : "" }) : null;
            if (done) toast(`${item.title} done. Nice work.`);
            // A run just marked done asks how hard it was (js/effortCard.js), as the coach's run does (js/app.js),
            // once the completion moment (js/celebrate.js) has gone.
            if (done && item.kind === "run" && item.source?.date) {
                moment.then(result => result === "close" ? null : import("./effortCard.js").then(m => m.askRunEffort(item.source.date)))
                    .catch(error => console.error("Southbound: effort question failed to load.", error));
            }
            onChange?.();
        } catch (error) {
            console.error("Marking done failed:", error);
            toast(friendlyError(error, "save that"), { type: "error" });
            btn.disabled = false;
        }
    });
}
