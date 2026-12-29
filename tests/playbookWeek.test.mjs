import test from "node:test";
import assert from "node:assert/strict";
import { weekView, countdown, dayText, timeText } from "../js/playbook/weekModel.js";
import { emptyTeam } from "../js/playbook/teamModel.js";

const now = new Date("2027-02-04T08:00:00"); // a Thursday morning
const team = sessions => ({ ...emptyTeam(), sessions });
const s = (id, date, kind, extra = {}) => ({ id, date, kind, marks: {}, ...extra });

test("countdown with a start time shows days and hours, then hours and minutes", () => {
    assert.equal(countdown("2027-02-06", "10:00", now), "2d 2h");
    assert.equal(countdown("2027-02-04", "13:20", now), "5h 20m");
    assert.equal(countdown("2027-02-04", "08:30", now), "30m");
    assert.equal(countdown("2027-02-04", "07:00", now), "Now");
    assert.equal(countdown("2027-02-04", "02:00", now), "Started");
});

test("countdown without a time uses plain words", () => {
    assert.equal(countdown("2027-02-04", "", now), "Today");
    assert.equal(countdown("2027-02-05", "", now), "Tomorrow");
    assert.equal(countdown("2027-02-09", "", now), "In 5 days");
});

test("an empty team shows nothing and says so", () => {
    const v = weekView(emptyTeam(), now);
    assert.equal(v.empty, true);
    assert.equal(v.game, null);
    assert.equal(v.practice, null);
});

test("the next game and next practice come from the schedule, past ones are skipped", () => {
    const v = weekView(team([
        s("a", "2027-02-01", "game", { opp: "Old", time: "10:00" }),
        s("b", "2027-02-06", "game", { opp: "Pelham", time: "10:00", arrive: "09:15", site: "home", place: "Field 2" }),
        s("c", "2027-02-03", "practice"),
        s("d", "2027-02-05", "practice", { time: "15:30", planId: "p1" }),
        s("e", "2027-02-05", "practice", { cancelled: true })
    ]), now);
    assert.equal(v.empty, false);
    assert.equal(v.game.id, "b");
    assert.equal(v.game.title, "vs Pelham");
    assert.equal(v.game.arrive, "9:15 AM");
    assert.equal(v.game.where, "Home · Field 2");
    assert.equal(v.game.count, "2d 2h");
    assert.equal(v.game.hasLineup, false);
    assert.equal(v.practice.id, "d");
    assert.equal(v.practice.planId, "p1");
    assert.equal(v.practice.when, "Fri Feb 5 · 3:30 PM");
});

test("an away game reads 'at'", () => {
    assert.equal(weekView(team([s("g", "2027-02-06", "game", { opp: "Helena", site: "away", time: "10:00" })]), now).game.title, "at Helena");
});

test("date and time text are safe on bad input", () => {
    assert.equal(dayText("nope"), "");
    assert.equal(timeText(""), "");
    assert.equal(timeText("12:00"), "12 PM");
});

test("a game with a lineup says so, so the home page can offer Game day", () => {
    const lineups = [["a", "b"], ["a", "c"]];
    const v = weekView(team([s("g", "2027-02-06", "game", { opp: "X", time: "10:00", game: { lineups } })]), now);
    assert.equal(v.game.hasLineup, true);
    assert.equal(weekView(team([s("g", "2027-02-06", "game", { opp: "X", time: "10:00", game: { lineups: [[""], [""]] } })]), now).game.hasLineup, false);
});

