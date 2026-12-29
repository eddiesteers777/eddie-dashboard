// Day 1 baseline: a 1 mile result and a beep test with its own beeps. Model: fitnessModel.js.
import "./shell.js";
import * as F from "./fitnessModel.js";
import * as R from "./rosterModel.js";
import * as RUN from "./runModel.js";
import * as T from "./teamModel.js";
import { sbConfirm, sbPrompt, sbChoose } from "../ui.js";
import { unlockAudio, releaseAudio, SOUND_HINT, audioReport } from "./audioUnlock.js";
import { DAY_ONE_ITEMS } from "./conditioningModel.js";
import { KEYS } from "./store.js";

const $ = id => document.getElementById(id);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const toast = msg => { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); };

// Every change starts from what is saved right now, so another tab or a sync that arrived mid-test is
// never written over. If this phone can't save, the results stay on the page only.
let mile = null, agStart = 0, agRaf = 0, agForced = null, agLast = null, agSkipped = [];
let results = [], roster = [], team = T.emptyTeam(), names = [], unsaved = false;
const read = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
function loadPeople() {
    roster = R.parseRoster(read(KEYS.roster)) || [];
    team = T.loadTeam(read(KEYS.team));
    names = [...R.testNames(roster).values()];
}
const loadResults = () => { if (!unsaved) results = F.adoptNames(F.parse(read(KEYS.baseline)), names); };
function change(fn) {
    loadResults();
    results = fn(results);
    try { localStorage.setItem(KEYS.baseline, F.serialize(results)); unsaved = false; return true; } catch { unsaved = true; toast("Couldn't save on this device"); return false; }
}
loadPeople(); loadResults();
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const rowOf = (name, date) => results.find(r => r.date === date && same(r.name, name));

// ---- who is testing: the roster, without players marked absent or excused that day or Out ----
// Anyone with a result that day always shows, and "Show everyone" brings the rest back (2026-12-28).
let showAll = false;
function awayNames(date = $("ftDate").value) {
    const by = R.testNames(roster), marks = {};
    for (const s of team.sessions) if (s.date === date) for (const [rid, m] of Object.entries(s.marks)) (marks[rid] ||= []).push(m);
    return roster.filter(p => {
        const m = marks[p.id] || [], came = m.includes("here") || m.includes("late");
        return !came && (m.length > 0 || p.status === "out") && !rowOf(by.get(p.id), date);
    }).map(p => by.get(p.id));
}
const testing = (date = $("ftDate").value) => { const away = showAll ? [] : awayNames(date); return names.filter(n => !away.includes(n)); };
function renderAway() {
    const away = awayNames();
    $("ftAway").hidden = !away.length;
    $("ftAwayWho").textContent = showAll ? "Showing everyone, even players who are absent or marked Out." : `Not testing: ${away.join(", ")} (absent, excused or marked Out).`;
    $("ftAwayAll").textContent = showAll ? "Hide them" : "Show everyone";
}

// A test on the clock: the page must not reload itself under it (cloud.js, loadHeader.js and shell.js look at this).
function markLive() {
    const d = document.documentElement.dataset;
    if (mile || running || agStart) d.pbLive = "clock"; else if (agLast) d.pbLive = "open"; else delete d.pbLive;
}

function renderList() {
    const day = $("ftDate").value, list = $("ftList"); list.replaceChildren();
    const rows = results.filter(r => r.date === day).sort((a, b) => a.name.localeCompare(b.name));
    $("ftEmpty").hidden = rows.length > 0;
    for (const r of rows) {
        const li = h("li", "ft-item");
        const bits = [];
        if (r.mile) bits.push(`Mile ${F.mileText(r.mile)}`);
        if (r.beep) bits.push(`Beep ${F.beepText(r.beep)}`);
        if (r.agility) bits.push(`5-10-5 ${F.agilityText(r.agility)}`);
        const del = h("button", "pb-btn", "Remove"); del.type = "button";
        del.setAttribute("aria-label", `Remove ${r.name}'s results`);
        del.onclick = () => removeTest(r);
        li.append(h("b", "", r.name), h("span", "", bits.join(" · ")), del);
        list.append(li);
    }
}

