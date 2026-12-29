import "./shell.js";
import { glance, dayLabel } from "./glance.js";
import { KIND_LABELS, loadTeam, todayKey } from "./teamModel.js";
import { continueCard } from "./continueModel.js";
import { weekView, dayViews, weekStrip, comingUp } from "./weekModel.js";
import { parseRoster } from "./rosterModel.js";
import { readPlan, planTotal } from "./practiceModel.js";
import * as RUN from "./runModel.js";
import { parseDays, dayKeyFor, totalSeconds, minutesFor } from "./conditioningModel.js";
import { gameQuery } from "./seasonModel.js";
import * as GL from "./gameLogModel.js";
import { KEYS } from "./store.js";

const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const link = (href, cls, text) => { const a = h("a", cls, text); a.href = href; return a; };

// A practice you started and have not cleared: one tap back to it.
try {
    const c = continueCard(read(KEYS.practice));
    const el = document.getElementById("continue");
    if (c && el) {
        el.href = c.href;
        document.getElementById("contTitle").textContent = c.title;
        document.getElementById("contMeta").textContent = c.meta;
        el.hidden = false;
    }
} catch { /* storage unavailable: no card */ }

// The plan attached to a day, as the planner shows it now, and the run of it if one is going today.
const planOf = id => { const p = id ? readPlan(read, KEYS, id, todayKey()) : null; return p ? { ...p, n: p.practice.items.length, min: planTotal(p.practice.items) || p.practice.total } : null; };
function runOf(id) {
    const r = RUN.parseRun(read(KEYS.run) || "");
    return r && r.src === id && !RUN.isStale(r, Date.now()) && RUN.underway(r) ? r : null;
}
// ---------- The week (Eddie picked B, 2026-12-29): seven days across the top, the picked day's steps under it,
// then what is coming up as single lines. Opens on today. ----------
const PLURAL = { practice: "Practice", conditioning: "Conditioning", game: "Game" };
const long = d => new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
let today = todayKey(), picked = today;
const season = (d, more = "&open") => `playbook-season.html?date=${d}${more}`;

function drawStrip(team) {
    const box = document.getElementById("wkStrip"), had = box.contains(document.activeElement);
    box.replaceChildren(...weekStrip(team, today).map((d, i) => {
        const b = h("button", "wk-day" + (d.date === picked ? " sel" : "") + (d.date === today ? " today" : d.date < today ? " past" : ""));
        b.type = "button"; b.setAttribute("aria-pressed", String(d.date === picked));
        b.setAttribute("aria-label", [long(d.date), d.date === today && "today", d.kinds.map(k => PLURAL[k]).join(" and ") || "nothing planned"].filter(Boolean).join(", "));
        const dots = h("span", "wk-dots"); d.kinds.forEach(k => dots.append(h("i", "ss-dot" + (k === "game" ? " g" : k === "conditioning" ? " c" : ""))));
        b.append(h("small", "", "MTWTFSS"[i]), h("b", "", String(Number(d.date.slice(8)))), dots);
        b.onclick = () => { picked = d.date; drawWeek(); };
        return b;
    }));
    if (had) box.querySelector("[aria-pressed=true]")?.focus();
}
const stepsOf = list => {
    const ol = h("ol", "wk-steps");
    list.forEach(([href, title, sub, end, on], i) => {
        const li = h("li"), a = link(href, "wk-step" + (on ? " on" : "")), t = h("span", "wk-step-t");
        t.append(h("b", "", title), h("small", "", sub));
        a.append(h("span", "wk-step-n", String(i + 1)), t, h("span", "wk-step-end", end || ""));
        li.append(a); ol.append(li);
    });
    return ol;
};
const btns = (...list) => { const act = h("div", "wk-act"); act.append(...list.filter(Boolean).map(([href, text], i) => link(href, "pb-btn" + (i ? "" : " pb-primary"), text))); return act; };

