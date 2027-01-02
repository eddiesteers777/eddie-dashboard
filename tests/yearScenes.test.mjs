// "Where you ran" and the special runs (js/yearScenes.js). Every coordinate, name and number here is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { placeName, isGlitchRun, stateAt, whereYouRan, tallyText, pickMoments } from "../js/yearScenes.js";

const isRun = a => a.g === "run";
const sq = (name, country, x, y) => ({ properties: { name, country }, geometry: { type: "Polygon", coordinates: [[[x, y], [x + 2, y], [x + 2, y + 2], [x, y + 2], [x, y]]] } });
const F = [sq("Alpha", "US", -100, 40), sq("Beta", "CA", -98, 40)];
const run = (o = {}) => ({ g: "run", pin: true, lat: 40.5, lon: -99.5, km: 8, sec: 2400, ts: 1000, date: "2026-03-01", name: "Testville Run", ...o });

test("place names come from the watch's run names, never from workout titles", () => {
    assert.equal(placeName("Testville Run"), "Testville"); assert.equal(placeName("Testville Track Run"), "Testville");
    for (const n of ["Long Run", "Indoor Run", "Run", "6 mi Easy Run", "5 x 1600m", null]) assert.equal(placeName(n), null);
});
test("a watch left on is a glitch, a short or real run is not", () => {
    assert.equal(isGlitchRun(run({ km: 0.006, sec: 22000 }), isRun), true);
    assert.equal(isGlitchRun(run({ km: 0.02, sec: 60 }), isRun), false); assert.equal(isGlitchRun(run({ sec: 9000 }), isRun), false);
});
test("a point just off a simplified coast takes the nearest state, a far one takes none", () => {
    assert.equal(stateAt(F, -99, 41).name, "Alpha"); assert.equal(stateAt(F, -97, 41).name, "Beta");
    assert.equal(stateAt(F, -99, 39.95).name, "Alpha"); assert.equal(stateAt(F, -99, 38), null);
});
test("only runs light a state, in first-run order, and titled workouts join the closest place", () => {
    const A = F[0].properties, B = F[1].properties;
    const w = whereYouRan([
        { lat: 40.5, lon: -99.5, where: A, acts: [run({ ts: 500 }), run({ name: "5 x 1600m" })] },
        { lat: 41, lon: -97, where: B, acts: [run({ ts: 100, name: "Otherton Run" })] },
        { lat: 50, lon: -90, where: { name: "Gamma", country: "US" }, acts: [{ ...run(), g: "walk" }] }], isRun);
    assert.deepEqual(w.states.map(s => [s.name, s.n]), [["Beta", 1], ["Alpha", 2]]); assert.deepEqual(w.countries, ["CA", "US"]);
    assert.deepEqual(w.places.map(p => [p.name, p.n]).sort(), [["Otherton", 1], ["Testville", 2]]);
    assert.equal(tallyText(2, w.states, 2), "2 countries · 1 state · 1 province · 2 places"); assert.equal(tallyText(1, []), "1 country");
});
test("special runs: fastest marathon distance, longest other, longest far away, each once", () => {
    const slow = run({ km: 42.4, sec: 14000 }), fast = run({ km: 42.3, sec: 12000 }), long = run({ km: 33 }), far = run({ km: 20, lat: 43 }), far2 = run({ km: 12, lat: 44 });
    const m = pickMoments([slow, fast, long, far, far2], { lat: 40.5, lon: -99.5 }, isRun);
    assert.equal(m.get(fast).kind, "marathon"); assert.equal(m.get(slow).kind, "long"); assert.equal(m.get(far).kind, "trip"); assert.equal(m.size, 3);
    assert.equal(pickMoments([run({ km: 5 })], { lat: 40.5, lon: -99.5 }, isRun).size, 0); assert.equal(pickMoments([long], null, isRun).size, 0);
});