// One test at a time (2026-12-28): a wrong beep score no longer takes the mile and 5-10-5 with it.
async function removeTest(r) {
    const has = [["mile", "Mile", r.mile && F.mileText(r.mile)], ["beep", "Beep test", r.beep && F.beepText(r.beep)], ["agility", "5-10-5", r.agility && F.agilityText(r.agility)]].filter(x => x[2]);
    let which;
    if (has.length === 1) which = await sbConfirm(`${has[0][1]}: ${has[0][2]}`, { title: `Remove ${r.name}'s result?`, confirmLabel: "Remove", danger: true }) ? has[0][0] : null;
    else which = await sbChoose("The other results stay.", { title: `Remove which result for ${r.name}?`, stack: true, choices: has.map(([k, label, text]) => ({ value: k, label: `${label} · ${text}` })) });
    if (!which) return;
    change(l => F.clearTest(l, r.name, r.date, which));
    if (which === "mile" && mile && mile.date === r.date) { mile = F.undoFinish(F.hasDnf(mile, r.name) ? F.toggleDnf(mile, r.name) : mile, r.name); saveMile(); }
    if (which === "beep" && beepRun && beepRun.date === r.date) { beepRun = F.beepBackIn(beepRun, r.name); saveBeep(); }
    drawAll(); toast("Removed");
}

// ---- 1 mile ----
$("ftMileSave").onclick = () => {
    const name = F.rosterName($("ftMileName").value, names), time = $("ftMileTime").value.trim();
    const seconds = time ? F.parseClock(time) : null;
    if (!name) return toast("Add the player's name");
    if (time && seconds === null) return toast("Type 8:30 as 830");
    if (change(l => F.setResult(l, { name, date: $("ftDate").value, test: "mile", value: { seconds, nonstop: $("ftMileNonstop").checked } }))) { toast(`Saved ${name}'s mile${seconds ? `: ${F.clockText(seconds)}` : ""}`); $("ftMileName").value = ""; $("ftMileTime").value = ""; $("ftMileNonstop").checked = true; renderList(); }
};

// ---- beep test ----
// beepRun is saved as it goes, so a reload picks the test up where it is. With sound, the audio clock
// leads and beepRun.startedAt follows it; after a reload the saved start time leads until the beeps are back.
const sched = F.schedule();
let ctx = null, t0 = 0, timer = 0, raf = 0, nextIdx = 0, lock = null, running = false, beepRun = null, lastOut = { name: "", at: 0 };
const saveBeep = () => { try { beepRun ? localStorage.setItem(KEYS.beepRun, F.serializeBeep(beepRun)) : localStorage.removeItem(KEYS.beepRun); } catch {} };
const beepDate = () => (beepRun ? beepRun.date : $("ftDate").value);
const elapsed = () => (ctx ? ctx.currentTime - t0 : (Date.now() - beepRun.startedAt) / 1000);

function beep(at, freq = 880, len = 0.12) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.6, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + len + 0.02);
}
// Beeps are scheduled a little ahead on the audio clock so a busy phone doesn't make them drift.
function pump() {
    if (!ctx) return;
    while (nextIdx < sched.length && t0 + sched[nextIdx].at < ctx.currentTime + 0.6) {
        const b = sched[nextIdx], at = t0 + b.at;
        nextIdx++;
        if (at < ctx.currentTime - 0.05) continue; // the phone was asleep: never play old beeps in a burst
        if (b.last && nextIdx < sched.length) { beep(at, 1320, 0.1); beep(at + 0.18, 1320, 0.1); beep(at + 0.36, 1320, 0.1); } else beep(at);
    }
    const started = Date.now() - elapsed() * 1000;
    if (beepRun && Math.abs(started - beepRun.startedAt) > 500) { beepRun = { ...beepRun, startedAt: started }; saveBeep(); }
    renderSound();
}
const position = () => F.positionAt(elapsed(), sched);
const muted = () => running && (!ctx || ctx.state !== "running");
function renderSound() {
    $("ftResume").hidden = !muted();
    $("ftResumeNote").hidden = !muted() || !!ctx;
}

