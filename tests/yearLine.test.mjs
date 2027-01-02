// The finale's pure logic (js/yearLine.js): arcs, totals and which cities the miles reach. Public geography only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gcArc, gcMi, haversineKm, citiesReached, totalRunMiles, LN_START, LN_CITIES, KM_PER_MI } from "../js/yearLine.js";

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test("a great-circle arc starts and ends exactly at its two points", () => {
    const p = [-86.8, 33.52], q = [-0.12, 51.5], arc = gcArc(p, q, 40);
    assert.equal(arc.length, 41);
    near(arc[0][0], p[0]); near(arc[0][1], p[1]); near(arc[40][0], q[0]); near(arc[40][1], q[1]);
});

test("every point on the arc lies on the route: distances add up to the whole", () => {
    const p = [-86.8, 33.52], q = [2.35, 48.86], arc = gcArc(p, q, 60), whole = haversineKm(p[1], p[0], q[1], q[0]);
    let sum = 0; for (let i = 1; i < arc.length; i++) sum += haversineKm(arc[i - 1][1], arc[i - 1][0], arc[i][1], arc[i][0]);
    assert.ok(Math.abs(sum - whole) < 1, `${sum} vs ${whole}`);
});

test("an arc between identical points does not blow up", () => {
    const arc = gcArc([10, 20], [10, 20], 5);
    assert.equal(arc.length, 6);
    assert.ok(arc.every(c => c[0] === 10 && c[1] === 20));
});

test("total run miles counts runs with and without GPS, and nothing else", () => {
    const acts = [{ g: "run", km: 16.09344, lat: 1, lon: 2 }, { g: "run", km: 16.09344 }, { g: "walk", km: 50 }, { g: "run", km: null }];
    near(totalRunMiles(acts, a => a.g === "run"), 20);
});

test("cities reached are the ones within the total, nearest first, with the next one short", () => {
    const atlanta = gcMi(LN_START.lat, LN_START.lon, 33.75, -84.39);
    const r = citiesReached(atlanta + 1);
    assert.equal(r.reach[0].n, "Atlanta");
    assert.equal(r.far.n, r.reach[r.reach.length - 1].n);
    assert.ok(r.next && r.next.d > atlanta + 1);
    assert.deepEqual(r.reach.map(c => c.d), r.reach.map(c => c.d).slice().sort((a, b) => a - b));
    const none = citiesReached(10);
    assert.equal(none.reach.length, 0); assert.equal(none.far, null); assert.ok(none.next);
    const all = citiesReached(1e6);
    assert.equal(all.reach.length, LN_CITIES.length); assert.equal(all.next, null);
});

test("the start is a generic city centre (public geography), not a home", () => {
    assert.equal(LN_START.name, "Birmingham");
    assert.equal(KM_PER_MI, 1.609344);
    assert.equal(String(LN_START.lat).split(".")[1].length <= 2, true, "two decimals: city scale only");
});
