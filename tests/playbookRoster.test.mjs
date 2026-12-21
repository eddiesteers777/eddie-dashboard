import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/playbook/rosterModel.js";

test("a player marked Out is not available, and shared shirt numbers are found", () => {
    const list = [{ id: "a", name: "Ava", num: 7, here: true }, { id: "b", name: "Eli", num: 7, here: true, status: "out" }, { id: "c", name: "Sam", num: 9, here: false }];
    assert.deepEqual(R.available(list).map(p => p.name), ["Ava"]);
    assert.deepEqual(R.duplicateNumbers(list), [{ num: "7", names: ["Ava", "Eli"] }]);
});
