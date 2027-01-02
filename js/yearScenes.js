/* ==========================================
   Southbound — "Where you ran" and the special runs of Year in sports (pure)

   Works only on what the page already has in memory: start points (about
   100 m, device only), names, miles and times. Nothing here stores, syncs or
   sends anything. The state outlines are bundled public map data.
   Used by js/yearSports.js; unit-tested in tests/yearScenes.test.mjs.
========================================== */
import { haversineKm } from "./yearLine.js";

/** "Springfield Run" -> "Springfield"; a workout title, a treadmill run or a bare "Run" -> null. */
export function placeName(name) {
    const m = /^(.+?)(?: Track)? Run$/.exec(String(name || "").trim());
    return !m || /^(long|indoor|treadmill|track|morning|afternoon|evening|lunch|night|easy|tempo|recovery|fartlek|trail|hills?|progression|base|group|race|speed|intervals?|strides?|shakeout|warm.?up|cool.?down|threshold|steady|aerobic|social|workout|outdoor)$/i.test(m[1]) || /\d/.test(m[1]) ? null : m[1];
}

/**
 * The place an activity's own name gives. COROS names a workout after its town ("Springfield Run"); a Strava
 * name is whatever the person typed ("Turkey Trot Run"), so it never counts as a place.
 */
export const placeOf = a => (a && a.source !== "strava" ? placeName(a.name) : null);

/** A watch left on: a "run" of over an hour that went nowhere. */
export const isGlitchRun = (a, isRun) => isRun(a) && (a.km || 0) < 0.05 && a.sec > 3600;

const inRings = (x, y, rings) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
};
const polysOf = f => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates);

/**
 * The state or province a point is in. The outlines are simplified, so a beach or a waterfront can fall
 * just outside: then the nearest outline within `maxKm` counts. Returns its properties or null.
 */
export function stateAt(features, lon, lat, maxKm = 15) {
    for (const f of features) for (const p of polysOf(f)) if (inRings(lon, lat, p)) return f.properties;
    let best = null, bd = maxKm; const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57;
    for (const f of features) for (const p of polysOf(f)) for (const r of p) for (let i = 1; i < r.length; i++) {
        const ax = (r[i - 1][0] - lon) * kx, ay = (r[i - 1][1] - lat) * ky, dx = (r[i][0] - lon) * kx - ax, dy = (r[i][1] - lat) * ky - ay, q = dx * dx + dy * dy;
        const t = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < bd) { bd = d; best = f.properties; }
    }
    return best;
}

export const whenOf = a => a.ts || Date.parse(`${a.date}T12:00:00Z`) / 1000;

/**
 * Runs only. `spots`: [{ lat, lon, where: { name, country } | null, acts }].
 * Returns { states: [{ name, country, t, n }] in first-run order, countries, places: [{ name, lat, lon, n }] }.
 * A place with no name of its own (Strava runs away from every named place) has name null.
 */
export function whereYouRan(spots, isRun) {
    const st = new Map(), pl = new Map(), lost = [];
    for (const s of spots) for (const a of s.acts) {
        if (!isRun(a)) continue;
        if (s.where) { const o = st.get(s.where.name) || { name: s.where.name, country: s.where.country, t: Infinity, n: 0 }; o.t = Math.min(o.t, whenOf(a)); o.n++; st.set(o.name, o); }
        const n = placeOf(a); if (!n) { lost.push(s); continue; }
        const o = pl.get(n) || { name: n, la: 0, lo: 0, k: 0, n: 0 }; o.la += s.lat; o.lo += s.lon; o.k++; o.n++; pl.set(n, o);
    }
    const places = [...pl.values()].map(o => ({ name: o.name, lat: o.la / o.k, lon: o.lo / o.k, n: o.n }));
    // a run with a workout title instead of a place name belongs to the closest named place
    for (const s of lost) { let b = null, bd = 25; for (const o of places) { const d = haversineKm(s.lat, s.lon, o.lat, o.lon); if (d < bd) { bd = d; b = o; } } if (b) b.n++; else places.push({ name: null, lat: s.lat, lon: s.lon, n: 1 }); }
    const states = [...st.values()].sort((a, b) => a.t - b.t);
    return { states, countries: [...new Set(states.map(s => s.country))], places };
}

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
/** "2 countries · 5 states · 1 province · 18 places". */
export function tallyText(countries, states, places = 0) {
    const pv = states.filter(s => s.country === "CA").length, us = states.length - pv;
    return [plural(countries, "country", "countries"), us && plural(us, "state", "states"), pv && plural(pv, "province", "provinces"), places && plural(places, "place", "places")].filter(Boolean).join(" · ");
}

/**
 * Up to three runs that get their own scene, chosen from distance, time and start point only:
 * the fastest marathon-distance run, the longest other run (10+ miles), and the longest run of 6+ miles
 * started over 100 km from home. Never claims a race or a record. Returns Map(activity -> { kind, tag }).
 */
export function pickMoments(acts, home, isRun) {
    const out = new Map(); if (!home) return out;
    const runs = acts.filter(a => isRun(a) && a.pin && a.km > 0 && a.sec > 0), free = l => l.filter(a => !out.has(a));
    const mar = runs.filter(a => a.km >= 42 && a.km <= 43.6).sort((a, b) => a.sec - b.sec)[0];
    if (mar) out.set(mar, { kind: "marathon", tag: "Marathon distance" });
    const byKm = (a, b) => b.km - a.km;
    const long = free(runs).filter(a => a.km >= 16.09).sort(byKm)[0];
    if (long) out.set(long, { kind: "long", tag: mar && mar.km > long.km ? "Longest other run" : acts.some(a => isRun(a) && a.km > long.km) ? "Longest run on the map" : "Longest run" });
    const trip = free(runs).filter(a => a.km >= 9.65 && haversineKm(home.lat, home.lon, a.lat, a.lon) > 100).sort(byKm)[0];
    if (trip) out.set(trip, { kind: "trip", tag: "Road trip" });
    return out;
}
