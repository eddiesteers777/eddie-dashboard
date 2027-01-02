import test from "node:test";
import assert from "node:assert/strict";
import { heroFrame, lineNumbers, revealSteps, deckCovered } from "../js/homeTopModel.js";

test("hero frame starts flat and always covers its drift", () => {
    const a = heroFrame(0, 800);
    assert.equal(a.inset.side, 0); assert.equal(a.photoY, 0);
    for (let i = 0; i <= 20; i++) {
        const f = heroFrame(i / 20, 800);
        assert.ok((f.scale - 1) / 2 * 800 >= f.photoY - 0.001);
    }
});
test("lines are grouped by top offset", () => {
    assert.deepEqual(lineNumbers([10, 10, 11, 40, 40, 70]), [0, 0, 0, 1, 1, 2]);
});
test("gold words come after every plain word", () => {
    const lines = [0, 0, 1, 1, 2, 2], gold = [false, false, false, true, true, true];
    assert.deepEqual(revealSteps(lines, gold), [0, 0, 1, 2, 3, 3]);
});
test("deck cover runs 0..1 and is clamped", () => {
    assert.equal(deckCovered(0, 1000, 300), 0);
    assert.equal(deckCovered(850, 1000, 300), 0.5);
    assert.equal(deckCovered(5000, 1000, 300), 1);
});
