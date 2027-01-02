// Unit tests for the Year in sports data layer (js/yearCoords.js, js/yearSportsData.js). Made-up coordinates only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseCoordsText, readCoordinates, mergeCoords, stripLocation, emptyCoords, COORDS_KEY, MAX_COORDS, loadCoords, rememberStravaPlaces, forgetStravaPlaces } from "../js/yearCoords.js";
import { compactRun } from "../js/corosHistory.js";
import { parseRecords, buildArgs, ALL_SPORT_CODES } from "../js/corosRuns.js";
import { mergeYearList, yearWindows, splitWindow, joinActivities, emptyYearList, yearsWithData, inYear, YEAR_LIST_KEY, splitStrava, stravaRow, needPlaces } from "../js/yearSportsData.js";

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
    const old = mergeCoords(emptyCoords(), [{ id: "old", lat: 40.1, lon: -100.1, date: "1980-01-01" }, { id: "last", lat: 40.1, lon: -100.1, date: "2010-01-01" }, { id: "new", lat: 40.1, lon: -100.1, date: "2026-12-01" }], "2026-12-31");
    assert.deepEqual(Object.keys(old.items).sort(), ["last", "new"], "a whole career is kept; over forty years old is dropped");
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

// ---------- older years from a Strava download ----------
const T0 = Date.UTC(2026, 2, 1, 12) / 1000;
const corosRun = (id, o = {}) => ({ labelId: id, sportType: 100, sport: "Outdoor Run", startTimestamp: T0, date: "2026-03-01", distance: 8000, duration: 2400, ...o });
const act = (k, o = {}) => ({ k, src: "csv", d: "2026-03-01", t: T0, y: "run", m: 8010, s: 2405, e: 2500, h: 140, n: "Morning Run", ...o });
const store = (...l) => ({ version: 1, updatedAt: 5, acts: Object.fromEntries(l.map(a => [a.k, a])) });

