import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { timeline, trailProgress, markersFor, paletteFrom } from "../js/runScene.js";
import { buildGround, buildMesh, N } from "../js/runGround.js";

test("timeline: the globe adds 2.7 s and the flag lands at TOP", () => {
    const a = timeline(true), b = timeline(false);
    assert.equal(a.OF, 2700); assert.equal(b.OF, 0);
    assert.equal(a.TOP, a.TR2[0] + a.TR2[1]); assert.equal(a.END, a.TOP + 1150);
    assert.ok(a.END > 7000 && a.END < 8000 && b.END < 5000);
});
test("trailProgress runs 0 to 1 and never goes backwards", () => {
    const tl = timeline(true); let last = -1;
    for (let t = 0; t <= tl.END; t += 50) { const p = trailProgress(t, tl); assert.ok(p >= last && p >= 0 && p <= 1); last = p; }
    assert.equal(trailProgress(tl.END, tl), 1);
});
test("markersFor: one per mile, thinned past nine, none when miles are unknown", () => {
    assert.deepEqual(markersFor(0), []); assert.deepEqual(markersFor(undefined), []); assert.deepEqual(markersFor(1.5), []);
    assert.deepEqual(markersFor(6.2).map(m => m.mile), [1, 2, 3, 4, 5]);
    const long = markersFor(26.2); assert.ok(long.length <= 9 && long.length >= 5);
    markersFor(13.1).forEach(m => assert.ok(m.idx > 0 && m.idx < N - 1));
});
test("paletteFrom reads the app's tokens and falls back when they are missing", () => {
    const d = paletteFrom(() => ""), t = paletteFrom(n => ({ "--sb-gold": "#ffffff", "--sb-on-card": "#ffffff" }[n] || ""));
    for (const k of ["lo", "mi", "hi", "rk"]) assert.equal(d[k].length, 3);
    assert.deepEqual(t.hi, [255, 255, 255]); assert.notDeepEqual(d.hi, t.hi);
});
test("the ground is the same every time and has a mesh", () => {
    const g = buildGround(), m = buildMesh(g);
    assert.equal(buildGround(), g);
    assert.equal(g.TR.length, N); assert.ok(m.V.length % 6 === 0 && m.I.length % 3 === 0 && m.I.length > 1000);
    assert.ok(Math.max(...g.HT) <= 1.01);
});
test("the scene never fetches anything or claims a place", () => {
    for (const f of ["runScene.js", "runGround.js", "runGroundWorker.js", "runGlobe.js"]) {
        const s = readFileSync(new URL(`../js/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace("http://www.w3.org/2000/svg", "");
        assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|geolocation|https?:\/\//.test(s), f);
    }
    const c = readFileSync(new URL("../js/celebrate.js", import.meta.url), "utf8");
    assert.match(c, /celebrateRun[\s\S]{0,700}openCelebration\(m, \[\]/, "runs use no emoji list");
});
