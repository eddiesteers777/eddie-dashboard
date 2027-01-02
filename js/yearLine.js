/* ==========================================
   Southbound — the finale of "Year in sports": all the miles as one line (pure)

   Total run miles (every run-type workout, GPS or not) are laid out along
   great-circle arcs from ONE fixed, generic start: the centre of Birmingham.
   It is never the user's address or start points. The city list is public
   geography. Used by js/yearSports.js; unit-tested in tests/yearLine.test.mjs.
========================================== */

export const KM_PER_MI = 1.609344;
export const LN_START = { name: "Birmingham", lat: 33.52, lon: -86.8 };
export const LN_CITIES = [["Atlanta", 33.75, -84.39], ["Nashville", 36.16, -86.78], ["New Orleans", 29.95, -90.07], ["Memphis", 35.15, -90.05],
    ["Chicago", 41.88, -87.63], ["Washington, D.C.", 38.91, -77.04], ["New York", 40.71, -74.0], ["Denver", 39.74, -104.99], ["Mexico City", 19.43, -99.13],
    ["Los Angeles", 34.05, -118.24], ["Seattle", 47.61, -122.33], ["Anchorage", 61.22, -149.9], ["Reykjavik", 64.15, -21.94], ["London", 51.5, -0.12],
    ["Honolulu", 21.31, -157.86], ["Paris", 48.86, 2.35], ["Rome", 41.9, 12.5], ["Tokyo", 35.68, 139.69], ["Cape Town", -33.92, 18.42], ["Sydney", -33.87, 151.21]];

/** Great-circle distance in km. */
export const haversineKm = (lat1, lon1, lat2, lon2) => {
    const R = 6371, r = Math.PI / 180, x = (lat2 - lat1) * r, y = (lon2 - lon1) * r;
    const h = Math.sin(x / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(y / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
};
export const gcMi = (lat1, lon1, lat2, lon2) => haversineKm(lat1, lon1, lat2, lon2) / KM_PER_MI;

/** n+1 [lon, lat] points along the great circle from p to q (both [lon, lat]); first and last are p and q. */
export function gcArc(p, q, n) {
    const r = Math.PI / 180, v = (lat, lon) => [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)];
    const A = v(p[1], p[0]), B = v(q[1], q[0]);
    const w = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
    if (w < 1e-9) return Array.from({ length: n + 1 }, () => [p[0], p[1]]);
    const out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n, a = Math.sin((1 - t) * w) / Math.sin(w), b = Math.sin(t * w) / Math.sin(w);
        const x = a * A[0] + b * B[0], y = a * A[1] + b * B[1], z = a * A[2] + b * B[2];
        out.push([Math.atan2(y, x) / r, Math.atan2(z, Math.hypot(x, y)) / r]);
    }
    return out;
}

/** Miles of every run-type workout, with or without a GPS start. `isRun` decides what a run is. */
export const totalRunMiles = (activities, isRun) => (activities || []).filter(a => isRun(a)).reduce((t, a) => t + (a.km || 0), 0) / KM_PER_MI;

/** Which cities the total reaches from the fixed start, nearest first, and the next one it falls short of. */
export function citiesReached(totalMi, start = LN_START, cities = LN_CITIES) {
    const list = cities.map(c => ({ n: c[0], lat: c[1], lon: c[2], d: gcMi(start.lat, start.lon, c[1], c[2]) })).sort((a, b) => a.d - b.d);
    const reach = list.filter(c => c.d <= totalMi);
    return { reach, next: list.find(c => c.d > totalMi) || null, far: reach[reach.length - 1] || null };
}
