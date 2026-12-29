import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/playbook/seasonModel.js";
import * as T from "../js/playbook/teamModel.js";

const game = { date: "2027-02-04", kind: "game", opp: "Opponent A", time: "16:30", arrive: "15:45", site: "home", place: "Field 2" };

test("weekStart gives the Monday and weekDays covers seven days", () => {
    assert.equal(S.weekStart("2027-02-04"), "2027-02-01");
    assert.equal(S.weekStart("2027-02-07"), "2027-02-01");
    assert.equal(S.weekStart("2027-02-01"), "2027-02-01");
    const days = S.weekDays(T.emptyTeam(), "2027-02-01");
    assert.equal(days.length, 7); assert.equal(days[6].date, "2027-02-07");
});
test("a game keeps its schedule details through save and reload", () => {
    const r = S.saveItem(T.emptyTeam(), game);
    assert.ok(r.id);
    const back = T.loadTeam(T.serializeTeam(r.team));
    const s = back.sessions[0];
    assert.deepEqual([s.opp, s.time, s.arrive, s.site, s.place], ["Opponent A", "16:30", "15:45", "home", "Field 2"]);
});
test("junk schedule fields are dropped on load", () => {
    const text = JSON.stringify({ app: "playbook-team", v: 1, sessions: [{ id: "s1", date: "2027-02-04", kind: "practice", time: "99:99", site: "moon", opp: "x", place: 5, planId: 7 }] });
    const s = T.loadTeam(text).sessions[0];
    assert.equal(s.time, undefined); assert.equal(s.site, undefined); assert.equal(s.opp, undefined); assert.equal(s.place, undefined); assert.equal(s.planId, undefined);
});
test("one practice per day, and a tournament day holds up to four games", () => {
    let r = S.saveItem(T.emptyTeam(), game);
    const p = S.saveItem(r.team, { date: game.date, kind: "practice" });
    assert.ok(p.id); assert.equal(S.saveItem(p.team, { date: game.date, kind: "practice" }).error, "taken");
    for (const opp of ["B", "C", "D"]) r = S.saveItem(r.team, { ...game, opp });
    assert.deepEqual(T.gamesOn(r.team, game.date).map(s => [T.gameNo(s), s.opp]), [[1, "Opponent A"], [2, "B"], [3, "C"], [4, "D"]]);
    assert.equal(S.saveItem(r.team, game).error, "taken");
    assert.deepEqual(T.loadTeam(T.serializeTeam(r.team)), r.team);
});
test("editing changes the details and refuses a date that is taken", () => {
    let r = S.saveItem(T.emptyTeam(), game); const id = r.id;
    r = S.saveItem(r.team, { id, date: "2027-02-05", kind: "game", opp: "Opponent B", time: "17:00" });
    const s = r.team.sessions.find(x => x.id === id);
    assert.equal(s.date, "2027-02-05"); assert.equal(s.opp, "Opponent B"); assert.equal(s.site, undefined);
    const two = S.saveItem(r.team, { date: "2027-02-09", kind: "game", opp: "C" });
    const moved = S.saveItem(two.team, { id, date: "2027-02-09", kind: "game", opp: "Opponent B" }).team; // onto another game's day: game 2
    assert.deepEqual(T.gamesOn(moved, "2027-02-09").map(x => [T.gameNo(x), x.opp]), [[1, "C"], [2, "Opponent B"]]);
    const pr = S.saveItem(moved, { date: "2027-02-10", kind: "practice" }), pr2 = S.saveItem(pr.team, { date: "2027-02-11", kind: "practice" });
    assert.equal(S.saveItem(pr2.team, { id: pr2.id, date: "2027-02-10", kind: "practice" }).error, "taken");
});
test("nextGame skips past games and games with no details", () => {
    let t = S.saveItem(T.emptyTeam(), { ...game, date: "2027-01-28" }).team;
    t = S.saveItem(t, game).team;
    t = T.openSession(t, "2027-02-02", "game").team; // an old attendance-only game with no opponent
    const n = S.nextGame(t, "2027-02-01");
    assert.equal(n.session.date, "2027-02-04"); assert.equal(n.days, 3);
    assert.equal(S.nextGame(t, "2027-03-01"), null);
});
test("practice days before the first game count distinct practice dates only for that game", () => {
    let t = T.emptyTeam();
    const rep = S.repeatPractices(t, "2027-01-18", "2027-02-03", [1, 2, 3, 4, 5]);
    assert.equal(rep.added, 13);
    t = S.saveItem(rep.team, game).team;
    const g = t.sessions.find(s => s.kind === "game");
    assert.deepEqual(S.practiceDaysBefore(t, g), { have: 13, need: 13 });
    const later = S.saveItem(t, { ...game, date: "2027-02-10", opp: "B" });
    assert.equal(S.practiceDaysBefore(later.team, later.team.sessions.find(s => s.id === later.id)), null);
});
test("repeatPractices skips existing days, bad ranges and the wrong weekdays", () => {
    let t = S.saveItem(T.emptyTeam(), { date: "2027-02-01", kind: "practice" }).team;
    const r = S.repeatPractices(t, "2027-02-01", "2027-02-07", [1, 3]);
    assert.equal(r.added, 1); // Wednesday only; Monday already had one
    assert.equal(S.repeatPractices(t, "2027-02-07", "2027-02-01", [1]).added, 0);
    assert.equal(S.repeatPractices(t, "2027-01-01", "2027-12-31", [1]).added, 0);
});
test("attaching a plan and removing an item also removes its runs", () => {
    let r = S.saveItem(T.emptyTeam(), { date: "2027-02-01", kind: "practice" });
    let t = S.setPlan(r.team, r.id, "p123");
    assert.equal(t.sessions[0].planId, "p123");
    assert.equal(S.setPlan(t, r.id, "").sessions[0].planId, undefined);
    t = { ...t, runs: [{ id: "x1", rid: "a", sid: r.id, owed: "2 laps", done: false, doneAt: 0 }] };
    const gone = S.removeItem(t, r.id);
    assert.equal(gone.sessions.length, 0); assert.equal(gone.runs.length, 0);
});
test("bad input never throws", () => {
    assert.equal(S.saveItem(T.emptyTeam(), { date: "nope", kind: "game" }).error, "bad");
    assert.equal(S.saveItem(T.emptyTeam(), { date: "2027-02-01", kind: "other" }).error, "bad");
    assert.equal(S.saveItem(T.emptyTeam(), { id: "zzz", date: "2027-02-01" }).error, "missing");
});