// Roster players testing today, then anyone else with a beep score this day.
function beepNames() {
    const list = testing(beepDate()), d = beepDate();
    const extra = [...(beepRun ? beepRun.out : []), ...results.filter(r => r.date === d && r.beep).map(r => r.name)];
    for (const n of extra) if (!list.some(x => same(x, n))) list.push(n);
    return list;
}
function renderOut() {
    const box = $("ftOut"); box.replaceChildren();
    for (const n of beepNames()) {
        const out = running ? F.isOut(beepRun, n) : false, score = rowOf(n, beepDate())?.beep;
        const text = score && (out || !running) ? `${n} · ${score.level ? F.beepText(score) : "level 1"}` : n;
        const b = h("button", "pb-btn ft-name" + (out ? " is-out" : ""), text); b.type = "button";
        b.setAttribute("aria-label", !running ? `${text}. Type a beep score` : out ? `${text}, out. Put back in or change the score` : `${n} is out`);
        b.onclick = () => tapBeep(n);
        box.append(b);
    }
}
async function tapBeep(n) {
    if (!running) return typeBeep(n);
    if (!F.isOut(beepRun, n)) return markOut(n);
    if (same(lastOut.name, n) && Date.now() - lastOut.at < 700) return; // the second half of a double tap
    const score = rowOf(n, beepDate())?.beep;
    const pick = await sbChoose(score ? `Out at ${score.level ? F.beepText(score) : "level 1"}.` : "Out, no score saved.", { title: n, stack: true, cancelLabel: "Leave it", choices: [{ value: "in", label: "Put back in", primary: true }, { value: "type", label: "Change the score" }] });
    if (pick === "type") return typeBeep(n);
    if (pick !== "in" || !running) return;
    change(l => F.clearTest(l, n, beepDate(), "beep"));
    beepRun = F.beepBackIn(beepRun, n); saveBeep(); drawAll(); toast(`${n} is back in`);
}
async function typeBeep(n) {
    const d = beepDate(), had = rowOf(n, d)?.beep;
    const text = await sbPrompt("Level, a dot, then the shuttle.", { title: `${n}'s beep score`, defaultValue: had && had.level ? F.beepText(had) : "", placeholder: "6.4", maxLength: 5 });
    if (text === null) return;
    const v = F.parseBeepScore(text);
    if (!v || v.shuttle > F.shuttlesInLevel(v.level)) return toast(v ? `Level ${v.level} has ${F.shuttlesInLevel(v.level)} shuttles` : "Type a score like 6.4");
    change(l => F.setResult(l, { name: n, date: d, test: "beep", value: v }));
    if (running) { beepRun = F.beepOut(beepRun, n); saveBeep(); }
    drawAll(); toast(`${n}: ${F.beepText(v)}`);
}
function markOut(name) {
    const n = F.rosterName(name, names);
    if (!n || !running || F.isOut(beepRun, n)) return;
    const c = F.completed(position());
    change(l => F.setResult(l, { name: n, date: beepRun.date, test: "beep", value: c }));
    beepRun = F.beepOut(beepRun, n); lastOut = { name: n, at: Date.now() }; saveBeep(); drawAll();
    toast(c.level ? `${n}: ${F.scoreText(c.level, c.shuttle)}. Tap again to change it` : `${n}: out in level 1. Tap again to change it`);
}
function tick() {
    if (!running) return;
    const s = elapsed();
    if (s < 0) { $("ftLevel").textContent = String(Math.ceil(-s)); $("ftMeta").textContent = "Get on the line"; }
    else {
        const p = position();
        $("ftLevel").textContent = `${p.level}.${p.shuttle}`;
        $("ftMeta").textContent = `Level ${p.level} · ${F.levelSpeed(p.level)} km/h`;
        if (p.done) return stop();
    }
    raf = requestAnimationFrame(tick);
}
async function keepAwake(on) {
    try {
        if (on && !lock && "wakeLock" in navigator) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); }
        if (!on && !mile && !running && lock) { await lock.release(); lock = null; }
    } catch { /* the test still runs */ }
}
async function start() {
    $("ftStart").disabled = true;
    const u = await unlockAudio();
    $("ftStart").disabled = false;
    if (!u.ctx) return toast("This browser can't play the beeps");
    ctx = u.ctx;
    if (!u.running) toast(SOUND_HINT);
    t0 = ctx.currentTime + 4; nextIdx = 0; running = true;
    beepRun = F.newBeep(Date.now() + 4000, $("ftDate").value); saveBeep();
    for (let i = 1; i <= 3; i++) beep(ctx.currentTime + i, 660, 0.15);
    beep(t0, 1000, 0.3);
    goLive();
}
// Start, or carry on after a reload: the same screen either way.
function goLive() {
    clearInterval(timer); timer = setInterval(pump, 200); pump();
    $("ftStart").hidden = true; $("ftStop").hidden = false;
    keepAwake(true); markLive(); renderOut(); renderSound(); cancelAnimationFrame(raf); tick();
}
// The sound stopped (a reload, a call, another app): start it again at the right beep.
async function resumeSound() {
    const old = ctx, at = old ? elapsed() : null, from = Date.now();
    $("ftResume").disabled = true;
    const u = await unlockAudio();
    $("ftResume").disabled = false;
    if (!running) return releaseAudio(u.ctx);
    if (!u.ctx) return toast("This browser can't play the beeps");
    const now = old ? at + (Date.now() - from) / 1000 : (Date.now() - beepRun.startedAt) / 1000;
    if (old) { try { old.close(); } catch {} }
    ctx = u.ctx; t0 = ctx.currentTime - now;
    nextIdx = sched.findIndex(b => b.at > now); if (nextIdx < 0) nextIdx = sched.length;
    if (!u.running) toast(SOUND_HINT);
    pump();
}
function stop() {
    running = false; clearInterval(timer); cancelAnimationFrame(raf);
    releaseAudio(ctx); ctx = null; beepRun = null; saveBeep();
    $("ftStart").hidden = false; $("ftStop").hidden = true;
    $("ftStart").textContent = "Start again"; $("ftMeta").textContent = "Stopped. Tap a name to type or change a score.";
    keepAwake(false); markLive(); renderSound(); drawAll();
}
// Stop with players still running asks first, and can save them where they are.
async function askStop() {
    const still = beepNames().filter(n => !F.isOut(beepRun, n));
    if (!still.length) return stop();
    const c = F.completed(position()), score = c.level ? F.scoreText(c.level, c.shuttle) : "";
    const who = still.length > 4 ? `${still.length} players are still in.` : `${still.join(", ")} ${still.length === 1 ? "is" : "are"} still in.`;
    const pick = await sbChoose(who, { title: "Stop the beep test?", stack: true, cancelLabel: "Keep going", choices: [...(score ? [{ value: "save", label: `Stop and save ${still.length === 1 ? still[0] : "them"} at ${score}`, primary: true }] : []), { value: "stop", label: score ? "Stop, don't save them" : "Stop" }] });
    if (!pick || !running) return;
    if (pick === "save") { const d = beepRun.date; change(l => still.filter(n => !F.isOut(beepRun, n)).reduce((x, n) => F.setResult(x, { name: n, date: d, test: "beep", value: c }), l)); }
    stop();
}
$("ftStart").onclick = start;
$("ftStop").onclick = askStop;
$("ftResume").onclick = resumeSound;
$("ftOutAdd").onclick = () => {
    const n = F.rosterName($("ftOutName").value, names); if (!n) return;
    $("ftOutName").value = ""; running ? markOut(n) : typeBeep(n);
};
document.addEventListener("visibilitychange", () => {
    if (document.hidden || !(running || mile)) return;
    keepAwake(true);
    if (ctx && ctx.state !== "running") { try { ctx.resume(); } catch {} }
});

