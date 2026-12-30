import { test } from "node:test";
import assert from "node:assert/strict";
import { datedTimes, usualSlot, waitId, hoursUntil, isLateCancel, cleanNotice, groupTimes, slotOn, openDates, knownPlayers, cleanPlayer, cleanSession, clashes, publicSession } from "../js/soccerBooking.js";

// Wed 2026-10-21. 34 weekly times, like the lab mock-up.
const slots = [];
let n = 0;
for (let d = 0; d < 7; d++) for (const h of ["07:00", "09:00", "16:00", "17:00", "18:00"]) slots.push({ id: `s${n++}`, dayOfWeek: d, startTime: h, endTime: "x", sessionType: "soccer", capacity: h === "18:00" && d % 2 ? 8 : 1 });
const today = "2026-10-21";

test("two weeks of dated times, soonest first, today's past times hidden", () => {
    const t = datedTimes({ slots, today, nowHHMM: "16:30" });
    assert.equal(t[0].date, today);
    assert.deepEqual(t.filter(x => x.date === today).map(x => x.slot.startTime), ["17:00", "18:00"]);
    assert.equal(t.length, 5 * 14 - 3);
    for (let i = 1; i < t.length; i++) assert.ok(t[i - 1].date <= t[i].date);
});

test("full, mine and group spots", () => {
    const t = datedTimes({
        slots, today, nowHHMM: "00:00",
        fullDates: { s16: ["2026-10-21"] },
        mine: [{ slotId: "s17", status: "approved", dates: ["2026-10-21"] }, { slotId: "s18", status: "denied", dates: ["2026-10-21"] }],
        bookedCounts: { s19: { "2026-10-21": 3 } }
    });
    const at = (id, date) => t.find(x => x.key === `${id}|${date}`);
    assert.equal(at("s16", today).state, "full");
    assert.equal(at("s17", today).state, "mine");
    assert.equal(at("s18", today).state, "open");
    assert.equal(at("s19", today).left, 5);
    assert.equal(at("s15", today).left, null);
});

test("your usual needs two bookings and a slot still offered", () => {
    const req = (slotId, n, status = "approved") => ({ slotId, status, dates: Array(n).fill("d") });
    assert.equal(usualSlot([req("s1", 1)], slots), null);
    assert.equal(usualSlot([req("s1", 1), req("s1", 1)], slots).slot.id, "s1");
    assert.equal(usualSlot([req("s1", 6), req("s2", 3)], slots).slot.id, "s1");
    assert.equal(usualSlot([req("gone", 9)], slots), null);
    assert.equal(usualSlot([req("s1", 5, "denied")], slots), null);
    assert.equal(usualSlot([req("s1", 5)], [{ id: "s1", active: false }]), null);
});

test("a full time the client waits on shows as waiting, others stay full", () => {
    const fullDates = { s15: [today], s16: [today] };
    const t = datedTimes({ slots, today, fullDates, waiting: [{ slotId: "s15", date: today }] });
    assert.equal(t.find(x => x.key === `s15|${today}`)?.state, "waiting");
    assert.equal(t.find(x => x.key === `s16|${today}`)?.state, "full");
    assert.equal(t.find(x => x.key === `s17|${today}`)?.state, "open");
});

test("waitlist id pins coach, client, slot and date", () => {
    assert.equal(waitId("c", "u", "s", "2026-12-01"), "c_u_s_2026-12-01");
});

test("cancel notice: late only inside the window, never when unset", () => {
    const now = new Date("2026-12-01T12:00:00");
    assert.equal(Math.round(hoursUntil("2026-12-02", "12:00", now)), 24);
    assert.equal(isLateCancel("2026-12-02", "12:00", 24, new Date("2026-12-01T13:00:00")), true);
    assert.equal(isLateCancel("2026-12-02", "12:00", 24, new Date("2026-12-01T11:00:00")), false);
    assert.equal(isLateCancel("2026-12-02", "12:00", 0, now), false);
    assert.equal(isLateCancel("2026-12-02", "12:00", undefined, now), false);
});

test("cleanNotice keeps whole hours between 0 and a week", () => {
    assert.equal(cleanNotice("24"), 24);
    assert.equal(cleanNotice(-5), 0);
    assert.equal(cleanNotice("abc"), 0);
    assert.equal(cleanNotice(9999), 168);
    assert.equal(cleanNotice(1.6), 2);
});

test("a coach's day off offers no new times, but a booked one still shows", () => {
    const t = datedTimes({
        slots, today, nowHHMM: "00:00", blackoutDates: [today],
        mine: [{ slotId: "s17", status: "approved", dates: [today] }]
    });
    assert.deepEqual(t.filter(x => x.date === today).map(x => [x.slot.id, x.state]), [["s17", "mine"]]);
    assert.ok(t.some(x => x.date > today && x.state === "open"));
});

