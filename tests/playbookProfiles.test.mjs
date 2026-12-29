import test from "node:test";
import assert from "node:assert/strict";
import * as GL from "../js/playbook/gameLogModel.js";
import * as K from "../js/playbook/skillModel.js";
import * as P from "../js/playbook/profileModel.js";
import { emptyTeam, openSession, setMark } from "../js/playbook/teamModel.js";

const roster = ["Marcus", "Eli", "Sam", "Theo", "Wes"].map((name, i) => ({ id: "r" + (i + 1), name, num: i + 1, pos: "Any" }));

// ---------- saved games ----------
test("a saved game round-trips and one date holds one game", () => {
    let log = GL.emptyLog();
    log = GL.saveGame(log, { date: "2027-02-12", opp: "Lakeside", us: 2, them: 1, done: true, mins: { r1: 50, r2: 0 }, goals: [{ by: "r1", ast: "r2" }, { by: "", ast: "" }] });
    log = GL.saveGame(log, { date: "2027-02-12", opp: "Lakeside", us: 3, them: 1, mins: { r1: 52 }, goals: [{ by: "r1" }, { by: "r4" }, { by: "own" }] });
    const back = GL.parseLog(GL.serializeLog(log));
    assert.equal(back.games.length, 1);
    assert.deepEqual(back.games[0].mins, { r1: 52 }, "zero minutes are not kept");
    assert.equal(back.games[0].goals[2].by, "own");
    assert.equal(GL.parseLog("nonsense").games.length, 0);
});

test("a scorer can't assist their own goal, and an own goal has no assist", () => {
    const g = GL.cleanGame({ date: "2027-02-12", us: 2, goals: [{ by: "r1", ast: "r1" }, { by: "own", ast: "r2" }] });
    assert.equal(g.goals[0].ast, "");
    assert.equal(g.goals[1].ast, "");
});

test("the game clock's record keeps minutes from the clock and a scorer fixed later", () => {
    const live = { date: "2027-02-12", us: 2, them: 0, status: "final", scorers: [{ by: "r1", ast: "" }, { by: "", ast: "" }] };
    const keep = { goals: [{ by: "r1", ast: "" }, { by: "r4", ast: "r2" }] };
    const rec = GL.fromLive(live, { opp: "X", ids: ["r1", "r2", "r3"], played: id => ({ r1: 60 * 60000, r2: 29.6 * 60000 })[id] || 0, keep });
    assert.deepEqual(rec.mins, { r1: 60, r2: 30 });
    assert.equal(rec.goals[1].by, "r4", "a blank goal keeps the coach's later fix");
    assert.equal(rec.done, true);
});

test("score changes keep one goal entry per goal; by hand works with no minutes", () => {
    let log = GL.byHand(GL.emptyLog(), { date: "2027-02-16", opp: "Pine Hill", us: 3, them: 2 });
    assert.equal(GL.findGame(log, "2027-02-16").goals.length, 3);
    log = GL.setGoal(log, "2027-02-16", 0, { by: "r2", ast: "r1" });
    log = GL.setScore(log, "2027-02-16", 1, 2);
    const g = GL.findGame(log, "2027-02-16");
    assert.equal(g.goals.length, 1);
    assert.equal(g.goals[0].by, "r2");
    assert.equal(GL.unnamedGoals(log), 0);
    assert.deepEqual(GL.record(log), { w: 0, l: 1, t: 0, gf: 1, ga: 2, games: 1 });
});

test("two copies of the games merge by date, newer save wins", () => {
    const a = GL.saveGame(GL.emptyLog(), { date: "2027-02-12", us: 1, them: 0, at: 5 });
    const b = GL.saveGame(GL.saveGame(GL.emptyLog(), { date: "2027-02-12", us: 2, them: 0, at: 9 }), { date: "2027-02-19", us: 0, them: 0, at: 1 });
    const m = GL.mergeLogs(a, b);
    assert.equal(m.games.length, 2);
    assert.equal(GL.findGame(m, "2027-02-12").us, 2);
});

