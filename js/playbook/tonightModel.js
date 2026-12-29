// Tonight mode: pure model (no DOM). Headcount + minutes + a theme or a problem -> a timed draft.
// Rules only, over the coach's own drills and their tags (drillTags.js): the same input always gives the same draft.
import { drillFits, fitMinutes } from "./practiceModel.js";
import { minuteLimit } from "./drillModel.js";
import { tagsFor, activeMinutes, problemLabel } from "./drillTags.js";

const TEAM_SLOTS = new Set(["Warm-up", "Technique", "Opposed", "Game", "Fitness", "Cool-down"]);
const RANK = { Low: 0, Medium: 1, High: 2 };

// The session's shape by length. A game tomorrow swaps the opposed block for a calm technique block.
export function slotsFor(total, gameInDays = 0) {
    const s = total <= 45 ? ["Warm-up", "Opposed", "Game"]
        : total <= 60 ? ["Warm-up", "Technique", "Opposed", "Game"]
        : total <= 90 ? ["Warm-up", "Technique", "Opposed", "Game", "Cool-down"]
        : ["Warm-up", "Technique", "Opposed", "Game", "Game", "Cool-down"];
    return gameInDays === 1 ? s.map(x => (x === "Opposed" ? "Technique" : x)) : s;
}
// If nothing fits a slot, try these next.
const FALLBACK = { "Warm-up": ["Warm-up"], Technique: ["Technique", "Opposed"], Opposed: ["Opposed", "Technique"], Game: ["Game", "Opposed"], "Cool-down": ["Cool-down"] };

// Drill ids used in the most recent saved practices (newest first by date, then by save time).
export function recentDrillIds(practices, count = 2) {
    const sorted = [...(practices || [])].sort((a, b) =>
        String(b.practice?.date || "").localeCompare(String(a.practice?.date || "")) || (b.updatedAt || 0) - (a.updatedAt || 0));
    return new Set(sorted.slice(0, count).flatMap(p => (p.practice?.items || []).map(i => i.drillId)));
}

function score(drill, tags, { theme, problem, recent }, slot) {
    let s = 0;
    if (theme && tags.themes[0] === theme) s += 3;
    else if (theme && tags.themes.includes(theme)) s += 2;
    if (problem && tags.fixes.includes(problem)) s += 3;
    if (tags.moving === "High") s += 1;
    else if (tags.moving === "Low" && slot !== "Warm-up" && slot !== "Cool-down") s -= 1; // lines and waiting
    if (recent.has(drill.id)) s -= 2;
    return s;
}

function reasonFor(tags, { theme, problem, players }) {
    const bits = [];
    if (problem && tags.fixes.includes(problem)) bits.push(`Fixes: ${problemLabel(problem).toLowerCase()}.`);
    else if (theme && tags.themes.includes(theme)) bits.push(`${theme}.`);
    bits.push(`Fits ${players}.`);
    return bits.join(" ");
}

