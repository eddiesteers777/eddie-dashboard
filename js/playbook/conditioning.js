// Conditioning (2026-12-21): a block for each day, a timer that survives a reload, and the team's
// effort after the session (minutes x effort, a plain log). The coach sets every number.
// Model: conditioningModel.js. Blocks and the effort log are saved on this device and, signed in,
// synced to the account; the block being run is device only (KEYS.condRun).
import "./shell.js";
import * as C from "./conditioningModel.js";
import { KEYS } from "./store.js";
import { unlockAudio, releaseAudio, SOUND_HINT, audioReport } from "./audioUnlock.js";

const $ = id => document.getElementById(id);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const toast = msg => { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600); };
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } };
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmtDate = (d, o) => new Date(d + "T12:00:00").toLocaleDateString(undefined, o);
const dayName = k => C.DAYS.find(d => d.k === k).name;
const blankRow = () => ({ name: "", rounds: 1, work: "", rest: "" });

const today = todayIso();
// Blocks: the saved copy is clean; `rows` is the day being edited, half-typed rows included.
let days = C.parseDays(get(KEYS.conditioning) || "");
const asked = new URLSearchParams(location.search).get("day"); // the Week page opens the next conditioning day's block
let day = C.DAYS.some(d => d.k === asked) ? asked : C.dayKeyFor(today);
let rows = [];
let editing = false;
const loadRows = () => { rows = days[day].length ? days[day].map(x => ({ ...x })) : [blankRow()]; };
const persist = () => { days[day] = C.cleanBlock(rows); if (!put(KEYS.conditioning, C.serializeDays(days))) toast("Couldn't save on this device"); };

// ---- the day's block ----
function renderDays() {
    const box = $("cdDays"); box.replaceChildren();
    for (const d of C.DAYS) {
        const b = h("button", "pb-chip", d.label); b.type = "button";
        b.setAttribute("aria-pressed", String(d.k === day)); b.setAttribute("aria-label", d.name + (days[d.k].length ? "" : ", no block yet"));
        if (!days[d.k].length) b.classList.add("cm-chip-empty");
        b.onclick = () => { if (run) return toast("End the block first"); day = d.k; loadRows(); editing = !days[day].length; renderAll(); };
        box.append(b);
    }
    const sel = $("cdCopyFrom"); sel.replaceChildren();
    const others = C.DAYS.filter(d => d.k !== day && days[d.k].length);
    for (const d of others) { const o = h("option", "", `${d.name} (${days[d.k].length} exercise${days[d.k].length === 1 ? "" : "s"})`); o.value = d.k; sel.append(o); }
    $("cdCopy").disabled = !others.length; document.querySelector(".cm-copy").hidden = !others.length;
    if (!others.length) { const o = h("option", "", "No other day has a block yet"); o.value = ""; sel.append(o); }
}
function renderList() {
    const list = $("cdList"); list.replaceChildren();
    for (const e of C.cleanBlock(rows)) {
        const li = h("li", "", e.name);
        li.append(h("span", "", `${e.rounds} × ${e.work}s${e.rest ? ` / ${e.rest}s` : ""}`));
        list.append(li);
    }
    list.hidden = editing || !list.children.length;
}
function field(label, key, i, attrs) {
    const w = h("label", "cd-f"); w.append(h("span", "", label));
    const input = h("input"); Object.assign(input, attrs); input.value = rows[i][key] ?? "";
    input.oninput = () => { rows[i][key] = input.value; persist(); summary(); renderDays(); };
    w.append(input); return w;
}
function renderRows() {
    const box = $("cdRows"); box.replaceChildren();
    rows.forEach((r, i) => {
        const row = h("div", "cd-row");
        row.append(field("Exercise", "name", i, { type: "text", maxLength: 40, autocomplete: "off" }),
            field("Rounds", "rounds", i, { type: "number", inputMode: "numeric", min: 1, max: 30 }),
            field("Work (sec)", "work", i, { type: "number", inputMode: "numeric", min: 1, max: 600 }),
            field("Rest (sec)", "rest", i, { type: "number", inputMode: "numeric", min: 0, max: 600 }));
        const del = h("button", "pb-btn", "Remove"); del.type = "button"; del.setAttribute("aria-label", `Remove exercise ${i + 1}`);
        del.onclick = () => { rows.splice(i, 1); if (!rows.length) rows.push(blankRow()); persist(); renderAll(); };
        row.append(del); box.append(row);
    });
}
function summary() {
    const total = C.totalSeconds(rows), n = C.cleanBlock(rows).length, rounds = C.cleanBlock(rows).reduce((a, e) => a + e.rounds, 0);
    $("cdTotal").textContent = n ? `${n} exercise${n === 1 ? "" : "s"} · ${rounds} round${rounds === 1 ? "" : "s"} · about ${C.minutesFor(total)} min` : `No ${dayName(day)} block yet. Add a name and a work time to begin.`;
    $("cdStart").disabled = !n;
    $("cdStart").textContent = `Start ${dayName(day)} block`;
    renderList();
}
function renderAll() {
    $("cdH").textContent = `Today · ${fmtDate(today, { weekday: "short", month: "short", day: "numeric" })}`;
    $("cdDayH").textContent = `${dayName(day)} block`;
    $("cdEditor").hidden = !editing;
    $("cdEditBtn").textContent = editing ? "Done editing" : "Edit block";
    $("cdEditBtn").hidden = editing && !C.cleanBlock(rows).length;
    renderDays(); renderRows(); summary();
}
$("cdEditBtn").onclick = () => { editing = !editing; if (!editing) loadRows(); renderAll(); };
$("cdAdd").onclick = () => { if (rows.length >= C.MAX_EXERCISES) return toast("That is the most exercises in one block"); rows.push(blankRow()); persist(); renderRows(); summary(); };
$("cdCopy").onclick = () => {
    const from = $("cdCopyFrom").value; if (!from) return;
    rows = days[from].map(x => ({ ...x })); persist(); renderAll();
    toast(`Copied ${dayName(from)}. Change what you need.`);
};