// ---------- skills ----------
test("skill tests keep a best, the best before it and the next mark", () => {
    let st = K.emptySkills();
    st = K.setEntry(st, "juggle", "r1", "2027-01-05", 30);
    st = K.setEntry(st, "juggle", "r1", "2027-02-01", 51);
    st = K.setEntry(st, "juggle", "r1", "2027-02-20", 44);
    st = K.setEntry(st, "juggle", "r1", "2027-03-02", 64);
    assert.deepEqual(K.bestOf(st, "juggle", "r1"), { v: 64, d: "2027-03-02", prev: 51 });
    assert.equal(K.nextMark(64), 75);
    assert.equal(K.nextMark(75), 100);
    const nb = K.newBests(st, "2027-02-25");
    assert.equal(nb.length, 1);
    assert.equal(nb[0].prev, 51);
    assert.equal(K.newBests(K.setEntry(K.emptySkills(), "wall", "r2", "2027-03-02", 9), "2027-03-01").length, 0, "a first number is not a new best");
});

test("typing again the same day replaces it, blank removes it, and the list round-trips", () => {
    let st = K.setEntry(K.emptySkills(), "juggle", "r1", "2027-03-02", 10);
    st = K.setEntry(st, "juggle", "r1", "2027-03-02", 12);
    assert.equal(st.entries.length, 1);
    st = K.setEntry(st, "juggle", "r1", "2027-03-02", "");
    assert.equal(st.entries.length, 0);
    const add = K.addSkill(st, "Toe taps in 30 sec");
    assert.ok(add.id);
    assert.equal(K.addSkill(add.st, "toe taps in 30 SEC").id, null, "no duplicate names");
    const back = K.parseSkills(K.serializeSkills(K.setEntry(add.st, add.id, "r3", "2027-03-02", 41)));
    assert.equal(back.skills.length, 4);
    assert.equal(back.entries[0].v, 41);
    assert.equal(K.removeSkill(back, add.id).entries.length, 0);
});

// ---------- profiles and the dashboard ----------
function sampleData() {
    let team = emptyTeam();
    const days = ["2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04", "2027-02-08", "2027-02-09", "2027-02-10", "2027-02-11"];
    for (const d of days) {
        const o = openSession(team, d, "practice"); team = o.team;
        for (const p of roster) team = setMark(team, o.id, p.id, "here");
        if (["2027-02-03", "2027-02-09", "2027-02-11"].includes(d)) team = setMark(team, o.id, "r3", "absent");
    }
    let log = GL.emptyLog();
    log = GL.saveGame(log, { date: "2027-02-05", opp: "A", us: 2, them: 1, mins: { r1: 60, r2: 50, r3: 40, r4: 30, r5: 10 }, goals: [{ by: "r1", ast: "r4" }, { by: "r1", ast: "" }] });
    log = GL.saveGame(log, { date: "2027-02-12", opp: "B", us: 1, them: 1, mins: { r1: 40, r2: 50, r3: 40, r4: 30, r5: 14 }, goals: [{ by: "", ast: "" }] });
    const results = [
        ...roster.map((p, i) => ({ name: p.name, date: "2027-01-05", mile: { seconds: 450 + i * 10, nonstop: true } })),
        ...roster.slice(0, 3).map((p, i) => ({ name: p.name, date: "2027-02-10", mile: { seconds: 420 + i * 10, nonstop: true } }))
    ];
    let skills = K.setEntry(K.emptySkills(), "juggle", "r1", "2027-02-01", 51);
    skills = K.setEntry(skills, "juggle", "r1", "2027-02-10", 64);
    return { roster, team, log, results, goals: { mile: 440, beep: null }, skills, today: "2027-02-12" };
}

