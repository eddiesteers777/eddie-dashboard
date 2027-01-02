import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUESTIONS, nextQuestion, pick, WHY } from "../js/packageModel.js";

test("running or strength is online coaching after one tap", () => {
    assert.equal(nextQuestion({ what: "run" }), null);
    assert.equal(pick({ what: "run" }), "online");
});
test("soccer asks who, what, then how, and matches the choice", () => {
    assert.equal(nextQuestion({}).id, "who");
    assert.equal(nextQuestion({ who: "child" }).id, "what");
    assert.equal(nextQuestion({ who: "child", what: "soccer" }).id, "how");
    for (const how of ["solo", "group", "camp"]) {
        const a = { who: "child", what: "soccer", how };
        assert.equal(nextQuestion(a), null);
        assert.equal(pick(a), how);
    }
    assert.equal(pick({ who: "me", what: "soccer" }), null);
});
test("every answer has a card on packages.html and no price is written here", () => {
    const html = readFileSync(new URL("../packages.html", import.meta.url), "utf8");
    for (const k of Object.keys(WHY)) assert.ok(html.includes(`data-pkg="${k}"`), k);
    for (const t of Object.values(WHY)) assert.ok(!/\$\d/.test(t));
    assert.equal(QUESTIONS.length, 3);
});
