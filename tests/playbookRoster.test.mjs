import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/playbook/rosterModel.js";

test("a player marked Out is not available, and shared shirt numbers are found", () => {
    const list = [{ id: "a", name: "Ava", num: 7, here: true }, { id: "b", name: "Eli", num: 7, here: true, status: "out" }, { id: "c", name: "Sam", num: 9, here: false }];
    assert.deepEqual(R.available(list).map(p => p.name), ["Ava"]);
    assert.deepEqual(R.duplicateNumbers(list), [{ num: "7", names: ["Ava", "Eli"] }]);
});

test("here today lasts one day; Out stays", async () => {
    const X = await import("../js/playbook/rosterModel.js");
    let list = X.addBulk([], "Ava\nEli\nSam").list;
    list = X.setStatus(X.setHere(list, "r1", false), "r2", "out");
    const text = X.serializeRoster(list, "2027-01-18");
    assert.deepEqual(X.parseRoster(text, "2027-01-18").map(p => p.here), [false, true, true]);
    const next = X.parseRoster(text, "2027-01-19");
    assert.deepEqual(next.map(p => p.here), [true, true, true]);
    assert.deepEqual(X.available(next).map(p => p.name), ["Ava", "Sam"]);
    // Saving again the same day keeps the day it was set; unchecking again later starts a new one.
    assert.equal(X.serializeRoster(X.parseRoster(text, "2027-01-18"), "2027-01-19"), text);
    const again = X.serializeRoster(X.setHere(next, "r1", false), "2027-01-19");
    assert.equal(X.parseRoster(again, "2027-01-19")[0].here, false);
});
