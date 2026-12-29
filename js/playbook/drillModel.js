// Playbook drills: pure model (no DOM). A drill is plain data a coach can edit.

export const TOPICS = Object.freeze(["Warm-up", "Passing", "Receiving", "Dribbling", "Finishing", "Goalkeeping", "Defending", "Possession", "Transitions", "Tactical shape", "Pressing", "Set pieces", "Small-sided", "Conditioning", "Cool-down"]);
export const INTENSITY = Object.freeze(["Low", "Medium", "High"]);

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const lines = (v, max = 12, n = 160) => (Array.isArray(v) ? v : String(v || "").split("\n")).map(x => str(String(x), n)).filter(Boolean).slice(0, max);

// Clean any input into a safe drill; returns null when it has no name.
export function normalizeDrill(d, id) {
    if (!d || typeof d !== "object") return null;
    const name = str(d.name, 80);
    if (!name) return null;
    const minutes = Math.round(Number(d.minutes));
    const minPlayers = Math.round(Number(d.minPlayers));
    return {
        id: id || str(d.id, 40) || "d1",
        name,
        topic: TOPICS.includes(d.topic) ? d.topic : "Small-sided",
        minutes: Number.isFinite(minutes) ? Math.min(60, Math.max(1, minutes)) : 10,
        minPlayers: Number.isFinite(minPlayers) ? Math.min(30, Math.max(1, minPlayers)) : 6,
        space: str(d.space, 60),
        intensity: INTENSITY.includes(d.intensity) ? d.intensity : "Medium",
        equipment: lines(d.equipment, 12, 40),
        setup: str(d.setup, 600),
        how: str(d.how, 800),
        points: lines(d.points, 8),
        progressions: lines(d.progressions, 6),
        easier: lines(d.easier, 6),
        boardId: str(d.boardId, 20),
        seed: d.seed === true
    };
}

// A drill's own time limit in minutes, or 0. "A 5-minute limit only" in its setup counts, and so does
// heading by name (2026-12-28): U.S. Soccer limits headers at ages 11 to 13, so 5 minutes is the most
// a plan ever gives it, even in a drill the coach wrote.
export function minuteLimit(drill) {
    if (!drill) return 0;
    const m = /\b(\d{1,2})[- ]minutes? limit/i.exec(`${drill.setup || ""} ${drill.how || ""}`);
    if (m && Number(m[1]) > 0) return Number(m[1]);
    return /\bhead(ing|ers?)\b/i.test(drill.name || "") ? 5 : 0;
}

export const emptyDrills = () => [];

export function nextDrillId(list) {
    return "d" + (1 + Math.max(0, ...list.map(d => Number(String(d.id).slice(1)) || 0)));
}

// Insert (no id or unknown id) or replace a drill. Returns { id, list }.
export function saveDrill(list, drill) {
    const known = drill.id && list.some(d => d.id === drill.id);
    const id = known ? drill.id : nextDrillId(list);
    const clean = normalizeDrill({ ...drill, seed: known ? list.find(d => d.id === id).seed : false }, id);
    if (!clean) return { id: null, list };
    return { id, list: known ? list.map(d => (d.id === id ? clean : d)) : [clean, ...list] };
}
export const deleteDrill = (list, id) => list.filter(d => d.id !== id);
export function duplicateDrill(list, id) {
    const src = list.find(d => d.id === id);
    return src ? saveDrill(list, { ...src, id: "", name: (src.name + " copy").slice(0, 80) }) : { id: null, list };
}

// Add starter drills that are not in the list yet (matched by name); never touches edits.
export function mergeSeeds(list, seeds) {
    let out = list;
    const have = new Set(list.map(d => d.name.toLowerCase()));
    for (const sd of seeds) {
        if (have.has(sd.name.toLowerCase())) continue;
        const r = saveDrill(out, { ...sd, id: "" });
        out = r.list.map(d => (d.id === r.id ? { ...d, seed: true } : d));
    }
    return out;
}

export function filterDrills(list, { topic = "", q = "", intensity = "", maxMinutes = 0 } = {}) {
    const needle = q.trim().toLowerCase();
    return list.filter(d =>
        (!topic || d.topic === topic) &&
        (!intensity || d.intensity === intensity) &&
        (!maxMinutes || d.minutes <= maxMinutes) &&
        (!needle || [d.name, d.topic, d.setup, d.how, ...d.equipment, ...d.points].join(" ").toLowerCase().includes(needle)));
}

export function serializeDrills(list) { return JSON.stringify({ app: "playbook-drills", v: 1, drills: list }); }

export function parseDrills(text) {
    let o;
    try { o = JSON.parse(text); } catch { return null; }
    if (!o || !["playbook-drills", "calera-drills"].includes(o.app) || !Array.isArray(o.drills)) return null;
    const out = [];
    const seen = new Set();
    let next = 1 + Math.max(0, ...o.drills.map(d => (d && typeof d.id === "string" && /^d\d+$/.test(d.id) ? Number(d.id.slice(1)) : 0)));
    for (const d of o.drills.slice(0, 500)) {
        const keep = d && typeof d.id === "string" && /^d\d+$/.test(d.id) && !seen.has(d.id);
        const id = keep ? d.id : "d" + next++;
        const c = normalizeDrill(d, id);
        if (!c) continue;
        c.id = id;
        seen.add(id);
        out.push(c);
    }
    return out;
}

// Import: bring in a file's drills as new entries (same name = skipped).
export function importDrills(list, incoming) {
    let out = list;
    const have = new Set(list.map(d => d.name.toLowerCase()));
    for (const d of incoming) {
        if (have.has(d.name.toLowerCase())) continue;
        out = saveDrill(out, { ...d, id: "" }).list;
        have.add(d.name.toLowerCase());
    }
    return out;
}

// How many drills sit under each skill, in the skill list's order, skills with none left out (the Library tiles).
export function topicCounts(drills) {
    const n = new Map();
    for (const d of drills) n.set(d.topic, (n.get(d.topic) || 0) + 1);
    return [...TOPICS, ...[...n.keys()].filter(k => !TOPICS.includes(k))].filter(k => n.get(k)).map(k => ({ topic: k, count: n.get(k) }));
}