$("ftDate").value = todayIso();
$("ftDate").onchange = () => { agForced = null; agSkipped = []; showAll = false; drawAll(); };
$("ftAwayAll").onclick = () => { showAll = !showAll; drawAll(); };

// Day 1 checklist: Run practice from the fixed list. Coming back to it mid-practice carries on
// (2026-12-28: it used to start over); another practice still going asks first.
$("ftPack").onclick = async () => {
    let s = null; try { s = RUN.parseRun(localStorage.getItem(KEYS.run) || ""); } catch {}
    const going = s && !RUN.isStale(s, Date.now()) && RUN.underway(s) && !RUN.isFinished(s);
    const mine = going && (s.src === "day1" || (!s.src && s.title === "Day 1"));
    if (going && !mine && !(await sbConfirm(`${RUN.doneCount(s)} of ${s.items.length} done. Starting the Day 1 checklist clears it.`, { title: `${s.title} is still going`, confirmLabel: "Start Day 1", cancelLabel: `Keep ${s.title}` }))) return;
    if (!mine) try { localStorage.setItem(KEYS.run, RUN.serializeRun({ ...RUN.newRun(DAY_ONE_ITEMS, "Day 1", Date.now()), src: "day1" })); } catch { return toast("Couldn't start on this device"); }
    window.location.href = "playbook-run.html";
};

