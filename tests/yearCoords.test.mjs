// Unit tests for the Year in sports data layer (js/yearCoords.js, js/yearSportsData.js). Made-up coordinates only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseCoordsText, readCoordinates, mergeCoords, stripLocation, emptyCoords, COORDS_KEY, MAX_COORDS } from "../js/yearCoords.js";
import { compactRun } from "../js/corosHistory.js";
import { parseRecords, buildArgs, ALL_SPORT_CODES } from "../js/corosRuns.js";
import { mergeYearList, yearWindows, splitWindow, joinActivities, emptyYearList, yearsWithData, inYear, YEAR_LIST_KEY } from "../js/yearSportsData.js";

const SAMPLE = `1. Outdoor Run — 2026-12-31
   Location: Test Loop
   Start Coordinates: 40.000123, -100.000234
   Time Window: startTimestamp=1798731850 | endTimestamp=1798732323
   Duration: 2:17 | Distance: 748 m
   Average Pace: 3:04 /km | Avg HR: 128 bpm | Calories: 34 kcal
   LabelId: 482843544826970114 | SportType: 100

2. Hike — 2026-12-30
   Location: Ridge
   Start Coordinates: -33.9, 151.2
   Duration: 1:10:00 | Distance: 6.5 km
   Avg HR: 120 bpm
   LabelId: 482843544826970115 | SportType: 104

3. Strength — 2026-12-29
   Duration: 45:00
   LabelId: 482843544826970116 | SportType: 402
`;

test("parses the sample text, rounds to 3 decimals, skips workouts with no coordinates", () => {
    const got = parseCoordsText(SAMPLE);
    assert.deepEqual(got.map(g => [g.id, g.lat, g.lon]), [
        ["482843544826970114", 40, -100],
        ["482843544826970115", -33.9, 151.2]
    ]);
    assert.equal(readCoordinates("40.0006, -100.0004").lat, 40.001);
    assert.equal(readCoordinates("40.0006, -100.0004").lon, -100);
    assert.equal(readCoordinates("0, 0"), null);
    assert.equal(readCoordinates("95, 10"), null);
    assert.equal(readCoordinates("nonsense"), null);
});

test("distance in metres or km reaches km in the year row", () => {
    const recs = parseRecords({ content: [{ type: "text", text: SAMPLE }] });
    const km = Object.fromEntries(joinActivities({ list: mergeYearList(emptyYearList(), recs, "2027-01-02"), coords: emptyCoords() }, 2026).map(a => [a.id, a.km]));
    assert.equal(km["482843544826970114"], 0.75);
    assert.equal(km["482843544826970115"], 6.5);
    assert.equal(km["482843544826970116"], null);
});

test("store cap and pruning", () => {
    const entries = Array.from({ length: MAX_COORDS + 50 }, (_, i) => ({ id: `id${i}`, lat: 40.001, lon: -100.002, date: i < 50 ? "2026-01-01" : "2026-12-01" }));
    const s = mergeCoords(emptyCoords(), entries, "2026-12-31");
    assert.equal(Object.keys(s.items).length, MAX_COORDS);
    assert.ok(!s.items.id0, "oldest dropped first");
    const old = mergeCoords(emptyCoords(), [{ id: "old", lat: 40.1, lon: -100.1, date: "2010-01-01" }, { id: "last", lat: 40.1, lon: -100.1, date: "2025-01-01" }, { id: "new", lat: 40.1, lon: -100.1, date: "2026-12-01" }], "2026-12-31");
    assert.deepEqual(Object.keys(old.items).sort(), ["last", "new"], "previous years are kept for the year picker; over ten years old is dropped");
    const rounded = mergeCoords(emptyCoords(), [{ id: "r", lat: 40.00049, lon: -100.00051, date: "2026-12-01" }], "2026-12-31");
    assert.deepEqual(rounded.items.r, { lat: 40, lon: -100.001, date: "2026-12-01" });
});

