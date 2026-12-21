import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../js/playbook/conditioningModel.js";

test("an exercise needs a name and a work time", () => {
    assert.equal(C.cleanExercise({ name: "", work: 30 }), null);
    assert.equal(C.cleanExercise({ name: "Shuttles", work: 0 }), null);
    assert.deepEqual(C.cleanExercise({ name: " Shuttles ", work: "30", rest: "15", rounds: "4" }), { name: "Shuttles", rounds: 4, work: 30, rest: 15 });
    assert.deepEqual(C.cleanExercise({ name: "Plank", work: 45 }), { name: "Plank", rounds: 1, work: 45, rest: 0 });
});

test("limits are enforced", () => {
    assert.equal(C.cleanExercise({ name: "x", work: 9999, rounds: 99, rest: 9999 }).work, 600);
    assert.equal(C.cleanExercise({ name: "x", work: 9999, rounds: 99, rest: 9999 }).rounds, 30);
    assert.equal(C.cleanBlock(Array.from({ length: 20 }, (_, i) => ({ name: "e" + i, work: 10 }))).length, C.MAX_EXERCISES);
    assert.deepEqual(C.cleanBlock("nope"), []);
});

test("phases alternate work and rest, and skip the rest after the very last round", () => {
    const ph = C.phases([{ name: "A", work: 30, rest: 10, rounds: 2 }, { name: "B", work: 20, rest: 5, rounds: 1 }]);
    assert.deepEqual(ph.map(p => `${p.kind}:${p.seconds}`), ["work:30", "rest:10", "work:30", "rest:10", "work:20"]);
    assert.equal(C.totalSeconds([{ name: "A", work: 30, rest: 10, rounds: 2 }, { name: "B", work: 20, rest: 5, rounds: 1 }]), 100);
    assert.deepEqual(C.phases([]), []);
});

test("position in time", () => {
    const ph = C.phases([{ name: "A", work: 30, rest: 10, rounds: 2 }]);
    assert.equal(C.at(0, ph).phase.kind, "work");
    assert.equal(C.at(0, ph).left, 30);
    assert.equal(C.at(29.5, ph).left, 1);
    assert.equal(C.at(30, ph).phase.kind, "rest");
    assert.equal(C.at(40, ph).phase.round, 2);
    assert.equal(C.at(70, ph).done, true);
    assert.equal(C.clock(75), "1:15");
});

test("save and load round trip; junk is empty", () => {
    const b = [{ name: "A", work: 30, rest: 10, rounds: 2 }];
    assert.deepEqual(C.parse(C.serialize(b)), b);
    assert.deepEqual(C.parse("x"), []);
});

test("Day 1 pack lists the chosen tests and no standards", () => {
    const names = C.DAY_ONE_ITEMS.map(i => i.name.toLowerCase()).join(" ");
    assert.match(names, /1 mile/);
    assert.match(names, /beep test/);
    assert.ok(C.DAY_ONE_ITEMS.every(i => i.minutes > 0 && i.minutes <= 90));
    assert.ok(!/pass|fail|standard|minimum/.test(JSON.stringify(C.DAY_ONE_ITEMS).toLowerCase()));
});

// 2026-12-21: a block for each day, the team's effort log and a run that survives a reload.
test("blocks by day: v1 becomes every day, v2 round trips and keeps Monday as block", () => {
    const one = [{ name: "A", work: 30, rest: 10, rounds: 2 }];
    const d = C.parseDays(C.serialize(one));
    assert.deepEqual(d.mon, one); assert.deepEqual(d.sat, one);
    d.tue = [{ name: "B", work: 20, rest: 0, rounds: 1 }];
    const text = C.serializeDays(d), back = C.parseDays(text);
    assert.deepEqual(back.tue, d.tue); assert.deepEqual(back.mon, one);
    assert.deepEqual(JSON.parse(text).block, one, "older versions still read Monday");
    assert.deepEqual(C.parse(text), one);
    assert.deepEqual(C.parseDays("junk"), C.emptyDays());
});

test("day key for a date; Sunday reads as Monday", () => {
    assert.equal(C.dayKeyFor("2027-01-05"), "tue");
    assert.equal(C.dayKeyFor("2027-01-09"), "sat");
    assert.equal(C.dayKeyFor("2027-01-10"), "mon");
    assert.equal(C.dayKeyFor("nope"), "mon");
});

