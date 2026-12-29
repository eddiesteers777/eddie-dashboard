// Playbook roster: pure model (no DOM). First names and numbers only, kept on this device.

export const POSITIONS = Object.freeze(["GK", "DEF", "MID", "FWD", "Any"]);
export const POSITION_LABELS = Object.freeze({ GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward", Any: "Any position" });

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export function normalizePlayer(p, id) {
    if (!p || typeof p !== "object") return null;
    const name = str(p.name, 24);
    if (!name) return null;
    const n = Math.round(Number(p.num));
    return {
        id: id || str(p.id, 20) || "r1",
        name,
        num: Number.isFinite(n) && p.num !== "" && p.num !== null ? Math.min(99, Math.max(0, n)) : null,
        pos: POSITIONS.includes(p.pos) ? p.pos : "Any",
        here: p.here !== false,
        ...(p.here === false && /^\d{4}-\d{2}-\d{2}$/.test(p.awayOn || "") ? { awayOn: p.awayOn } : {}),
        note: str(p.note, 60),
        // Available is no field at all; Limited or Out can carry a back-by day. No reason is kept (2026-12-20).
        ...(p.status === "limited" || p.status === "out" ? { status: p.status, ...(/^\d{4}-\d{2}-\d{2}$/.test(p.back || "") ? { back: p.back } : {}) } : {})
    };
}
export const setStatus = (list, id, status, back = "") => list.map(p => (p.id === id ? normalizePlayer({ ...p, status, back }, id) : p));

// The name each player's fitness results are saved under (2026-12-28): the whole roster name, so
// "Jackson M" and "Jackson T" stay two players. Two players with exactly the same name get their
// shirt number too ("Jackson #7"), or a count when they have none. -> Map(roster id -> name)
export function testNames(list) {
    const low = s => s.toLowerCase(), groups = new Map(), out = new Map(), used = new Set();
    for (const p of list) groups.set(low(p.name), [...(groups.get(low(p.name)) || []), p]);
    for (const p of list) if (groups.get(low(p.name)).length === 1) { out.set(p.id, p.name); used.add(low(p.name)); }
    for (const g of groups.values()) {
        if (g.length < 2) continue;
        g.forEach((p, i) => {
            const own = p.num != null && g.filter(x => x.num === p.num).length === 1;
            let n = own ? `${p.name} #${p.num}` : `${p.name} (${i + 1})`, k = g.length;
            while (used.has(low(n))) n = `${p.name} (${++k})`;
            out.set(p.id, n); used.add(low(n));
        });
    }
    return out;
}

// `used`: ids that saved days, games, tests or contacts still point at (usedIds). A new player never
// takes one of those, or he would inherit a deleted player's record (2026-12-28 audit).
export const nextId = (list, used = []) => "r" + (1 + Math.max(0, ...[...list.map(p => p.id), ...used].map(id => Number(String(id).slice(1)) || 0)));
export const usedIds = texts => [...new Set(texts.flatMap(t => [...String(t || "").matchAll(/"(r\d{1,3})"/g)].map(m => m[1])))];

export function savePlayer(list, player, used = []) {
    const known = player.id && list.some(p => p.id === player.id);
    const id = known ? player.id : nextId(list, used);
    const clean = normalizePlayer(player, id);
    if (!clean) return { id: null, list };
    return { id, list: known ? list.map(p => (p.id === id ? clean : p)) : [...list, clean].slice(0, 60) };
}
export const deletePlayer = (list, id) => list.filter(p => p.id !== id);
export const setHere = (list, id, here) => list.map(p => (p.id === id ? { ...p, here: Boolean(here), awayOn: undefined } : p));
// Here today and not marked Out (2026-12-21 audit: an injured player marked Out was counted as here).
export const isAvailable = p => !!p && p.here !== false && p.status !== "out";
export const available = list => list.filter(isAvailable);
// Shirt numbers used by more than one player: [{ num, names }].
export function duplicateNumbers(list) {
    const by = new Map();
    for (const p of list) if (p.num != null && p.num !== "") { const k = String(p.num); by.set(k, [...(by.get(k) || []), p.name]); }
    return [...by].filter(([, n]) => n.length > 1).map(([num, names]) => ({ num, names }));
}

// "Marcus 10 MID" lines -> players. Number and position are optional, before or after the name
// ("10 Marcus", "#10 Marcus", "10. Marcus", "GK Sam"; 2026-12-28 audit). With a number on both sides,
// the one after the name is the shirt ("1. Marcus 10"). Lines numbered 1. 2. 3. are a list, not shirts.
// Several players can share a line when separated by commas or semicolons ("Marcus, Eli 7, Sam GK").
// A spreadsheet paste works too (tabs count as spaces).
const BULK_POS = ["GK", "DEF", "MID", "FWD"];
const isNum = w => /^#?\d{1,2}$/.test(w), isPos = w => BULK_POS.includes(w.toUpperCase());
const LISTED = /^\s*(\d{1,2})[.)]\s*(?=[^\s\d.)])/;
export function parseBulk(text) {
    const out = [];
    let lines = String(text || "").split("\n").filter(l => l.trim());
    if (lines.length > 1 && lines.every((l, i) => Number((l.match(LISTED) || [])[1]) === i + 1)) lines = lines.map(l => l.replace(LISTED, ""));
    for (const raw of lines) {
        // A piece that is only a number or position ("4", "def") belongs to the name before it. On a line
        // that starts with one ("10, Marcus, 7, Eli"), a number belongs to the name after it.
        const chunks = [];
        let wait = "", first = null;
        for (const c of raw.split(/[;,]/)) {
            const t = c.trim();
            if (!t) continue;
            const words = t.split(/\s+/), detail = words.every(w => isNum(w) || isPos(w));
            if (first === null) first = detail;
            if (!detail) { chunks.push(wait ? wait + " " + t : t); wait = ""; }
            else if (!chunks.length || (first && words.some(isNum))) wait = wait ? wait + " " + t : t;
            else chunks[chunks.length - 1] += " " + t;
        }
        if (wait && chunks.length) chunks[chunks.length - 1] += " " + wait;
        for (const chunk of chunks) {
            // "10. Marcus", "10) Marcus", "10-Marcus", "#10: Marcus" -> "10 Marcus"
            const tokens = chunk.replace(/^#?(\d{1,2})\s*[.):\u2013-]\s*(?=[^\s\d])/, "$1 ").split(/\s+/).filter(t => t && !/^[-\u2013]$/.test(t));
            let num = null, pos = "Any";
            const name = [];
            for (const t of tokens) {
                if (isNum(t)) num = Number(t.replace("#", ""));
                else if (isPos(t)) pos = t.toUpperCase();
                else name.push(t);
            }
            if (name.length) out.push({ name: name.join(" "), num, pos });
        }
    }
    return out;
}
// Names about to be added that are already there, on the roster or earlier in the same paste
// (2026-12-28 audit: pasting a team twice doubled it without a word). Capitals and spaces don't count.
const nameKey = n => String(n || "").trim().replace(/\s+/g, " ").slice(0, 24).trim().toLowerCase();
export function splitRepeats(list, players) {
    const seen = new Set(list.map(p => nameKey(p.name))), fresh = [], again = [];
    for (const p of players) { const k = nameKey(p.name); (seen.has(k) ? again : fresh).push(p); seen.add(k); }
    return { fresh, again };
}
// `text`: what was typed or pasted, or players already read from it.
export function addBulk(list, text, used = []) {
    let out = list, added = 0;
    for (const p of Array.isArray(text) ? text : parseBulk(text)) {
        const r = savePlayer(out, { ...p, id: "" }, used);
        if (r.id) { out = r.list; added++; }
    }
    return { list: out, added };
}

// "Here today" lasts one day (2026-12-28 audit): a player unchecked today is saved with the day, and reads as
// here again from the next one. Someone out for longer is marked Out, which stays until it is changed.
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const serializeRoster = (list, today = localDay()) => JSON.stringify({ app: "playbook-roster", v: 1, players: list.map(p => { const { awayOn, ...r } = p; return p.here === false ? { ...r, awayOn: awayOn || today } : r; }) });
export function parseRoster(text, today = localDay()) {
    try {
        const o = JSON.parse(text);
        if (!o || !["playbook-roster", "calera-roster"].includes(o.app) || !Array.isArray(o.players)) return null;
        const out = [];
        const seen = new Set();
        for (const p of o.players.slice(0, 60)) {
            // keep ids so boards that point at a player still match after a restore
            const keep = p && typeof p.id === "string" && /^r\d{1,4}$/.test(p.id) && !seen.has(p.id);
            const c = normalizePlayer(p, keep ? p.id : nextId([...out, ...[...seen].map(id => ({ id }))]));
            if (c && !c.here && c.awayOn !== today) { c.here = true; delete c.awayOn; }
            if (c) { out.push(c); seen.add(c.id); }
        }
        return out;
    } catch { return null; }
}

// ---- lineup: which roster player goes in which of the 11 home slots ----
// Roles by slot for a formation string like "4-3-3": GK, first line DEF, last line FWD, lines between MID.
export function slotRoles(formation) {
    const lines = String(formation).split("-").map(Number);
    const roles = ["GK"];
    lines.forEach((n, i) => { for (let j = 0; j < n; j++) roles.push(i === 0 ? "DEF" : i === lines.length - 1 ? "FWD" : "MID"); });
    return roles;
}

// Fill the slots from the players who are here: exact position first, then "Any", then anyone left.
export function autoLineup(list, formation) {
    const roles = slotRoles(formation);
    const pool = available(list).map(p => ({ ...p }));
    const take = pred => { const i = pool.findIndex(pred); return i < 0 ? null : pool.splice(i, 1)[0]; };
    const out = roles.map(() => null);
    roles.forEach((r, i) => { out[i] = take(p => p.pos === r); });
    roles.forEach((r, i) => { if (!out[i]) out[i] = take(p => p.pos === "Any" && (r !== "GK")); });
    roles.forEach((r, i) => { if (!out[i]) out[i] = take(p => p.pos !== "GK" || r === "GK"); });
    return out; // [player|null] x11, slot order = board home order
}
