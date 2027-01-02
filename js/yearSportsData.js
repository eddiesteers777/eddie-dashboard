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
   Unit-tested in tests/yearCoords.test.mjs.
========================================== */

import { findRecords, normalizeActivity } from "./corosParse.js";
import { HISTORY_KEY, addDays, isoDate } from "./corosHistory.js";
import { ALL_SPORT_CODES, buildArgs, parseRecordsWithLocation, sportTool } from "./corosRuns.js";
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

/** The calendar years that have at least one workout on this device, oldest first (numbers). */
export function yearsWithData({ list, history }) {
    const years = new Set();
    const add = d => { const y = Number(String(d || "").slice(0, 4)); if (Number.isInteger(y) && y > 1999 && y < 2200) years.add(y); };
    for (const r of Object.values(history?.runs || {})) add(r.date);
    for (const r of Object.values(list?.items || {})) add(r.date);
    return [...years].sort((a, b) => a - b);
}

/** list + run history + coords -> page activities for one year (or "all"), oldest first. */
export function joinActivities({ list, history, coords }, year) {
    const byId = new Map();
    for (const r of Object.values(history?.runs || {})) {
        if (!inYear(r.date, year)) continue;
        const row = yearRow(r);
        if (row) byId.set(row.id, row);
    }
    for (const r of Object.values(list?.items || {})) if (inYear(r.date, year)) byId.set(r.id, { ...byId.get(r.id), ...r });
    return [...byId.values()]
        .map(r => ({ id: r.id, sport: r.sport ?? null, date: r.date, ts: r.ts ?? null, name: r.name ?? null,
            lat: coords?.items?.[r.id]?.lat ?? null, lon: coords?.items?.[r.id]?.lon ?? null,
            km: r.km ?? null, sec: r.sec ?? null, hr: r.hr ?? null }))
        .sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0) || a.date.localeCompare(b.date));
}

// ---------- the page's interface ----------

const shape = (list, history, coords, year) => year === "all"
    ? {
        activities: joinActivities({ list, history, coords }, "all"),
        fetchedAt: list?.fetchedAt ?? null,
        partial: yearsWithData({ list, history }).some(y => !list?.years?.[y]?.complete)
    }
    : {
        activities: joinActivities({ list, history, coords }, year),
        fetchedAt: list?.years?.[year]?.fetchedAt ?? list?.fetchedAt ?? null,
        partial: !list?.years?.[year]?.complete
    };

/** Which years have workouts on this device. Never touches the network. */
export function loadYearsWithData() {
    return yearsWithData({ list: readJSON(YEAR_LIST_KEY, emptyYearList()), history: readJSON(HISTORY_KEY, null) });
}

/** Reads what is already on this device (a year, or "all"). Never touches the network. */
export async function loadYearActivities(year = new Date().getFullYear()) {
    return shape(readJSON(YEAR_LIST_KEY, emptyYearList()), readJSON(HISTORY_KEY, null), loadCoords(), year);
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
    return shape(list, readJSON(HISTORY_KEY, null), coords, year);
}
