/* ==========================================
   Southbound — data for the "Year in sports" page

   Two device-only keys feed the page (neither is in cloudSync, both are
   cleared at sign-out in js/auth.js, neither is ever shared with a coach):
     coros-run-coords  workout start points, rounded to ~100 m (js/yearCoords.js)
     coros-year-list   every workout's basics for the year, any sport
                       (id, sport, date, start time, name, km, seconds, avg HR)
   The synced history ("coros-run-history") only holds runs, so it can't
   carry hikes, walks, ball sports or gym days; that is why the year list
   is a second, small key. loadYearActivities() also reads the run history,
   so runs show up even before the first refresh.

   Years before COROS come from the person's Strava download ("strava-history",
   js/stravaStore.js, already saved on their account). An activity COROS also
   has is left out, so nothing counts twice; its start point still fills in for
   a COROS workout that has none. Strava start points are in the same
   device-only places list, so each device reads the download once.
   Unit-tested in tests/yearCoords.test.mjs.
========================================== */

import { findRecords, normalizeActivity } from "./corosParse.js";
import { HISTORY_KEY, addDays, isoDate } from "./corosHistory.js";
import { ALL_SPORT_CODES, buildArgs, parseRecordsWithLocation, sportTool } from "./corosRuns.js";
import { STRAVA_KEY, emptyStrava, sameRun } from "./stravaHistory.js";
import { COORDS_KEY, coordsFromRecords, emptyCoords, loadCoords, mergeCoords, saveCoords, stripLocation } from "./yearCoords.js";

export const YEAR_LIST_KEY = "coros-year-list";
const CAP = 20;           // COROS returns at most this many records per call
// Previous years must survive so the year picker and "All time" have something to show. The list is small
// (one short row per workout, capped by MAX_ITEMS) and stays on this device. Was 400 days before 2027-01-02.
export const KEEP_DAYS = 3700;
const MAX_ITEMS = 3000;

const dayDiff = (a, b) => Math.round((new Date(`${a}T12:00:00`) - new Date(`${b}T12:00:00`)) / 86400000);
const dayOf = iso => new Date(`${iso}T12:00:00`);
const pause = ms => new Promise(r => setTimeout(r, ms));
const readJSON = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; } catch { return fallback; } };

// ---------- pure helpers ----------

/** A normalized COROS activity -> the small row the year list keeps (no location). */
export function yearRow(a) {
    const n = normalizeActivity(stripLocation(a));
    if (!n?.date) return null;
    const ts = n.startTime ? Math.round(Date.parse(n.startTime) / 1000) : null;
    const km = Number(n.distance) > 0 ? Math.round(n.distance / 10) / 100 : null;
    const sec = Number(n.duration) > 0 ? Math.round(n.duration) : null;
    const hr = Number(n.avgHr) > 0 ? Math.round(n.avgHr) : null;
    const id = n.labelId || `${n.date}|${ts || ""}|${Math.round(Number(n.distance) || 0)}`;
    return { id: String(id), sport: n.sport || null, date: n.date, ts: Number.isFinite(ts) ? ts : null, name: n.name || null, km, sec, hr };
}

export const emptyYearList = () => ({ version: 1, items: {}, years: {}, fetchedAt: null });

/** list + activities -> new list (entries beyond KEEP_DAYS, about ten years, drop; newest MAX_ITEMS kept). */
export function mergeYearList(list, activities, today = isoDate(new Date())) {
    const items = { ...(list?.items || {}) };
    for (const a of activities || []) { const r = yearRow(a); if (r) items[r.id] = { ...items[r.id], ...r }; }
    let entries = Object.entries(items).filter(([, r]) => dayDiff(today, r.date) <= KEEP_DAYS);
    if (entries.length > MAX_ITEMS) entries = entries.sort((a, b) => b[1].date.localeCompare(a[1].date)).slice(0, MAX_ITEMS);
    return { ...(list || emptyYearList()), version: 1, items: Object.fromEntries(entries) };
}

/** Weekly windows Jan 1 .. min(Dec 31, today), newest first. */
export function yearWindows(year, today = isoDate(new Date())) {
    const from = `${year}-01-01`;
    const to = `${year}-12-31` < today ? `${year}-12-31` : today;
    const out = [];
    for (let end = to; end >= from; end = addDays(end, -7)) out.push({ start: addDays(end, -6) < from ? from : addDays(end, -6), end });
    return from > to ? [] : out;
}

/** A window that came back full may have more behind it: two halves (null for a single day). */
export function splitWindow(win) {
    const span = dayDiff(win.end, win.start);
    if (span < 1) return null;
    const mid = addDays(win.start, Math.floor(span / 2));
    return [{ start: win.start, end: mid }, { start: addDays(mid, 1), end: win.end }];
}

/** Does this date belong to `year`? "all" (All time) takes every date. */
export const inYear = (date, year) => year === "all" || String(date || "").startsWith(`${year}-`);

