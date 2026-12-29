// Run practice: the plan as a checklist with one pinned timer. State lives in runModel.js.
import "./shell.js";
import * as D from "./drillModel.js";
import * as P from "./practiceModel.js";
import * as R from "./runModel.js";
import { SEED_DRILLS } from "./drillSeed.js";
import { diagramFor } from "./drillDiagramData.js";
import { diagramPanel } from "./drillDiagram.js";
import { KEYS } from "./store.js";
import { unlockAudio } from "./audioUnlock.js";
import { sbConfirm, sbChoose } from "../ui.js";
import { todayViews } from "./weekModel.js";
import { loadTeam, todayKey } from "./teamModel.js";

const $ = id => document.getElementById(id);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let run = null, lock = null, buzzed = -1, missed = -1, audio = null, sorter = null;
let undo = null; // { run, buzzed, missed, text }: the practice as it was before the last tap that moved it on
const timeOf = ms => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// The chime at the end of each activity. iPhone Safari can't vibrate, so this is the only cue there.
// Audio has to be started from a tap, so every timer button calls ensureAudio first.
async function ensureAudio() {
    if (audio || !run || !run.sound) return;
    try { const u = await unlockAudio(); audio = u.ctx; } catch {}
}
function tone(at, freq, len) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.6, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + len + 0.02);
}
function chime() {
    try {
        if (!run.sound || !audio) return;
        if (audio.state === "suspended") audio.resume();
        const t = audio.currentTime + 0.05;
        tone(t, 880, 0.18); tone(t + 0.25, 880, 0.18); tone(t + 0.5, 1320, 0.45);
    } catch {}
}
// Time ran out while the screen was off (a web page can't sound then): show the "came back" card.
function checkMissed() {
    if (run && R.overBy(run, now()) > 1500 && buzzed !== run.active) { missed = run.active; buzzed = run.active; }
}

function loadDrills() {
    try { const l = D.parseDrills(localStorage.getItem(KEYS.drills) || ""); if (l) return l; } catch {}
    return D.mergeSeeds([], SEED_DRILLS);
}
function planFrom(practice, drills) {
    const by = new Map(drills.map(d => [d.id, d]));
    return R.newRun(practice.items.filter(i => by.has(i.drillId)).map(i => {
        const d = by.get(i.drillId);
        return { drillId: d.id, name: d.name, minutes: i.minutes, note: d.points && d.points[0] ? d.points[0] : "", setup: d.setup || "", points: d.points || [] };
    }), practice.title, Date.now());
}
// Which plan a run came from: a saved practice's id, or "draft" (a practice in the planner that was
// never saved). planRun(src) builds it from the plan as it stands now, or gives null.
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const openInPlanner = () => { const id = get(KEYS.practiceId) || ""; return P.parsePracticeList(get(KEYS.practices) || "").some(p => p.id === id) ? id : ""; };
function planRun(src) {
    let practice = null;
    if (src === "draft") { try { practice = P.parsePractice(JSON.parse(get(KEYS.practice) || "null")); } catch {} }
    else practice = (P.readPlan(get, KEYS, src, todayKey()) || {}).practice || null;
    const r = practice ? planFrom(practice, loadDrills()) : null;
    return r && r.items.length ? { ...r, src } : null;
}
// No plan was asked for and nothing is running: today's practice on the calendar, else the planner's.
function todaysRun() {
    let id = ""; try { id = (todayViews(loadTeam(get(KEYS.team)), []).find(v => v.kind === "practice" && v.planId) || {}).planId || ""; } catch {}
    return (id && planRun(id)) || planRun(openInPlanner() || "draft");
}
// After a drag on the field, the planner shows the same order (the saved practice and the open draft).
function syncOrderBack() {
    if (!run || !run.src) return;
    try {
        const openId = localStorage.getItem(KEYS.practiceId) || "";
        const ids = new Set([run.src === "draft" ? openId : run.src].filter(Boolean));
        if (ids.size) {
            const list = P.parsePracticeList(localStorage.getItem(KEYS.practices) || "") || [];
            let changed = false;
            const next = list.map(it => { if (!ids.has(it.id)) return it; const p = R.reorderPractice(it.practice, run); if (p !== it.practice) { changed = true; return { ...it, practice: p, updatedAt: Date.now() }; } return it; });
            if (changed) localStorage.setItem(KEYS.practices, P.serializePracticeList(next));
        }
        if (run.src === "draft" || run.src === openId) {
            const cur = P.parsePractice(JSON.parse(localStorage.getItem(KEYS.practice) || "null"));
            const p = cur && R.reorderPractice(cur, run);
            if (p && p !== cur) localStorage.setItem(KEYS.practice, JSON.stringify(p));
        }
    } catch { /* the run keeps its order; the planner keeps the old one */ }
}
const save = () => { try { run ? localStorage.setItem(KEYS.run, R.serializeRun(run)) : localStorage.removeItem(KEYS.run); } catch {} };
const toast = msg => { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); };
const now = () => Date.now();

