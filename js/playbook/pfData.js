// Southbound Playbook: reads everything the profile pages need from this device's storage (2026-12-20).
// The page scripts (players.js, player.js, skills.js, the Week dashboard) share it; the rules are in profileModel.js.
import * as R from "./rosterModel.js";
import * as T from "./teamModel.js";
import * as F from "./fitnessModel.js";
import * as GL from "./gameLogModel.js";
import * as K from "./skillModel.js";
import { KEYS } from "./store.js";

const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
export function loadAll(today = T.todayKey()) {
    let roster = [], team = T.emptyTeam(), results = [], goals = { mile: null, beep: null };
    try { roster = R.parseRoster(get(KEYS.roster) || "") || []; } catch {}
    try { team = T.loadTeam(get(KEYS.team)); } catch {}
    try { results = F.parse(get(KEYS.baseline) || ""); } catch {}
    try { goals = F.parseGoals(get(KEYS.goals) || ""); } catch {}
    const names = R.testNames(roster);
    results = F.adoptNames(results, [...names.values()]);
    return { roster, names, team, results, goals, log: GL.parseLog(get(KEYS.games) || ""), skills: K.parseSkills(get(KEYS.skills) || ""), today };
}
function put(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }
export const saveLog = log => put(KEYS.games, GL.serializeLog(log));
export const saveSkills = st => put(KEYS.skills, K.serializeSkills(st));
export const saveRoster = list => put(KEYS.roster, R.serializeRoster(list));

export const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
export function toast(msg) {
    const t = document.getElementById("toast"); if (!t) return;
    t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200);
}
export const profileHref = id => "playbook-player.html?id=" + encodeURIComponent(id);
