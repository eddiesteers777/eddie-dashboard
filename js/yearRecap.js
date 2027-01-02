/* ==========================================
   Southbound — recap cards for "Year in sports" (pure)

   Two cards about the runs:
   - Race your past self: two months of the same easy effort (outdoor runs of
     3+ miles at 138-152 bpm), pace then against pace later.
   - When you run: the hour each run started, last year against this year.

   Start times are UTC seconds, so "what time was it there" needs a time zone.
   The app keeps a start point (about 100 m) for outdoor runs, on the device
   only, so tzOf() guesses the zone from it in memory. Nothing is stored, and
   no coordinate leaves this module. Runs with no start point use the phone's
   own zone. Used by js/yearDeck.js; unit-tested in tests/yearRecap.test.mjs.
========================================== */

export const MI = 1.609344;
export const EASY_HR = [138, 152];
export const MIN_KM = 4.8;          // 3 miles
export const MIN_RUNS = 8;          // per month, or the card is not shown
export const MORNING_MIN = 7 * 60;  // before 7 AM
export const EVENING_MIN = 17 * 60; // 5 PM or later

const num = v => typeof v === "number" && Number.isFinite(v);

/** A run-type workout (any sport name with "run" in it). */
export const isRunSport = s => /run/i.test(String(s || ""));
/** A run on the road or trail: not a treadmill. */
export const isOutdoorRun = a => !!a && isRunSport(a.sport) && !/indoor|treadmill|virtual/i.test(String(a.sport));

/**
 * Rough IANA zone for a start point in North America; null = "use the phone's zone".
 * Coarse on purpose (state lines are approximated), good enough to tell 6 AM from 7 AM.
 */
export function tzOf(lat, lon) {
    if (!num(lat) || !num(lon)) return null;
    if (lat < 24 || lat > 72 || lon < -170 || lon > -52) return null;      // outside the continent: phone's own zone
    if (lat > 48 && lon < -109 && lon > -120) return "America/Edmonton";   // Alberta
    if (lon < -114.5 && lat < 49.5) return "America/Los_Angeles";
    if (lat > 31.3 && lat < 37 && lon > -114.8 && lon < -109) return "America/Phoenix";
    if (lon < -102.5) return "America/Denver";
    const east = lon > -85
        || (lat > 37.8 && lat < 41.8 && lon > -87.5)                                         // Indiana and Ohio side of the line
        || (lat > 32.9 && lat < 35.7 && lon > -85.605 + (35 - Math.min(lat, 35)) * 0.2);     // Georgia side
    return east ? "America/New_York" : "America/Chicago";
}

const FORMATTERS = {};
/** Minutes after local midnight (0-1439) at the moment `tsSec`, in the zone for (lat, lon), or the phone's zone. */
export function startMinute(tsSec, lat, lon) {
    const z = tzOf(lat, lon) || "";
    const f = FORMATTERS[z] || (FORMATTERS[z] = new Intl.DateTimeFormat("en-US", { ...(z ? { timeZone: z } : {}), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
    const [h, m] = f.format(new Date(tsSec * 1000)).split(":");
    return (+h % 24) * 60 + +m;
}

export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const monthOf = a => String(a.date || "").slice(0, 7);   // "YYYY-MM"

/** "2026-03" -> "March" (or "March 2026" when `withYear`). */
export const monthName = (ym, withYear) => {
    const [y, m] = ym.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", ...(withYear ? { year: "numeric" } : {}) });
};

/** 392 seconds -> "6:32". */
export const fmtPace = s => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

/**
 * Race your past self. Groups outdoor runs of 3+ miles at an easy heart rate by month, keeps months with at
 * least MIN_RUNS, and picks the pair (earlier p, later q) where q was at least 8 s/mi faster at no more than
 * 1 bpm higher, the biggest gain first. Returns { p, q, g } (p, q: { ym, n, pace (s/mi), hr }) or null.
 */
export function pastSelf(runs) {
    const by = new Map();
    for (const a of runs || []) {
        if (!isOutdoorRun(a) || !(a.km >= MIN_KM) || !(a.sec > 0) || !(a.hr >= EASY_HR[0] && a.hr <= EASY_HR[1])) continue;
        const k = monthOf(a); if (!k) continue;
        (by.get(k) || by.set(k, []).get(k)).push(a);
    }
    const months = [...by].filter(([, l]) => l.length >= MIN_RUNS).sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([ym, l]) => ({
        ym, n: l.length, pace: l.reduce((t, a) => t + a.sec, 0) / (l.reduce((t, a) => t + a.km, 0) / MI), hr: l.reduce((t, a) => t + a.hr, 0) / l.length }));
    let best = null;
    months.forEach((p, i) => months.slice(i + 1).forEach(q => { const g = p.pace - q.pace; if (q.hr <= p.hr + 1 && g >= 8 && (!best || g > best.g)) best = { p, q, g }; }));
    return best;
}

/** How far ahead the later month finishes a one-mile race, in yards, plus the honest words for it. */
export function raceFinish(r) {
    const gapM = MI * 1000 * (1 - r.q.pace / r.p.pace), yards = Math.round(gapM * 1.09361);
    const fewer = Math.round(r.p.hr) - Math.round(r.q.hr);
    return { yards, field: gapM >= 105, fewer: Math.max(0, fewer) };
}

/** One run -> { m: start minute, ym } for the dial; needs a start time and a distance. */
export const dialRun = a => ({ m: startMinute(a.ts, a.lat, a.lon), ym: monthOf(a) });

/** 48 half-hour counts from [{ m }]. */
export const halfHours = list => { const b = Array(48).fill(0); list.forEach(a => b[Math.floor(a.m / 30)]++); return b; };

/**
 * The dial's headline and numbers. `prev` may be empty (no earlier year). Each list: [{ m, ym }].
 * "You became a morning runner" needs the before-7-AM share to have grown by 15 points or more.
 */
export function clockStats(prev, cur, prevLabel, curLabel) {
    const am = l => pct(l.filter(a => a.m < MORNING_MIN).length, l.length), pm = l => pct(l.filter(a => a.m >= EVENING_MIN).length, l.length);
    const hasPrev = prev.length > 0, a = am(cur), e = pm(cur);
    const swing = hasPrev && a - am(prev) >= 15;
    const lead = swing ? "You became a morning runner" : a > e ? "You run before the world wakes up" : "You own the evening";
    const mo = new Map(); cur.forEach(r => { const o = mo.get(r.ym) || [0, 0]; o[1]++; if (r.m < MORNING_MIN) o[0]++; mo.set(r.ym, o); });
    const top = [...mo].filter(([, o]) => o[1] >= MIN_RUNS).sort((p, q) => q[1][0] / q[1][1] - p[1][0] / p[1][1])[0];
    const text = swing
        ? `In ${prevLabel}, ${am(prev)}% of your runs started before 7 AM. In ${curLabel} it was ${a}%.${top ? ` In ${monthName(top[0])}, ${top[1][0]} of ${top[1][1]} did.` : ""}`
        : `${Math.max(a, e)}% of your ${curLabel} runs started ${a > e ? "before 7 AM" : "after 5 PM"}.`;
    return { lead, text, am: a, pm: e, swing, bins: { prev: halfHours(prev), cur: halfHours(cur) } };
}