// Build tonight's draft. `variant` (Shuffle) steps through the top three choices for each block.
export function suggestTonight({ drills, players = 16, total = 75, theme = "", problem = "", equipment, gameInDays = 0, hasKeeper = true, recent = new Set(), variant = 0 }) {
    const eq = equipment instanceof Set ? equipment : new Set(equipment || []);
    const ctx = { players, equipment: eq, gameInDays, recovery: false };
    const want = { theme, problem, recent: recent instanceof Set ? recent : new Set(recent), players };
    const notes = [];
    const pool = (drills || []).map(d => ({ d, t: tagsFor(d), index: Number(String(d.id).slice(1)) || 0 }))
        .filter(({ d, t }) => TEAM_SLOTS.has(t.slot) && drillFits(d, ctx) && (hasKeeper || !t.keeper));
    const fitsCount = ({ t }) => t.maxPlayers === null || players <= t.maxPlayers;
    const used = new Set();
    const items = [];
    for (const slot of slotsFor(total, gameInDays)) {
        let chosen = null;
        for (const s of FALLBACK[slot]) {
            const cands = pool.filter(c => c.t.slot === s && !used.has(c.d.id));
            const fit = cands.filter(fitsCount);
            const list = fit.length ? fit : cands; // too many players for every drill: still offer one, and say so
            if (!list.length) continue;
            list.sort((a, b) => score(b.d, b.t, want, s) - score(a.d, a.t, want, s) || a.index - b.index); // ties: oldest drill first
            chosen = list[variant % Math.min(3, list.length)];
            if (!fit.length) notes.push(`"${chosen.d.name}" works best with up to ${chosen.t.maxPlayers}. Split into two groups.`);
            break;
        }
        if (!chosen) { notes.push(`No ${slot.toLowerCase()} drill fits tonight's players and equipment.`); continue; }
        used.add(chosen.d.id);
        items.push({ drillId: chosen.d.id, ...timeFor(chosen.d, chosen.d.minutes), slot, reason: reasonFor(chosen.t, want), moving: chosen.t.moving, intensity: chosen.d.intensity });
    }
    // Build up: the middle blocks run from easiest to hardest. Warm-up stays first, game and cool-down last.
    const mid = items.filter(i => i.slot === "Technique" || i.slot === "Opposed").sort((a, b) => RANK[a.intensity] - RANK[b.intensity]);
    const ordered = [...items.filter(i => i.slot === "Warm-up"), ...mid, ...items.filter(i => i.slot === "Game"), ...items.filter(i => i.slot === "Cool-down")];
    if (problem && !ordered.some(i => pool.find(c => c.d.id === i.drillId)?.t.fixes.includes(problem)))
        notes.push(`None of tonight's drills are tagged for "${problemLabel(problem).toLowerCase()}".`);
    if (gameInDays === 1) notes.push("Game tomorrow: no high-intensity drills.");
    return finish(ordered, total, notes);
}

// A drill with its own limit (heading, 5 minutes) never gets more, however long the practice is.
const timeFor = (d, minutes) => { const max = minuteLimit(d); return max ? { minutes: Math.min(minutes, max), max } : { minutes }; };

// Warm-up and cool-down keep their own minutes; the middle blocks take up the rest.
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function finish(items, total, notes) {
    const ends = i => i.slot === "Warm-up" || i.slot === "Cool-down";
    const fixed = items.filter(ends).reduce((a, i) => a + i.minutes, 0);
    const middle = items.some(i => !ends(i)) && total - fixed >= 10 ? fitMinutes(items.filter(i => !ends(i)), total - fixed) : null;
    const fitted = middle ? items.map(i => (ends(i) ? i : middle.shift())).filter(Boolean) : fitMinutes(items, total);
    const timed = fitted.map(i => ({ ...i, active: activeMinutes(i.minutes, i.moving) }));
    return { items: timed, notes, activeTotal: timed.reduce((a, i) => a + i.active, 0) };
}

// Repeat last: the newest saved practice, fitted to tonight's minutes and headcount.
// "Last" is the newest one dated today or before (2026-12-21 audit: a practice planned for a later
// date was picked as "last"); only when every saved practice is in the future does the newest saved win.
export function repeatLast({ practices, drills, players = 16, total = 75, today = "" }) {
    const day = today || localDay();
    const byDate = (a, b) => String(b.practice?.date || "").localeCompare(String(a.practice?.date || "")) || (b.updatedAt || 0) - (a.updatedAt || 0);
    const all = [...(practices || [])];
    const past = all.filter(p => !p.practice?.date || String(p.practice.date) <= day).sort(byDate);
    const last = past[0] || all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    if (!last) return { items: [], notes: ["No saved practice to repeat yet."], activeTotal: 0, from: null };
    const byId = new Map((drills || []).map(d => [d.id, d]));
    const notes = [];
    const kept = [];
    for (const it of last.practice?.items || []) {
        const d = byId.get(it.drillId);
        if (!d) { notes.push("A drill from that practice was deleted, so it's left out."); continue; }
        const t = tagsFor(d);
        if (d.minPlayers > players) { notes.push(`Left out "${d.name}": it needs ${d.minPlayers} players.`); continue; }
        if (t.maxPlayers !== null && players > t.maxPlayers) notes.push(`"${d.name}" works best with up to ${t.maxPlayers}. Split into two groups.`);
        kept.push({ drillId: d.id, ...timeFor(d, it.minutes), slot: t.slot, reason: "From your last practice.", moving: t.moving, intensity: d.intensity });
    }
    return { ...finish(kept, total, notes), from: { id: last.id, name: last.name, date: last.practice?.date || "" } };
}
