/* ==========================================
   Southbound — one coach strength session
   (workout.html?program=...&date=...&kind=strength)

   The client's view of the coach's strength prescription (day.strength,
   js/strengthWorkout.js):
     - the session: title, minutes, goal, coach notes, every exercise
       numbered 1, 2, 3A/3B (supersets), sets x reps @ weight, RPE /
       reps in reserve, rest, the coach's note, a Demo link
     - Start session: full screen, set by set. Each set shows the target
       with weight and reps filled in to adjust; "Done set" starts the
       rest timer. Supersets alternate. At the end the log opens.
     - Log it: done / skipped, every set (weight x reps), effort 1-10,
       pain, a note. Saved to workoutResults (kind "strength",
       js/workoutResults.js); the coach sees planned vs actual and can
       reply on it.
     - their log, planned vs actual, and the coach's reply
   Started by js/workoutPage.js, which finds the day.
========================================== */

import {
    sessionSteps, exerciseLabels, exerciseGroups, setsText, targetText, restText, blankActual,
    compareStrength, repsNumber
} from "./strengthWorkout.js";
import { listMyResults, saveMyResult, deleteMyResult, isStrengthResult } from "./workoutResults.js";
import { QUEUED_NOTE } from "./offlineWrite.js";
import { shortDay } from "./coachingPlanModel.js";
import { toCr10, logScale, effortWords, EFFORT_WORDS, EFFORT_HINT } from "./effortScale.js";
import { parseDuration, formatDuration } from "./runWorkout.js";
import { toast, sbConfirm, friendlyError } from "./ui.js";
import { celebrateRun } from "./celebrate.js";
import { toMillis } from "./clientSummary.js";
import { runSets } from "./setRunner.js";
import { hasHowTo } from "./exerciseMuscles.js";
import { icon } from "./icons.js";
import { renderEmojiText } from "./emoji.js";
import { historyFromResults, mergeHistories, lastLifts, lastLiftWords, recordsOn } from "./strengthProgress.js";

// A lift on your own plan (a pushed or self-made plan, not a coach's): no coach
// to send a log to, so it gets a done mark on the plan instead (js/weekData.js).
const ownPlan = () => !state.program?.coachPlanId;
const ownDone = () => (state.day?.type === "strength" ? state.day.completed : state.day?.strengthCompleted) === true;

async function toggleOwnDone() {
    const { toggleDone } = await import("./weekData.js");
    const type = state.day?.type === "strength" ? "plan" : "plan-strength";
    const done = await toggleDone({ kind: "strength", source: { type, programId: state.program.id, date: state.date } });
    if (done === null || done === undefined) { toast("Couldn't update this session. Try again.", { type: "error" }); return; }
    if (state.day.type === "strength") state.day.completed = done; else state.day.strengthCompleted = done;
    toast(done ? "Marked done" : "Marked not done");
    render();
}

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// The effort scale is CR-10 (js/effortScale.js); a log saved before the switch shows its first-scale words.
const RPE_WORDS = EFFORT_WORDS;
const savedScale = r => logScale(r?.updatedAt || r?.createdAt || (r?.date ? `${r.date}T12:00:00Z` : null));
const formRpe = r => (r?.rpe ? toCr10(r.rpe, savedScale(r)) : null);

const state = { program: null, day: null, week: null, weekIndex: 0, lift: null, result: null, user: null, date: "", lifts: {}, results: [] };

// What they lifted before this day: their logs on any coach plan + their own Strength page sessions.
function liftHistory(results) {
    let own = {};
    try { own = JSON.parse(localStorage.getItem("strength-history") || "{}") || {}; } catch {}
    return mergeHistories(own, historyFromResults(results));
}
function liftsBefore(results, date) {
    return lastLifts(liftHistory(results), { before: date });
}

// Records this session set (against everything logged before it), for the result card.
function recordsHtml(result) {
    if (result?.status !== "completed") return "";
    const others = state.results.filter(r => !(r.planId === result.planId && r.date === result.date && isStrengthResult(r)));
    const recs = recordsOn(liftHistory([...others, { ...result, kind: "strength" }]), state.date);
    if (!recs.length) return "";
    return `
        <div class="st-records" role="status">
            <strong>${icon("trophy")} ${recs.length === 1 ? "New record" : `${recs.length} new records`}</strong>
            <ul>${recs.map(r => `<li><b>${esc(r.name)}</b> ${esc(r.line)}</li>`).join("")}</ul>
        </div>`;
}