test("a profile adds up attendance, games, fitness and skills without typing anything twice", () => {
    const d = sampleData();
    const m = P.profile(d, "r1");
    assert.equal(m.totals.g, 2);
    assert.equal(m.totals.mins, 100);
    assert.equal(m.totals.perGame, 50);
    assert.equal(m.att.held, 8);
    assert.equal(m.att.absent, 0);
    assert.equal(m.fit.mile.first, 450);
    assert.equal(m.fit.mile.best, 420);
    assert.equal(P.mileChange(m.fit.mile), "30 sec faster");
    assert.equal(m.fit.met.mile, true);
    assert.deepEqual(P.nextGoal(m), { name: "Juggling record", next: 75, left: 11, frac: 11 / 75 });
    assert.equal(P.profile(d, "r4").totals.a, 1);
    assert.equal(P.profile(d, "nobody"), null);
});

test("the dashboard flags missed practices, unnamed goals, fewest minutes and retests, three at most", () => {
    const d = sampleData();
    const w = P.worthALook(d);
    assert.equal(w.length, 3);
    assert.equal(w[0].text, "Sam missed 3 of the last 8 practices");
    assert.equal(w[0].sub, "3 make-up runs still owed");
    assert.equal(w[1].text, "1 goal has no scorer yet");
    assert.equal(w[2].text, "Wes plays 12 minutes a game");
    const t = P.teamTests(d);
    assert.equal(t.mile, "2027-02-10");
    // Room for the retest line once the others are gone.
    const calm = { ...d, team: emptyTeam(), log: GL.emptyLog() };
    assert.equal(P.worthALook(calm)[0].text, "Theo and Wes have no mile retest");
});

test("leaders, record and recent bests come from the saved data", () => {
    const d = sampleData();
    assert.deepEqual(P.leaders(d, "goals").map(x => [x.name, x.text]), [["Marcus", "2"]]);
    assert.equal(P.leaders(d, "minutes")[0].name, "Eli");
    assert.deepEqual(P.leaders(d, "mile").slice(0, 2).map(x => x.text), ["7:00", "7:10"]);
    assert.equal(P.leaders(d, "juggle")[0].text, "64");
    assert.ok(P.boards(d).some(b => b.id === "juggle"));
    assert.ok(!P.boards(d).some(b => b.id === "wall"), "a skill nobody tested has no board");
    const s = P.season(d);
    assert.equal(s.w, 1); assert.equal(s.t, 1); assert.equal(s.gf, 3);
    const nb = P.recentBests(d);
    assert.ok(nb.some(x => x.name === "Marcus" && x.what === "juggling record" && x.now === "64"));
    assert.ok(nb.some(x => x.name === "Marcus" && x.what === "mile" && x.now === "7:00" && x.was === "7:30"));
    const f = P.fitnessSince(d);
    assert.equal(f.mile.firstText, "7:50");
    assert.equal(f.mile.met, 3);
});

test("the players table marks a mile that is Day 1 only", () => {
    const rows = P.rows(sampleData());
    const wes = rows.find(r => r.name === "Wes"), marcus = rows.find(r => r.name === "Marcus");
    assert.equal(wes.mileOld, true);
    assert.equal(marcus.mileOld, false);
    assert.equal(marcus.skill, 64);
    assert.equal(rows.find(r => r.name === "Sam").miss, 3);
});

// ---------- sync ----------
import { mergeStates, SYNC_KEYS } from "../js/playbook/syncModel.js";
import { KEYS } from "../js/playbook/store.js";
import { serializeRoster } from "../js/playbook/rosterModel.js";