// Today's practice, conditioning or game: the steps for the field, in order.
function todaySteps(t, roster, first, last, played) {
    const isG = t.kind === "game", q = isG ? gameQuery(t) : "", plan = planOf(t.planId), going = plan ? runOf(plan.id) : null;
    const list = [], marked = !!t.marked;
    // One list of who is here for a day's games, so a second game goes straight to its lineup.
    if (first) list.push([roster.length ? `playbook-team.html?kind=${t.kind}` : "playbook-roster.html", "Take attendance",
        !roster.length ? "Add your roster first" : marked ? `${t.came} of ${t.total} here` : "Tap who is missing", roster.length ? `${marked ? t.came : "–"}/${t.total}` : "", !marked]);
    const ready = marked || !first;
    if (isG) {
        list.push([`playbook-game.html?${q}`, t.hasLineup ? "Check the lineup" : "Set lineup", t.hasLineup ? "Lineup is set" : "Fair minutes, subs and positions", "", ready && !t.hasLineup && !played]);
        list.push(played ? ["playbook-players.html#games", "Game saved", "See minutes and goals", ""] : [`playbook-live.html?${q}`, "Game clock", t.hasLineup ? "Opens with your lineup" : "Set the lineup first", t.when, ready && t.hasLineup]);
    } else if (t.kind === "conditioning") list.push(["playbook-conditioning.html", "Run conditioning", "Your block, with the timer and beeps", "", ready]);
    else list.push([plan ? `playbook-run.html?plan=${encodeURIComponent(plan.id)}` : "playbook-practice.html", going ? (RUN.isFinished(going) ? "Practice done" : "Back to practice") : plan ? "Run practice" : "Plan today's practice",
        going ? `${RUN.doneCount(going)} of ${going.items.length} done${going.active >= 0 ? ` · ${going.items[going.active].name}` : ""}` : plan ? `${plan.n} drill${plan.n === 1 ? "" : "s"} · ${plan.min} min` : "No plan attached yet", "", ready || !!(going && !RUN.isFinished(going))]);
    if (last && !isG) list.push(["playbook-team.html#runsSec", "Make-up runs owed", t.owed.length ? t.owed.slice(0, 4).join(", ") + (t.owed.length > 4 ? ` +${t.owed.length - 4}` : "") : "Nobody owes a run", String(t.runsOwed)]);
    return stepsOf(list);
}
function dayCard(t, roster, opt) {
    const isG = t.kind === "game", plan = isG ? null : planOf(t.planId), name = PLURAL[t.kind];
    const c = h("section", "wk-card " + (isG ? "game" : "wk-today"));
    c.append(h("div", "wk-k", [name, isG && t.arrive && `Arrive ${t.arrive}`, isG && t.when ? `Kickoff ${t.when}` : t.when, isG ? t.where : t.place].filter(Boolean).join(" · ")),
        h("h2", "", isG ? t.title : plan ? plan.name : t.kind === "conditioning" ? (t.note || name) : name));
    if (t.cancelled) { c.append(h("p", "wk-meta", "Cancelled"), btns([season(t.date), "Open in Season"])); return c; }
    if (t.date === today) { c.append(todaySteps(t, roster, opt.first, opt.last, opt.played)); return c; }
    const past = t.date < today, att = [`playbook-team.html?date=${t.date}&kind=${t.kind}`, "Attendance"], edit = [season(t.date), "Edit"], q = isG ? gameQuery(t) : "";
    const came = t.marked ? `${t.came} of ${t.total} came` : "No attendance taken";
    if (past) c.append(h("p", "wk-meta", came), btns(isG && opt.played ? ["playbook-players.html#games", "See the game"] : att, isG && opt.played ? att : edit));
    else if (isG) c.append(h("p", "wk-meta", t.hasLineup ? "Lineup is set" : "No lineup yet"), btns([`playbook-game.html?${q}`, t.hasLineup ? "Game plan" : "Set lineup"], edit));
    else if (t.kind === "conditioning") {
        const k = dayKeyFor(t.date), block = parseDays(read(KEYS.conditioning) || "")[k], n = block.length;
        c.append(h("p", "wk-meta", n ? `${n} exercise${n === 1 ? "" : "s"} · about ${minutesFor(totalSeconds(block))} min` : "No block yet"), btns([`playbook-conditioning.html?day=${k}`, n ? "Open the block" : "Plan it"], edit));
    } else c.append(h("p", "wk-meta", plan ? `${plan.n} drill${plan.n === 1 ? "" : "s"} · ${plan.min} min` : "No plan yet"), btns(plan ? [`playbook-run.html?plan=${encodeURIComponent(plan.id)}`, "Open the plan"] : ["playbook-practice.html", "Plan it"], edit));
    return c;
}
function drawWeek() {
    const box = document.getElementById("wkCards");
    if (!box) return;
    const now = todayKey(); if (now !== today) { if (picked === today || picked < weekStrip({ sessions: [] }, now)[0].date) picked = now; today = now; }
    const team = loadTeam(read(KEYS.team)), roster = parseRoster(read(KEYS.roster) || "") || [], played = GL.playedIn(GL.parseLog(read(KEYS.games) || ""));
    const days = dayViews(team, roster, picked), live = days.filter(t => !t.cancelled), isToday = picked === today;
    const empty = weekView(team, new Date(), played).empty && !days.length;
    const app = document.documentElement.classList.contains("pb-app");
    // A first-time visitor sees the tools, not an empty week.
    const strip = document.getElementById("wkStrip"); strip.hidden = !app && !team.sessions.length; document.body.classList.toggle("wk-has", team.sessions.length > 0); drawStrip(team);
    const place = document.querySelector(".pb-place");
    if (place) { place.textContent = (isToday ? "Today, " : "") + new Date(picked + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); place.setAttribute("role", "heading"); place.setAttribute("aria-level", "2"); }
    const workouts = live.filter(t => t.kind !== "game"), firstGame = live.find(t => t.kind === "game");
    const cards = days.map(t => dayCard(t, roster, { first: t.kind !== "game" || t === firstGame, last: t === workouts[workouts.length - 1], played: t.kind === "game" && played(t) }));
    if (!days.length) {
        const c = h("section", "wk-card wk-empty");
        c.append(h("h3", "", empty ? "Nothing scheduled" : isToday ? "Nothing today" : "Nothing planned"));
        if (empty) c.append(h("p", "", "Paste your schedule, or add one practice or game."), btns(["playbook-season.html?paste", "Paste schedule"], [season(picked), "+ Add"]));
        else c.append(btns([season(picked), "+ Add"]));
        cards.push(c);
        if (empty && !app) { const all = document.getElementById("phAll"); if (all) all.open = true; } // first visit: show what the tools are
    }
    for (const n of comingUp(team, picked, { today, played, max: days.length ? 1 : 3 })) {
        const a = link(n.kind === "conditioning" ? `playbook-conditioning.html?day=${dayKeyFor(n.date)}` : season(n.date), "wk-line " + n.kind), t = h("span", ""), plan = planOf(n.planId);
        const day = new Date(n.date + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
        t.append(h("strong", "", n.title), h("small", "", [day, n.time, n.kind === "practice" ? (plan ? plan.name : "No plan yet") : n.note].filter(Boolean).join(" · ")));
        const go = h("i", "", "›"); go.setAttribute("aria-hidden", "true");
        a.append(h("b", "", n.lead), t, go); cards.push(a);
    }
    box.replaceChildren(...cards);
}
const safeDraw = () => { try { drawWeek(); } catch (e) { console.warn("Southbound: Playbook week.", e); } };
safeDraw();
window.addEventListener("pageshow", e => { if (e.persisted) safeDraw(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) safeDraw(); });

const g = glance();
const box = document.getElementById("glance");
if (box && g.players) {
    const tile = (href, num, label) => { const a = document.createElement("a"); a.className = "pb-stat"; a.href = href; const n = document.createElement("b"); n.textContent = num; const l = document.createElement("span"); l.textContent = label; a.append(n, l); return a; };
    box.replaceChildren(
        tile("playbook-roster.html", String(g.players), "Players"),
        tile("playbook-team.html", g.lastDay ? `${g.lastDay.came}/${g.players}` : "–", g.lastDay ? `Came · ${KIND_LABELS[g.lastDay.kind]} ${dayLabel(g.lastDay.date)}` : "No days yet"),
        tile("playbook-team.html", String(g.owed), g.owed === 1 ? "Run owed" : "Runs owed"),
        tile("playbook-team.html", String(g.flagged), g.flagged === 1 ? "Player missing practice" : "Players missing practice")
    );
    box.hidden = false;
}
