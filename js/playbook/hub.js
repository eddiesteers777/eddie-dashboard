import "./shell.js";
import { glance, dayLabel } from "./glance.js";
import { KIND_LABELS, loadTeam, todayKey } from "./teamModel.js";
import { continueCard } from "./continueModel.js";
import { weekView, todayViews } from "./weekModel.js";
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
// This week: the next game and the next practice from the Season tab.
function drawWeek() {
    const box = document.getElementById("wkCards");
    if (!box) return;
    const team = loadTeam(read(KEYS.team));
    const v = weekView(team, new Date(), GL.playedIn(GL.parseLog(read(KEYS.games) || "")));
    const cards = [];
    // Practice or conditioning today: three steps for the field, first.
    const roster = parseRoster(read(KEYS.roster) || "") || [];
    const days = todayViews(team, roster), t = days[0] || null;
    days.forEach((t, i) => {
        const plan = planOf(t.planId), going = plan ? runOf(plan.id) : null;
        const c = h("section", "wk-card wk-today");
        const kind = t.kind === "conditioning" ? "Conditioning" : "Practice";
        c.append(h("div", "wk-k", ["Today", kind, t.when, t.place].filter(Boolean).join(" · ")),
            h("h2", "", plan ? plan.name : t.kind === "conditioning" ? (t.note || "Conditioning") : "Practice"));
        const steps = h("ol", "wk-steps");
        const step = (n, href, title, sub, end, primary) => {
            const li = h("li"); const a = link(href, "wk-step" + (primary ? " on" : ""), null);
            a.append(h("span", "wk-step-n", String(n)), Object.assign(h("span", "wk-step-t"), {}), h("span", "wk-step-end", end || ""));
            a.children[1].append(h("b", "", title), h("small", "", sub));
            li.append(a); return li;
        };
        const attSub = !roster.length ? "Add your roster first" : t.marked ? `${t.came} of ${t.total} here` : "Everyone starts as here. Tap who isn't.";
        steps.append(
            step(1, roster.length ? `playbook-team.html?kind=${t.kind}` : "playbook-roster.html", "Take attendance", attSub, roster.length ? `${t.marked ? t.came : "–"}/${t.total}` : "", !t.marked),
            t.kind === "conditioning"
                ? step(2, "playbook-conditioning.html", "Run conditioning", "Your block, with the timer and beeps", "", !!t.marked)
                : step(2, plan ? `playbook-run.html?plan=${encodeURIComponent(plan.id)}` : "playbook-practice.html", going ? (RUN.isFinished(going) ? "Practice done" : "Back to practice") : plan ? "Run practice" : "Plan today's practice",
                    going ? `${RUN.doneCount(going)} of ${going.items.length} done${going.active >= 0 ? ` · ${going.items[going.active].name}` : ""}` : plan ? `${plan.n} drill${plan.n === 1 ? "" : "s"} · ${plan.min} min` : "No plan attached yet", "", !!t.marked || !!(going && !RUN.isFinished(going))),
            ...(i < days.length - 1 ? [] : [step(3, "playbook-team.html#runsSec", "Make-up runs owed", t.owed.length ? t.owed.slice(0, 4).join(", ") + (t.owed.length > 4 ? ` +${t.owed.length - 4}` : "") : "Nobody owes a run", String(t.runsOwed))])
        );
        c.append(steps); cards.push(c);
    });
    if (v.game) {
        const g = v.game, c = h("section", "wk-card game");
        c.append(h("div", "wk-k", (g.thisWeek ? "" : "Coming up · ") + (g.when || "Next game")), h("h2", "", g.title), h("div", "wk-count", g.count),
            h("div", "wk-meta", [g.arrive && `Arrive ${g.arrive}`, g.where].filter(Boolean).join(" · ") || (g.when.includes("·") ? "Add arrive time and place in Season" : "Add kickoff and arrive time in Season")));
        const act = h("div", "wk-act");
        act.append(g.hasLineup ? link(`playbook-live.html?${gameQuery({ ...g, kind: "game" })}`, "pb-btn pb-primary", "Game clock") : link(`playbook-game.html?${gameQuery({ ...g, kind: "game" })}`, "pb-btn pb-primary", "Set lineup"), g.hasLineup ? link(`playbook-game.html?${gameQuery({ ...g, kind: "game" })}`, "pb-btn", "Game plan") : link("playbook-season.html", "pb-btn", "Details"));
        c.append(act); cards.push(c);
    }
    if (v.practice && !days.some(x => x.sid === v.practice.id)) {
        const p = v.practice, plan = planOf(p.planId);
        const c = h("section", "wk-card prac");
        c.append(h("div", "wk-k", p.thisWeek ? "Next practice" : "Coming up · next practice"), h("h2", "", p.when), h("div", "wk-meta", plan ? `${plan.name} · ${plan.min} min` : "No plan yet"));
        const act = h("div", "wk-act");
        act.append(plan ? link(`playbook-run.html?plan=${encodeURIComponent(plan.id)}`, "pb-btn pb-primary", "Run practice") : link("playbook-practice.html", "pb-btn pb-primary", "Plan it"), link("playbook-season.html", "pb-btn", "Edit"));
        c.append(act); cards.push(c);
    }
    // The next conditioning day, with that weekday's block (2026-12-28: the night before said "Nothing scheduled").
    if (v.conditioning && !days.some(x => x.sid === v.conditioning.id)) {
        const p = v.conditioning, k = dayKeyFor(p.date), block = parseDays(read(KEYS.conditioning) || "")[k], n = block.length;
        const c = h("section", "wk-card prac");
        c.append(h("div", "wk-k", p.thisWeek ? "Next conditioning" : "Coming up · next conditioning"), h("h2", "", p.when),
            h("div", "wk-meta", [p.note, n ? `${n} exercise${n === 1 ? "" : "s"} · about ${minutesFor(totalSeconds(block))} min` : "No block yet"].filter(Boolean).join(" · ")));
        const act = h("div", "wk-act");
        act.append(link(`playbook-conditioning.html?day=${k}`, "pb-btn pb-primary", n ? "Open the block" : "Plan it"), link("playbook-season.html", "pb-btn", "Edit"));
        c.append(act);
        const at = v.practice && !days.some(x => x.sid === v.practice.id) && v.practice.date > p.date ? cards.length - 1 : cards.length;
        cards.splice(at, 0, c); // soonest first
    }
    if (v.empty && !t) {
        const c = h("section", "wk-card wk-empty");
        c.append(h("div", "wk-k", "This week"), h("h2", "", "Nothing scheduled"), h("p", "", "Add a practice or a game and it shows here with a countdown."),
            link("playbook-season.html", "pb-btn pb-primary", "Add to schedule"));
        cards.push(c);
        const all = document.getElementById("phAll");
        if (all) all.open = true; // first visit: show what the tools are
    }
    // Nothing left this week but something later: say so first, so a game weeks away never reads as this week's.
    if (!t && !v.empty && !(v.game && v.game.thisWeek) && !(v.practice && v.practice.thisWeek) && !(v.conditioning && v.conditioning.thisWeek)) {
        const n = h("p", "wk-none", "Nothing else scheduled this week.");
        cards.unshift(n);
    }
    box.replaceChildren(...cards);
}
try { drawWeek(); } catch (e) { console.warn("Southbound: Playbook week.", e); }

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