// Southbound's types for Strava activities (js/stravaArchive.js csvType) -> the sport names COROS uses.
const STRAVA_SPORTS = { ride: "Cycling", swim: "Swim", walk: "Walk", hike: "Hike", strength: "Strength", row: "Rowing", workout: "Workout", cardio: "Workout" };
const INDOORS = /treadmill|indoor|virtual|zwift/i;

/** A saved Strava activity -> the small row the page reads. `placed` = this device knows where it started. */
export function stravaRow(a, placed = false) {
    const sport = a.y === "run" ? (placed ? "Outdoor Run" : INDOORS.test(a.n || "") ? "Indoor Run" : "Run") : STRAVA_SPORTS[a.y] || "Other";
    return { id: a.k, source: "strava", sport, date: a.d, ts: a.t ?? null, name: a.n || null,
        km: a.m > 0 ? Math.round(a.m / 10) / 100 : null, sec: a.s ?? a.e ?? null, hr: a.h ?? null };
}

const SAME_START = 10;   // seconds: one recording, whatever later edits did to its distance
const family = s => (/run/i.test(s || "") ? "run" : /walk|hike/i.test(s || "") ? "walk" : /rid|cycl|bik/i.test(s || "") ? "ride" : "any");
/** Is this Strava activity the workout in this COROS row? Close starts also need the same kind of sport and a similar time. */
function isTwin(r, a) {
    if (r.ts && a.t && Math.abs(r.ts - a.t) <= SAME_START) return true;
    const fr = family(r.sport), fa = family(a.y);
    if (fr !== fa && fr !== "any" && fa !== "any") return false;
    if (r.sec && (a.s || a.e) && ![a.s, a.e].some(v => v && Math.abs(v - r.sec) <= Math.max(60, .25 * Math.max(v, r.sec)))) return false;
    return sameRun({ distance: (r.km || 0) * 1000, startTime: r.ts ? new Date(r.ts * 1000).toISOString() : null, duration: r.sec, date: r.date }, a);
}

/**
 * COROS rows + Strava activities -> { extra: activities COROS doesn't have, twin: Map(COROS row id -> Strava key) }.
 * Any sport. Each COROS workout stands for one Strava activity: the one that started with it first, then the closest
 * match, so two short runs close together both stay counted. A second copy of the same start is left out.
 */
export function splitStrava(rows, acts) {
    const byDate = new Map(), twin = new Map(), extra = [], loose = [];
    for (const r of rows) { if (!byDate.has(r.date)) byDate.set(r.date, []); byDate.get(r.date).push(r); }
    const gap = (r, a) => (r.ts && a.t ? Math.abs(r.ts - a.t) : Infinity);
    const hits = a => [-1, 0, 1].flatMap(n => byDate.get(addDays(a.d, n)) || [])
        .filter(r => isTwin(r, a))
        .sort((x, y) => gap(x, a) - gap(y, a));
    for (const a of acts) {
        const h = hits(a);
        if (!h.length) extra.push(a);
        else if (gap(h[0], a) > 120) loose.push([a, h]);
        else if (!twin.has(h[0].id)) twin.set(h[0].id, a.k);
    }
    for (const [a, h] of loose) {
        const free = h.find(r => !twin.has(r.id));
        if (free) twin.set(free.id, a.k); else extra.push(a);
    }
    return { extra, twin };
}

/** Strava activities on the page whose start this device hasn't looked for yet (imported before places were read, or on another device). */
export function needPlaces(activities, coords) {
    const none = new Set(coords?.none || []);
    return activities.filter(a => a.source === "strava" && a.lat == null && a.km && !none.has(a.id)).length;
}

/** The calendar years that have at least one workout on this device, oldest first (numbers). */
export function yearsWithData({ list, history, strava }) {
    const years = new Set();
    const add = d => { const y = Number(String(d || "").slice(0, 4)); if (Number.isInteger(y) && y > 1999 && y < 2200) years.add(y); };
    for (const r of Object.values(history?.runs || {})) add(r.date);
    for (const r of Object.values(list?.items || {})) add(r.date);
    for (const a of Object.values(strava?.acts || {})) add(a.d);
    return [...years].sort((a, b) => a - b);
}

/** list + run history + Strava + coords -> page activities for one year (or "all"), oldest first. */
export function joinActivities({ list, history, coords, strava }, year) {
    const byId = new Map(), all = year === "all";
    // A day either side of the year too, so a New Year's Eve workout the two sources date differently is still one.
    const from = all ? "" : `${year - 1}-12-31`, to = all ? "9999" : `${Number(year) + 1}-01-01`;
    const near = date => String(date || "") >= from && String(date || "") <= to;
    for (const r of Object.values(history?.runs || {})) {
        if (!near(r.date)) continue;
        const row = yearRow(r);
        if (row) byId.set(row.id, row);
    }
    for (const r of Object.values(list?.items || {})) if (near(r.date)) byId.set(r.id, { ...byId.get(r.id), ...r });
    const at = coords?.items || {};
    const { extra, twin } = splitStrava([...byId.values()], Object.values(strava?.acts || {}).filter(a => a?.d && near(a.d)));
    for (const a of extra) byId.set(a.k, stravaRow(a, Boolean(at[a.k])));
    const place = id => at[id] || at[twin.get(id)];
    return [...byId.values()].filter(r => inYear(r.date, year))
        .map(r => ({ id: r.id, source: r.source || "coros", sport: r.sport ?? null, date: r.date, ts: r.ts ?? null, name: r.name ?? null,
            lat: place(r.id)?.lat ?? null, lon: place(r.id)?.lon ?? null,
            km: r.km ?? null, sec: r.sec ?? null, hr: r.hr ?? null }))
        .sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0) || a.date.localeCompare(b.date));
}

