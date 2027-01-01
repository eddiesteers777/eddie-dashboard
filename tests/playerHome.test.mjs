import test from "node:test";
import assert from "node:assert/strict";
import { isPlayerOnly, playerAttention, playerSessions, whenDay, lastLine, playerHomework } from "../js/playerHome.js";

const at = (d, t) => new Date(`${d}T${t}:00`).getTime();
const NOON = at("2026-12-31", "12:00");
const booking = (id, dates, o = {}) => ({ id, status: "approved", clientUid: "leo", slotId: id, startTime: "17:00", endTime: "18:30", label: "Thursday group", sessionType: "soccer", dates, logs: {}, ...o });

test("only soccer and nothing else gets this page", () => {
    assert.equal(isPlayerOnly(["soccer_group"]), true);
    assert.equal(isPlayerOnly(["soccer_group", "soccer_1on1"]), true);
    for (const s of [["soccer_group", "running"], ["soccer_1on1", "online_coaching"], ["strength"], [], undefined]) assert.equal(isPlayerOnly(s), false);
});

test("a session is next until it ends, then it is last", () => {
    const r = [booking("g", ["2026-12-17", "2026-12-31", "2027-01-07"])];
    assert.equal(playerSessions(r, NOON).next.date, "2026-12-31");
    assert.equal(playerSessions(r, at("2026-12-31", "18:00")).next.date, "2026-12-31", "still on");
    const after = playerSessions(r, at("2026-12-31", "18:31"));
    assert.equal(after.next.date, "2027-01-07");
    assert.deepEqual(after.last.map(s => s.date), ["2026-12-31", "2026-12-17"]);
});

test("cancelled sessions are left out, requests too, and two kids on one login are one session", () => {
    const log = { bookingId: "g", date: "2026-12-31", status: "late-cancel" };
    assert.equal(playerSessions([booking("g", ["2026-12-31"], { logs: { "2026-12-31": log } })], NOON).next, null);
    assert.equal(playerSessions([booking("g", ["2026-12-31"], { status: "requested" })], NOON).next, null);
    const two = [booking("a", ["2026-12-17"], { slotId: "s" }), booking("b", ["2026-12-17"], { slotId: "s" })];
    assert.equal(playerSessions(two, NOON).last.length, 1);
    assert.deepEqual(playerSessions([], NOON), { next: null, last: [] });
});

test("the past line says what happened and only asks for a wrap up that is owed", () => {
    assert.deepEqual(lastLine({ state: "to-log", log: null }), { text: "Not wrapped up yet", owed: true });
    assert.deepEqual(lastLine({ state: "not-logged", log: null }), { text: "Not logged", owed: false });
    assert.equal(lastLine({ log: { status: "no-show" } }).text, "Didn't come");
    assert.equal(lastLine({ log: { status: "completed", workedOn: "back foot", nextTime: "pressure" } }).text, "Worked on: back foot · Next time: pressure");
    assert.equal(lastLine({ log: { status: "completed" } }).text, "Came");
});

test("days read plainly", () => {
    assert.equal(whenDay("2026-12-31", NOON), "Today");
    assert.equal(whenDay("2027-01-01", NOON), "Tomorrow");
    assert.equal(whenDay("2027-01-07", NOON), "Thu, Jan 7");
});

test("homework: new practice first, then what is open; finished and looked at drops out", () => {
    const hw = (id, o) => ({ id, title: id, status: "active", cadence: "once", logs: [], createdMs: 1, ...o });
    const open = hw("open", { dueDate: "2027-01-03" }), done = hw("done", { logs: [{ date: "2026-12-20", at: 5, feel: "easy" }], reviewedMs: 9 }), fresh = hw("fresh", { logs: [{ date: "2026-12-30", at: 20, feel: "easy" }], reviewedMs: 9 });
    const out = playerHomework([open, done, fresh, hw("shut", { status: "archived" })], "2026-12-31");
    assert.deepEqual(out.rows.map(r => r.id), ["fresh", "open"]);
    assert.match(out.rows[0].line, /^1 new practice, felt easy/);
    assert.equal(playerHomework([done], "2026-12-31").caughtUp, true);
    assert.equal(playerHomework([], "2026-12-31").caughtUp, false);
    assert.equal(playerHomework([1, 2, 3, 4, 5].map(n => hw(String(n))), "2026-12-31").more, 2);
});

test("what the cards already say isn't repeated; the rest stays", () => {
    const kinds = ["health", "session-log", "sessions", "intake", "booking", "message", "pain"];
    assert.deepEqual(playerAttention(kinds.map(kind => ({ kind }))).map(i => i.kind), ["booking", "message", "pain"]);
});