// Today card (2026-12-20)
test("todayView: a practice today gives attendance count and runs owed", async () => {
    const T = await import("../js/playbook/teamModel.js");
    const { todayView } = await import("../js/playbook/weekModel.js");
    const now = new Date("2027-01-20T09:00:00");
    const roster = [{ id: "p1", name: "Eli" }, { id: "p2", name: "Sam" }, { id: "p3", name: "Ava" }];
    assert.equal(todayView(T.emptyTeam(), roster, now), null);
    let o = T.openSession(T.emptyTeam(), "2027-01-20", "practice");
    const t = T.quickTap(o.team, o.id, roster.map(p => p.id), "p2");
    const v = todayView(t, roster, now);
    assert.equal(v.kind, "practice");
    assert.equal(v.total, 3);
    assert.equal(v.came, 2);
    assert.deepEqual(v.owed, ["Sam"]);
    assert.equal(v.runsOwed, 1);
    // Two open runs for one player: one name, two runs (matches the "Runs owed" tile).
    const two = { ...t, runs: [...t.runs, { ...t.runs[0], id: "extra" }] };
    const w = todayView(two, roster, now);
    assert.deepEqual(w.owed, ["Sam"]);
    assert.equal(w.runsOwed, 2);
});

test("2026-12-28: the next conditioning day shows, and a day with both gives both", async () => {
    const W = await import("../js/playbook/weekModel.js");
    const s = (id, date, kind, time) => ({ id, date, kind, time, label: "", marks: {}, duty: {}, captain: "" });
    const team = { runs: [], jobs: [], sessions: [s("s1", "2027-01-05", "conditioning", "15:30"), s("s2", "2027-01-07", "practice", "16:30"), s("s3", "2027-01-07", "conditioning", "9:30")] };
    const v = W.weekView(team, new Date("2027-01-04T20:00:00"));
    assert.equal(v.conditioning.when, "Tue Jan 5 · 3:30 PM"); assert.equal(v.empty, false); assert.equal(v.practice.id, "s2");
    assert.equal(W.weekView({ ...team, sessions: team.sessions.slice(0, 1) }, new Date("2027-01-04T20:00:00")).empty, false);
    assert.deepEqual(W.todayViews(team, [], new Date("2027-01-07T08:00:00")).map(x => x.kind), ["conditioning", "practice"], "earlier first");
    assert.deepEqual(W.todayViews(team, [], new Date("2027-01-06T08:00:00")), []);
});

test("2026-12-29: the week strip, one day's list and what is coming up", async () => {
    const W = await import("../js/playbook/weekModel.js");
    const s = (id, date, kind, time, x = {}) => ({ id, date, kind, time, label: "", marks: {}, duty: {}, captain: "", ...x });
    const team = { runs: [], jobs: [], sessions: [s("p1", "2027-02-01", "practice", "15:30"), s("p2", "2027-02-02", "practice", "15:30", { cancelled: true }), s("g2", "2027-02-04", "game", "18:00", { opp: "West", n: 2 }), s("g1", "2027-02-04", "game", "9:00", { opp: "East", site: "away" }), s("c1", "2027-02-04", "conditioning", "07:00"), s("p3", "2027-02-08", "practice", "15:30"), s("g3", "2027-02-09", "game", "17:00", { opp: "North" })] };
    const strip = W.weekStrip(team, "2027-02-04");
    assert.deepEqual([strip[0].date, strip[6].date], ["2027-02-01", "2027-02-07"]);
    assert.deepEqual(strip.map(d => d.kinds.join("+")), ["practice", "", "", "conditioning+game", "", "", ""], "a cancelled practice has no dot");
    const day = W.dayViews(team, [{ id: "a", name: "Eli" }], "2027-02-04");
    assert.deepEqual(day.map(d => d.sid), ["c1", "g1", "g2"], "earliest first");
    assert.equal(day[1].title, "at East"); assert.equal(day[2].n, 2); assert.equal(day[1].hasLineup, false);
    assert.equal(W.dayViews(team, [], "2027-02-02")[0].cancelled, true);
    assert.deepEqual(W.comingUp(team, "2027-02-04").map(x => [x.id, x.lead]), [["g3", "5 days"]]);
    assert.deepEqual(W.comingUp(team, "2027-02-04", { max: 3 }).map(x => [x.id, x.lead]), [["p3", "Mon"], ["g3", "5 days"]], "soonest first");
    assert.deepEqual(W.comingUp(team, "2027-02-01", { today: "2027-02-04" }).map(x => x.id), ["g3"], "a past day still looks ahead of today");
    assert.deepEqual(W.comingUp(team, "2027-02-09"), []);
});