// ---------- the page's interface ----------

/**
 * partial: COROS cut off a very busy day in this year. unfetched: years COROS has workouts in here but was never
 * asked for whole. needsPlaces: Strava activities here whose start this device hasn't looked for yet.
 */
const shape = (stores, year, activities = joinActivities(stores, year)) => {
    const { list } = stores, years = [...new Set(activities.filter(a => a.source === "coros").map(a => Number(a.date.slice(0, 4))))];
    return {
        activities,
        fetchedAt: (year === "all" ? null : list?.years?.[year]?.fetchedAt) ?? list?.fetchedAt ?? null,
        partial: years.some(y => list?.years?.[y]?.complete === false),
        unfetched: years.filter(y => !list?.years?.[y]),
        needsPlaces: needPlaces(activities, stores.coords)
    };
};
const stores = () => ({ list: readJSON(YEAR_LIST_KEY, emptyYearList()), history: readJSON(HISTORY_KEY, null), coords: loadCoords(), strava: readJSON(STRAVA_KEY, emptyStrava()) });

/** Which years have workouts on this device. Never touches the network. */
export function loadYearsWithData() {
    return yearsWithData(stores());
}

/** Reads what is already on this device (a year, or "all"). Never touches the network. */
export async function loadYearActivities(year = new Date().getFullYear()) {
    return shape(stores(), year);
}

/** Everything already on this device, matched once: { all, [year]: … } for each of `years`. Never touches the network. */
export async function loadYears(years) {
    const st = stores(), all = shape(st, "all"), out = { all }, by = new Map(years.map(y => [y, []]));
    for (const a of all.activities) by.get(Number(a.date.slice(0, 4)))?.push(a);
    for (const y of years) out[y] = shape(st, y, by.get(y));
    return out;
}

/** Is a COROS connection present on this device? */
export function hasCoros() {
    try { return Boolean(JSON.parse(localStorage.getItem("__eddieos_coros_oauth_v2") || "null")?.access_token); } catch { return false; }
}

/**
 * Asks COROS for every workout of `year` and saves them on this device.
 *
 * WHAT GOES TO COROS: only date windows (startDate / endDate, a week at a time, split
 * smaller when a week comes back full) and the sport-type codes, through the app's
 * existing COROS connection. Nothing about location is ever sent. COROS's reply
 * carries each outdoor workout's start point; it is rounded to ~100 m and kept only
 * in the device-only key "coros-run-coords" (never synced, never shared).
 *
 * @param {{year?: number, onProgress?: (p: {done:number,total:number}) => void}} opts
 */
export async function refreshYearActivities({ year = new Date().getFullYear(), onProgress } = {}) {
    const { mcpRequest, callTool, isCorosConnected } = await import("./corosClient.js");
    if (!isCorosConnected()) throw new Error("COROS is not connected");
    const tool = await sportTool(mcpRequest);
    const today = isoDate(new Date());
    const queue = yearWindows(year, today);
    let done = 0, total = queue.length, overflow = false;
    let list = readJSON(YEAR_LIST_KEY, emptyYearList());
    let coords = loadCoords();
    onProgress?.({ done, total });
    while (queue.length) {
        const win = queue.shift();
        if (done) await pause(300);
        let records, lastError;
        for (let attempt = 0; attempt < 3 && !records; attempt++) {
            try { records = await callTool(tool.name, buildArgs(tool, dayOf(win.start), dayOf(win.end), ALL_SPORT_CODES)); }
            catch (e) { lastError = e; if (/401|Reconnect COROS|not connected/i.test(e?.message || "")) break; await pause(500 * (attempt + 1)); }
        }
        if (!records) throw lastError;
        const found = parseRecordsWithLocation(records);
        const halves = found.length >= CAP ? splitWindow(win) : null;
        if (halves) { queue.unshift(...halves); total += 1; }   // full: ask again in smaller pieces
        else {
            if (found.length >= CAP) overflow = true;            // one day with 20+ workouts: keep what came, say partial
            list = mergeYearList(list, found, today);
            coords = mergeCoords(coords, coordsFromRecords(found), today);
            try { localStorage.setItem(YEAR_LIST_KEY, JSON.stringify(list)); } catch {}
            saveCoords(coords);
        }
        done++;
        onProgress?.({ done, total });
    }
    list = { ...list, fetchedAt: Date.now(), years: { ...list.years, [year]: { fetchedAt: Date.now(), complete: !overflow } } };
    try { localStorage.setItem(YEAR_LIST_KEY, JSON.stringify(list)); } catch {}
    return shape({ ...stores(), list, coords }, year);
}
