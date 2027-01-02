/* ==========================================
   Southbound — start coordinates for "Year in sports" (pure + device storage)

   COROS's workout list says where each outdoor workout started:
     "Start Coordinates: 40.000100, -100.000200"
   The Year in sports map needs them. They are kept here, and only here.

   PRIVACY (Eddie's rule for this feature):
   - One localStorage key, COORDS_KEY, on this device only. It is NOT in
     cloudSync's EXACT_KEYS / KEY_PREFIXES (never synced), NOT in
     compactRun / "coros-run-history", NOT in anything shared with a coach,
     and js/auth.js clears it at sign-out.
   - Rounded to 3 decimals (about 100 m) before saving; no route, only a start.
   - stripLocation() takes location fields off a record before it goes
     anywhere else (the synced COROS snapshot, for one).
   A Strava download (js/stravaArchive.js) adds the start of each activity in
   it under the same key and the same rules; `none` lists the ones it looked at
   that have no start, so the page knows which still need their places here.
   Unit-tested in tests/yearCoords.test.mjs.
========================================== */

import { findRecords, normalizeActivity } from "./corosParse.js";

export const COORDS_KEY = "coros-run-coords";
// A whole career: Strava downloads can go back well over ten years (was 3,000 places and about ten years).
// Device-only, rounded to ~100 m, removable with "Remove saved places". 10,000 places are about 0.6 MB.
export const MAX_COORDS = 10000;
export const KEEP_DAYS = 14600;

const dayDiff = (a, b) => Math.round((new Date(`${a}T12:00:00`) - new Date(`${b}T12:00:00`)) / 86400000);
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** About 100 m. */
export const round3 = n => Math.round(Number(n) * 1000) / 1000;

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
const PAIR = new RegExp(`${NUM}\\s*[,;\\s]\\s*${NUM}`);

/** "40.0001, -100.0002" (or {lat, lon}) -> { lat, lon } rounded, or null when it isn't a place. */
export function readCoordinates(value) {
    let lat, lon;
    if (value && typeof value === "object") { lat = Number(value.lat ?? value.latitude); lon = Number(value.lon ?? value.lng ?? value.longitude); }
    else { const m = String(value ?? "").match(PAIR); if (!m) return null; lat = Number(m[1]); lon = Number(m[2]); }
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    lat = round3(lat); lon = round3(lon);
    if (lat === 0 && lon === 0) return null;   // "no fix"
    return { lat, lon };
}

/** One activity (from findRecords / normalizeActivity) -> { id, lat, lon, date } or null. */
export function coordsFromRecord(record) {
    const n = normalizeActivity(record);
    if (!n?.labelId || !n.date) return null;
    const c = readCoordinates(n.start_coordinates ?? n.startCoordinates ?? n.coordinates
        ?? (n.startLatitude != null ? { lat: n.startLatitude, lon: n.startLongitude } : null)
        ?? (n.start_latitude != null ? { lat: n.start_latitude, lon: n.start_longitude } : null));
    return c ? { id: n.labelId, lat: c.lat, lon: c.lon, date: n.date } : null;
}

/** COROS's text reply -> [{ id, lat, lon, date }] (workouts with no Start Coordinates line are skipped). */
export function parseCoordsText(text) {
    return findRecords(String(text ?? "")).map(coordsFromRecord).filter(Boolean);
}

/** Activities -> coordinate entries. */
export const coordsFromRecords = records => (records || []).map(coordsFromRecord).filter(Boolean);

const LOCATION_KEY = /coord|latitude|longitude|^lat$|^lon$|^lng$|^start_?(lat|lon|lng)/i;
/** A copy of the record without any location field (for data that syncs or is shared). */
export function stripLocation(record) {
    if (!record || typeof record !== "object") return record;
    const out = {};
    for (const [k, v] of Object.entries(record)) if (!LOCATION_KEY.test(k)) out[k] = v;
    return out;
}

export const emptyCoords = () => ({ version: 1, items: {} });

/** store + entries -> new store. Drops entries over KEEP_DAYS (about forty years) old, keeps the newest MAX_COORDS. */
export function mergeCoords(store, entries, today = isoToday(), { max = MAX_COORDS } = {}) {
    const items = { ...(store?.items || {}) };
    for (const e of entries || []) {
        const c = readCoordinates({ lat: e?.lat, lon: e?.lon });
        if (!e?.id || !c || !e.date) continue;
        items[String(e.id)] = { lat: c.lat, lon: c.lon, date: e.date };
    }
    let list = Object.entries(items).filter(([, v]) => v?.date && dayDiff(today, v.date) <= KEEP_DAYS);
    if (list.length > max) list = list.sort((a, b) => b[1].date.localeCompare(a[1].date)).slice(0, max);
    return { version: 1, items: Object.fromEntries(list), ...(store?.none ? { none: store.none } : {}) };
}

// ---------- device storage (never throws) ----------
export function loadCoords() {
    try {
        const v = JSON.parse(localStorage.getItem(COORDS_KEY) || "null");
        return v && typeof v.items === "object" ? v : emptyCoords();
    } catch { return emptyCoords(); }
}

// This is the one deliberate exception to "Southbound never keeps GPS": the start point of each workout,
// rounded to about 100 m, for the Year in sports map, on this device only (not synced, cleared at sign-out).
export function saveCoords(store) {
    try { localStorage.setItem(COORDS_KEY, JSON.stringify(store)); return true; } catch { return false; }
}

/** Adds entries to the device store. -> number of places now kept. */
export function rememberCoords(entries) {
    if (!entries?.length) return Object.keys(loadCoords().items).length;
    const next = mergeCoords(loadCoords(), entries);
    saveCoords(next);
    return Object.keys(next.items).length;
}

// Strava activity keys (js/stravaArchive.js activityKey); COROS ids are plain numbers.
const isStravaKey = k => /^[fat]\d/.test(k);

/**
 * The start points of a Strava download, saved on this device, and which of its activities have none (`noPlace`),
 * so the page asks for the download again only when that would help.
 * -> true when they fit, false when this device's storage is full.
 */
export function rememberStravaPlaces(places, noPlace = []) {
    const next = mergeCoords(loadCoords(), places), none = new Set([...(next.none || []), ...noPlace].filter(k => !next.items[k]));
    return saveCoords({ ...next, none: [...none] });
}

/** Strava history removed (here or on another device): its start points go too. */
export function forgetStravaPlaces(acts = {}) {
    const c = loadCoords(), gone = k => isStravaKey(k) && !(k in acts);
    if (!Object.keys(c.items).some(gone) && !(c.none || []).some(gone)) return;
    saveCoords({ ...c, items: Object.fromEntries(Object.entries(c.items).filter(([k]) => !gone(k))), none: (c.none || []).filter(k => !gone(k)) });
}

export function clearYearCoords() {
    try { localStorage.removeItem(COORDS_KEY); } catch {}
}