function lastTimeText(name) {
    const w = lastLiftWords(state.lifts[String(name || "").trim().toLowerCase()]);
    if (!w) return "";
    return `Last time${w.when ? ` · ${w.when}` : ""}: ${w.what}${w.sets > 1 ? ` (${w.sets} sets)` : ""}`;
}

const coachName = () => state.program.coachName || "your coach";
const hydrate = () => import("./icons.js").then(m => m.hydrate());

// ---------- Page ----------

function demoLink(ex) {
    return ex.video ? `<a class="wo-demo" href="${esc(ex.video)}" target="_blank" rel="noopener noreferrer">${icon("play")} Demo</a>` : "";
}

function exercisesHtml(lift) {
    const labels = exerciseLabels(lift.exercises);
    return exerciseGroups(lift.exercises).map(group => `
        <div class="st-group${group.length > 1 ? " is-superset" : ""}">
            ${group.length > 1 ? `<span class="st-group-tag">Superset · alternate sets</span>` : ""}
            ${group.map((i, k) => {
                const ex = k < group.length - 1 ? { ...lift.exercises[i], restSec: 0 } : lift.exercises[i];
                return `
                <div class="st-ex">
                    <span class="st-ex-num">${esc(labels[i])}</span>
                    <div class="st-ex-body">
                        <div class="st-ex-top"><strong>${esc(ex.name)}</strong>${demoLink(ex)}${hasHowTo(ex.name) ? `<button type="button" class="wo-howto st-howto" data-howto="${esc(ex.name)}" data-video="${esc(ex.video || "")}" data-note="${esc(ex.note || "")}">${icon("play")} How to</button>` : ""}</div>
                        <span class="st-ex-rx">${esc(setsText(ex))}</span>
                        ${targetText(ex) ? `<span class="st-ex-target">${esc(targetText(ex))}${group.length > 1 && k === group.length - 1 ? " after each round" : ""}</span>` : ""}
                        ${lastTimeText(ex.name) ? `<span class="st-ex-last">${icon("clock")} ${esc(lastTimeText(ex.name))}</span>` : ""}
                        ${ex.note ? `<p class="st-ex-note">${esc(ex.note)}</p>` : ""}
                    </div>
                </div>`;
            }).join("")}
        </div>`).join("");
}

