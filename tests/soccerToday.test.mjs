import test from "node:test";
import assert from "node:assert/strict";
import { coachSessions, focusNow, owedWraps, comingUp, untilText, hereNow, missedAfterTap, hereCount, needsYou, leadLine, weekStrip, firstSteps, wrapKey, headcount, sessionName, rowName } from "../js/soccerToday.js";

const DAY = "2026-12-31"; // a Thursday
const at = (h, m = 0, d = 31) => new Date(2026, 11, d, h, m).getTime();
const r = (id, who, extra = {}) => ({ id, status: "approved", clientUid: who, clientName: who, slotId: "g1", startTime: "17:00", endTime: "18:30", label: "Thursday group", dates: [DAY], ...extra });
const day = [r("a", "Maya"), r("b", "Leo"), r("c", "Ava", { slotId: "", startTime: "18:45", endTime: "19:45", label: "" })];
const wraps = (...list) => new Map(list.map(([s, w]) => [wrapKey(s), w]));

test("the card follows the clock: plan, who's here, wrap up, next one", () => {
    const s = coachSessions(day, at(9));
    const mode = (h, m, w = new Map()) => { const f = focusNow(s, w, at(h, m)); return `${f.mode} ${f.session?.startTime || ""}`.trim(); };
    assert.equal(mode(9, 0), "before 17:00");
    assert.equal(mode(16, 49), "before 17:00");
    assert.equal(mode(16, 50), "during 17:00");
    assert.equal(mode(18, 29), "during 17:00");
    assert.equal(mode(18, 30), "after 17:00");
    assert.equal(mode(18, 35), "during 18:45", "the next session wins over the wrap up");
    assert.equal(mode(19, 45), "after 18:45");
    const sent = wraps([s[0], { sentAt: 1 }], [s[1], { sentAt: 1 }]);
    assert.equal(mode(18, 31, sent), "before 18:45");
    assert.equal(mode(20, 0, sent), "none");
    assert.equal(mode(18, 31, wraps([s[0], { missed: [] }])), "after 17:00", "saved but not sent still asks");
});

test("a wrap up pushed off the card moves to the list, for three days", () => {
    const s = coachSessions(day, at(19, 50));
    const f = focusNow(s, new Map(), at(19, 50));
    assert.deepEqual(owedWraps(s, new Map(), at(19, 50), f.session).map(x => x.startTime), ["17:00"]);
    const later = d => { const now = new Date(2027, 0, d, 9).getTime(); const list = coachSessions(day, now); return owedWraps(list, new Map(), now).length; };
    assert.equal(later(3), 2);
    assert.equal(later(4), 0);
});

test("a session logged for every player needs no wrap up; a cancelled one is gone", () => {
    const logs = { [DAY]: { status: "completed" } };
    assert.equal(owedWraps(coachSessions([r("a", "Maya", { logs })], at(20)), new Map(), at(20)).length, 0);
    assert.equal(owedWraps(coachSessions([r("a", "Maya", { logs }), r("b", "Leo")], at(20)), new Map(), at(20)).length, 1);
    assert.equal(coachSessions([r("a", "Maya", { logs: { [DAY]: { status: "cancelled" } } })], at(9)).length, 0);
});

test("two kids on one login are one tile, counted as two", () => {
    const [s] = coachSessions([r("a", "fam", { playerName: "Leo" }), r("b", "fam", { playerName: "Maya" }), r("c", "Ava")], at(9));
    assert.deepEqual(s.players.map(p => p.name), ["Leo and Maya", "Ava"]);
    assert.equal(headcount(s.players), 3);
});

test("a missing or backwards end time still ends", () => {
    for (const endTime of ["", "16:00"]) assert.equal(focusNow(coachSessions([r("a", "x", { endTime })], at(9)), new Map(), at(18)).mode, "after");
});

