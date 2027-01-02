// The list of runs beside the Year in sports globe (js/yearRuns.js). Made-up data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findRuns, monthTotals, monthName, gatherLights } from "../js/yearRuns.js";

const run = (id, date, km, name = "Morning Run", sport = "Outdoor Run") => ({ id, date, km, name, sport, ts: Date.parse(date + "T12:00:00Z") / 1000 });
const RUNS = [run(1, "2024-10-06", 42.3, "City Marathon"), run(2, "2024-10-20", 8), run(3, "2025-02-01", 5, "Café loop"), run(4, "2025-02-01", null, "Weights", "Strength")];
const where = a => ({ 1: "Chicago, IL Illinois", 2: "Birmingham, AL Alabama", 3: "Birmingham, AL Alabama" })[a.id] || "";
const ids = list => list.map(a => a.id);

test("the list comes newest first, oldest first or longest first, and never changes the list it was given", () => {
    const before = ids(RUNS);
    assert.deepEqual(ids(findRuns(RUNS)).slice(-2), [2, 1]);
    assert.deepEqual(ids(findRuns(RUNS, { sort: "old" })).slice(0, 2), [1, 2]);
    assert.deepEqual(ids(findRuns(RUNS, { sort: "long" })), [1, 2, 3, 4]);
    assert.deepEqual(ids(RUNS), before);
});

test("search needs every word, in the name, place, sport, month or date, accents or not", () => {
    const q = t => ids(findRuns(RUNS, { q: t, where, sort: "old" }));
    assert.deepEqual(q("birmingham october"), [2]); assert.deepEqual(q("illinois"), [1]); assert.deepEqual(q("cafe"), [3]);
    assert.deepEqual(q("2025-02-01").sort(), [3, 4]); assert.deepEqual(q("strength"), [4]); assert.deepEqual(q("birmingham marathon"), []); assert.equal(q("  ").length, 4);
});

test("month headings count every run in the month", () => {
    const t = monthTotals(RUNS);
    assert.equal(t.get("2024-10").n, 2); assert.ok(Math.abs(t.get("2024-10").km - 50.3) < 1e-9); assert.equal(t.get("2025-02").km, 5);
    assert.equal(monthName("2024-10-06"), "October 2024");
});

test("nearby starts share a light and no workout is lost", () => {
    const far = (a, b, c, d) => Math.hypot(a - c, b - d) * 111, spot = (lat, lon, n) => ({ lat, lon, acts: Array.from({ length: n }, (_, i) => `${lat},${lon},${i}`) });
    const lights = gatherLights([spot(33.5, -86.8, 3), spot(33.52, -86.81, 9), spot(41.9, -87.6, 2)], far);
    assert.equal(lights.length, 2); assert.equal(lights[0].acts.length, 12); assert.equal(lights[0].lat, 33.52);
    assert.equal(lights.flatMap(l => l.acts).length, 14);
});

test("the page opens on the globe: no button to open it, and the panel never covers it", () => {
    const html = readFileSync(new URL("../year-sports.html", import.meta.url), "utf8"), js = readFileSync(new URL("../js/yearSports.js", import.meta.url), "utf8"), css = readFileSync(new URL("../css/yearPanel.css", import.meta.url), "utf8");
    assert.ok(!/Open the globe|ysOpen/.test(html)); assert.match(html, /<main id="ys-root"/); assert.ok(!/id="ys-root"[^>]*hidden/.test(html));
    assert.match(js, /^startGlobe\(\);/m); assert.match(css, /height:56dvh/);
    // the layout switches at one width, in the script and the stylesheet alike
    const q = js.match(/WIDE = matchMedia\('([^']+)'\)/)[1]; assert.ok(css.includes(`@media ${q}{`), q);
    // every id the script asks for is on the page
    const made = new Set([...html.matchAll(/id="ys-([\w-]+)"/g)].map(m => m[1]));
    for (const [, id] of js.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(made.has(id) || /^(tab-|v-)$/.test(id), id);
});