// A quick sound check, so a phone problem shows before the test starts.
$("ftSound").onclick = async () => {
    const u = await unlockAudio();
    if (!u.ctx) return toast("This browser can't play the beeps");
    const o = u.ctx.createOscillator(), g = u.ctx.createGain(), at = u.ctx.currentTime + 0.05;
    o.frequency.value = 880; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.6, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
    o.connect(g).connect(u.ctx.destination); o.start(at); o.stop(at + 0.45);
    if (/[?&]soundcheck\b/.test(location.search)) { $("ftDiag").textContent = audioReport(u); $("ftDiag").hidden = false; } // opt-in readout only
    toast(u.running ? "Did you hear it? " + SOUND_HINT : SOUND_HINT);
    setTimeout(() => releaseAudio(u.ctx), 1200);
};

// ---- 1 mile run mode ----
let mileRaf = 0;
try { mile = F.parseMile(localStorage.getItem(KEYS.mileRun) || ""); } catch {}
const saveMile = () => { try { mile ? localStorage.setItem(KEYS.mileRun, F.serializeMile(mile)) : localStorage.removeItem(KEYS.mileRun); } catch {} };
const extraIdle = [];
const mileNames = () => {
    const all = [...testing(mile ? mile.date : undefined), ...extraIdle, ...(mile ? mile.names : []), ...(mile ? Object.keys(mile.finished) : [])];
    const seen = new Set();
    return all.filter(n => { const k = n.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
};
// Writes (or rewrites) this player's mile result from the run state.
function writeMile(name) {
    const k = Object.keys(mile.finished).find(x => x.toLowerCase() === name.toLowerCase());
    change(l => F.hasDnf(mile, name) ? F.setResult(l, { name, date: mile.date, test: "mile", value: { dnf: true } })
        : !k ? F.clearTest(l, name, mile.date, "mile")
            : F.setResult(l, { name: k, date: mile.date, test: "mile", value: { seconds: mile.finished[k], nonstop: !F.hasWalked(mile, k) } }));
}
function renderMile() {
    const box = $("mlRows"); box.replaceChildren();
    const live = !!mile;
    for (const n of mileNames()) {
        const fin = live && Object.keys(mile.finished).find(x => x.toLowerCase() === n.toLowerCase());
        const walked = live && F.hasWalked(mile, n);
        const dnf = live && F.hasDnf(mile, n);
        const row = h("div", "ml-row" + (fin || dnf ? " is-done" : ""));
        const main = h("button", "pb-btn ml-name", fin ? `${n} · ${F.clockText(mile.finished[fin])}` : dnf ? `${n} · didn't finish` : n); main.type = "button";
        main.disabled = !live || !!fin || dnf;
        main.setAttribute("aria-label", fin ? `${n} finished in ${F.clockText(mile.finished[fin])}` : `${n} finished`);
        main.onclick = () => { mile = F.finishMile(mile, n, Date.now()); saveMile(); writeMile(n); renderMile(); renderList(); toast(`${n}: ${F.clockText(F.elapsedSec(mile, Date.now()))}`); };
        const wk = h("button", "pb-btn ml-walk" + (walked ? " on" : ""), walked ? "Walked ✓" : "Walked"); wk.type = "button";
        wk.disabled = !live; wk.setAttribute("aria-pressed", String(!!walked)); wk.setAttribute("aria-label", `${n} walked`);
        wk.onclick = () => { mile = F.toggleWalked(mile, n); saveMile(); if (fin) { writeMile(n); renderList(); } renderMile(); };
        row.append(main, wk);
        const sub = h("div", "ml-sub");
        if (fin) {
            const un = h("button", "pb-btn ml-undo", "Undo"); un.type = "button"; un.setAttribute("aria-label", `Undo ${n}'s finish`);
            un.onclick = () => { mile = F.undoFinish(mile, n); saveMile(); writeMile(n); renderMile(); renderList(); };
            sub.append(un);
        }
        if (live && !fin) {
            const dn = h("button", "pb-btn ml-undo" + (dnf ? " on" : ""), dnf ? "Didn't finish ✓ (tap to undo)" : "Didn't finish"); dn.type = "button";
            dn.setAttribute("aria-pressed", String(dnf)); dn.setAttribute("aria-label", `${n} didn't finish`);
            dn.onclick = () => { mile = F.toggleDnf(mile, n); saveMile(); writeMile(n); renderMile(); renderList(); };
            sub.append(dn);
        }
        if (sub.childNodes.length) row.append(sub);
        box.append(row);
    }
    $("mlStart").hidden = live; $("mlEnd").hidden = !live;
    const none = mileNames().length === 0;
    $("mlNone").hidden = !none;
}
function mileTick() {
    if (!mile) return;
    $("mlClock").textContent = F.clockText(F.elapsedSec(mile, Date.now()));
    const done = Object.keys(mile.finished).length + (mile.dnf || []).length, total = mileNames().length;
    $("mlMeta").textContent = `${done} of ${total} done`;
    mileRaf = requestAnimationFrame(mileTick);
}
$("mlStart").onclick = () => {
    mile = F.newMile(Date.now(), $("ftDate").value);
    saveMile(); keepAwake(true); markLive(); renderMile(); mileTick();
};
// Ending wipes the clock, so with players still running it asks first (2026-12-28).
$("mlEnd").onclick = async () => {
    const still = mileNames().filter(n => !F.hasDnf(mile, n) && !Object.keys(mile.finished).some(x => same(x, n)));
    if (still.length) {
        const who = still.length > 4 ? `${still.length} players have no time yet.` : `${still.join(", ")} ${still.length === 1 ? "has" : "have"} no time yet.`;
        if (!await sbConfirm(`${who} Ending clears the clock.`, { title: "End the mile?", confirmLabel: "End the mile", cancelLabel: "Keep timing", danger: true }) || !mile) return;
    }
    cancelAnimationFrame(mileRaf);
    const done = Object.keys(mile.finished).length;
    mile = null; keepAwake(false); markLive(); saveMile(); renderMile();
    $("mlClock").textContent = "0:00"; $("mlMeta").textContent = done ? `Saved ${done} result${done === 1 ? "" : "s"} below` : "Nothing saved";
};
$("mlAdd").onclick = () => {
    const n = F.rosterName($("mlAddName").value, names); if (!n) return;
    if (mile) { mile = F.addName(mile, n); saveMile(); } else { extraIdle.push(n); }
    $("mlAddName").value = ""; renderMile();
};
if (mile) { $("ftDate").value = mile.date; keepAwake(true); mileTick(); }

// ---- 5-10-5 shuttle (2026-12-21): one runner at a time, GO then STOP, two tries, best counts ----
const agDate = () => $("ftDate").value;
// Roster order, then anyone with a 5-10-5 time on this day who is not on the roster.
function agNames() {
    const d = agDate(), list = testing(d), seen = new Set(list.map(n => n.toLowerCase()));
    const extra = results.filter(r => r.date === d && r.agility && !seen.has(r.name.toLowerCase())).map(r => r.name);
    return [...list, ...extra];
}
const agCurrent = () => agForced || F.nextRunner(agNames(), results, agDate(), agSkipped);
function agRender() {
    const list = agNames(), cur = agCurrent(), d = agDate();
    $("agNone").hidden = list.length > 0;
    $("agRunner").hidden = !list.length || !cur;
    $("agDone").hidden = !list.length || !!cur;
    const left = F.leftOut(agSkipped);
    $("agDoneT").textContent = left.length ? "That's everyone else" : "Everyone has run both tries";
    $("agDoneS").textContent = left.length ? `Skipped: ${left.join(", ")}. Tap a time in the table to run them.` : "Tap a time in the table to change it.";
    if (cur) {
        $("agWho").textContent = cur.name;
        $("agTry").textContent = `Try ${cur.n} of ${F.AGILITY_TRIES}`;
        const after = F.nextRunner(list, F.setTry(results, cur.name, d, cur.n, 9.99), d, agSkipped);
        $("agNext").replaceChildren(...(after ? [document.createTextNode("Up next: "), h("b", "", after.name), document.createTextNode(`, try ${after.n}`)] : [document.createTextNode("Last run of the day")]));
    }
    if (!agStart) { $("agClock").textContent = "0.00"; $("agGo").textContent = "GO"; $("agGo").classList.remove("stop"); }
    $("agGo").setAttribute("aria-label", agStart ? `Stop ${cur ? cur.name : ""}` : `Go ${cur ? cur.name + ", try " + cur.n : ""}`);
    $("agRedo").disabled = !agLast || !!agStart;
    $("agRedo").textContent = agLast ? `Redo ${agLast.name}` : "Redo last";
    $("agSkip").disabled = !!agStart;
    const rows = list.map(n => ({ n, t: F.triesOf(results, n, d) }));
    const any = rows.some(r => r.t.some(x => x !== null));
    $("agTbl").hidden = !list.length; $("agNote").hidden = !any;
    const body = $("agBody"); body.replaceChildren();
    for (const r of rows) {
        const tr = h("tr", cur && cur.name.toLowerCase() === r.n.toLowerCase() ? "now" : "");
        tr.append(h("td", "", r.n));
        r.t.forEach((t, i) => {
            const td = h("td"), b = h("button", "", t === null ? "–" : F.secText(t)); b.type = "button";
            b.setAttribute("aria-label", `${r.n}, try ${i + 1}: ${t === null ? "not run" : F.secText(t) + " seconds"}. Run or type it again`);
            b.onclick = () => { if (agStart) return; agForced = { name: r.n, n: i + 1 }; $("agTypeRow").hidden = true; agRender(); $("agRunner").scrollIntoView({ behavior: "smooth", block: "center" }); };
            td.append(b); tr.append(td);
        });
        const best = F.agilityBest({ tries: r.t });
        tr.append(h("td", "", best === null ? "–" : F.secText(best)));
        body.append(tr);
    }
}
function agTick() { $("agClock").textContent = ((performance.now() - agStart) / 1000).toFixed(2); agRaf = requestAnimationFrame(agTick); }
function agRecord(cur, seconds) {
    if (F.cleanTry(seconds) === null) { toast("Times run from 2 to 30 seconds"); return false; }
    change(l => F.setTry(l, cur.name, agDate(), cur.n, seconds)); agLast = cur; agForced = null; markLive();
    agSkipped = agSkipped.filter(x => x.toLowerCase() !== cur.name.toLowerCase());
    renderList(); renderAway(); return true;
}
$("agGo").onclick = () => {
    const cur = agCurrent(); if (!cur) return;
    if (!agStart) {
        agStart = performance.now(); markLive(); $("agGo").textContent = "STOP"; $("agGo").classList.add("stop"); $("agTypeRow").hidden = true;
        try { navigator.vibrate && navigator.vibrate(60); } catch {}
        agRender(); agTick(); return;
    }
    const secs = (performance.now() - agStart) / 1000;
    cancelAnimationFrame(agRaf); agStart = 0; markLive();
    $("agClock").textContent = secs.toFixed(2);
    if (agRecord(cur, secs)) toast(`${cur.name}: ${F.secText(F.cleanTry(secs))}`);
    agRender(); $("agClock").textContent = secs.toFixed(2);
};
// Skipped once, a player comes back after the others; skipped again, they are left out for the day.
$("agSkip").onclick = () => {
    const cur = agCurrent(); if (!cur) return;
    const redo = agForced && F.triesOf(results, cur.name, agDate())[cur.n - 1] !== null;
    agForced = null;
    if (!redo) {
        const again = agSkipped.some(x => same(x, cur.name));
        agSkipped = [...agSkipped, cur.name];
        toast(again ? `${cur.name} is left out. Tap their time in the table to run them` : `${cur.name} comes back after the others`);
    }
    agRender();
};
$("agRedo").onclick = () => { if (!agLast) return; agForced = agLast; agRender(); };
$("agType").onclick = () => { $("agTypeRow").hidden = !$("agTypeRow").hidden; if (!$("agTypeRow").hidden) $("agTypeIn").focus(); };
$("agTypeSave").onclick = () => {
    const cur = agCurrent(), secs = F.parseSeconds($("agTypeIn").value);
    if (!cur) return;
    if (secs === null) return toast("Time looks like 5.62");
    if (agRecord(cur, secs)) { toast(`${cur.name}: ${F.secText(secs)}`); $("agTypeIn").value = ""; $("agTypeRow").hidden = true; agRender(); }
};
$("agTypeIn").onkeydown = e => { if (e.key === "Enter") $("agTypeSave").click(); };
agRender();

function drawAll() {
    $("ftNames").replaceChildren(...names.map(n => { const o = document.createElement("option"); o.value = n; return o; }));
    renderAway(); renderList(); renderOut(); renderMile(); agRender();
}
// A beep test was going when the page reloaded: its clock carries on, one tap brings the beeps back.
beepRun = F.parseBeep(read(KEYS.beepRun), Date.now());
if (beepRun) { $("ftDate").value = beepRun.date; running = true; goLive(); } else saveBeep();
markLive(); drawAll();
// A sync or another tab changed the results, the roster or attendance: show it, keep the test going.
const refresh = () => { loadPeople(); loadResults(); if (!agStart) drawAll(); };
window.addEventListener("storage", e => { if ([KEYS.baseline, KEYS.roster, KEYS.team].includes(e.key)) refresh(); });
document.addEventListener("pb-synced", e => { refresh(); e.preventDefault(); });