// ---- run ----
let ctx = null, ph = [], run = null, raf = 0, lastIndex = -1, lastTick = -1, lock = null;
const beep = (freq, len = 0.12) => {
    if (!ctx) return;
    const at = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.6, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + len + 0.02);
};
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };
const saveRun = () => put(KEYS.condRun, run ? C.serializeRun(run) : null);
async function keepAwake(on) {
    try {
        if (on && !lock && "wakeLock" in navigator) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); }
        if (!on && lock) { await lock.release(); lock = null; }
    } catch { /* the timer still runs */ }
}
function frame() {
    if (!run) return;
    const p = C.at(C.runElapsed(run, Date.now()), ph);
    if (p.done) { finish(); return; }
    if (p.index !== lastIndex) {
        const first = lastIndex === -1 && p.index > 0; // picked up after a reload: no catch-up beeps
        lastIndex = p.index; lastTick = -1;
        if (!first) { beep(p.phase.kind === "work" ? 1000 : 600, 0.25); buzz(p.phase.kind === "work" ? [200] : [80, 60, 80]); }
    }
    if (p.left <= 3 && p.left !== lastTick) { lastTick = p.left; beep(720, 0.08); }
    $("cdPhase").textContent = p.phase.kind === "work" ? p.phase.label : "Rest";
    $("cdPhase").dataset.kind = p.phase.kind;
    $("cdClock").textContent = String(p.left);
    $("cdMeta").textContent = p.phase.kind === "work" ? `Round ${p.phase.round} of ${p.phase.rounds}` : "Breathe";
    const nx = ph[p.index + 1];
    $("cdNext").textContent = nx ? `Next: ${nx.kind === "rest" ? "Rest " + nx.seconds + "s" : nx.label + " " + nx.seconds + "s"}` : "Last one";
    if (!run.pausedAt) raf = requestAnimationFrame(frame);
}
function showRun() {
    document.documentElement.dataset.pbLive = "clock"; // no reload under a running block (cloud.js, shell.js)
    ph = C.phases(run.block); lastIndex = -1; lastTick = -1;
    $("cdEdit").hidden = true; $("cdRun").hidden = false;
    $("cdPause").textContent = run.pausedAt ? "Resume" : "Pause";
    $("cdBeeps").hidden = !!ctx;
    keepAwake(!run.pausedAt); cancelAnimationFrame(raf); frame();
}
async function begin() {
    const block = C.cleanBlock(rows); if (!block.length) return;
    $("cdStart").disabled = true;
    const u = await unlockAudio();
    $("cdStart").disabled = false;
    ctx = u.ctx;
    if (!u.running) toast(SOUND_HINT);
    run = { day, date: today, block, startedAt: Date.now(), pausedAt: 0 };
    saveRun(); showRun();
}
function end(seconds) {
    cancelAnimationFrame(raf); releaseAudio(ctx); ctx = null; keepAwake(false);
    run = null; saveRun(); delete document.documentElement.dataset.pbLive;
    $("cdRun").hidden = true; $("cdEdit").hidden = false;
    if (seconds > 0) { $("efMin").value = C.minutesFor(seconds); $("efDate").value = today; renderEffort(); $("cdEffort").scrollIntoView({ behavior: "smooth", block: "start" }); }
}
function finish() { const total = C.totalSeconds(run.block); beep(1320, 0.4); buzz([300, 100, 300]); end(total); toast("Block done. How hard was it?"); }
$("cdStart").onclick = begin;
$("cdStop").onclick = () => { if (run) end(C.runElapsed(run, Date.now())); };
$("cdPause").onclick = () => {
    if (!run) return;
    run = run.pausedAt ? C.resumeRun(run, Date.now()) : C.pauseRun(run, Date.now());
    saveRun(); $("cdPause").textContent = run.pausedAt ? "Resume" : "Pause";
    cancelAnimationFrame(raf); keepAwake(!run.pausedAt); frame();
};
$("cdBeeps").onclick = async () => { const u = await unlockAudio(); ctx = u.ctx; $("cdBeeps").hidden = !!ctx; if (!u.running) toast(SOUND_HINT); };
document.addEventListener("visibilitychange", () => { if (!document.hidden && run && !run.pausedAt) { keepAwake(true); cancelAnimationFrame(raf); frame(); } });

