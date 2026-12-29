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

test("a pasted team keeps the number when it comes before the name", async () => {
    const { parseBulk } = await import("../js/playbook/rosterModel.js");
    const short = t => parseBulk(t).map(p => `${p.name}|${p.num}|${p.pos}`);
    for (const t of ["10 Marcus", "#10 Marcus", "10. Marcus", "10) Marcus", "10-Marcus", "10 - Marcus", "#10: Marcus", "10\tMarcus", "10, Marcus", "Marcus 10", "Marcus - 10", "1. Marcus 10"])
        assert.deepEqual(short(t), ["Marcus|10|Any"], t);
    assert.deepEqual(short("10 Marcus MID\n7 Eli\r\nGK Sam 1"), ["Marcus|10|MID", "Eli|7|Any", "Sam|1|GK"]);
    assert.deepEqual(short("10 Marcus, 7 Eli, Sam GK"), ["Marcus|10|Any", "Eli|7|Any", "Sam|null|GK"]);
    assert.deepEqual(short("10, Marcus, MID, 7, Eli"), ["Marcus|10|MID", "Eli|7|Any"]);
    assert.deepEqual(short("Marcus, 10, mid\nEli, 7"), ["Marcus|10|MID", "Eli|7|Any"]);
    assert.deepEqual(short("1. Marcus\n2. Eli\n3. Martin P 15"), ["Marcus|null|Any", "Eli|null|Any", "Martin P|15|Any"]);
    assert.deepEqual(short("10. Marcus\n7. Eli"), ["Marcus|10|Any", "Eli|7|Any"]);
    assert.deepEqual(short("10\nGK\n"), [], "a number alone is not a player");
    assert.deepEqual(short("0 Sam\nMartin M\nAnne-Marie 4"), ["Sam|0|Any", "Martin M|null|Any", "Anne-Marie|4|Any"]);
});

test("names already on the roster, or twice in one paste, are found before they are added", () => {
    const list = [{ id: "r1", name: "Marcus" }, { id: "r2", name: "Martin M" }];
    const { fresh, again } = R.splitRepeats(list, R.parseBulk("marcus 10\nMartin P\nEli\nEli 7\nMartin  M"));
    assert.deepEqual(fresh.map(p => p.name), ["Martin P", "Eli"]);
    assert.deepEqual(again.map(p => p.name), ["marcus", "Eli", "Martin M"]);
    assert.deepEqual(R.addBulk(list, fresh).list.map(p => p.name), ["Marcus", "Martin M", "Martin P", "Eli"]);
});
