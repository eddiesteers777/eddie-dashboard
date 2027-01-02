// Year in sports keeps run start points on the device only (the one GPS exception). Reads the source files.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const KEY = "coros-run-coords";

const MAP_FILES = [
    "README.md", "countries.json", "hillshade-bham-2x.json", "hillshade-bham-2x.webp", "hillshade-us-south.json",
    "hillshade-us-south.webp", "land.json", "places.json", "states.json", "states_fill.json", "water.json"
];

test("the start points never sync: the key is not in cloudSync.js", () => {
    assert.ok(!read("js/cloudSync.js").includes(KEY));
});

test("the start points are removed at sign-out (js/auth.js)", () => {
    assert.match(read("js/auth.js"), new RegExp(`"${KEY}"`));
});

test("a coach never sees them: athleteShare.js does not mention the key", () => {
    assert.ok(!read("js/athleteShare.js").includes(KEY));
});

test("data/yearmap holds only the public map files", () => {
    assert.deepEqual(readdirSync(new URL("../data/yearmap", import.meta.url)).sort(), [...MAP_FILES].sort());
});

test("privacy.html tells people about Year in sports", () => {
    const html = read("privacy.html");
    assert.match(html, /Year in sports/);
    assert.match(html, /Remove saved places/);
});

test("the replay loads no route or moment files and the finale starts from the fixed city centre", () => {
    const js = read("js/yearSports.js");
    assert.match(js, /const ROUTES = \{\};/);
    assert.match(js, /MOMENTS = pickMoments\(ACT, HOME, isRun\)/, "special runs come from the data on the device");
    assert.ok(!/routes\.json|moments\.json/.test(js));
    assert.match(js, /LN_START/);
    assert.ok(!/HOME\.(lat|lon)[^;\n]*LN_START|LN_START\s*=\s*HOME/.test(js), "the line never starts at a saved start point");
    assert.match(read("js/yearLine.js"), /name: "Birmingham"/);
});

test("the places and special-run scenes never send or store anything, and a trip's arc starts from a town centre", () => {
    const scenes = read("js/yearScenes.js"), js = read("js/yearSports.js");
    assert.ok(!/localStorage|sessionStorage|fetch\(|firebase/i.test(scenes.replace(/\/\*[\s\S]*?\*\//g, "")));
    assert.match(js, /from = M\.kind === 'trip' \? homeTown\(\) : null/);
});
