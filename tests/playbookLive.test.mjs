import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../js/playbook/liveModel.js";
import { newGame, setSquad, autoPlan } from "../js/playbook/gameModel.js";

const roster = Array.from({ length: 14 }, (_, i) => ({ id: "r" + i, name: "P" + i, num: i + 1, pos: i === 0 ? "GK" : "Any" }));
const game = autoPlan(setSquad(newGame(), roster.map(p => p.id)), roster);
const T0 = 1_000_000;

test("a new clock is ready with the period's full time", () => {
    const l = L.newLive(game, "2027-02-06");
    assert.equal(l.status, "ready");
    assert.equal(L.remaining(l, T0), 30 * 60000);
});

test("start counts down from a deadline; pause and resume keep the time", () => {
    let l = L.start(L.newLive(game, "d"), T0);
    assert.equal(L.remaining(l, T0 + 60000), 29 * 60000);
    l = L.pause(l, T0 + 60000);
    assert.equal(l.status, "paused");
    assert.equal(L.remaining(l, T0 + 999999), 29 * 60000);
    l = L.resume(l, T0 + 500000);
    assert.equal(L.remaining(l, T0 + 560000), 28 * 60000);
});

test("the period is over when time runs out, and the clock never goes negative", () => {
    const l = L.start(L.newLive(game, "d"), T0);
    assert.equal(L.isOver(l, T0 + 29 * 60000), false);
    assert.equal(L.isOver(l, T0 + 31 * 60000), true);
    assert.equal(L.remaining(l, T0 + 40 * 60000), 0);
});

test("adding a minute works running, ready and paused", () => {
    const l = L.start(L.newLive(game, "d"), T0);
    assert.equal(L.remaining(L.addMinute(l, T0), T0), 31 * 60000);
    assert.equal(L.remaining(L.addMinute(L.newLive(game, "d"), T0), T0), 31 * 60000);
    assert.equal(L.remaining(L.addMinute(L.pause(l, T0), T0, -5), T0), 25 * 60000);
});

test("next period resets the clock, and the last one ends the game", () => {
    let l = L.nextPeriod(L.start(L.newLive(game, "d"), T0), game);
    assert.equal(l.period, 1);
    assert.equal(l.status, "ready");
    assert.equal(L.remaining(l, T0), 30 * 60000);
    l = L.nextPeriod(l, game);
    assert.equal(L.isFinal(l), true);
});

test("goals stay between 0 and 99", () => {
    let l = L.newLive(game, "d");
    l = L.goal(l, "us", 1); l = L.goal(l, "us", 1);
    assert.equal(l.us, 2);
    assert.equal(L.goal(l, "them", -1).them, 0);
    assert.equal(L.goal({ ...l, us: 99 }, "us", 1).us, 99);
});

test("changeInto reports who comes off and on at the break, nothing at the start", () => {
    assert.equal(L.changeInto(game, 0), null);
    const c = L.changeInto(game, 1);
    assert.ok(c && c.on.length > 0 && c.off.length === c.on.length);
});

test("a saved clock only fits its own date and a period the game has", () => {
    const l = L.newLive(game, "2027-02-06");
    assert.equal(L.fits(l, "2027-02-06", game), true);
    assert.equal(L.fits(l, "2027-02-07", game), false);
    assert.equal(L.fits({ ...l, period: 3 }, "2027-02-06", game), false);
    assert.equal(L.fits(null, "x", game), false);
});

test("serialize and parse round-trip; bad text is rejected", () => {
    const l = L.start(L.newLive(game, "d"), T0);
    assert.deepEqual(L.parseLive(L.serializeLive(l)), l);
    assert.equal(L.parseLive("nope"), null);
    assert.equal(L.parseLive(JSON.stringify({ v: 2 })), null);
    assert.equal(L.parseLive(JSON.stringify({ v: 1, date: "d", status: "weird", us: 500 })).us, 99);
});

// Live subs and real minutes (2026-12-20)
test("live subs: minutes count only running time, and a sub moves them to the new player", async () => {
    const L = await import("../js/playbook/liveModel.js");
    const G = await import("../js/playbook/gameModel.js");
    const ids = Array.from({ length: 13 }, (_, i) => "p" + (i + 1));
    const roster = ids.map((id, i) => ({ id, name: "N" + i }));
    let g = G.setSquad(G.newGame(), ids);
    g = G.autoPlan(g, roster);
    const t0 = 1_000_000;
    let l = L.newLive(g, "2027-02-01");
    assert.equal(l.onField.length, 11);
    const first = l.onField[0], bench = ids.find(r => !l.onField.includes(r));
    l = L.start(l, t0);
    assert.equal(Math.round(L.playedMs(l, t0 + 10 * 60000, first) / 60000), 10);
    l = L.pause(l, t0 + 10 * 60000);
    // a pause counts for no one
    assert.equal(Math.round(L.playedMs(l, t0 + 20 * 60000, first) / 60000), 10);
    l = L.resume(l, t0 + 20 * 60000);
    l = L.sub(l, t0 + 25 * 60000, first, bench);
    assert.ok(l.onField.includes(bench) && !l.onField.includes(first));
    assert.equal(Math.round(L.playedMs(l, t0 + 30 * 60000, first) / 60000), 15);
    assert.equal(Math.round(L.playedMs(l, t0 + 30 * 60000, bench) / 60000), 5);
    // a saved clock keeps the minutes
    const back = L.parseLive(L.serializeLive(l));
    assert.deepEqual(back.onField, l.onField);
    assert.equal(back.played[first], l.played[first]);
});

test("live clock runs with no lineup and spots fill from the bench", async () => {
    const L = await import("../js/playbook/liveModel.js");
    const G = await import("../js/playbook/gameModel.js");
    let l = L.newLive(G.newGame(), "2027-02-01");
    assert.equal(l.onField.length, 11);
    assert.ok(l.onField.every(x => x === ""));
    l = L.fill(l, 0, 3, "p9");
    assert.equal(l.onField[3], "p9");
    assert.equal(L.fill(l, 0, 4, "p9"), l); // already on
});

import { carryInto } from "../js/playbook/liveModel.js";
test("a sub made at the break survives the next period's planned lineup", () => {
    // Plan: Ava plays both halves, Ivy comes on for Eli. The coach subbed Ava off for Ruby at the break.
    const out = carryInto(["ruby", "eli", "sam"], ["ava", "eli", "sam"], ["ava", "ivy", "sam"]);
    assert.deepEqual(out, ["ruby", "ivy", "sam"]);
});
test("a player who came on early still starts the next period once, and so does everyone planned", () => {
    // Ivy came on for Sam; the plan starts Ivy and Sam: Eli comes off, nobody is on twice (2026-12-29).
    assert.deepEqual(carryInto(["ava", "eli", "ivy"], ["ava", "eli", "sam"], ["ava", "ivy", "sam"]), ["ava", "ivy", "sam"]);
});
test("one early sub doesn't keep a planned starter on the bench", () => {
    // Plan: Cam starts the 2nd half for Ava. Ruby came on for Ava early. Cam still starts.
    assert.deepEqual(carryInto(["ruby", "eli"], ["ava", "eli"], ["cam", "eli"]), ["cam", "eli"]);
});
test("with no changes by the coach the plan's lineup goes in as before", () => {
    assert.deepEqual(carryInto(["a", "b", ""], ["a", "b", ""], ["c", "b", "d"]), ["c", "b", "d"]);
});
