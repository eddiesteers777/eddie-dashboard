// Catch up on My Plan: past workouts not ticked yet, on one screen (js/weekModel.js catchUpDays).
// Run: npm run test:static
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catchUpDays, canMarkDone } from "../js/weekModel.js";
import { pushedPlan } from "./pushedPlanFixture.mjs";

const inputs = plan => ({ plans: [{ ...(plan || pushedPlan()), source: "training-plan" }], strength: [], sessions: [], runLog: [] });
const AFTER = "2026-12-21"; // the Monday after the fixture's first week

test("lists every past day with workouts not done, oldest first, and leaves out today and rest days", () => {
    const days = catchUpDays(inputs(), AFTER);
    assert.deepEqual(days.map(d => d.date), ["2026-12-14", "2026-12-15", "2026-12-17", "2026-12-19", "2026-12-20"]);
    assert.deepEqual(days.find(d => d.date === "2026-12-15").items.map(i => i.kind), ["run", "strength", "cross"]);
    assert.ok(days.every(d => d.date < AFTER));
});

test("done and skipped workouts drop out", () => {
    const plan = pushedPlan();
    const w = plan.generatedPlan.weeks[0];
    w.days.find(d => d.date === "2026-12-14").completed = true;
    w.days.find(d => d.date === "2026-12-15").strengthCompleted = true;
    w.days.find(d => d.date === "2026-12-19").skipped = true;
    const days = catchUpDays(inputs(plan), AFTER);
    assert.ok(!days.some(d => d.date === "2026-12-14"));
    assert.deepEqual(days.find(d => d.date === "2026-12-15").items.map(i => i.kind), ["run", "cross"]);
    assert.ok(!days.some(d => d.date === "2026-12-19"));
});

test("looks back only as far as asked", () => {
    assert.deepEqual(catchUpDays(inputs(), AFTER, { days: 2 }).map(d => d.date), ["2026-12-19", "2026-12-20"]);
    assert.equal(catchUpDays(inputs(), "2026-12-14").length, 0, "nothing before the plan starts");
});

test("a lift on your own plan's run day can be ticked; a coach's is done by its log", () => {
    const lift = { kind: "strength", fromCoach: false, source: { type: "plan-strength" } };
    assert.equal(canMarkDone(lift), true);
    assert.equal(canMarkDone({ ...lift, fromCoach: true }), false);
    assert.equal(canMarkDone({ kind: "run", source: { type: "plan" }, actual: { rpe: 5 } }), false);
    assert.equal(canMarkDone({ kind: "run", source: { type: "planned" } }), false);
});

test("My Plan shows the Catch up banner and screen, and the week view uses the same done rule", () => {
    const page = readFileSync(new URL("../js/myPlan.js", import.meta.url), "utf8");
    assert.ok(page.includes('data-act="catchup"') && page.includes('data-act="catchup-all"') && page.includes('data-act="catchup-back"'));
    assert.ok(page.includes("catchUpDays(inputs, today)"));
    const view = readFileSync(new URL("../js/weekView.js", import.meta.url), "utf8");
    assert.ok(view.includes("export const canToggle = canMarkDone;"));
});