test("saved games and skill tests sync, and a first link points the account's players at the joined roster", () => {
    assert.ok(SYNC_KEYS.includes(KEYS.games) && SYNC_KEYS.includes(KEYS.skills));
    const local = { [KEYS.roster]: serializeRoster([{ id: "r1", name: "Marcus", num: 10, pos: "MID", here: true, note: "" }]) };
    const remote = {
        [KEYS.roster]: serializeRoster([{ id: "r1", name: "Eli", num: 7, pos: "MID", here: true, note: "" }, { id: "r2", name: "Marcus", num: 10, pos: "MID", here: true, note: "" }]),
        [KEYS.games]: GL.serializeLog(GL.saveGame(GL.emptyLog(), { date: "2027-02-12", us: 1, them: 0, mins: { r2: 60, r1: 30 }, goals: [{ by: "r2", ast: "r1" }] })),
        [KEYS.skills]: K.serializeSkills(K.setEntry(K.emptySkills(), "juggle", "r2", "2027-02-12", 64))
    };
    const out = mergeStates(local, remote);
    const g = GL.parseLog(out[KEYS.games]).games[0];
    assert.equal(g.mins.r1, 60, "the account's Marcus is this device's r1");
    assert.equal(g.goals[0].by, "r1");
    assert.equal(g.goals[0].ast, "r2", "the account's Eli got a new id");
    assert.equal(K.parseSkills(out[KEYS.skills]).entries[0].r, "r1");
});

// ---------- game-day tracking ----------
import * as TR from "../js/playbook/trackModel.js";
import * as LV from "../js/playbook/liveModel.js";

test("tap a player: goal with assist, their goal, sub, hurt, and every tap can be undone", () => {
    const game = { minutes: 30, periods: 2, formation: "4-4-2", lineups: [["a", "b", "c"]], squad: ["a", "b", "c", "d", "e"] };
    const T0 = 1_000_000, min = 60000;
    let l = LV.start({ ...LV.newLive(game, "2027-03-09"), onField: ["a", "b", "c"] }, T0);
    l = TR.goal(l, game, T0 + 7.5 * min, "a", "b");
    assert.equal(l.us, 1);
    assert.deepEqual(l.scorers, [{ by: "a", ast: "b" }]);
    assert.deepEqual(TR.lastEvent(l), { m: 8, k: "goal", by: "a", ast: "b" });
    assert.equal(TR.goal(l, game, T0, "d").us, 1, "only a player on the field can score");
    l = TR.goalAgainst(l, game, T0 + 10 * min);
    assert.equal(l.them, 1);
    l = TR.subOut(l, game, T0 + 15 * min, "c", "e");
    assert.deepEqual(l.onField, ["a", "b", "e"]);
    assert.equal(Math.round(LV.playedMs(l, T0 + 15 * min, "c") / min), 15);
    assert.deepEqual(TR.bench(l, game.squad, T0 + 15 * min), ["d", "c"], "fewest minutes first");
    l = TR.hurt(l, game, T0 + 20 * min, "b", "out", "d");
    assert.deepEqual(l.onField, ["a", "d", "e"]);
    assert.equal(l.hurt.b, "out");
    assert.ok(!TR.bench(l, game.squad, T0 + 20 * min).includes("b"), "out players leave the bench");
    assert.equal(TR.subOut(l, game, T0 + 21 * min, "a", "b"), l, "an out player can't come back on");
    l = TR.undo(l, T0 + 21 * min);
    assert.deepEqual(l.onField, ["a", "b", "e"]);
    assert.equal(l.hurt.b, undefined);
    l = TR.undo(TR.undo(TR.undo(l, T0 + 21 * min), T0 + 21 * min), T0 + 21 * min);
    assert.equal(l.us, 0); assert.equal(l.them, 0); assert.deepEqual(l.scorers, []);
    assert.equal(TR.undo(l, T0 + 22 * min), l, "nothing left to undo");
});

test("hurt with nobody to bring on leaves the spot empty; the second half counts from minute 31", () => {
    const game = { minutes: 30, periods: 2, formation: "4-4-2", lineups: [["a", "b"]], squad: ["a", "b"] };
    const T0 = 0, min = 60000;
    let l = LV.start({ ...LV.newLive(game, "d"), onField: ["a", "b"] }, T0);
    l = TR.hurt(l, game, T0 + 5 * min, "a", "limited");
    assert.deepEqual(l.onField, ["", "b"]);
    assert.equal(Math.round(LV.playedMs(l, T0 + 25 * min, "a") / min), 5);
    l = LV.nextPeriod(LV.pause(l, 30 * min), game, 30 * min);
    l = LV.start(l, 40 * min);
    assert.equal(TR.minuteOf(l, game, 40 * min + 30000), 31);
    assert.equal(TR.eventText({ k: "hurt", rid: "a", how: "limited" }, x => x.toUpperCase()), "A hurt, limited");
});

