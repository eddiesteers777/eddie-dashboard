/* ==========================================
   Southbound — the plan of the "Year in sports" replay (pure)

   The replay has to stay under a minute whatever the data holds: one quiet
   year or a whole career. planReel() picks where it stops, and T says how long
   each part takes, so reelMs() can prove the total (tests/yearReel.test.mjs).
   js/yearSports.js draws it with the same numbers. Nothing here is stored or sent.
========================================== */
import { haversineKm } from "./yearLine.js";

/** How long each part takes (ms at 1x). */
export const T = {
    open: 1300,
    hop: 800, farHop: 1150, pulse: 650, hold: 250,                // one stop: fly there, pulse, breathe
    skip: 220,                                                    // a month (or year) with no stop
    sceneFly: 1500, sceneIn: 200, sceneRun: 2900, sceneEnd: 1700, // the marathon, or the longest run
    whole: 1900,                                                  // the whole year at once
    lineFly: 1500, lineCity: 560, lineFar: 1250, lineEnd: 2000,   // all the miles as one line
    goldFly: 1500, goldCountry: 450, goldStates: 2200, goldPlaces: 800, goldEnd: 1700
};
export const MAX_STOPS = 13;
export const MAX_CITIES = 5;
const FAR_KM = 60;
const MARATHON_KM = 43.6;

const dist = (a, b) => haversineKm(a.lat, a.lon, b.lat, b.lon);

/**
 * acts: the activities on screen. home: the busiest start point. moments: Map from pickMoments (js/yearScenes.js).
 * key(a) = the period an activity belongs to (its month, or its year for a career), in time order.
 * -> [{ key, acts, stops: [activity] }] in order, and scenes: Map(activity -> moment), each a stop of its own.
 * Stops: the scenes, then one for each new place (the farthest first), then the longest workout near home in
 * every period that has none. Never more than MAX_STOPS, and runs come before other sports.
 */
export function planReel({ acts, home, moments = new Map(), key, isRun, max = MAX_STOPS }) {
    const scenes = new Map();
    for (const [a, m] of moments) if (m.kind === "marathon" || (m.kind === "long" && (a.km > MARATHON_KM || ![...moments.values()].some(x => x.kind === "marathon")))) scenes.set(a, m);
    const pinned = acts.filter(a => a.pin), first = (a, b) => isRun(b) - isRun(a) || (b.km || 0) - (a.km || 0);
    const chosen = new Set(scenes.keys());
    // one stop for each place away from home: its run (or its longest outing)
    const away = [];
    for (const a of pinned.filter(a => dist(home, a) > FAR_KM).sort(first)) if (![...chosen, ...away].some(b => b.pin && dist(a, b) <= FAR_KM)) away.push(a);
    const periods = new Map();
    for (const a of acts) { const k = key(a); if (!periods.has(k)) periods.set(k, []); periods.get(k).push(a); }
    const keys = [...periods.keys()].sort((x, y) => x - y);
    // leave room for the quiet periods: home has to show too
    const room = max - chosen.size, reserve = Math.min(Math.floor(room / 2), keys.length);
    away.sort((a, b) => dist(home, b) - dist(home, a));
    const quiet = () => keys.filter(k => !periods.get(k).some(a => chosen.has(a)) && periods.get(k).some(a => a.pin));
    away.slice(0, Math.max(0, room - reserve)).forEach(a => chosen.add(a));
    const near = quiet().map(k => periods.get(k).filter(a => a.pin).sort(first)[0]).sort(first);
    near.slice(0, Math.max(0, max - chosen.size)).forEach(a => chosen.add(a));
    away.filter(a => !chosen.has(a)).slice(0, Math.max(0, max - chosen.size)).forEach(a => chosen.add(a));
    const when = a => a.ts || Date.parse(`${a.date}T12:00:00Z`) / 1000;
    return { scenes, periods: keys.map(k => ({ key: k, acts: periods.get(k), stops: periods.get(k).filter(a => chosen.has(a)).sort((a, b) => when(a) - when(b)) })) };
}

/** Up to `max` of the cities reached: always the farthest, the others spread evenly. */
export function pickCities(reach, max = MAX_CITIES) {
    if (reach.length <= max) return reach.slice();
    return Array.from({ length: max }, (_, i) => reach[Math.round(i * (reach.length - 1) / (max - 1))]);
}

/** The longest the replay can take (ms at 1x) for this plan. `states` = how many light up, `countries`, `cities`. */
export function reelMs({ periods, scenes }, { cities = MAX_CITIES, countries = 2, hasPlaces = true } = {}) {
    let ms = T.open + T.whole;
    for (const p of periods) {
        if (!p.stops.length) ms += T.skip;
        for (const a of p.stops) ms += scenes.has(a) ? T.sceneFly + T.sceneIn + T.sceneRun + T.sceneEnd : T.farHop + T.pulse + T.hold;
    }
    ms += T.lineFly + Math.max(0, cities - 1) * T.lineCity + (cities ? T.lineFar : 0) + T.lineEnd;
    return ms + T.goldFly + countries * T.goldCountry + T.goldStates + (hasPlaces ? T.goldPlaces : 0) + T.goldEnd;
}