// ---- One-date sessions and players (2026-12-30) ----
const event = { id: "e1", date: "2026-11-28", dayOfWeek: 6, startTime: "10:00", endTime: "11:30", capacity: 8, label: "Finishing" };

test("a one-date session shows on its date only, however far off, never weekly", () => {
    const g = groupTimes({ slots: [event], today });
    assert.deepEqual(g.map(x => x.date), ["2026-11-28"]);
    assert.equal(datedTimes({ slots: [event], today, days: 200 }).length, 1);
    assert.equal(groupTimes({ slots: [event], today: "2026-11-29" }).length, 0);
    assert.equal(slotOn(event, "2026-12-05"), false);
});

test("a brother or sister can join a group with room; a 1-on-1 is taken for the account", () => {
    const mine = [{ slotId: "e1", status: "approved", dates: ["2026-11-28"], playerName: "Jordan" }];
    const [t] = groupTimes({ slots: [event], today, mine, bookedCounts: { e1: { "2026-11-28": 5 } } });
    assert.equal(t.state, "open"); assert.equal(t.left, 3); assert.deepEqual(t.players, ["Jordan"]);
    assert.deepEqual(openDates(event, ["2026-11-28"], { mine, player: "jordan" }), []);
    assert.deepEqual(openDates(event, ["2026-11-28"], { mine, player: "Sam" }), ["2026-11-28"]);
});

test("a weekly request skips full weeks and days off instead of failing", () => {
    const solo = { id: "s", dayOfWeek: 2, capacity: 1 };
    assert.deepEqual(openDates(solo, ["2026-10-27", "2026-11-03", "2026-11-10"], { fullDates: { s: ["2026-10-27"] }, blackoutDates: ["2026-11-10"] }), ["2026-11-03"]);
});

test("known players come from earlier bookings, once each", () => {
    assert.deepEqual(knownPlayers([{ playerName: "Sam", dates: ["2026-10-01"] }, { playerName: "jordan", playerAge: 12, dates: ["2026-10-08"] }, { playerName: "Jordan", dates: ["2026-09-01"] }, {}]),
        [{ name: "jordan", age: 12 }, { name: "Sam", age: null }]);
    assert.deepEqual(cleanPlayer({ name: "  Jo   Ann ", age: "212" }), { name: "Jo Ann", age: null });
});

test("the post form: words for what's wrong, else a clean session", () => {
    const base = { mode: "date", date: "2026-11-28", startTime: "10:00", length: "90", capacity: "8", label: " Finishing ", isPublic: true };
    const { slot } = cleanSession(base, today);
    assert.equal(slot.endTime, "11:30"); assert.equal(slot.dayOfWeek, 6); assert.equal(slot.isPublic, true); assert.equal(slot.label, "Finishing");
    assert.match(cleanSession({ ...base, date: "2026-10-01" }, today).error, /passed/);
    assert.match(cleanSession({ ...base, startTime: "" }, today).error, /start time/);
    assert.match(cleanSession({ ...base, startTime: "23:30" }, today).error, /midnight/);
    assert.equal(cleanSession({ ...base, capacity: "1" }, today).slot.isPublic, false, "a 1-on-1 never goes on the website");
    const weekly = cleanSession({ ...base, mode: "weekly", dayOfWeek: "2" }, today).slot;
    assert.equal("date" in weekly, false); assert.equal(weekly.dayOfWeek, 2);
});

test("overlapping bookings are noticed, back to back ones aren't", () => {
    const ask = { id: "n", slotId: "b", startTime: "17:30", endTime: "18:30", dates: ["2026-11-03"] };
    const booked = { id: "o", slotId: "a", status: "approved", startTime: "17:00", endTime: "18:00", dates: ["2026-11-03"] };
    assert.equal(clashes(ask, [booked]).length, 1);
    assert.equal(clashes({ ...ask, startTime: "18:00", endTime: "19:00" }, [booked]).length, 0);
    assert.equal(clashes({ ...ask, dates: ["2026-11-10"] }, [booked]).length, 0);
});

test("the website copy says how many spots are left and nothing about who", () => {
    const p = publicSession({ ...event, place: "Field" }, "coach", 3);
    assert.equal(p.spotsLeft, 5);
    assert.deepEqual(Object.keys(p).sort(), ["ages", "bring", "capacity", "coachUid", "date", "endTime", "place", "price", "spotsLeft", "startTime", "title"]);
});