$("cdSound").onclick = async () => {
    const u = await unlockAudio();
    if (!u.ctx) return toast("This browser can't play the beeps");
    const o = u.ctx.createOscillator(), g = u.ctx.createGain(), at = u.ctx.currentTime + 0.05;
    o.frequency.value = 880; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.6, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
    o.connect(g).connect(u.ctx.destination); o.start(at); o.stop(at + 0.45);
    if (/[?&]soundcheck\b/.test(location.search)) { $("cdDiag").textContent = audioReport(u); $("cdDiag").hidden = false; } // opt-in readout only
    toast(u.running ? "Did you hear it? " + SOUND_HINT : SOUND_HINT);
    setTimeout(() => releaseAudio(u.ctx), 1200);
};

// ---- team effort: one number for the whole team, minutes x effort ----
let log = C.parseEffort(get(KEYS.effort) || "");
let effort = null;
const saveLog = () => { if (!put(KEYS.effort, C.serializeEffort(log))) toast("Couldn't save on this device"); };
function renderEffort() {
    const d = $("efDate").value || today, saved = C.effortOn(log, d);
    const box = $("efScale"); box.replaceChildren();
    for (let n = 0; n <= 10; n++) {
        const b = h("button", "", String(n)); b.type = "button"; b.setAttribute("aria-pressed", String(n === effort));
        b.setAttribute("aria-label", `Effort ${n}`);
        b.onclick = () => { effort = n; renderEffort(); };
        box.append(b);
    }
    const m = Math.round(Number($("efMin").value));
    $("efPicked").replaceChildren(...(effort === null ? [document.createTextNode("Tap a number.")] : [document.createTextNode("Team effort "), h("b", "", String(effort)), document.createTextNode(m >= 1 ? ` · ${m} min × ${effort} = ${m * effort}` : "")]));
    $("efSave").disabled = effort === null || !(m >= 1 && m <= 240);
    $("efSave").textContent = saved ? `Save over ${fmtDate(d, { weekday: "short", month: "short", day: "numeric" })}` : "Save";
    $("efSaved").hidden = !saved;
    if (saved) $("efSavedText").textContent = `Saved for ${fmtDate(d, { weekday: "short", month: "short", day: "numeric" })}: ${saved.m} min × ${saved.e} = ${C.loadOf(saved)}`;
    renderWeek(d);
}
function renderWeek(d) {
    const w = C.weekOf(log, d), box = $("efWeek"); box.replaceChildren();
    if (!log.length) {
        const e = h("div", "cm-empty"); e.append(h("b", "", "No effort logged yet"), document.createTextNode("After your first block, tap how hard it was. The week's totals show here."));
        box.append(e); return;
    }
    const max = Math.max(1, ...w.days.map(x => x.load));
    const bars = h("div", "cm-bars"); bars.setAttribute("role", "img");
    bars.setAttribute("aria-label", "This week: " + w.days.map(x => `${x.label} ${x.entry ? x.load : "none"}`).join(", "));
    for (const x of w.days) {
        const col = h("div");
        if (x.entry) { col.append(h("small", "", String(x.load))); const i = h("i"); i.style.height = `${Math.max(6, Math.round(x.load / max * 84))}px`; col.append(i); }
        else col.append(h("i", "off"));
        bars.append(col);
    }
    const lbl = h("div", "cm-days"); for (const x of w.days) lbl.append(h("span", "", x.label));
    const tot = h("div", "cm-tot"); tot.append(h("span", "", "Minutes × effort"), h("b", "", `${w.total} this week`));
    box.append(bars, lbl, tot);
    // The last 6 weeks (2026-12-21): plain totals, oldest on the left.
    const weeks = C.weeksBack(log, d, 6);
    if (weeks.filter(x => x.logged).length < 2) return;
    const wmax = Math.max(1, ...weeks.map(x => x.total));
    const wb = h("div", "cm-bars cm-weeks"); wb.setAttribute("role", "img");
    wb.setAttribute("aria-label", "Last 6 weeks: " + weeks.map(x => `week of ${fmtDate(x.mon, { month: "short", day: "numeric" })} ${x.total}`).join(", "));
    for (const x of weeks) {
        const col = h("div");
        if (x.total) { col.append(h("small", "", String(x.total))); const i = h("i"); i.style.height = `${Math.max(6, Math.round(x.total / wmax * 84))}px`; col.append(i); }
        else col.append(h("i", "off"));
        wb.append(col);
    }
    const wl = h("div", "cm-days"); for (const x of weeks) wl.append(h("span", "", fmtDate(x.mon, { month: "short", day: "numeric" })));
    box.append(h("h3", "cm-h3", "Last 6 weeks"), wb, wl);
}
$("efMin").oninput = renderEffort;
$("efMinus").onclick = () => { $("efMin").value = Math.max(1, (Math.round(Number($("efMin").value)) || 1) - 1); renderEffort(); };
$("efPlus").onclick = () => { $("efMin").value = Math.min(240, (Math.round(Number($("efMin").value)) || 0) + 1); renderEffort(); };
$("efDate").oninput = () => { const s = C.effortOn(log, $("efDate").value); if (s) { effort = s.e; $("efMin").value = s.m; } renderEffort(); };
$("efSave").onclick = () => {
    const d = $("efDate").value || today, m = Math.round(Number($("efMin").value));
    const next = C.setEffort(log, { d, m, e: effort, at: Date.now() });
    if (next === log) return toast("Check the minutes (1 to 240)");
    log = next; saveLog(); renderEffort(); toast("Saved");
};
$("efRemove").onclick = () => { log = C.removeEffort(log, $("efDate").value || today); saveLog(); effort = null; renderEffort(); toast("Removed"); };

// ---- start ----
loadRows();
editing = !days[day].length;
renderAll();
$("efDate").value = today; $("efDate").max = today;
const savedToday = C.effortOn(log, today);
if (savedToday) { effort = savedToday.e; $("efMin").value = savedToday.m; }
else if (days[day].length) $("efMin").value = C.minutesFor(C.totalSeconds(days[day]));
renderEffort();
const restored = C.parseRun(get(KEYS.condRun) || "", Date.now());
if (restored) {
    run = restored;
    if (C.runElapsed(run, Date.now()) >= C.totalSeconds(run.block)) { const t = C.totalSeconds(run.block); end(t); toast("Your block finished while the page was closed. How hard was it?"); }
    else { day = run.day; loadRows(); renderAll(); showRun(); toast("Picked up your block where it is now"); }
} else put(KEYS.condRun, null);
