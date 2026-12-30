import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bannerState, nextSession, sessionsQuery, timeRange } from "../js/upcomingEvents.js";

const row = (o) => ({ document: { fields: Object.fromEntries(Object.entries({ title: "Small group session", date: "2027-06-05", startTime: "09:00", endTime: "10:30", place: "Main field", ...o }).map(([k, v]) => [k, typeof v === "number" ? { integerValue: String(v) } : { stringValue: v }])) } });
const today = "2027-06-01";

test("no date, a past date or a date that isn't real says it's coming soon", () => {
    for (const date of ["", "2027-05-31", "2027-02-30", "soon"]) assert.equal(bannerState({ title: "x", date }, today).line, "Date coming soon", date);
    assert.equal(bannerState(undefined, today).button, "Tell me first");
});

test("the banner shows the next posted session that still has a spot", () => {
    const next = nextSession([row({ date: "2027-06-12", spotsLeft: 4 }), row({ spotsLeft: 0 }), row({ date: "2027-06-08", spotsLeft: 1 })], today);
    assert.equal(next.date, "2027-06-08");
    const s = bannerState(next, today);
    assert.deepEqual([s.top, s.big, s.line, s.button], ["Jun", "8", "Tuesday, 9:00 to 10:30 AM, Main field", "Save a spot"]);
});

test("nothing posted, a refusal or nonsense leaves the banner as it is", () => {
    for (const bad of [null, undefined, {}, [], [{}], [{ readTime: "x" }], [{ error: { code: 403 } }], [row({ spotsLeft: 0 })], [row({ date: "2027-05-01", spotsLeft: 3 })]]) assert.equal(nextSession(bad, today), null);
});

test("times read the way people say them", () => {
    assert.equal(timeRange("09:00", "10:30"), "9:00 to 10:30 AM");
    assert.equal(timeRange("11:00", "12:30"), "11:00 AM to 12:30 PM");
    assert.equal(timeRange("17:00", ""), "5:00 PM");
    assert.equal(timeRange("", "10:00"), "");
});

test("it asks the app's own database, from today on", () => {
    const id = readFileSync(new URL("../js/firebase.js", import.meta.url), "utf8").match(/projectId:\s*"([^"]+)"/)[1];
    assert.ok(readFileSync(new URL("../js/homeEvents.js", import.meta.url), "utf8").includes(`projects/${id}/`));
    assert.equal(sessionsQuery(today).structuredQuery.where.fieldFilter.value.stringValue, today);
});