test("month view: weeks cover the month, Monday first, items on their day", () => {
    let team = T.emptyTeam();
    team = S.saveItem(team, { date: "2027-02-04", kind: "game", opp: "Chelsea", time: "16:00" }).team;
    team = S.saveItem(team, { date: "2027-02-01", kind: "practice" }).team;
    const weeks = S.monthWeeks(team, "2027-02-17");
    assert.equal(weeks.length, 4); // Feb 2027 runs Mon Feb 1 to Sun Feb 28
    assert.ok(weeks.every(w => w.length === 7));
    assert.equal(weeks[0][0].date, "2027-02-01");
    assert.equal(weeks[0][3].items[0].opp, "Chelsea");
    assert.equal(weeks[0][0].items[0].kind, "practice");
    const jan = S.monthWeeks(team, "2027-01-10");
    assert.equal(jan[0][0].inMonth, false); // Mon Dec 28 is outside January
    assert.equal(jan.at(-1)[6].date, "2027-01-31");
});
test("addMonths lands on the first of the month, across a year end", () => {
    assert.equal(S.addMonths("2026-12-31", 1), "2027-01-01");
    assert.equal(S.addMonths("2027-01-15", -1), "2026-12-01");
    assert.equal(S.addMonths("2027-03-31", -1), "2027-02-01");
});

test("conditioning is a third schedule type with its own note, kept through save and reload", () => {
    const r = S.saveItem(T.emptyTeam(), { date: "2027-02-02", kind: "conditioning", time: "15:45", place: "Track", note: "1 mile + beep test", opp: "Nobody" });
    assert.ok(r.id);
    const s = r.team.sessions.find(x => x.id === r.id);
    assert.equal(s.kind, "conditioning"); assert.equal(s.note, "1 mile + beep test"); assert.equal(s.opp, undefined);
    const back = T.loadTeam(T.serializeTeam(r.team)).sessions[0];
    assert.equal(back.kind, "conditioning"); assert.equal(back.note, "1 mile + beep test"); assert.equal(back.time, "15:45");
});

test("conditioning can sit on the same day as a practice and a game, but only once", () => {
    let t = S.saveItem(T.emptyTeam(), { date: "2027-02-04", kind: "game", opp: "A" }).team;
    t = S.saveItem(t, { date: "2027-02-04", kind: "practice" }).team;
    const c = S.saveItem(t, { date: "2027-02-04", kind: "conditioning" });
    assert.ok(c.id);
    assert.equal(S.saveItem(c.team, { date: "2027-02-04", kind: "conditioning" }).error, "taken");
    assert.equal(S.weekDays(c.team, "2027-02-01").find(d => d.date === "2027-02-04").items.length, 3);
});

