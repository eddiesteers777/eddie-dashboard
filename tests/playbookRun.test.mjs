import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/playbook/runModel.js";

const plan = [{ name: "Warm-up", minutes: 10 }, { name: "Rondo", minutes: 12 }, { name: "Squares", minutes: 15 }];
const M = 60000;

test("a new run starts ready on the first activity with its full time", () => {
    const r = R.newRun(plan, "Tue", 1000);
    assert.equal(r.active, 0); assert.equal(r.status, "ready");
    assert.equal(R.remaining(r, 5000), 10 * M);
});
test("the timer is a deadline: time keeps passing while the page is closed", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    assert.equal(R.remaining(r, 3 * M), 7 * M);
    const back = R.parseRun(R.serializeRun(r));
    assert.equal(R.remaining(back, 9 * M), 1 * M);
});
test("pause freezes the time and resume continues from it", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    r = R.pause(r, 4 * M);
    assert.equal(R.remaining(r, 99 * M), 6 * M);
    r = R.resume(r, 100 * M);
    assert.equal(R.remaining(r, 101 * M), 5 * M);
});
test("Done checks the activity off and starts the next one with its own time", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    r = R.complete(r, 8 * M);
    assert.deepEqual(r.done, [true, false, false]);
    assert.equal(r.active, 1); assert.equal(r.status, "running");
    assert.equal(R.remaining(r, 8 * M), 12 * M);
});
test("finishing the last activity ends the run", () => {
    let r = R.start(R.newRun([{ name: "A", minutes: 5 }], "t", 0), 0);
    r = R.complete(r, M);
    assert.ok(R.isFinished(r)); assert.equal(r.status, "finished"); assert.equal(R.remaining(r, 2 * M), 0);
});
test("+1 min adds time whether running or paused, and over time shows negative", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    r = R.addMinute(r, M);
    assert.equal(R.remaining(r, M), 10 * M);
    assert.equal(R.clock(R.remaining(r, 11 * M + 20000)), "-0:20");
    const p = R.addMinute(R.pause(r, 2 * M), 2 * M);
    assert.equal(R.remaining(p, 50 * M), 10 * M);
});
test("skip is not a check: the activity stays unchecked and is not stacked later", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    r = R.skip(r, M);
    assert.equal(r.done[0], false); assert.equal(r.skipped[0], true); assert.equal(r.active, 1);
    r = R.complete(R.complete(r, 2 * M), 3 * M);
    assert.ok(R.isFinished(r)); assert.equal(R.doneCount(r), 2);
});
test("Back and Next move between open activities without checking anything", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    r = R.step(r, 1, M);
    assert.equal(r.active, 1); assert.equal(r.done.some(Boolean), false);
    r = R.step(r, -1, 2 * M);
    assert.equal(r.active, 0);
    assert.equal(R.step(r, -1, 3 * M).active, 0);
});
test("undo ticks a finished activity back open", () => {
    let r = R.complete(R.start(R.newRun([{ name: "A", minutes: 5 }], "t", 0), 0), M);
    r = R.undo(r, 0, 2 * M);
    assert.equal(r.done[0], false); assert.equal(r.active, 0);
});
test("restarting resets the active activity", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    r = R.restartActive(R.addMinute(r, M), 5 * M);
    assert.equal(r.status, "ready"); assert.equal(R.remaining(r, 6 * M), 10 * M);
});
test("clock formats minutes and seconds", () => {
    assert.equal(R.clock(9 * M + 42000), "9:42"); assert.equal(R.clock(0), "0:00"); assert.equal(R.clock(15 * M), "15:00");
});
test("used() runs 0 to 1 for the ring", () => {
    const r = R.start(R.newRun(plan, "t", 0), 0);
    assert.equal(R.used(r, 0), 0); assert.equal(R.used(r, 5 * M), 0.5); assert.equal(R.used(r, 99 * M), 1);
});
test("parseRun rejects junk and repairs bad numbers", () => {
    assert.equal(R.parseRun("nope"), null); assert.equal(R.parseRun(JSON.stringify({ v: 2 })), null);
    const r = R.parseRun(JSON.stringify({ v: 1, title: "x", items: [{ name: "A", minutes: 99999 }, { name: 5 }], done: [false], active: 7 }));
    assert.equal(r.items.length, 1); assert.equal(r.items[0].minutes, 90); assert.equal(r.active, 0);
});
test("empty plan makes an empty run that is not 'finished'", () => {
    const r = R.newRun([], "t", 0);
    assert.equal(R.isFinished(r), false); assert.equal(r.active, -1);
});

