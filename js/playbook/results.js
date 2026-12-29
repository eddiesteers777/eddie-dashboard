// Fitness results over time: each player's own tests, newest first. No ranking.
import "./shell.js";
import * as F from "./fitnessModel.js";
import * as R from "./rosterModel.js";
import { KEYS } from "./store.js";

const $ = id => document.getElementById(id);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const toast = msg => { const t = $("toast"); if (!t) return; t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); };

let results = [], goals = { mile: null, beep: null };
try { results = F.parse(localStorage.getItem(KEYS.baseline) || ""); } catch {}
try { results = F.adoptNames(results, [...R.testNames(R.parseRoster(localStorage.getItem(KEYS.roster) || "") || []).values()]); } catch {}
try { goals = F.parseGoals(localStorage.getItem(KEYS.goals) || ""); } catch {}
const players = F.byPlayer(results);

// Team goals (2026-12-20): the coach's own numbers; met goals show, misses never do.
function drawGoals() {
    $("gMile").value = goals.mile ? F.clockText(goals.mile) : "";
    $("gBeep").value = goals.beep ? F.scoreText(goals.beep.level, goals.beep.shuttle) : "";
    const c = F.goalCounts(results, goals), parts = [];
    if (goals.mile && c.mile.tested) parts.push(`Mile goal: ${c.mile.met} of ${c.mile.tested} met it`);
    if (goals.beep && c.beep.tested) parts.push(`Beep goal: ${c.beep.met} of ${c.beep.tested} met it`);
    $("gCount").textContent = parts.join(" · ");
}
$("gSave").onclick = () => {
    const mt = $("gMile").value.trim(), bt = $("gBeep").value.trim();
    const mile = mt ? F.parseClock(mt) : null, beep = bt ? F.parseBeepScore(bt) : null;
    if ((mt && !(mile > 0)) || (bt && !beep)) return toast(mt && !(mile > 0) ? "Type the mile goal like 800 or 8:00" : "Beep goal looks like 6.4");
    goals = { mile: mile > 0 ? Math.round(mile) : null, beep };
    try { localStorage.setItem(KEYS.goals, F.serializeGoals(goals)); } catch { return toast("Couldn't save on this device"); }
    drawGoals(); drawList(); toast("Goals saved");
};
$("rsEmpty").hidden = players.length > 0;
$("rsCopy").hidden = players.length === 0;
function drawList() {
    const list = $("rsList"); list.replaceChildren();
    for (const p of players) {
        const card = h("div", "rs-card"); card.append(h("h3", "", p.name));
        const met = { mile: p.days.some(d => F.goalMet(d, goals).mile), beep: p.days.some(d => F.goalMet(d, goals).beep) };
        if (met.mile || met.beep) { const b = h("div", "rs-badges"); if (met.mile) b.append(h("span", "rs-badge", "Mile goal met")); if (met.beep) b.append(h("span", "rs-badge", "Beep goal met")); card.append(b); }
        for (const d of p.days) {
            const row = h("div", "rs-day");
            row.append(h("span", "", d.date), h("span", "", [d.mile ? "Mile " + F.mileText(d.mile) : "", d.beep ? "Beep " + F.beepText(d.beep) : "", d.agility ? "5-10-5 " + F.agilityText(d.agility) : ""].filter(Boolean).join(" · ")));
            card.append(row);
        }
        for (const c of Object.values(p.change)) card.append(h("p", "rs-change", c));
        list.append(card);
    }
}
drawGoals(); drawList();
$("rsCopy").onclick = async () => {
    const text = F.summaryText(results);
    try { await navigator.clipboard.writeText(text); toast("Summary copied"); }
    catch { const { sbAlert } = await import("../ui.js"); await sbAlert(text, { title: "Copy this summary" }); }
};