test("who's here: nobody until the first tap, then everyone not on the missed list", () => {
    const [s] = coachSessions(day, at(17));
    assert.equal(hereCount(s, null), 0);
    const missed = missedAfterTap(s, null, "Maya");
    assert.deepEqual(missed, ["Leo"]);
    assert.deepEqual([...hereNow(s, { missed })], ["Maya"]);
    assert.deepEqual(missedAfterTap(s, { missed }, "Leo"), []);
    assert.deepEqual(missedAfterTap(s, { missed }, "Maya"), ["Maya", "Leo"]);
});

test("later today and the days ahead leave out the card's session", () => {
    const s = coachSessions([...day, r("d", "Zoe", { slotId: "x", dates: ["2027-01-02"] })], at(9));
    const up = comingUp(s, at(9), s[0]);
    assert.deepEqual(up.today.map(x => x.startTime), ["18:45"]);
    assert.deepEqual(up.ahead.map(x => x.date), ["2027-01-02"]);
});

test("what a session is called", () => {
    const s = coachSessions([...day, r("d", "Zoe Park", { slotId: "x", label: "First touch", startTime: "20:00", endTime: "21:00" })], at(9));
    assert.deepEqual(s.map(sessionName), ["Thursday group", "Ava", "First touch with Zoe"]);
    assert.deepEqual(s.map(rowName), ["Thursday group", "Ava", "Zoe Park"]);
});

test("how long until", () => {
    const [s] = coachSessions(day, at(9));
    assert.equal(untilText(s, at(15)), "in 2 hr");
    assert.equal(untilText(s, at(14, 50)), "in 2 hr 10 min");
    assert.equal(untilText(s, at(16, 35)), "in 25 min");
    assert.equal(untilText(s, at(20, 0, 30)), "tomorrow");
    assert.equal(untilText(s, at(9, 0, 28)), "Thu, Dec 31");
});

test("needs you: requests, messages, wrap ups, homework", () => {
    const sessions = coachSessions(day, at(19, 50));
    const needs = needsYou({
        requests: [...day, { id: "q", status: "requested", clientUid: "n", clientName: "Dana", playerName: "Noah", dates: ["2027-01-02"], startTime: "10:00" }],
        messages: [{ id: "1", clientUid: "Leo", from: "client", text: "Still on if it rains?", createdAt: 5, readAt: null }, { id: "2", clientUid: "Maya", from: "client", text: "ok", createdAt: 1, readAt: 2 }],
        homework: [{ id: "h", clientUid: "Ava", title: "Wall passes", logs: [{ at: 5 }, { at: 6 }] }],
        sessions, names: new Map([["Leo", "Leo C"], ["Ava", "Ava B"]]), now: at(19, 50), focus: sessions[1]
    });
    assert.deepEqual(needs.map(n => [n.type, n.name]), [["request", "Noah"], ["message", "Leo C"], ["wrap", "Thursday group"], ["homework", "Ava B"]]);
    assert.equal(needs[1].text, "Still on if it rains?");
    assert.equal(needs[3].fresh, 2);
    assert.equal(leadLine(sessions, needs.length, at(19, 50)), "2 sessions today. 4 things need you.");
    assert.equal(leadLine([], 0, at(9)), "No sessions today. Nothing is waiting on you.");
});

test("the week runs Monday to Sunday across the new year", () => {
    const w = weekStrip(coachSessions(day, at(9)), at(9));
    assert.deepEqual(w.map(d => d.day), [28, 29, 30, 31, 1, 2, 3]);
    assert.equal(w[3].count, 2); assert.ok(w[3].today); assert.equal(w[0].weekday, "Mon");
});

test("first steps only for a coach nobody has booked", () => {
    assert.equal(firstSteps({ requests: day }), null);
    assert.deepEqual(firstSteps({}), { times: false, group: false, players: 0 });
    assert.deepEqual(firstSteps({ slots: [{ capacity: 1 }], events: [{ capacity: 8 }], players: 2 }), { times: true, group: true, players: 2 });
});