// ---- season minutes, kept timeline, cards (2026-12-20) ----
test("season minutes add up earlier saved games only", () => {
    let log = GL.emptyLog();
    log = GL.saveGame(log, GL.cleanGame({ date: "2026-12-08", us: 1, them: 0, mins: { r1: 50, r2: 20 }, goals: [] }));
    log = GL.saveGame(log, GL.cleanGame({ date: "2026-12-12", us: 0, them: 0, mins: { r1: 40, r3: 30 }, goals: [] }));
    log = GL.saveGame(log, GL.cleanGame({ date: "2026-12-22", us: 0, them: 0, mins: { r2: 60 }, goals: [] }));
    assert.deepEqual(GL.seasonMinutes(log, "2026-12-22"), { r1: 90, r2: 20, r3: 30 });
    assert.equal(GL.gamesBefore(log, "2026-12-22"), 2);
    assert.deepEqual(GL.behind({ r1: 90, r2: 20, r3: 30 }, ["r1", "r2", "r3", "r4"]), ["r4", "r2", "r3"]);
});
test("a saved game keeps its timeline, cleaned", () => {
    const g = GL.cleanGame({ date: "2026-12-22", us: 1, them: 0, mins: {}, goals: [{ by: "r1", ast: "" }], events: [
        { m: 12, k: "goal", by: "r1", ast: "r2" }, { m: 20, k: "card", rid: "r3", c: "y" }, { m: 30, k: "sub", off: "r3", on: "r4" },
        { m: 31, k: "note", text: "anything" }, { m: 33, k: "hurt", rid: "r5", how: "out", why: "knee" }, { m: 40, k: "card", rid: "r1", c: "blue" }] });
    assert.deepEqual(g.events, [{ m: 12, k: "goal", by: "r1", ast: "r2" }, { m: 20, k: "card", rid: "r3", c: "y" }, { m: 30, k: "sub", off: "r3", on: "r4" }, { m: 33, k: "hurt", rid: "r5", how: "out" }]);
    assert.equal(GL.parseLog(GL.serializeLog({ games: [g] })).games[0].events.length, 4);
    assert.equal("events" in GL.cleanGame({ date: "2026-12-22", mins: {}, goals: [] }), false, "old games stay as they were");
});
test("cards: yellow is noted, red sends the player off with the spot left empty, and Undo takes it back", () => {
    const game = { minutes: 30, periods: 2, formation: "4-4-2", lineups: [["a", "b", "c"]], squad: ["a", "b", "c", "d", "e"] };
    const T0 = 1_000_000, min = 60000;
    let l = LV.start({ ...LV.newLive(game, "2027-03-09"), onField: ["a", "b", "c"] }, T0);
    l = TR.card(l, game, T0 + 5 * min, "a", "y");
    assert.deepEqual(l.onField, ["a", "b", "c"]);
    assert.deepEqual(TR.lastEvent(l), { m: 5, k: "card", rid: "a", c: "y" });
    assert.equal(TR.eventText(TR.lastEvent(l), x => x.toUpperCase()), "Yellow card, A");
    l = TR.card(l, game, T0 + 10 * min, "b", "r");
    assert.deepEqual(l.onField, ["a", "", "c"]);
    assert.equal(Math.round(LV.playedMs(l, T0 + 20 * min, "b") / min), 10, "minutes stop at the red card");
    assert.ok(!TR.bench(l, game.squad, T0 + 10 * min).includes("b"), "sent off: not on the bench");
    assert.equal(TR.subOut(l, game, T0 + 11 * min, "c", "b"), l, "a sent-off player can't come back on");
    assert.deepEqual(TR.cardsOf(l, "a"), { y: 1, r: 0 });
    assert.equal(TR.card(l, game, T0, "d", "y"), l, "only players on the field");
    const back = TR.undo(l, T0 + 12 * min);
    assert.deepEqual(back.onField, ["a", "b", "c"]);
});
test("after a red card the next period stays one short and the sent-off player never comes back", () => {
    const ids = ["k", "a", "b", "c", "e", "f", "g", "h", "i", "j", "l", "d"];
    const first = ids.slice(0, 11), second = [...ids.slice(0, 3), "d", ...ids.slice(4, 11)]; // c off, d on at half time
    const game = { minutes: 30, periods: 2, formation: "4-4-2", lineups: [first, second], squad: ids };
    const T0 = 1_000_000, min = 60000, t = T0 + 30 * min;
    const begin = () => LV.start({ ...LV.newLive(game, "2027-03-09"), onField: first }, T0);
    // b is planned for the 2nd half too: their spot stays empty
    let row = TR.nextLineup(LV.nextPeriod(TR.card(begin(), game, T0 + 5 * min, "b", "r"), game, t), t);
    assert.equal(row[2], ""); assert.equal(row.filter(Boolean).length, 10);
    // c was not planned for the 2nd half: the plan would field 11, so one field player sits
    row = TR.nextLineup(LV.nextPeriod(TR.card(begin(), game, T0 + 5 * min, "c", "r"), game, t), t);
    assert.equal(row.filter(Boolean).length, 10, "still one short");
    assert.equal(row[0], "k", "the keeper stays");
    assert.ok(!row.includes("c"));
});