// Setup and coaching points ride along with each activity (2026-12-20)
test("a run keeps each drill's setup and up to three coaching points, and they survive a reload", async () => {
    const R = await import("../js/playbook/runModel.js");
    const r = R.newRun([{ name: "Rondo", minutes: 12, setup: "10x10 yd box, 4 outside, 1 in.", points: ["Open body", "Two touches", "Move after the pass", "extra"] }, { name: "Scrimmage", minutes: 20 }], "Tue", 0);
    assert.equal(r.items[0].setup, "10x10 yd box, 4 outside, 1 in.");
    assert.deepEqual(r.items[0].points, ["Open body", "Two touches", "Move after the pass"]);
    assert.equal(r.items[1].setup, undefined);
    const back = R.parseRun(R.serializeRun(r));
    assert.deepEqual(back.items[0].points, r.items[0].points);
});

test("fillDetails: a run saved before setup/points gets them from the drill library by name", async () => {
    const R = await import("../js/playbook/runModel.js");
    const old = R.newRun([{ name: "Passing squares", minutes: 12 }, { name: "Mystery drill", minutes: 5 }, { name: "Rondo", minutes: 8, setup: "Own setup" }], "Practice", 0);
    const drills = [
        { name: "Passing squares", setup: "A 15x15 grid, four cones.", points: ["Open body", "Pass to the far foot"] },
        { name: "Rondo", setup: "Library setup", points: ["Library point"] },
    ];
    const r = R.fillDetails(old, drills);
    assert.equal(r.items[0].setup, "A 15x15 grid, four cones.");
    assert.deepEqual(r.items[0].points, ["Open body", "Pass to the far foot"]);
    assert.equal(r.items[1].setup, undefined, "no library match stays as it was");
    assert.equal(r.items[2].setup, "Own setup", "an item that already has details is kept");
    assert.equal(r.items[2].points, undefined);
    assert.equal(R.fillDetails(r, drills), r, "nothing to fill returns the same run");
    assert.deepEqual(R.parseRun(R.serializeRun(r)).items[0].points, ["Open body", "Pass to the far foot"]);
});

// ---- drag to reorder, up next, end time, came back (2026-12-20) ----
const five = [{ name: "A", minutes: 10 }, { name: "B", minutes: 15 }, { name: "C", minutes: 15 }, { name: "D", minutes: 20 }, { name: "E", minutes: 5 }];
test("moving a later activity keeps the one running now and its checks in place", () => {
    let r = R.start(R.newRun(five, "t", 0), 0);
    r = R.complete(r, 10 * M); // A done, B running
    const m = R.move(r, 3, 2); // D above C
    assert.deepEqual(m.items.map(i => i.name), ["A", "B", "D", "C", "E"]);
    assert.equal(m.active, 1); assert.equal(m.done[0], true); assert.equal(m.endAt, r.endAt);
    assert.equal(R.upNext(m), 2);
});
test("a drop above the running activity or done ones lands just after them", () => {
    let r = R.complete(R.start(R.newRun(five, "t", 0), 0), 10 * M);
    const m = R.move(r, 4, 0);
    assert.deepEqual(m.items.map(i => i.name), ["A", "B", "E", "C", "D"]);
    assert.equal(m.active, 1);
});
test("done and running activities can't be dragged", () => {
    const r = R.complete(R.start(R.newRun(five, "t", 0), 0), 10 * M);
    assert.equal(R.move(r, 0, 3), r); assert.equal(R.move(r, 1, 3), r);
    assert.equal(R.canMove(r, 2), true); assert.equal(R.canMove(r, 1), false);
});
test("extra minutes travel with the activity that was moved", () => {
    let r = R.start(R.newRun(five, "t", 0), 0);
    r = R.goTo(r, 3, 0); r = R.addMinute(r, 0, 2); r = R.goTo(r, 0, 0);
    const m = R.move(r, 3, 1);
    assert.equal(m.items[1].name, "D"); assert.equal(m.extra[1], 2);
});
test("before the start, every open activity can move except the one that is up", () => {
    const r = R.newRun(five, "t", 0);
    const m = R.move(r, 4, 1);
    assert.deepEqual(m.items.map(i => i.name), ["A", "E", "B", "C", "D"]);
    assert.equal(m.active, 0);
});
test("end time counts what is left of this activity plus every open one after it", () => {
    let r = R.start(R.newRun(five, "t", 0), 0);
    assert.equal(R.endsAt(r, 4 * M), 65 * M);
    r = R.skip(r, 4 * M); // A skipped at 4 min, B starts
    assert.equal(R.endsAt(r, 4 * M), 4 * M + 55 * M);
    assert.equal(R.endsAt(R.complete(R.complete(R.complete(R.complete(r, 0), 0), 0), 0), 0), 0);
});
test("over by: how long the running activity has gone past its time", () => {
    const r = R.start(R.newRun(five, "t", 0), 0);
    assert.equal(R.overBy(r, 5 * M), 0);
    assert.equal(R.overBy(r, 11 * M + 20000), M + 20000);
    assert.equal(R.overBy(R.pause(r, 2 * M), 30 * M), 0);
});
test("the chime setting is on by default and survives a reload", () => {
    const r = R.newRun(five, "t", 0);
    assert.equal(r.sound, true);
    assert.equal(R.parseRun(R.serializeRun(R.setSound(r, false))).sound, false);
    assert.equal(R.parseRun(R.serializeRun(r)).sound, true);
});