test("sign-out list has both device-only keys; cloudSync lists have neither", () => {
    const auth = fs.readFileSync(new URL("../js/auth.js", import.meta.url), "utf8");
    const sync = fs.readFileSync(new URL("../js/cloudSync.js", import.meta.url), "utf8");
    const list = auth.slice(auth.indexOf("ACCOUNT_LOCAL_STORAGE_KEYS = ["), auth.indexOf("ACCOUNT_LOCAL_STORAGE_PREFIXES"));
    for (const k of [COORDS_KEY, YEAR_LIST_KEY]) {
        assert.ok(list.includes(`"${k}"`), `${k} cleared at sign-out`);
        assert.ok(!sync.includes(k), `${k} not in cloudSync`);
    }
    const share = fs.readFileSync(new URL("../js/athleteShare.js", import.meta.url), "utf8");
    assert.ok(!share.includes(COORDS_KEY) && !share.includes(YEAR_LIST_KEY), "not shared with a coach");
});

test("history and parsed records never carry coordinates", () => {
    const raw = { labelId: "a1", sportType: 100, date: "2026-12-31", distance: 5000, start_coordinates: "40.000123, -100.000234", lat: 40.1, lon: -100.1 };
    assert.ok(!/lat|lon|coord/i.test(JSON.stringify(compactRun(raw))));
    const recs = parseRecords({ content: [{ type: "text", text: SAMPLE }] });
    assert.ok(!/coord|latitude|longitude/i.test(JSON.stringify(recs)), "parseRecords strips location");
    assert.deepEqual(Object.keys(stripLocation(raw)).filter(k => /lat|lon|coord/i.test(k)), []);
    assert.ok(!/coord/i.test(JSON.stringify(mergeYearList(emptyYearList(), [raw], "2027-01-02"))));
});

test("year windows, splitting a full window, and all sport codes in the args", () => {
    const w = yearWindows(2026, "2026-12-31");
    assert.equal(w[0].end, "2026-12-31");
    assert.equal(w.at(-1).start, "2026-01-01");
    assert.deepEqual(splitWindow({ start: "2026-05-01", end: "2026-05-07" }), [{ start: "2026-05-01", end: "2026-05-04" }, { start: "2026-05-05", end: "2026-05-07" }]);
    assert.equal(splitWindow({ start: "2026-05-01", end: "2026-05-01" }), null);
    const tool = { name: "querySportRecords", inputSchema: { properties: { startDate: {}, endDate: {}, sportTypeCodes: {}, limit: {} } } };
    assert.deepEqual(buildArgs(tool, new Date(2026, 0, 1, 12), new Date(2026, 0, 7, 12), ALL_SPORT_CODES).sportTypeCodes, ALL_SPORT_CODES);
    assert.deepEqual(buildArgs(tool, new Date(2026, 0, 1, 12), new Date(2026, 0, 7, 12)).sportTypeCodes, [100, 101, 102, 103]);
});

test("previous years survive a merge, and the year picker sees every year with data", () => {
    const recs = [
        { labelId: "a1", sportType: 100, date: "2025-03-01", distance: 5000, duration: 1500 },
        { labelId: "a2", sportType: 100, date: "2026-03-01", distance: 8000, duration: 2400 }
    ];
    const list = mergeYearList(emptyYearList(), recs, "2027-01-02");
    assert.deepEqual(yearsWithData({ list, history: null }), [2025, 2026]);
    assert.deepEqual(yearsWithData({ list: emptyYearList(), history: { runs: { x: { date: "2024-06-01" } } } }), [2024]);
    assert.equal(joinActivities({ list, coords: emptyCoords() }, "all").length, 2);
    assert.equal(joinActivities({ list, coords: emptyCoords() }, 2025).length, 1);
    assert.ok(inYear("2026-05-05", "all") && inYear("2026-05-05", 2026) && !inYear("2026-05-05", 2025));
});

test("a gym day whose heart rate wraps onto its own line stays one workout with its id", () => {
    const text = "7. Strength — 2026-07-07\n   Location: Strength\n   Duration: 49:44 | Sets: 1\n | Avg HR: 105 bpm | Calories: 345 kcal\n   LabelId: 111 | SportType: 402\n\n8. Outdoor Run — 2026-07-06\n   Location: Testville Run\n   Duration: 53:48 | Distance: 9.73 km\n   LabelId: 222 | SportType: 100";
    const r = parseRecords({ content: [{ type: "text", text }] });
    assert.deepEqual(r.map(x => [x.labelId, x.sport]), [["111", "Strength"], ["222", "Outdoor Run"]]);
});