// 2026-12-21: the 5-10-5 shows on each player's page: best (lowest) and change since Day 1.
test("player page reads the 5-10-5", async () => {
    const P = await import("../js/playbook/profileModel.js");
    const F = await import("../js/playbook/fitnessModel.js");
    let l = F.setTry([], "Maya", "2027-01-05", 1, 5.62);
    l = F.setTry(l, "Maya", "2027-01-05", 2, 5.48);
    l = F.setTry(l, "Maya", "2027-01-15", 1, 5.41);
    const f = P.fitnessOf(l, "maya", { mile: null, beep: null });
    assert.deepEqual([f.agility.first, f.agility.best, f.agility.tests, f.agility.bestDate], [5.48, 5.41, 2, "2027-01-15"]);
    assert.equal(P.agilityChange(f.agility), "0.07 sec faster");
    assert.equal(P.agilityText(5.4), "5.40");
    assert.equal(P.fitnessOf([], "Maya", { mile: null, beep: null }).agility, null);
});

test("trend lines: one point per test day, better is always higher", async () => {
    const P = await import("../js/playbook/profileModel.js");
    const F = await import("../js/playbook/fitnessModel.js");
    let l = F.setTry([], "Maya", "2027-01-15", 1, 5.48);
    l = F.setTry(l, "Maya", "2027-01-05", 1, 5.62);
    l = F.setTry(l, "Maya", "2027-01-05", 2, 5.55);
    l = F.setResult(l, { name: "Maya", date: "2027-01-05", test: "beep", value: { level: 6, shuttle: 4 } });
    l = F.setResult(l, { name: "Maya", date: "2027-01-15", test: "beep", value: { level: 7, shuttle: 1 } });
    l = F.setResult(l, { name: "Maya", date: "2027-01-05", test: "mile", value: { dnf: true } });
    assert.deepEqual(P.trendOf(l, "maya", "agility"), [{ date: "2027-01-05", v: 5.55 }, { date: "2027-01-15", v: 5.48 }]);
    assert.deepEqual(P.trendOf(l, "Maya", "beep").map(p => p.v), [604, 701]);
    assert.deepEqual(P.trendOf(l, "Maya", "mile"), [], "didn't finish is not a point");
    const box = { w: 300, h: 100, pad: 20 };
    const ag = P.trendPoints(P.trendOf(l, "Maya", "agility"), { ...box, lowerIsBetter: true });
    assert.ok(ag[1].y < ag[0].y, "a faster 5-10-5 is higher");
    const bp = P.trendPoints(P.trendOf(l, "Maya", "beep"), { ...box, lowerIsBetter: false });
    assert.ok(bp[1].y < bp[0].y, "a higher beep score is higher");
    assert.deepEqual([ag[0].x, ag[1].x], [20, 280]);
    const flat = P.trendPoints([{ date: "a", v: 5 }, { date: "b", v: 5 }], { ...box, lowerIsBetter: true });
    assert.equal(flat[0].y, 50);
    assert.deepEqual(P.trendPoints([], { ...box, lowerIsBetter: true }), []);
});

