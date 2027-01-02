// The replay's plan (js/yearReel.js): under a minute for any year or career. Every place and number is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { planReel, reelMs, pickCities, MAX_STOPS, MAX_CITIES } from "../js/yearReel.js";
import { pickMoments } from "../js/yearScenes.js";

const isRun = a => a.g === "run", HOME = { lat: 40, lon: -100 };
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const act = (y, m, o = {}) => ({ g: "run", pin: true, lat: 40, lon: -100, km: 8, sec: 2400, y, m, ym: (y - 2012) * 12 + m, date: `${y}-${String(m + 1).padStart(2, "0")}-10`, ts: Date.UTC(y, m, 10) / 1000, ...o });
const plan = (acts, career) => planReel({ acts, home: HOME, moments: pickMoments(acts, HOME, isRun), isRun, key: a => career ? a.y : a.ym });
const big = (years) => Array.from({ length: years * 330 }, (_, i) => { const y = 2027 - 1 - Math.floor(i / 330), away = rnd() < .12;
    return act(y, Math.floor(rnd() * 12), { lat: away ? 25 + rnd() * 30 : 40 + rnd() * .2, lon: away ? -120 + rnd() * 50 : -100, km: 3 + rnd() * 25, pin: rnd() > .1, g: rnd() > .2 ? "run" : "walk" }); });

test("one busy year and a fifteen-year career both stay under a minute", () => {
    for (const [acts, career] of [[big(1), false], [big(15), true], [big(30), true]]) {
        acts.push(act(2026, 9, { km: 42.4, sec: 11300 }), act(2026, 3, { km: 80.5, sec: 32000 }));
        const p = plan(acts, career), ms = reelMs(p, { countries: 4 });
        assert.ok(ms < 60000, `${ms} ms`); assert.ok(p.periods.reduce((t, x) => t + x.stops.length, 0) <= MAX_STOPS);
        assert.equal(p.periods.reduce((t, x) => t + x.acts.length, 0), acts.length, "every workout is counted");
    }
});
test("the marathon and a longer run get scenes; a shorter long run does not", () => {
    const mar = act(2024, 10, { km: 42.3, sec: 11300 }), ultra = act(2019, 10, { km: 80.5, sec: 32000 }), long = act(2023, 5, { km: 33 });
    assert.deepEqual([...plan([mar, ultra, long], true).scenes.keys()], [mar, ultra]);
    assert.deepEqual([...plan([mar, long], true).scenes.keys()], [mar]); assert.deepEqual([...plan([long], true).scenes.keys()], [long]);
});
test("each new place gets one stop, runs before other sports, and quiet months show home", () => {
    const a = act(2026, 4, { lat: 45, km: 6 }), b = act(2026, 4, { lat: 45.1, km: 12 }), hike = act(2026, 4, { lat: 45.2, km: 20, g: "walk" }), jan = act(2026, 0), gym = act(2026, 1, { pin: false });
    const p = plan([a, b, hike, jan, gym], false);
    assert.deepEqual(p.periods.map(x => x.stops), [[jan], [], [b]]);
});
test("stops come in time order and the cities always end on the farthest", () => {
    const acts = [act(2026, 5, { lat: 50, ts: 300 }), act(2026, 5, { lat: 30, ts: 100 })];
    assert.deepEqual(plan(acts, false).periods[0].stops.map(a => a.ts), [100, 300]);
    const c = Array.from({ length: 17 }, (_, i) => ({ n: i })), got = pickCities(c);
    assert.equal(got.length, MAX_CITIES); assert.equal(got.at(-1).n, 16); assert.equal(new Set(got).size, MAX_CITIES);
    assert.equal(pickCities(c.slice(0, 3)).length, 3); assert.deepEqual(pickCities([]), []);
});