async function keepAwake(on) {
    try {
        if (on && !lock && "wakeLock" in navigator) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); }
        if (!on && lock) { await lock.release(); lock = null; }
    } catch { /* not allowed: the timer still works */ }
}
const apply = next => { undo = null; run = next; save(); render(); };
// A tap that moves the practice on: do it, and keep the way back on screen until the next tap. The
// timer is a deadline, so undoing gives back the exact time, as if the tap never happened.
function moveOn(next, text) {
    if (next === run) return;
    const was = { run, buzzed, missed, text };
    apply(next); undo = was; renderDock();
}
function takeBack() {
    if (!undo) return;
    const was = undo; buzzed = was.buzzed; missed = was.missed; apply(was.run);
}
const nameNow = () => (run.active >= 0 ? run.items[run.active].name : "");

function endClock(r) {
    return r.status === "running" ? "Ends " + timeOf(R.endsAt(r, now())) : "";
}

function renderList() {
    const list = $("rnList"); list.replaceChildren();
    const nextOpen = run.items.findIndex((_, k) => k > run.active && !run.done[k] && !run.skipped[k]);
    run.items.forEach((it, i) => {
        const isNow = i === run.active, done = run.done[i];
        const li = h("li", "rn-item" + (isNow ? " now" : "") + (done ? " done" : "") + (run.skipped[i] ? " skipped" : ""));
        const ck = h("button", "rn-ck"); ck.type = "button";
        ck.setAttribute("aria-label", done ? `Un-check ${it.name}` : `Mark ${it.name} done`);
        ck.setAttribute("aria-pressed", String(done));
        ck.textContent = done ? "✓" : "";
        ck.onclick = () => (done ? apply : next => moveOn(next, `${it.name} done`))(done ? R.undo(run, i, now()) : (i === run.active ? R.complete(run, now()) : { ...run, done: run.done.map((d, k) => (k === i ? true : d)), skipped: run.skipped.map((d, k) => (k === i ? false : d)) }));
        const body = h("button", "rn-body"); body.type = "button";
        body.onclick = () => { if (!done) moveOn(R.goTo(run, i, now()), `Moved to ${it.name}`); };
        const sub = done ? "Done" : run.skipped[i] ? "Skipped" : isNow ? (run.status === "ready" ? "Up now" : "Running now") : i === nextOpen && run.active >= 0 ? "Up next" : i > run.active && run.active >= 0 ? "Later" : "Not done. Tap to run it";
        body.append(h("b", "", it.name), h("span", "", sub + (it.note && isNow && !it.points ? " · " + it.note : "")));
        li.append(ck, body, h("em", "", `${it.minutes + run.extra[i]}m`));
        // Drag to reorder (SortableJS) by the handle; arrow keys move it one place for keyboards.
        if (R.canMove(run, i) && !R.isFinished(run)) {
            const g = h("button", "rn-grip"); g.type = "button";
            g.setAttribute("aria-label", `Move ${it.name}: drag, or use the up and down arrow keys`);
            g.innerHTML = '<svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="4" r="1.7"/><circle cx="9" cy="4" r="1.7"/><circle cx="3" cy="10" r="1.7"/><circle cx="9" cy="10" r="1.7"/><circle cx="3" cy="16" r="1.7"/><circle cx="9" cy="16" r="1.7"/></g></svg>';
            g.onkeydown = e => {
                const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
                if (!dir) return;
                e.preventDefault();
                const next = R.move(run, i, i + dir);
                if (next === run) return;
                const to = next.items.indexOf(it);
                apply(next); syncOrderBack();
                const again = $("rnList").children[to]?.querySelector(".rn-grip"); if (again) again.focus();
            };
            li.append(g);
        }
        // The activity that is up shows how to set it up, its coaching points and its diagram.
        if (isNow && (it.setup || it.points || diagramFor({ name: it.name }))) {
            const more = h("div", "rn-more");
            if (it.setup) more.append(h("p", "rn-setup", it.setup));
            if (it.points) { const ul = h("ul", "rn-points"); it.points.forEach(p => ul.append(h("li", "", p))); more.append(ul); }
            const dg = diagramFor({ name: it.name });
            if (dg) { const b = h("button", "pb-btn rn-dgbtn", "See the drill diagram"); b.type = "button"; b.onclick = () => { $("rnDgBody").replaceChildren(diagramPanel(dg, it.name)); $("rnDgTitle").textContent = it.name; $("rnDgDlg").showModal(); }; more.append(b); }
            li.append(more);
        }
        list.append(li);
    });
    if (!sorter && list.querySelector(".rn-grip")) {
        sorter = "loading";
        import("../../vendor/sortable/sortable.core.esm.js").then(m => {
            const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
            sorter = m.default.create(list, {
                handle: ".rn-grip", draggable: ".rn-item", animation: calm ? 0 : 160, forceFallback: true,
                ghostClass: "rn-ghost", chosenClass: "rn-chosen", fallbackClass: "rn-drag",
                onEnd: e => { if (run && e.oldIndex !== e.newIndex) { apply(R.move(run, e.oldIndex, e.newIndex)); syncOrderBack(); } else render(); }
            });
        }).catch(() => { sorter = null; });
    }
}

