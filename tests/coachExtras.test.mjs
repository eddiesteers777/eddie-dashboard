import test from "node:test";
import assert from "node:assert/strict";
import { parentCopy, copyLine } from "../js/parentCopy.js";
import { emergencyInfo, telHref } from "../js/emergencyInfo.js";
import { countSessions, countText, rangeFor } from "../js/sessionCounts.js";
import { sanitizeClientRecord } from "../js/clientRecordSchema.js";

test("a parent's copy: only a player with their own account who is or may be under 18", () => {
    const kid = { whoTrains: "self", birthYear: 2011, guardianEmail: "dana@example.com", guardianName: "Dana" };
    assert.deepEqual(parentCopy(kid, 2026), { state: "on", email: "dana@example.com", name: "Dana" });
    assert.deepEqual(parentCopy({ ...kid, guardianEmail: "" }, 2026), { state: "ask" });
    assert.equal(parentCopy({ ...kid, birthYear: 2008 }, 2026).state, "on", "may not have turned 18 yet");
    assert.equal(parentCopy({ ...kid, birthYear: 1990 }, 2026), null);
    assert.equal(parentCopy({ ...kid, whoTrains: "child" }, 2026), null, "the parent already gets it");
    assert.equal(parentCopy({ ...kid, birthYear: null }, 2026).state, "on");
    assert.equal(parentCopy({ whoTrains: "self" }, 2026), null);
    assert.equal(parentCopy(null), null);
    assert.match(copyLine(parentCopy(kid, 2026), "coach", "Leo"), /^Dana gets an email copy/);
    assert.equal(copyLine(null, "coach"), "");
});

test("a parent's email is kept only when it reads as one, and never on a parent's own account", () => {
    assert.equal(sanitizeClientRecord({ guardianEmail: " dana@example.com " }).guardianEmail, "dana@example.com");
    assert.equal(sanitizeClientRecord({ guardianEmail: "dana" }).guardianEmail, "");
    assert.equal(sanitizeClientRecord({ whoTrains: "child", guardianEmail: "dana@example.com" }).guardianEmail, "");
});

test("emergency info: who to call first, each number once, and only real warnings", () => {
    const info = emergencyInfo({ whoTrains: "self", emergencyName: "Pat", emergencyPhone: "(205) 555-0111", emergencyRelation: "Aunt", guardianName: "Dana", guardianPhone: "205-555-0111", phone: "2055550122", injuries: "None", healthFlags: ["chronic"], healthCheckedAt: 1, healthNote: "Asthma, inhaler in bag" });
    assert.deepEqual(info.calls.map(c => [c.who, c.href]), [["Pat", "tel:2055550111"], ["Player's own phone", "tel:2055550122"]]);
    assert.equal(info.know.length, 2);
    assert.match(info.know[1], /inhaler/);
    assert.equal(emergencyInfo(null).filled, false);
    assert.equal(telHref("ask mom"), "");
    assert.equal(telHref("+1 205 555 0111"), "tel:+12055550111");
});

const now = new Date(2026, 11, 31, 18, 0);
const req = (id, clientUid, dates, o = {}) => ({ id, status: "approved", clientUid, clientName: clientUid, slotId: "g", startTime: "17:00", endTime: "18:30", capacity: 8, sessionType: "soccer", dates, ...o });
const solo = (id, date, o = {}) => req(id, id, [date], { slotId: "", capacity: 1, startTime: "09:00", endTime: "10:00", ...o });
const log = (bookingId, date, status) => ({ bookingId, date, status });

test("session count: a group is one session, cancelled ones are out, no-shows are in", () => {
    const requests = [req("a", "ava", ["2026-12-03", "2026-12-10", "2026-12-31"]), req("b", "leo", ["2026-12-03", "2026-12-10"]), solo("s1", "2026-12-05"), solo("s2", "2026-12-06"), solo("s3", "2026-12-07"), solo("s4", "2026-11-30"), solo("s5", "2026-12-08", { status: "requested" })];
    const logs = [log("a", "2026-12-03", "completed"), log("b", "2026-12-03", "no-show"), log("s1", "2026-12-05", "no-show"), log("s2", "2026-12-06", "cancelled"), log("s3", "2026-12-07", "late-cancel")];
    const c = countSessions({ requests, logs, from: "2026-12-01", to: "2026-12-31", now });
    assert.deepEqual([c.total, c.group, c.solo, c.minutes, c.unlogged, c.late.length], [3, 2, 1, 240, 1, 1]);
    assert.equal(c.sessions[0].came, 1);
    assert.ok(!c.sessions.some(s => s.date === "2026-12-31"), "today's isn't over at 6 PM");
    assert.equal(countSessions({ requests, logs, from: "2026-12-01", to: "2026-12-31", now: new Date(2026, 11, 31, 18, 31) }).total, 4);
    assert.match(countText(c, { name: "Sam", from: "2026-12-01", to: "2026-12-31" }), /3 sessions \(2 group, 1 1-on-1\), 4 hr/);
    // Logs unreadable: cancellations aren't known, and it says so.
    const blind = countSessions({ requests, logs: null, from: "2026-12-01", to: "2026-12-31", now });
    assert.equal(blind.logsKnown, false);
    assert.equal(blind.total, 5);
});

test("session count: the date buttons", () => {
    assert.deepEqual(rangeFor("month", now), { from: "2026-12-01", to: "2026-12-31" });
    assert.deepEqual(rangeFor("last-month", new Date(2027, 0, 15)), { from: "2026-12-01", to: "2026-12-31" });
    assert.deepEqual(rangeFor("two-weeks", now), { from: "2026-12-18", to: "2026-12-31" });
});