function coachReplyHtml(result) {
    if (!result.coachComment) return `<p class="clients-card-note">Your coach sees this${result.pain ? " and was told about the pain" : ""}.</p>`;
    const when = toMillis(result.coachCommentAt);
    return `<div class="wo-reply"><span>${icon("send")} ${esc(coachName())}${when ? ` · ${new Date(when).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}</span><p>${renderEmojiText(esc(result.coachComment))}</p></div>`;
}

function resultHtml(result) {
    if (result.status === "skipped") {
        return `
            <section class="clients-card wo-result is-skipped">
                <h2>${icon("info")} Skipped</h2>
                ${result.note ? `<p class="wo-note">"${renderEmojiText(esc(result.note))}"</p>` : ""}
                ${coachReplyHtml(result)}
                <div class="wo-actions"><button type="button" class="sb-btn sb-btn-secondary" data-act="log">Edit</button></div>
            </section>`;
    }
    const cmp = compareStrength(state.lift, result.exercises);
    return `
        <section class="clients-card wo-result">
            <h2>${icon("checkCircle")} Done</h2>
            <div class="wo-compare">
                <div><span>Sets</span><strong>${cmp.doneSets}/${cmp.plannedSets}</strong><small>${cmp.pct}% of plan</small></div>
                <div><span>Time</span><strong>${result.durationSec ? formatDuration(result.durationSec) : "—"}</strong></div>
                <div><span>Effort</span><strong>${result.rpe ? `${result.rpe}/10` : "—"}</strong>${result.rpe ? `<small>${esc(effortWords(result.rpe, savedScale(result)))}</small>` : ""}</div>
            </div>
            ${recordsHtml(result)}
            ${strengthTableHtml(cmp)}
            ${result.pain ? `<p class="wo-pain">${icon("alertTriangle")} Pain or discomfort${result.painNote ? `: ${esc(result.painNote)}` : ""}</p>` : ""}
            ${result.note ? `<p class="wo-note">"${renderEmojiText(esc(result.note))}"</p>` : ""}
            ${coachReplyHtml(result)}
            <div class="wo-actions"><button type="button" class="sb-btn sb-btn-secondary" data-act="log">Edit</button><button type="button" class="sb-btn sb-btn-primary" data-act="share-result">${icon("upload")} Share workout</button></div>
        </section>`;
}

// Planned vs actual, one row per exercise. Shared with the coach's hub.
export function strengthTableHtml(cmp) {
    return `
        <div class="st-table" role="table" aria-label="Planned and actual sets">
            <div class="st-row st-row-head" role="row"><span role="columnheader">Exercise</span><span role="columnheader">Planned</span><span role="columnheader">Done</span></div>
            ${cmp.rows.map(r => `
            <div class="st-row${r.change ? ` is-${r.change}` : ""}${r.setsPlanned && !r.setsDone ? " is-missed" : ""}" role="row">
                <span role="cell"><b>${esc(r.label)}</b> ${esc(r.name)}</span>
                <span role="cell">${esc(r.planned)}</span>
                <span role="cell">${esc(r.actual)}</span>
            </div>`).join("")}
        </div>`;
}

function render() {
    const { lift, week, program } = state;
    $("woBody").innerHTML = `
        <section class="wo-head">
            <span class="wo-eyebrow">${esc(shortDay(state.date))} · Week ${week.week ?? state.weekIndex + 1}${week.phase ? ` · ${esc(week.phase)}` : ""}</span>
            <div class="wo-title">
                <h1>${esc(lift.title)}</h1>
                ${lift.minutes ? `<span class="wk-big">${lift.minutes}<small> min</small></span>` : ""}
            </div>
            <span class="wo-meta">${program.coachPlanId ? `From ${esc(coachName())} · ` : ""}${esc(program.name || "")}${lift.goal ? ` · ${esc(lift.goal)}` : ""}</span>
        </section>

        ${state.result ? resultHtml(state.result) : ""}

        ${lift.notes ? `<section class="wo-cue">${icon("send")}<div><span>${program.coachPlanId ? `From ${esc(coachName())}` : "Notes"}</span><p>${esc(lift.notes)}</p></div></section>` : ""}

        <section class="clients-card">
            <h2>The session</h2>
            ${exercisesHtml(lift)}
        </section>

        ${ownPlan() ? `
        <div class="wo-actions wo-main-actions">
            <button type="button" class="sb-btn sb-btn-primary" data-act="start">${icon("play")} Start session</button>
            <button type="button" class="sb-btn sb-btn-secondary" data-act="own-done">${icon("check")} ${ownDone() ? "Mark not done" : "Mark done"}</button>
        </div>
        <p class="clients-card-note wo-hint">Start session walks you through every set with a rest timer.</p>` : state.result ? "" : `
        <div class="wo-actions wo-main-actions">
            <button type="button" class="sb-btn sb-btn-primary" data-act="start">${icon("play")} Start session</button>
            <button type="button" class="sb-btn sb-btn-secondary" data-act="log">${icon("edit")} Log it</button>
        </div>
        <p class="clients-card-note wo-hint">Start session walks you through every set with a rest timer. Already done it? Log it instead.</p>
        ${state.date >= new Date().toLocaleDateString("en-CA") ? `<button type="button" class="sb-btn sb-btn-tertiary wo-change" data-act="change">${icon("messageSquare")} Can't do this one? Ask for a change</button>` : ""}`}`;
    hydrate();
}

// ---------- Session mode ----------
// The set-by-set screen is shared with the Strength page's Start (js/setRunner.js).

async function startSession() {
    const order = sessionSteps(state.lift);
    if (!order.length) return;
    const actual = blankActual(state.lift);
    const labels = exerciseLabels(state.lift.exercises);
    const steps = order.map(step => {
        const ex = state.lift.exercises[step.ex];
        const set = actual[step.ex].sets[step.set - 1];
        return {
            ...step,
            phase: `${labels[step.ex]} · Set ${step.set} of ${step.of}`,
            name: ex.name,
            label: labels[step.ex],
            setNo: step.set,
            target: `${ex.reps}${ex.weight ? ` @ ${ex.weight} lb` : ""}${ex.rpe ? ` · RPE ${ex.rpe}` : ""}${Number.isInteger(ex.rir) ? ` · ${ex.rir} in reserve` : ""}`,
            targetShort: `${ex.reps}${ex.weight ? ` @ ${ex.weight} lb` : ""}`,
            last: lastTimeText(ex.name),
            note: ex.note || "",
            extra: demoLink(ex),
            video: ex.video || "",
            carry: `ex${step.ex}`,
            inputs: [
                { key: "weight", label: "Weight (lb)", value: set.weight ?? "", placeholder: "—", inputmode: "decimal", step: "2.5", min: 0, max: 2000 },
                { key: "reps", label: "Reps", value: set.reps ?? "", inputmode: "numeric", step: "1", min: 0, max: 1000 }
            ]
        };
    });
    await runSets({
        steps,
        onDone(step, got) {
            const set = actual[step.ex].sets[step.set - 1];
            set.weight = got.weight === "" ? null : Number(got.weight);
            set.reps = got.reps === "" ? repsNumber(state.lift.exercises[step.ex].reps) : Number(got.reps);
            set.done = true;
        },
        onSkip(step) { actual[step.ex].sets[step.set - 1].done = false; },
        onFinish({ durationSec }) {
            if (ownPlan()) { if (!ownDone()) toggleOwnDone(); return; }
            openLogForm({ actual, durationSec });
        }
    });
}

// ---------- Log it ----------

// A saved log back in plan order, with not-done sets filled in.
function actualFromResult(result) {
    const base = blankActual(state.lift);
    if (!result?.exercises?.length) return base;
    const used = new Set();
    return base.map((ex, i) => {
        let j = result.exercises[i]?.name === ex.name ? i : result.exercises.findIndex((x, k) => !used.has(k) && x.name === ex.name);
        if (j < 0 || used.has(j)) return { ...ex, sets: ex.sets.map(s => ({ ...s, done: false })) };
        used.add(j);
        const logged = result.exercises[j].sets || [];
        const sets = ex.sets.map((s, k) => (logged[k] ? { weight: logged[k].weight, reps: logged[k].reps, done: true } : { ...s, done: false }));
        for (let k = ex.sets.length; k < logged.length; k++) sets.push({ weight: logged[k].weight, reps: logged[k].reps, done: true });
        return { ...ex, sets };
    });
}

function openLogForm({ actual = null, durationSec = null } = {}) {
    const r = state.result || {};
    const work = actual || actualFromResult(state.result);
    const status = actual ? "completed" : r.status || "completed";
    const labels = exerciseLabels(state.lift.exercises);
    const d = document.createElement("dialog");
    d.className = "sb-dialog wo-log st-log";
    d.innerHTML = `
        <form class="sb-dialog-form" novalidate>
            <h2 class="sb-dialog-title">How did it go?</h2>
            <div class="wo-seg" role="radiogroup" aria-label="Did you do it?">
                <label><input type="radio" name="status" value="completed"${status === "completed" ? " checked" : ""}><span>${icon("check")} Done</span></label>
                <label><input type="radio" name="status" value="skipped"${status === "skipped" ? " checked" : ""}><span>Skipped</span></label>
            </div>
            <div class="wo-done-fields"${status === "skipped" ? " hidden" : ""}>
                <span class="pw-label">What you lifted</span>
                <div class="st-log-list">
                    ${work.map((ex, i) => `
                    <fieldset class="st-log-ex">
                        <legend><b>${esc(labels[i] || "+")}</b> ${esc(ex.name)} <small>${esc(state.lift.exercises[i] ? setsText(state.lift.exercises[i]) : "")}</small></legend>
                        ${ex.sets.map((s, k) => `
                        <div class="st-log-set">
                            <label class="st-log-check"><input type="checkbox" data-done="${i}.${k}"${s.done ? " checked" : ""} aria-label="${esc(ex.name)} set ${k + 1} done"> Set ${k + 1}</label>
                            <input type="number" inputmode="decimal" min="0" max="2000" step="2.5" data-weight="${i}.${k}" value="${esc(s.weight ?? "")}" placeholder="lb" aria-label="${esc(ex.name)} set ${k + 1} weight">
                            <span class="st-log-x">×</span>
                            <input type="number" inputmode="numeric" min="0" max="1000" data-reps="${i}.${k}" value="${esc(s.reps ?? "")}" placeholder="reps" aria-label="${esc(ex.name)} set ${k + 1} reps">
                        </div>`).join("")}
                    </fieldset>`).join("")}
                </div>
                <p class="clients-card-note">Tick the sets you did. Leave weight blank for bodyweight.</p>
                <label class="pw-label">Time (optional)<input class="sb-dialog-input" name="time" type="text" inputmode="numeric" placeholder="45:00" value="${esc(r.durationSec ? formatDuration(r.durationSec) : durationSec ? formatDuration(durationSec) : "")}"></label>
                <span class="pw-label">How hard did the session feel?</span>
                <div class="wo-rpe" role="radiogroup" aria-label="Effort, 1 to 10">
                    ${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<label title="${RPE_WORDS[n]}"><input type="radio" name="rpe" value="${n}"${formRpe(r) === n ? " checked" : ""}><span>${n}</span></label>`).join("")}
                </div>
                <p class="wo-rpe-word" data-rpe-word>${formRpe(r) ? RPE_WORDS[formRpe(r)] : EFFORT_HINT}</p>
            </div>
            <span class="pw-label">Any pain or discomfort?</span>
            <div class="wo-seg" role="radiogroup" aria-label="Any pain or discomfort?">
                <label><input type="radio" name="pain" value="no"${!r.pain ? " checked" : ""}><span>No</span></label>
                <label><input type="radio" name="pain" value="yes"${r.pain ? " checked" : ""}><span>Yes</span></label>
            </div>
            <label class="pw-label wo-pain-field"${r.pain ? "" : " hidden"}>Where, and how bad?<textarea class="sb-dialog-input" name="painNote" rows="2" maxlength="300" placeholder="Right knee, sore on the split squats">${esc(r.painNote || "")}</textarea></label>
            <label class="pw-label">Anything to tell your coach? (optional)<textarea class="sb-dialog-input" name="note" data-emoji rows="3" maxlength="1000" placeholder="Deadlifts felt strong.">${esc(r.note || "")}</textarea></label>
            <p class="clients-msg clients-msg-error" data-error hidden></p>
            <div class="sb-dialog-actions">
                ${state.result ? `<button type="button" class="sb-btn sb-btn-tertiary" data-remove>Remove log</button>` : ""}
                <button type="button" class="sb-btn sb-btn-secondary" data-cancel>Cancel</button>
                <button type="submit" class="sb-btn sb-btn-primary">Save</button>
            </div>
        </form>`;
    document.body.appendChild(d);
    d.addEventListener("close", () => d.remove());
    const form = d.querySelector("form");
    form.addEventListener("input", event => {
        const t = event.target;
        if (t.name === "status") d.querySelector(".wo-done-fields").hidden = t.value === "skipped";
        if (t.name === "pain") d.querySelector(".wo-pain-field").hidden = t.value !== "yes";
        if (t.name === "rpe") d.querySelector("[data-rpe-word]").textContent = RPE_WORDS[t.value];
        // Typing a number into a set means it was done.
        const key = t.dataset.weight || t.dataset.reps;
        if (key && t.value !== "") { const box = d.querySelector(`[data-done="${key}"]`); if (box) box.checked = true; }
    });
    d.querySelector("[data-cancel]").addEventListener("click", () => d.close());
    d.querySelector("[data-remove]")?.addEventListener("click", async () => {
        if (!(await sbConfirm("Your coach won't see it any more.", { title: "Remove this log?", confirmLabel: "Remove", danger: true }))) return;
        try {
            await deleteMyResult(state.result);
            state.result = null;
            d.close();
            render();
            toast("Log removed");
        } catch (error) {
            console.error(error);
            toast(friendlyError(error, "remove that"), { type: "error" });
        }
    });
    form.addEventListener("submit", async event => {
        event.preventDefault();
        const errorEl = d.querySelector("[data-error]");
        const fd = new FormData(form);
        const skipped = fd.get("status") === "skipped";
        const timeText = String(fd.get("time") || "").trim();
        const minutes = /^\d{1,3}$/.test(timeText) ? Number(timeText) * 60 : null;
        const durationSecValue = timeText ? (minutes ?? parseDuration(timeText)) : null;
        if (!skipped && timeText && durationSecValue === null) {
            errorEl.textContent = "Enter the time like 45:00, or just minutes.";
            errorEl.hidden = false;
            return;
        }
        const exercises = work.map((ex, i) => ({
            name: ex.name,
            sets: ex.sets.map((s, k) => ({
                weight: d.querySelector(`[data-weight="${i}.${k}"]`).value,
                reps: d.querySelector(`[data-reps="${i}.${k}"]`).value,
                done: d.querySelector(`[data-done="${i}.${k}"]`).checked
            }))
        }));
        if (!skipped && !exercises.some(ex => ex.sets.some(s => s.done))) {
            errorEl.textContent = "Tick at least one set you did, or choose Skipped.";
            errorEl.hidden = false;
            return;
        }
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
            state.result = await saveMyResult({
                kind: "strength",
                planId: state.program.coachPlanId,
                coachUid: state.program.coachUid,
                date: state.date,
                clientName: state.user?.displayName,
                planVersion: state.program.coachVersion,
                title: state.lift.title,
                plannedMiles: 0,
                status: skipped ? "skipped" : "completed",
                durationSec: skipped ? null : durationSecValue,
                rpe: skipped ? null : fd.get("rpe"),
                pain: fd.get("pain") === "yes",
                painNote: fd.get("painNote"),
                note: fd.get("note"),
                exercises
            }, state.result);
            d.close();
            render();
            const newRecords = skipped ? 0 : document.querySelectorAll(".st-records li").length;
            if (!skipped) celebrateRun({ kind: "strength", title: state.lift.title });
            toast(state.result.pendingSync ? QUEUED_NOTE : skipped ? "Saved. Your coach will see you skipped it." : newRecords ? `${state.lift.title} logged. ${newRecords === 1 ? "A new record" : `${newRecords} new records`}!` : `${state.lift.title} logged. Nice work.`);
        } catch (error) {
            console.error("Saving the session failed:", error);
            errorEl.textContent = friendlyError(error, "save that");
            errorEl.hidden = false;
            btn.disabled = false;
        }
    });
    d.showModal();
}

// ---------- Start ----------

export async function mountStrengthSession({ found, date, user, openLog }) {
    Object.assign(state, found, { lift: found.day.strength, date, user });
    document.title = `${state.lift.title} | Southbound`;
    $("woBody").addEventListener("click", event => {
        const how = event.target.closest("[data-howto]");
        if (how) {
            import("./exerciseDemoSheet.js").then(({ openExerciseDemo }) => openExerciseDemo(how.dataset.howto, { note: how.dataset.note, video: how.dataset.video }))
                .catch(() => toast("Couldn't open the demo. Check your connection and try again.", { type: "error" }));
            return;
        }
        const btn = event.target.closest("[data-act]");
        if (!btn) return;
        if (btn.dataset.act === "start") startSession();
        if (btn.dataset.act === "log" && !ownPlan()) openLogForm();
        if (btn.dataset.act === "own-done") toggleOwnDone();
        if (btn.dataset.act === "share-result" && state.result) {
            Promise.all([import("./completedSessions.js"), import("./sessionShare.js")])
                .then(([{ sessionFromResult }, { shareSession }]) => { const s = sessionFromResult(state.result); if (s) shareSession(s); })
                .catch(() => toast("Couldn't open the share card. Check your connection and try again.", { type: "error" }));
        }
        if (btn.dataset.act === "change") {
            import("./changeRequestDialog.js").then(({ openChangeRequestDialog }) => openChangeRequestDialog({
                coach: { coachUid: state.program.coachUid, coachName: state.program.coachName },
                planId: state.program.coachPlanId, date: state.date, dates: [state.date]
            }));
        }
    });
    state.lifts = liftsBefore([], date);
    render();
    try {
        const results = await listMyResults();
        state.result = ownPlan() ? null : results.find(r => r.planId === state.program.coachPlanId && r.date === date && isStrengthResult(r)) || null;
        state.results = results;
        state.lifts = liftsBefore(results, date);
    } catch (error) {
        console.warn("Southbound: workout results unavailable.", error?.code || error);
    }
    render();
    if (openLog && !state.result && !ownPlan()) openLogForm();
}
