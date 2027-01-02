import test from "node:test";
import assert from "node:assert/strict";
import { clamp01, progressAt, reachedAt, virtualKeys, nearestIndex } from "../js/publicMotionMath.js";

test("clamp01 and progressAt stay within 0..1 and follow the line both ways", () => {
    assert.equal(clamp01(-3), 0); assert.equal(clamp01(7), 1);
    assert.equal(progressAt(100, 200, 50), 0);
    assert.equal(progressAt(100, 200, 150), 0.5);
    assert.equal(progressAt(100, 200, 999), 1);
    assert.equal(progressAt(100, 100, 100), 1);
});
test("reachedAt gives the last key passed, so a flick never leaves a hole", () => {
    const keys = [100, 200, 300];
    assert.equal(reachedAt(keys, 50), -1);
    assert.equal(reachedAt(keys, 200), 1);
    assert.equal(reachedAt(keys, 5000), 2);
});
test("virtualKeys ascend inside the box", () => {
    const k = virtualKeys(1000, 400, 3);
    assert.ok(k[0] >= 1000 && k[2] <= 1400 && k[0] < k[1] && k[1] < k[2]);
});
test("nearestIndex picks the middle card and does not flicker", () => {
    const mids = [300, 900, 1500];
    assert.equal(nearestIndex(mids, 880, -1, 48), 1);
    assert.equal(nearestIndex(mids, 590, 0, 48), 0);   // nearly halfway: stay
    assert.equal(nearestIndex(mids, 700, 0, 48), 1);   // clearly closer: switch
});