test("conditioning days do not count toward the 13 practice days", () => {
    let t = S.saveItem(T.emptyTeam(), { date: "2027-02-04", kind: "game", opp: "A", time: "16:30" }).team;
    t = S.saveItem(t, { date: "2027-02-02", kind: "conditioning" }).team;
    t = S.saveItem(t, { date: "2027-02-03", kind: "practice" }).team;
    assert.equal(S.practiceDaysBefore(t, t.sessions.find(s => s.kind === "game")).have, 1);
});

test("changing a conditioning day to a game drops the note, and a game never keeps one", () => {
    const r = S.saveItem(T.emptyTeam(), { date: "2027-02-02", kind: "conditioning", note: "Hills" });
    const g = S.saveItem(r.team, { id: r.id, date: "2027-02-02", kind: "game", opp: "B" });
    const s = g.team.sessions[0];
    assert.equal(s.kind, "game"); assert.equal(s.note, undefined); assert.equal(s.opp, "B");
});

// Paste a schedule and the planner's next game (2026-12-20)
test("parseSchedule reads the usual ways a game list is written", async () => {
    const S = await import("../js/playbook/seasonModel.js");
    const r = S.parseSchedule("1/22 vs Pelham 4:30\nThu Jan 29 at Oak Mountain 5:00 PM\n2027-02-03, Helena, away, 16:30\nFeb 10 @ Chelsea\nnotes here", "2026-12-20");
    assert.equal(r.games.length, 4);
    assert.deepEqual(r.games[0], { date: "2027-01-22", opp: "Pelham", site: "home", time: "16:30" });
    assert.deepEqual(r.games[1], { date: "2027-01-29", opp: "Oak Mountain", site: "away", time: "17:00" });
    assert.equal(r.games[2].time, "16:30");
    assert.equal(r.games[3].site, "away");
    assert.deepEqual(r.skipped, ["notes here"]);
});

test("addGames skips a day that already has a game; gameAhead feeds the planner", async () => {
    const S = await import("../js/playbook/seasonModel.js");
    const T = await import("../js/playbook/teamModel.js");
    const { games } = S.parseSchedule("1/22 vs Pelham 4:30\n1/22 vs Pelham 4:30\n1/26 at Helena", "2026-12-20");
    const a = S.addGames(T.emptyTeam(), games);
    assert.equal(a.added, 2); assert.equal(a.taken, 1);
    assert.equal(S.gameAhead(a.team, "2027-01-20").days, 2);
    assert.equal(S.gameAhead(a.team, "2027-01-24").days, 2);
    assert.equal(S.gameAhead(a.team, "2027-01-17").days, 3);
    assert.equal(S.gameAhead(a.team, "2027-01-01").days, 0);
});

test("repeatPractices repeats conditioning with its work, next to practices", () => {
    const practices = S.repeatPractices(T.emptyTeam(), "2027-01-05", "2027-01-19", [2]).team;
    const r = S.repeatPractices(practices, "2027-01-05", "2027-01-19", [2], { kind: "conditioning", note: "1 mile + beep test", time: "16:00" });
    assert.equal(r.added, 3);
    const c = r.team.sessions.filter(s => s.kind === "conditioning");
    assert.deepEqual(c.map(s => [s.date, s.note, s.time]), ["2027-01-05", "2027-01-12", "2027-01-19"].map(d => [d, "1 mile + beep test", "16:00"]));
    assert.equal(r.team.sessions.filter(s => s.kind === "practice").length, 3);
    assert.equal(S.repeatPractices(r.team, "2027-01-05", "2027-01-19", [2], { kind: "conditioning" }).added, 0);
});

test("parseSchedule drops weekdays but keeps opponents that start like one", async () => {
    const S = await import("../js/playbook/seasonModel.js");
    const opps = ["Montevallo", "Sunrise Academy", "Satsuma", "Monroe Academy", "Friendship", "Thursby", "Wedowee", "Tuesday Hill"];
    const r = S.parseSchedule(["2/12 vs Montevallo 4:30", "2/13 @ Sunrise Academy 5:00", "2/14 vs Satsuma 4 PM", "Mon 2/15 vs Monroe Academy 4:30",
        "Tues. 2/16 at Friendship", "Thurs 2/18 Thursby 4:30", "Wednesday, Feb 24, Wedowee"].join("\n"), "2026-12-29");
    assert.deepEqual(r.games.map(g => g.opp), opps.slice(0, 7));
    assert.equal(r.games[2].time, "16:00");
});