function renderDock() {
    const dock = $("rnDock"), finished = R.isFinished(run), n = now();
    dock.classList.toggle("fin", finished);
    const btns = $("rnBtns"); btns.replaceChildren();
    const b = (label, fn, cls = "") => { const x = h("button", "pb-btn " + cls, label); x.type = "button"; x.onclick = () => { ensureAudio(); fn(); }; btns.append(x); return x; };
    if (finished) {
        $("rnName").textContent = "Practice done";
        $("rnState").textContent = `${R.doneCount(run)} of ${run.items.length} checked off`;
        $("rnClock").textContent = "Nice work";
        $("rnFill").style.width = "100%";
        b("Start over", startOver, "pb-primary");
        $("rnNext").hidden = true;
        return drawUndo();
    }
    $("rnName").textContent = run.items[run.active].name;
    if (run.status === "ready") {
        $("rnState").textContent = "Ready";
        b("Skip", skipIt).setAttribute("aria-label", `Skip ${nameNow()}`);
        b("Start", () => apply(R.start(run, now())), "pb-primary rn-go");
    } else {
        $("rnState").textContent = run.status === "paused" ? "Paused" : endClock(run);
        b("◀", () => moveOn(R.step(run, -1, now()), "Went back"), "rn-sq").setAttribute("aria-label", "Previous activity");
        b(run.status === "paused" ? "Resume" : "Pause", () => apply(run.status === "paused" ? R.resume(run, now()) : R.pause(run, now())));
        b("+1 min", () => apply(R.addMinute(run, now())));
        b("Skip", skipIt).setAttribute("aria-label", `Skip ${nameNow()}`);
        b("Done ✓", finishIt, "pb-primary");
    }
    const nx = R.upNext(run), next = $("rnNext");
    next.hidden = nx < 0;
    if (nx >= 0) next.replaceChildren(h("span", "", "Up next"), h("b", "", run.items[nx].name), h("em", "", `${run.items[nx].minutes + run.extra[nx]}m`));
    drawUndo();
    paintTime(n);
}
const skipIt = () => moveOn(R.skip(run, now()), `Skipped ${nameNow()}`);
const finishIt = () => { missed = -1; moveOn(R.complete(run, now()), `${nameNow()} done`); };
function drawUndo() {
    const box = $("rnUndo"); box.hidden = !undo;
    if (!undo) return box.replaceChildren();
    const b = h("button", "pb-btn", "Undo"); b.type = "button"; b.onclick = takeBack; b.setAttribute("aria-label", `Undo: ${undo.text}`);
    box.replaceChildren(h("span", "", undo.text), b);
}
// Start this same practice again, from its plan as it stands now. The Day 1 checklist has no plan, so
// it starts again from its own list.
async function startOver() {
    if (!R.isFinished(run) && R.underway(run) && !(await sbConfirm("Every activity goes back to not done, with its full time.", { title: `Start ${run.title} over?`, confirmLabel: "Start over", cancelLabel: "Keep going" }))) return;
    const again = (run.src && run.src !== "day1" && planRun(run.src)) || { ...R.newRun(run.items, run.title, now()), ...(run.src ? { src: run.src } : {}) };
    const text = "Started over";
    moveOn({ ...again, sound: run.sound }, text); buzzed = -1; missed = -1;
}
function paintTime(n) {
    if (!run || R.isFinished(run)) return;
    const left = R.remaining(run, n);
    $("rnClock").textContent = R.clock(left);
    $("rnDock").classList.toggle("over", left < 0);
    $("rnFill").style.width = Math.round(R.used(run, n) * 100) + "%";
    if (left > 0 && buzzed === run.active) buzzed = -1; // +1 min after zero: chime again at the new zero
    if (left > 0 && missed === run.active) missed = -1;
    if (left <= 0 && run.status === "running" && buzzed !== run.active) { buzzed = run.active; chime(); try { navigator.vibrate && navigator.vibrate([300, 120, 300]); } catch {} }
    paintBack(n);
    document.title = (run.status === "running" ? R.clock(left) + " · " : "") + "Run practice | Southbound Playbook";
}