test("effort log: one entry per day, limits, later save wins", () => {
    let l = C.setEffort([], { d: "2027-01-05", m: 32, e: 7, at: 1 });
    l = C.setEffort(l, { d: "2027-01-04", m: 30, e: 6, at: 2 });
    assert.deepEqual(l.map(x => x.d), ["2027-01-04", "2027-01-05"]);
    l = C.setEffort(l, { d: "2027-01-05", m: 40, e: 8, at: 3 });
    assert.equal(l.length, 2); assert.equal(C.loadOf(C.effortOn(l, "2027-01-05")), 320);
    assert.equal(C.setEffort(l, { d: "2027-01-06", m: 0, e: 5 }), l, "no minutes is not saved");
    assert.equal(C.setEffort(l, { d: "2027-01-06", m: 30, e: 11 }), l, "effort stops at 10");
    assert.equal(C.setEffort(l, { d: "2027-01-06", m: 30, e: 0 }).length, 3, "0 is a real answer");
    assert.deepEqual(C.parseEffort(C.serializeEffort(l)), l);
    assert.deepEqual(C.parseEffort("x"), []);
    assert.deepEqual(C.removeEffort(l, "2027-01-04").map(x => x.d), ["2027-01-05"]);
});

test("effort merge keeps every day; the later save wins a clash", () => {
    const a = [{ d: "2027-01-04", m: 30, e: 6, at: 5 }, { d: "2027-01-05", m: 30, e: 5, at: 1 }];
    const b = [{ d: "2027-01-05", m: 32, e: 7, at: 9 }, { d: "2027-01-07", m: 20, e: 4, at: 2 }];
    const m = C.mergeEffort(a, b);
    assert.deepEqual(m.map(x => `${x.d}:${x.e}`), ["2027-01-04:6", "2027-01-05:7", "2027-01-07:4"]);
});

test("week totals run Monday to Sunday", () => {
    const l = [{ d: "2027-01-04", m: 30, e: 6, at: 1 }, { d: "2027-01-05", m: 32, e: 7, at: 1 }, { d: "2027-01-10", m: 10, e: 1, at: 1 }, { d: "2027-01-11", m: 99, e: 9, at: 1 }];
    const w = C.weekOf(l, "2027-01-06");
    assert.deepEqual(w.days.map(d => d.load), [180, 224, 0, 0, 0, 0]);
    assert.equal(w.total, 414); assert.equal(w.logged, 3);
    assert.equal(C.weekOf(l, "2027-01-10").total, 414, "Sunday is in the week before");
    assert.equal(C.weekOf([], "2027-01-06").total, 0);
    assert.equal(C.minutesFor(1915), 32); assert.equal(C.minutesFor(5), 1);
});

test("a run survives a reload, pauses and resumes, and expires", () => {
    const now = 1_000_000_000;
    const r = { day: "tue", date: "2027-01-05", block: [{ name: "A", work: 30, rest: 10, rounds: 2 }], startedAt: now - 50_000, pausedAt: 0 };
    const back = C.parseRun(C.serializeRun(r), now);
    assert.equal(C.runElapsed(back, now), 50);
    const p = C.pauseRun(back, now);
    assert.equal(C.runElapsed(p, now + 60_000), 50, "paused time does not count");
    const q = C.resumeRun(p, now + 60_000);
    assert.equal(C.runElapsed(q, now + 70_000), 60);
    assert.equal(C.parseRun(C.serializeRun(r), now + C.RUN_MAX_AGE_MS + 60_000), null);
    assert.equal(C.parseRun("x", now), null);
    assert.equal(C.parseRun(C.serializeRun({ ...r, block: [] }), now), null);
});

test("weeks back: Monday weeks, oldest first, empty weeks are 0", () => {
    const l = [{ d: "2027-01-04", m: 30, e: 6, at: 1 }, { d: "2027-01-12", m: 20, e: 5, at: 1 }];
    const w = C.weeksBack(l, "2027-01-13", 3);
    assert.deepEqual(w.map(x => x.mon), ["2026-12-28", "2027-01-04", "2027-01-11"]);
    assert.deepEqual(w.map(x => x.total), [0, 180, 100]);
});