test("a workout in both COROS and Strava counts once, and older Strava years show", () => {
    const list = mergeYearList(emptyYearList(), [corosRun("c1")], "2027-01-02");
    const strava = store(act("f1"), act("f2", { d: "2016-11-12", t: Date.UTC(2016, 10, 12, 13) / 1000, m: 80467, s: 32400, n: "Made-up 50 miler" }));
    const coords = { version: 1, items: { f1: { lat: 40.5, lon: -100.5, date: "2026-03-01" }, f2: { lat: 41, lon: -101, date: "2016-11-12" } } };
    const all = joinActivities({ list, strava, coords }, "all");
    assert.deepEqual(all.map(a => [a.id, a.source, a.km]), [["f2", "strava", 80.47], ["c1", "coros", 8]]);
    assert.equal(all[1].lat, 40.5, "the COROS run takes the start point Strava had for it");
    assert.equal(all[0].sport, "Outdoor Run");
    assert.deepEqual(yearsWithData({ list, strava }), [2016, 2026]);
    assert.equal(joinActivities({ list, strava, coords }, 2016).length, 1); assert.equal(joinActivities({ list, strava, coords }, 2026).length, 1);
    assert.equal(joinActivities({ list, strava: store(), coords }, "all").length, 1);
});
test("other sports are matched too, and two short runs close together both stay", () => {
    const list = mergeYearList(emptyYearList(), [
        corosRun("gym", { sportType: 402, sport: "Strength", distance: 0, duration: 2700, startTimestamp: T0 + 7200 }),
        corosRun("s2", { distance: 600, duration: 130, startTimestamp: T0 + 600 })], "2027-01-02");
    const strava = store(act("f3", { y: "strength", m: 0, s: 2700, t: T0 + 7210 }), act("f4", { m: 605, s: 131, t: T0 }), act("f5", { m: 602, s: 130, t: T0 + 603 }));
    assert.deepEqual(joinActivities({ list, strava, coords: emptyCoords() }, 2026).map(a => a.id), ["f4", "s2", "gym"]);
    const copy = splitStrava([{ id: "c", date: "2026-03-01", ts: T0, km: 8, sec: 2400 }], [act("f6"), act("f7", { t: T0 + 20 })]);
    assert.equal(copy.extra.length, 0, "the same run recorded twice is not added back");
});
test("a New Year's Eve run the two sources date differently is one run", () => {
    const t = Date.UTC(2026, 0, 1, 4, 30) / 1000, list = mergeYearList(emptyYearList(), [corosRun("n", { startTimestamp: t, date: "2025-12-31" })], "2027-01-02");
    const d = Object.values(list.items)[0].date, other = d === "2025-12-31" ? "2026-01-01" : "2025-12-31", strava = store(act("f8", { t, d: other }));
    const both = { list, strava, coords: emptyCoords() };
    assert.equal(joinActivities(both, 2025).length + joinActivities(both, 2026).length, 1); assert.equal(joinActivities(both, "all").length, 1);
});
test("Strava sports get the page's names, and a run with no place never claims to be outdoors", () => {
    assert.equal(stravaRow(act("a")).sport, "Run"); assert.equal(stravaRow(act("a"), true).sport, "Outdoor Run");
    assert.equal(stravaRow(act("a", { n: "Treadmill" })).sport, "Indoor Run"); assert.equal(stravaRow(act("a", { y: "ride" })).sport, "Cycling");
    assert.equal(stravaRow(act("a", { y: "zz", m: 0 })).sport, "Other"); assert.equal(stravaRow(act("a", { m: 0 })).km, null);
});
test("close starts only merge when the sport and the time agree; one recording always does", () => {
    const list = mergeYearList(emptyYearList(), [corosRun("lift", { sportType: 402, sport: "Strength", distance: 0, duration: 600 }), corosRun("r", { startTimestamp: T0 + 36000, distance: 8000 })], "2027-01-02");
    const strava = store(act("f1", { y: "workout", m: 0, s: 1800, e: 1800, t: T0 + 720 }), act("f2", { y: "walk", m: 7900, s: 2400, t: T0 + 36000 + 300 }), act("f3", { m: 9000, t: T0 + 36002 }));
    assert.deepEqual(joinActivities({ list, strava, coords: emptyCoords() }, 2026).map(a => a.id), ["lift", "f1", "r", "f2"], "yoga after lifting and a walk after a run stay; the corrected run does not double");
});
test("the page asks for the download only for activities nobody has looked at", () => {
    const acts = joinActivities({ strava: store(act("f1"), act("f2"), act("f3", { m: 0 }), act("f4")), coords: { version: 1, items: { f1: { lat: 40.1, lon: -100.1, date: "2026-03-01" } } } }, "all");
    assert.equal(needPlaces(acts, emptyCoords()), 2); assert.equal(needPlaces(acts, { none: ["f2"] }), 1); assert.equal(needPlaces(acts, { none: ["f2", "f4"] }), 0);
    const kept = mergeCoords({ version: 1, items: {}, none: ["f2"] }, [{ id: "x", lat: 40.1, lon: -100.1, date: "2026-12-01" }], "2026-12-31");
    assert.deepEqual(kept.none, ["f2"], "a COROS refresh keeps the list");
});
test("places go when their Strava history goes; COROS places stay", () => {
    const m = new Map(); globalThis.localStorage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
    assert.equal(rememberStravaPlaces([{ id: "f1", lat: 40.1, lon: -100.1, date: "2018-05-01" }, { id: "482843544826970114", lat: 40.2, lon: -100.2, date: "2026-05-01" }], ["f9", "f1"]), true);
    assert.deepEqual(loadCoords().none, ["f9"]);
    forgetStravaPlaces({ f1: {} }); assert.deepEqual([Object.keys(loadCoords().items).length, loadCoords().none], [2, []]);
    forgetStravaPlaces(); assert.deepEqual(Object.keys(loadCoords().items), ["482843544826970114"]);
    delete globalThis.localStorage;
});
