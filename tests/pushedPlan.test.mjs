// A whole plan pushed from a chat (the My Plan connector) on My Plan's week and month.
// Run: npm run test:static
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDay, buildWeek, sportOf } from "../js/weekModel.js";
import { monthGrid, weekTotalsLine } from "../js/monthModel.js";
import { pushedPlan } from "./pushedPlanFixture.mjs";

const inputs = () => ({ plans: [{ ...pushedPlan(), source: "training-plan" }], strength: [], sessions: [], runLog: [] });
const TODAY = "2026-12-14";

test("one day shows the run, the lift and the ride", () => {
    const day = buildDay("2026-12-15", inputs(), TODAY);
    assert.deepEqual(day.items.map(i => [i.kind, i.sportGroup]), [["run", "run"], ["strength", "lift"], ["cross", "bike"]]);
    const [run, lift, ride] = day.items;
    assert.equal(run.miles, 5.5);
    assert.equal(lift.title, "Lower strength");
    assert.equal(lift.detail, "2 exercises · 45 min");
    assert.equal(lift.source.type, "plan-strength");
    assert.equal(ride.title, "Easy spin");
    assert.equal(ride.minutes, 30);
    assert.equal(ride.detail, "30 min");
    assert.equal(ride.miles, 0, "a ride never adds to run miles");
});
test("a lift-only day and a ride-only day", () => {
    const thu = buildDay("2026-12-17", inputs(), TODAY);
    assert.deepEqual(thu.items.map(i => i.sportGroup), ["lift"]);
    assert.equal(thu.items[0].source.strength, true);
    const sun = buildDay("2026-12-20", inputs(), TODAY);
    assert.equal(sun.items.length, 1);
    assert.equal(sun.items[0].title, "Ride");
    assert.equal(sun.items[0].detail, "45 min · 13 mi");
    const wed = buildDay("2026-12-23", inputs(), TODAY);
    assert.equal(wed.items[0].sportGroup, "other");
    assert.equal(wed.items[0].sport, "swim");
});
test("the week's totals: run miles, bike minutes and miles, lifts", () => {
    const w = buildWeek("2026-12-14", inputs(), TODAY);
    assert.equal(w.summary.miles, 18.5);
    assert.deepEqual(w.summary.bike, { planned: 2, done: 0, minutes: 75, miles: 13 });
    assert.equal(w.summary.strength.planned, 2);
    assert.equal(w.summary.other.planned, 0);
    assert.equal(w.context.planName, "Railway 5K");
    assert.equal(w.context.phase, "Base");
});
test("the month: a dot per sport and each row's week totals", () => {
    const g = monthGrid("2026-12-01", inputs(), TODAY);
    const cell = g.weeks.flat().find(c => c.date === "2026-12-15");
    assert.deepEqual(cell.sports, ["run", "lift", "bike"]);
    const row = g.totals.find(t => t.monday === "2026-12-14");
    assert.equal(weekTotalsLine(row), "18.5 mi · 75 min bike · 2 lifts");
    assert.equal(weekTotalsLine(g.totals.find(t => t.monday === "2026-11-30")), "");
});
test("sportOf names a ride from its words when no sport is given", () => {
    assert.equal(sportOf({ kind: "cross", title: "Peloton ride" }), "bike");
    assert.equal(sportOf({ kind: "cross", title: "Yoga" }), "other");
    assert.equal(sportOf({ kind: "session" }), "session");
});
