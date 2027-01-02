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
