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
    assert.match(js, /moments = pickMoments\(ACT, HOME, isRun\)/, "special runs come from the data on the device");
    assert.ok(!/routes\.json|moments\.json|reelRt/.test(js));
    assert.match(js, /LN_START/);
    assert.ok(!/HOME\.(lat|lon)[^;\n]*LN_START|LN_START\s*=\s*HOME/.test(js), "the line never starts at a saved start point");
    assert.match(read("js/yearLine.js"), /name: "Birmingham"/);
});

test("the scenes and the replay plan never send or store anything", () => {
    for (const f of ["js/yearScenes.js", "js/yearReel.js"]) assert.ok(!/localStorage|sessionStorage|fetch\(|firebase/i.test(read(f).replace(/\/\*[\s\S]*?\*\//g, "")), f);
});

test("a Strava download's start points go only to the device list, never into what syncs", () => {
    const ingest = read("js/stravaIngest.js");
    assert.match(ingest, /rememberStravaPlaces\(places/); assert.match(ingest, /mergeActivities\(loadStrava\(\), activities\)/);
    for (const f of ["js/stravaStore.js", "js/stravaHistory.js"]) assert.ok(!/stravaPlaces|yearCoords|coros-run-coords/.test(read(f)), f);
});