import { reorderPractice } from "../js/playbook/runModel.js";
test("a reorder on the field goes back to the plan by drill", () => {
    const practice = { title: "T", items: [{ drillId: "a", minutes: 10 }, { drillId: "b", minutes: 15 }, { drillId: "c", minutes: 5 }, { drillId: "z", minutes: 5 }] };
    const run = { items: [{ drillId: "a" }, { drillId: "c" }, { drillId: "b" }] };
    assert.deepEqual(reorderPractice(practice, run).items.map(i => i.drillId), ["a", "c", "b", "z"]);
    assert.equal(reorderPractice(practice, { items: practice.items }), practice); // same order: unchanged
});

// ---- the practice fixes (2026-12-28) ----
const drill = (id, minutes = 10) => ({ drillId: id, name: id.toUpperCase(), minutes });
const runOf = (ids, src, at = 0) => ({ ...R.newRun(ids.map(x => (typeof x === "string" ? drill(x) : drill(...x))), "Tue", at), src });
const H = 60 * M;

test("Next then Back gives the drill the time it had left, not its full time", () => {
    let r = R.start(R.newRun([{ name: "A", minutes: 25 }, { name: "B", minutes: 10 }], "t", 0), 0);
    r = R.step(r, 1, 10 * M);
    r = R.step(r, -1, 11 * M);
    assert.equal(R.remaining(r, 11 * M), 15 * M);
    assert.equal(R.remaining(R.step(r, 1, 12 * M), 12 * M), 9 * M, "the other one kept its time too");
    const back = R.parseRun(R.serializeRun(R.step(r, 1, 12 * M)));
    assert.equal(R.remaining(R.goTo(back, 0, 20 * M), 20 * M), 14 * M, "it survives a reload");
});
test("a drill that had run out starts again with its full time", () => {
    let r = R.start(R.newRun(plan, "t", 0), 0);
    r = R.goTo(R.step(r, 1, 12 * M), 0, 13 * M);
    assert.equal(R.remaining(r, 13 * M), 10 * M);
});
test("moving while paused keeps the time, and Start picks it up", () => {
    let r = R.pause(R.start(R.newRun(plan, "t", 0), 0), 4 * M);
    r = R.step(R.step(r, 1, 5 * M), -1, 6 * M);
    assert.equal(r.status, "ready");
    assert.equal(R.remaining(R.parseRun(R.serializeRun(r)), 0), 6 * M);
    assert.equal(R.remaining(R.start(r, 7 * M), 7 * M), 6 * M);
});
test("a skipped or passed-over warm-up never comes up again after the cool-down", () => {
    let r = R.skip(R.newRun(plan, "t", 0), 0);
    assert.equal(r.status, "ready", "skipping before Start doesn't start the clock");
    assert.equal(r.active, 1);
    r = R.complete(R.complete(R.start(r, 0), M), 2 * M);
    assert.ok(R.isFinished(r)); assert.deepEqual(r.skipped, [true, false, false]);
    let j = R.goTo(R.start(R.newRun(plan, "t", 0), 0), 2, M);
    assert.equal(R.endsAt(j, M), 16 * M, "the ones passed over don't count toward the end time");
    j = R.complete(j, 2 * M);
    assert.ok(R.isFinished(j));
    assert.equal(R.goTo(j, 1, 3 * M).active, 1, "but a tap still runs one");
});
test("a run belongs to the day it was started", () => {
    const mon = new Date(2027, 0, 4, 20).getTime(), tue = new Date(2027, 0, 5, 15, 30).getTime();
    const r = R.newRun(plan, "t", mon);
    assert.equal(R.isStale(r, tue), true);
    assert.equal(R.isStale(R.start(r, tue), tue + H), false);
    const late = R.start(R.newRun(plan, "t", 0), new Date(2027, 0, 4, 22, 30).getTime());
    assert.equal(R.isStale(late, new Date(2027, 0, 5, 0, 20).getTime()), false, "past midnight is still tonight");
});
test("opening Run practice: carry on, take today's plan, or ask", () => {
    const now = new Date(2027, 0, 5, 16).getTime();
    const going = R.complete(R.start(runOf(["a", "b", "c"], "p1", now), now), now + M);
    assert.deepEqual(R.openRun(going, runOf(["a", "b", "c"], "p1"), true, now + 2 * M).run, going, "Run practice again carries on");
    assert.equal(R.openRun(going, runOf(["x"], "p2"), true, now + 2 * M).instead.src, "p2", "another plan asks first");
    assert.equal(R.openRun(going, runOf(["x"], "p2"), false, now + 2 * M).run.src, "p1");
    const old = { ...going, startedAt: now - 24 * H };
    assert.equal(R.openRun(old, runOf(["x"], "p2"), false, now).run.src, "p2", "yesterday's run gives way to today's plan");
    assert.equal(R.openRun(old, null, false, now).run, null);
    const ready = runOf(["a"], "p1", now);
    assert.equal(R.openRun(ready, runOf(["x"], "p2"), true, now).run.src, "p2", "one that never started is just replaced");
});
test("a draft for tomorrow is not the draft being run", () => {
    assert.equal(R.samePlan(runOf(["a", "b", "c", "d"], "draft"), runOf(["a", "b", "x"], "draft")), true);
    assert.equal(R.samePlan(runOf(["a", "b", "c", "d"], "draft"), runOf(["a", "x", "y"], "draft")), false);
    assert.equal(R.samePlan(runOf(["a", "b"], "draft"), runOf(["a", "b"], "p1")), false);
});
test("a plan changed mid-practice: done and running stay, the rest follows the plan", () => {
    let r = R.complete(R.start(runOf(["a", "b", "c", "d"], "p1"), 0), 5 * M); // a done, b running from 5
    r = { ...r, extra: [0, 0, 3, 0] };
    const n = R.followPlan(r, runOf(["b", ["d", 20], "e", "c"], "p1"));
    assert.deepEqual(n.items.map(i => i.drillId), ["a", "b", "d", "e", "c"]);
    assert.deepEqual(n.done, [true, false, false, false, false]);
    assert.equal(n.active, 1); assert.equal(n.items[2].minutes, 20); assert.deepEqual(n.extra, [0, 0, 0, 0, 3]);
    assert.equal(R.remaining(n, 6 * M), R.remaining(r, 6 * M), "the running clock doesn't move");
    const cut = R.followPlan(r, runOf(["a", ["b", 6], "d"], "p1"));
    assert.deepEqual(cut.items.map(i => i.drillId), ["a", "b", "d"]);
    assert.equal(R.remaining(cut, 6 * M), 5 * M, "new minutes on the running drill move its clock");
    assert.equal(R.followPlan(r, runOf(["a", "b", "c", "d"], "p1")), r, "no change gives the same run");
});
test("a drill planned twice and a drill skipped keep their own state", () => {
    let r = R.skip(R.start(runOf(["a", "b", "a", "c"], "p1"), 0), M);
    const n = R.followPlan(r, runOf(["a", "b", "a", "c", "e"], "p1"));
    assert.deepEqual(n.items.map(i => i.drillId), ["a", "b", "a", "c", "e"]);
    assert.deepEqual(n.skipped, [true, false, false, false, false]); assert.equal(n.active, 1);
});
