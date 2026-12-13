// Unit tests for js/planKeep.js (keep a plan as written on Activate). Run: npm run test:static
import { test } from "node:test";
import assert from "node:assert/strict";
import { keepsAsWritten, isPushedPlan, planForActivation } from "../js/planKeep.js";

const stored = { weeks: [{ week: 1, startDate: "2026-12-14", days: [{ date: "2026-12-14", type: "easy", miles: 4, session: "Easy 4" }] }] };
const fresh = { weeks: [{ week: 1, startDate: "2026-12-14", days: [{ date: "2026-12-14", type: "easy", miles: 8, session: "Easy Aerobic Run" }] }] };
const generate = settings => ({ generatedPlan: { ...fresh, from: settings.name }, warnings: ["note"] });

test("a pushed or connector-edited plan keeps its stored days on Activate", () => {
    const plan = { keepAsWritten: true, origin: "pushed", settings: { name: "x" }, generatedPlan: stored };
    const r = planForActivation(plan, generate);
    assert.equal(r.kept, true);
    assert.equal(r.generatedPlan, stored);
    assert.deepEqual(r.warnings, []);
    assert.equal(isPushedPlan(plan), true);
});
test("a day edited in the app also keeps the plan as written", () => {
    const edited = structuredClone(stored);
    edited.weeks[0].days[0].edited = true;
    assert.equal(keepsAsWritten({ generatedPlan: edited }), true);
});
test("any other plan is still built from its settings", () => {
    const r = planForActivation({ settings: { name: "Winter" }, generatedPlan: stored }, generate);
    assert.equal(r.kept, false);
    assert.equal(r.generatedPlan.from, "Winter");
    assert.deepEqual(r.warnings, ["note"]);
    assert.equal(isPushedPlan({}), false);
});
test("keepAsWritten with no stored weeks builds from settings", () => {
    assert.equal(keepsAsWritten({ keepAsWritten: true, generatedPlan: { weeks: [] } }), false);
    assert.equal(planForActivation({ keepAsWritten: true, settings: { name: "y" } }, generate).generatedPlan.from, "y");
});