function paintBack(n) {
    const box = $("rnBack"), over = run ? R.overBy(run, n) : 0, show = Boolean(run) && missed === run.active && over > 0;
    box.hidden = !show;
    if (show) $("rnBackTitle").textContent = `${run.items[run.active].name} ended ${R.clock(over)} ago`;
    const ends = $("rnEnds"), on = Boolean(run) && run.status === "running";
    ends.hidden = !on;
    if (on) ends.textContent = endClock(run);
}

function render() {
    $("rnEmpty").hidden = Boolean(run); $("rnRun").hidden = !run; $("rnReset").hidden = !run; $("rnSound").hidden = !run;
    const edit = $("rnEdit"), saved = Boolean(run && run.src && run.src !== "draft" && run.src !== "day1");
    edit.href = saved ? `playbook-practice.html?open=${encodeURIComponent(run.src)}` : "playbook-practice.html";
    edit.hidden = Boolean(run && run.src === "day1"); // a fixed list: there is no plan to edit
    if (!run) { $("rnTitle").textContent = "Run practice"; $("rnMeta").textContent = ""; $("rnBack").hidden = true; $("rnEnds").hidden = true; fillMine($("rnSavedList"), $("rnSavedEmpty")); keepAwake(false); return; }
    $("rnTitle").textContent = run.title;
    $("rnMeta").textContent = `${run.items.length} activities · ${R.plannedMinutes(run)} min · ${R.doneCount(run)} done`;
    $("rnSound").textContent = run.sound ? "Sound on" : "Sound off";
    $("rnSound").setAttribute("aria-pressed", String(run.sound));
    renderList(); renderDock(); paintBack(now());
    keepAwake(run.status === "running");
}

