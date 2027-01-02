/* ==========================================
   Southbound — the list of runs beside the Year in sports globe (pure)

   Search, order and month headings for the panel's "All runs" tab. No page,
   no storage, no network: js/yearSports.js draws what comes back, so the same
   file works for any page that has a list of { name, sport, date, km, ts }.
========================================== */
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** How many rows are drawn at a time: a career is thousands. */
export const PAGE = 80;
export const monthName = date => `${LONG_MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

const fold = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * acts -> the ones that match every word of `q` (name, place, sport, month or date), in the order asked for.
 * where(a) = the words for where it started. sort: new | old | long.
 */
export function findRuns(acts, { q = "", sort = "new", where = () => "" } = {}) {
    const words = fold(q).split(/[\s,]+/).filter(Boolean);
    const hit = !words.length ? [...acts] : acts.filter(a => { const hay = fold(`${a.name} ${a.sport} ${where(a)} ${monthName(a.date)} ${Number(a.date.slice(8))} ${a.date}`), whole = hay.split(/[^a-z0-9]+/);
        return words.every(w => /^\d{1,2}$/.test(w) ? whole.includes(w) : hay.includes(w)); });   // "jul 4" is the 4th, not every year with a 4 in it
    const at = a => a.ts || Date.parse(a.date + "T12:00:00Z") / 1000;
    return hit.sort(sort === "long" ? (a, b) => (b.km || 0) - (a.km || 0) || at(b) - at(a) : sort === "old" ? (a, b) => at(a) - at(b) : (a, b) => at(b) - at(a));
}

/** Month -> { n, km } over a whole list, for the headings. */
export function monthTotals(acts) {
    const by = new Map();
    for (const a of acts) { const k = a.date.slice(0, 7), t = by.get(k) || { n: 0, km: 0 }; t.n++; t.km += a.km || 0; by.set(k, t); }
    return by;
}

/** Start points -> lights: everything within `km` of a busier start is one light, with its activities. */
export function gatherLights(spots, far, km = 25) {
    const out = [];
    for (const s of [...spots].sort((a, b) => b.acts.length - a.acts.length)) {
        const near = out.find(l => Math.abs(l.lat - s.lat) < 1 && far(l.lat, l.lon, s.lat, s.lon) < km);
        if (near) near.acts.push(...s.acts); else out.push({ lat: s.lat, lon: s.lon, spot: s, acts: [...s.acts] });
    }
    return out;
}