// 2026-12-21: the 5-10-5 joins the team view: Players table, retest reminder, fitness since Day 1, new bests.
test("5-10-5 on the team view", async () => {
    const P = await import("../js/playbook/profileModel.js");
    const F = await import("../js/playbook/fitnessModel.js");
    const roster = [{ id: "r1", name: "Ava" }, { id: "r2", name: "Eli" }, { id: "r3", name: "Sam" }];
    let results = [];
    for (const [n, t] of [["Ava", 5.9], ["Eli", 6.1], ["Sam", 5.7]]) results = F.setTry(results, n, "2027-01-05", 1, t);
    results = F.setTry(results, "Ava", "2027-01-15", 1, 5.6);
    results = F.setTry(results, "Eli", "2027-01-15", 1, 6.0);
    const data = { roster, results, goals: { mile: null, beep: null }, team: { sessions: [], marks: {}, runs: [] }, log: { games: [] }, skills: { skills: [], entries: [] }, today: "2027-01-17" };
    const t = P.teamTests(data);
    assert.deepEqual([t.firstAgility, t.agility], ["2027-01-05", "2027-01-15"]);
    const rows = P.rows(data);
    assert.deepEqual(rows.map(r => [r.ag, r.agOld]), [[5.6, false], [6.0, false], [5.7, true]]);
    const look = P.worthALook(data).find(x => x.kind === "test");
    assert.equal(look.text, "Sam has no 5-10-5 retest");
    const fs = P.fitnessSince(data);
    assert.deepEqual([fs.agility.first, fs.agility.best, fs.agility.bestText], [5.9, 5.7, "5.70"]);
    const nb = P.recentBests(data);
    assert.deepEqual(nb.map(b => `${b.name} ${b.what} ${b.now} ${b.was}`).sort(), ["Ava 5-10-5 5.60 5.90", "Eli 5-10-5 6.00 6.10"]);
});

test("skill tests: who is on the list and who is left off always adds up to the roster", () => {
    const st = K.setEntry(K.emptySkills(), "juggle", "r6", "2027-01-20", 12);
    const roster = [{ id: "r1", name: "Ava" }, { id: "r2", name: "Eli", status: "out" }, { id: "r3", name: "Sam" }, { id: "r4", name: "New", here: true }, { id: "r5", name: "Leo", here: false }, { id: "r6", name: "Max" }];
    // r8 and r9 were deleted from the roster after attendance; Eli is marked here but Out.
    const sessions = [{ date: "2027-01-20", marks: { r1: "here", r2: "here", r3: "absent", r6: "absent", r8: "here", r9: "here" } }, { date: "2027-01-20", cancelled: true, marks: { r3: "here" } }];
    const who = K.whoTests({ roster, sessions, st, date: "2027-01-20", today: "2027-01-20" });
    assert.deepEqual(who.list.map(p => p.name), ["Ava", "New", "Max"]);
    assert.equal(K.whoLine(who), "3 players, from attendance. Left off: Eli (out), Sam (absent), Leo (not here).");
    // an older day ignores today's check box; no attendance leaves only Out off
    assert.equal(K.whoLine(K.whoTests({ roster, sessions, st, date: "2027-01-13", today: "2027-01-20" })), "5 players. Left off: Eli (out).");
    assert.equal(K.whoLine(K.whoTests({ roster: [], sessions, st, date: "2027-01-20", today: "2027-01-20" })), "");
});