// Saved practices, listed right on the empty page (2026-12-20; was behind a button).
function fillMine(box, emptyEl) {
    let list = []; try { list = P.parsePracticeList(localStorage.getItem(KEYS.practices) || ""); } catch {}
    box.replaceChildren(); emptyEl.hidden = list.length > 0; $("rnSavedN").textContent = list.length ? String(list.length) : "";
    for (const it of [...list].sort((a, b) => b.updatedAt - a.updatedAt)) {
        const li = h("li", "pb-item"); li.append(h("b", "", it.name), h("small", "", `${it.practice.items.length} drills · ${it.practice.total} min`));
        const row = h("div", "pb-row"), b = h("button", "pb-btn pb-primary", "Run this"); b.type = "button";
        b.onclick = () => { const r = planRun(it.id); if (!r) return toast("That plan has no drills"); buzzed = -1; missed = -1; apply(r); window.scrollTo(0, 0); };
        row.append(b); li.append(row); box.append(li);
    }
}

function init() {
    // ?plan=p3 (Week, Season) or ?plan=draft (the planner's Run practice): that plan was asked for.
    // A practice already going carries on where it is; a different one asks first (2026-12-28).
    let want = new URLSearchParams(location.search).get("plan");
    if (want) try { history.replaceState(null, "", "playbook-run.html"); } catch {}
    if (want === "draft") want = openInPlanner() || "draft";
    openPlan(want);
    $("rnDgClose").onclick = () => $("rnDgDlg").close();
    $("rnSound").onclick = () => { if (!run) return; const on = !run.sound; apply(R.setSound(run, on)); if (on) { ensureAudio().then(chime); } toast(on ? "Chime on at the end of each activity" : "Chime off"); };
    $("rnBackDone").onclick = () => { ensureAudio(); finishIt(); };
    $("rnBackMore").onclick = () => { ensureAudio(); missed = -1; apply(R.addMinute(run, now(), 5)); };
    $("rnReset").onclick = () => { if (run) startOver(); };
    setInterval(() => { if (run && run.status === "running") { paintTime(now()); const l = $("rnState"); if (l && !R.isFinished(run)) l.textContent = endClock(run); } }, 500);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible") return;
        if (run && R.isStale(run, now())) { undo = null; openPlan(null); return; } // left open overnight: today's plan
        if (run) { checkMissed(); render(); keepAwake(run.status === "running"); }
    });
    window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); }); // back from the planner: read the plan again
}
function openPlan(want) {
    let saved = null; try { saved = R.parseRun(get(KEYS.run) || ""); } catch {}
    const going = saved && !R.isStale(saved, now()) ? saved : null;
    const fresh = want ? planRun(want) : going ? (going.src && going.src !== "day1" ? planRun(going.src) : null) : todaysRun();
    if (want && !fresh) toast("That plan was deleted or has no drills");
    const o = R.openRun(saved, fresh, Boolean(want), now());
    run = o.run || (want && !going ? todaysRun() : null);
    if (run) run = { ...R.fillDetails(run, loadDrills()), sound: saved ? saved.sound : run.sound };
    save();
    checkMissed(); render();
    if (o.instead) askWhich(o.instead);
}
// Another practice is still going: never drop it without asking.
async function askWhich(other) {
    const pick = await sbChoose(`${R.doneCount(run)} of ${run.items.length} done. Starting ${other.title} clears it.`, {
        title: `${run.title} is still going`, cancelLabel: `Keep ${run.title}`, stack: true, choices: [{ value: "new", label: `Start ${other.title}`, primary: false }] });
    if (pick === "new") { buzzed = -1; missed = -1; moveOn({ ...other, sound: run.sound }, `${other.title} opened`); }
}
init();
