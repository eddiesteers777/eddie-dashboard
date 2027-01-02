// Unit tests for the Habits week board (js/habitBoard.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { weekDays, weekLabel, boardRows, listNames, daySummary, streakText } from "../js/habitBoard.js";

const habits = [{ id: "a", name: "Ball Touches" }, { id: "b", name: "Stretch" }, { id: "c", name: "Water Goal" }];

test("the week is Monday to Sunday around any day, with today and the future marked", () => {
    const days = weekDays("2027-01-01", "2027-01-01"); // a Friday
    assert.deepEqual(days.map(d => d.key), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    assert.deepEqual(days.map(d => d.letter).join(""), "MTWTFSS");
    assert.deepEqual(days.map(d => d.isToday), [false, false, false, false, true, false, false]);
    assert.deepEqual(days.map(d => d.isFuture), [false, false, false, false, false, true, true]);
    assert.deepEqual(weekDays("2027-01-03", "2027-01-01").map(d => d.key), days.map(d => d.key), "Sunday is in the same week");
});

test("week label: This week, or the dates", () => {
    assert.equal(weekLabel(weekDays("2027-01-01", "2027-01-01"), "2027-01-01"), "This week");
    assert.equal(weekLabel(weekDays("2026-12-22", "2027-01-01"), "2027-01-01"), "Dec 21 to Dec 27");
    assert.equal(weekLabel(weekDays("2026-12-30", "2027-01-08"), "2027-01-08"), "Dec 28 to Jan 3");
});

test("rows count what was done; a future day is never on, even if stored", () => {
    const entries = { "2026-12-28": { a: true }, "2026-12-30": { a: true, b: true }, "2027-01-02": { a: true } };
    const rows = boardRows(entries, habits, weekDays("2027-01-01", "2027-01-01"));
    assert.equal(rows.length, 3);
    assert.equal(rows[0].count, 2);
    assert.equal(rows[0].cells[5].on, false, "Saturday hasn't happened");
    assert.deepEqual(rows[1].cells.map(c => c.on), [false, false, true, false, false, false, false]);
    assert.equal(rows[2].count, 0);
    assert.deepEqual(boardRows(null, [], weekDays("2027-01-01", "2027-01-01")), []);
});

test("names read like a sentence", () => {
    assert.equal(listNames(["A"]), "A");
    assert.equal(listNames(["A", "B"]), "A and B");
    assert.equal(listNames(["A", "B", "C"]), "A, B and 1 more");
    assert.equal(listNames(["A", "B", "C", "D"]), "A, B and 2 more");
});

test("the day summary for each state", () => {
    const day = "2027-01-01";
    assert.deepEqual(daySummary({}, habits, day), { title: "0 of 3 today", line: "Tap a dot in today's column to start.", left: 3, done: 0, total: 3, pct: 0 });
    const some = daySummary({ [day]: { a: true } }, habits, day);
    assert.equal(some.line, "2 to go. Ball Touches is done.");
    assert.equal(some.pct, 33);
    assert.equal(daySummary({ [day]: { a: true, c: true } }, habits, day).line, "1 to go. Ball Touches and Water Goal are done.");
    assert.equal(daySummary({ [day]: { a: true, b: true, c: true } }, habits, day).line, "All done for today.");
    assert.equal(daySummary({ [day]: { gone: true } }, habits, day).done, 0, "a removed habit does not count");
    const none = daySummary({}, [], day);
    assert.equal(none.title, "0 of 0 today");
    assert.equal(none.line, "No habits yet. Add one in Edit list.");
    assert.equal(none.pct, 0);
});

test("streak words", () => {
    assert.equal(streakText(0), "0 days");
    assert.equal(streakText(1), "1 day");
    assert.equal(streakText(2), "2 days");
});
