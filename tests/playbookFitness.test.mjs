import { test } from "node:test";
import assert from "node:assert/strict";
import * as F from "../js/playbook/fitnessModel.js";

test("speeds follow the published protocol: 8.5 km/h, +0.5 per level", () => {
    assert.equal(F.levelSpeed(1), 8.5);
    assert.equal(F.levelSpeed(2), 9);
    assert.equal(F.levelSpeed(10), 13);
    assert.ok(Math.abs(F.shuttleSeconds(1) - 8.4706) < 0.001);
});

test("shuttles per level match the known table (7,8,8,9,9,10,10,11,11,11,12...)", () => {
    const got = Array.from({ length: 11 }, (_, i) => F.shuttlesInLevel(i + 1));
    assert.deepEqual(got, [7, 8, 8, 9, 9, 10, 10, 11, 11, 11, 12]);
    assert.equal(F.shuttlesInLevel(21), 16);
    assert.equal(Array.from({ length: 21 }, (_, i) => F.shuttlesInLevel(i + 1)).reduce((a, b) => a + b, 0), 247); // the published 21-level total
});

test("levels after the first last at least a minute, and less than a minute plus one shuttle", () => {
    for (let l = 2; l <= F.MAX_LEVEL; l++) {
        const sec = F.shuttlesInLevel(l) * F.shuttleSeconds(l);
        assert.ok(sec >= 60 - 1e-6 && sec <= 60 + F.shuttleSeconds(l) + 1e-6, `level ${l}: ${sec}`);
    }
});

test("schedule is increasing and ends each level", () => {
    const s = F.schedule();
    for (let i = 1; i < s.length; i++) assert.ok(s[i].at > s[i - 1].at);
    assert.equal(s.filter(b => b.last).length, F.MAX_LEVEL);
    assert.equal(s[0].level, 1); assert.equal(s[0].shuttle, 1);
});

test("position and completed shuttle", () => {
    const s = F.schedule();
    assert.deepEqual(F.positionAt(0, s), { level: 1, shuttle: 1, done: false });
    assert.deepEqual(F.positionAt(F.shuttleSeconds(1) + 0.01, s), { level: 1, shuttle: 2, done: false });
    assert.deepEqual(F.completed({ level: 3, shuttle: 4 }), { level: 3, shuttle: 3 });
    assert.deepEqual(F.completed({ level: 3, shuttle: 1 }), { level: 2, shuttle: 8 });
    assert.deepEqual(F.completed({ level: 1, shuttle: 1 }), { level: 0, shuttle: 0 });
    assert.equal(F.scoreText(7, 4), "7.4");
});

test("mile time parses m:ss and rejects nonsense", () => {
    assert.equal(F.parseClock("8:05"), 485);
    assert.equal(F.parseClock("12:30"), 750);
    assert.equal(F.parseClock("8:75"), null);
    assert.equal(F.parseClock("abc"), null);
    assert.equal(F.clockText(485), "8:05");
});

test("results: one per player and day, either test, round trip, bad input ignored", () => {
    let l = [];
    l = F.setResult(l, { name: "Sam", date: "2027-01-05", test: "mile", value: { seconds: 485, nonstop: true } });
    l = F.setResult(l, { name: "sam", date: "2027-01-05", test: "beep", value: { level: 7, shuttle: 4 } });
    assert.equal(l.length, 1);
    assert.deepEqual(l[0].mile, { seconds: 485, nonstop: true });
    assert.deepEqual(l[0].beep, { level: 7, shuttle: 4 });
    assert.equal(F.setResult(l, { name: "", date: "2027-01-05", test: "mile", value: {} }).length, 1);
    assert.equal(F.setResult(l, { name: "Al", date: "bad", test: "mile", value: {} }).length, 1);
    assert.deepEqual(F.parse(F.serialize(l)), l);
    assert.deepEqual(F.parse("nope"), []);
    assert.equal(F.removeResult(l, "SAM", "2027-01-05").length, 0);
});

test("mile run: finish by name, walked toggles on and off, undo", () => {
    let m = F.newMile(1000, "2027-01-05");
    m = F.finishMile(m, "Sam", 1000 + 485000);
    assert.equal(m.finished.Sam, 485);
    assert.equal(F.finishMile(m, "sam", 1000 + 600000).finished.Sam, 485, "a second tap does not overwrite");
    assert.equal(F.hasWalked(m, "Alex"), false);
    m = F.toggleWalked(m, "Alex");
    assert.equal(F.hasWalked(m, "alex"), true);
    m = F.toggleWalked(m, "ALEX");
    assert.equal(F.hasWalked(m, "Alex"), false);
    m = F.undoFinish(m, "SAM");
    assert.deepEqual(m.finished, {});
    assert.equal(F.finishMile(m, "", 5000), m);
});

test("mile run state survives save and load; junk is null", () => {
    let m = F.finishMile(F.newMile(1000, "2027-01-05"), "Sam", 301000);
    m = F.toggleWalked(m, "Sam");
    assert.deepEqual(F.parseMile(F.serializeMile(m)), m);
    assert.equal(F.parseMile("nope"), null);
    assert.equal(F.parseMile(JSON.stringify({ app: "playbook-mile", startedAt: "x", date: "bad" })), null);
    assert.equal(F.elapsedSec(F.newMile(5000, "2027-01-05"), 4000), 0);
});

test("extra names are kept once; clearing one test keeps the other", () => {
    let m = F.addName(F.addName(F.newMile(1, "2027-01-05"), "Jo"), "jo");
    assert.deepEqual(m.names, ["Jo"]);
    assert.deepEqual(F.parseMile(F.serializeMile(m)).names, ["Jo"]);
    let l = F.setResult([], { name: "Sam", date: "2027-01-05", test: "mile", value: { seconds: 480, nonstop: true } });
    l = F.setResult(l, { name: "Sam", date: "2027-01-05", test: "beep", value: { level: 5, shuttle: 2 } });
    const c = F.clearTest(l, "SAM", "2027-01-05", "mile");
    assert.equal(c.length, 1); assert.equal(c[0].mile, undefined); assert.deepEqual(c[0].beep, { level: 5, shuttle: 2 });
    assert.equal(F.clearTest(c, "Sam", "2027-01-05", "beep").length, 0);
});

test("didn't finish toggles, replaces a finish, and a finish replaces it", () => {
    let m = F.newMile(0, "2027-01-05");
    m = F.finishMile(m, "Sam", 400000);
    m = F.toggleDnf(m, "sam");
    assert.equal(F.hasDnf(m, "Sam"), true);
    assert.deepEqual(m.finished, {});
    m = F.toggleDnf(m, "SAM");
    assert.equal(F.hasDnf(m, "Sam"), false);
    m = F.toggleDnf(m, "Al");
    m = F.finishMile(m, "Al", 500000);
    assert.equal(F.hasDnf(m, "Al"), false);
    assert.deepEqual(F.parseMile(F.serializeMile(F.toggleDnf(F.newMile(1, "2027-01-05"), "Jo"))).dnf, ["Jo"]);
    const l = F.setResult([], { name: "Jo", date: "2027-01-05", test: "mile", value: { dnf: true, seconds: 400, nonstop: true } });
    assert.deepEqual(l[0].mile, { seconds: null, nonstop: false, dnf: true });
    assert.equal(F.mileText(l[0].mile), "didn't finish");
});

test("results by player: newest first, own earlier test only, no ranking", () => {
    let l = [];
    l = F.setResult(l, { name: "Sam", date: "2027-01-05", test: "mile", value: { seconds: 540, nonstop: true } });
    l = F.setResult(l, { name: "Sam", date: "2027-03-01", test: "mile", value: { seconds: 495, nonstop: true } });
    l = F.setResult(l, { name: "Sam", date: "2027-01-05", test: "beep", value: { level: 5, shuttle: 2 } });
    l = F.setResult(l, { name: "Sam", date: "2027-03-01", test: "beep", value: { level: 7, shuttle: 4 } });
    l = F.setResult(l, { name: "Alex", date: "2027-01-05", test: "mile", value: { seconds: 700, nonstop: false } });
    const p = F.byPlayer(l);
    assert.deepEqual(p.map(x => x.name), ["Alex", "Sam"]);
    assert.equal(p[1].days[0].date, "2027-03-01");
    assert.equal(p[1].change.mile, "Mile: 0:45 faster than the first test");
    assert.equal(p[1].change.beep, "Beep: 7.4 now, 5.2 the first time");
    assert.deepEqual(p[0].change, {});
    assert.equal(F.mileText(p[0].days[0].mile), "11:40, walked");
    const t = F.summaryText(l);
    assert.match(t, /Sam/); assert.match(t, /mile 8:15/); assert.ok(!/rank|best|worst|pass|fail/i.test(t));
});

// Coach's team goals (2026-12-20)
test("team goals: a mile goal needs a nonstop run at or under the time; counts are met of tested", async () => {
    const F = await import("../js/playbook/fitnessModel.js");
    const goals = F.parseGoals(F.serializeGoals({ mile: 480, beep: F.parseBeepScore("6.4") }));
    assert.deepEqual(goals, { mile: 480, beep: { level: 6, shuttle: 4 } });
    assert.equal(F.goalMet({ mile: { seconds: 470, nonstop: true } }, goals).mile, true);
    assert.equal(F.goalMet({ mile: { seconds: 470, nonstop: false } }, goals).mile, false);
    assert.equal(F.goalMet({ beep: { level: 7, shuttle: 1 } }, goals).beep, true);
    assert.equal(F.goalMet({ beep: { level: 6, shuttle: 3 } }, goals).beep, false);
    let list = F.setResult([], { name: "Eli", date: "2027-01-05", test: "mile", value: { seconds: 500, nonstop: true } });
    list = F.setResult(list, { name: "Eli", date: "2027-02-01", test: "mile", value: { seconds: 470, nonstop: true } });
    list = F.setResult(list, { name: "Sam", date: "2027-01-05", test: "mile", value: { seconds: 560, nonstop: true } });
    assert.deepEqual(F.goalCounts(list, goals).mile, { met: 1, tested: 2 });
    assert.deepEqual(F.parseGoals("junk"), { mile: null, beep: null });
    assert.equal(F.parseBeepScore("22"), null);
});

// 2026-12-21: the 5-10-5 shuttle (Eddie's pick). Two tries, best counts, one runner at a time.
test("5-10-5: tries are saved per player and day, best is the lowest", async () => {
    const F = await import("../js/playbook/fitnessModel.js");
    let l = F.setResult([], { name: "Maya", date: "2027-01-05", test: "mile", value: { seconds: 480, nonstop: true } });
    l = F.setTry(l, "maya", "2027-01-05", 1, 5.624);
    l = F.setTry(l, "Maya", "2027-01-05", 2, 5.48);
    assert.equal(l.length, 1);
    assert.equal(l[0].mile.seconds, 480, "the mile is kept");
    assert.deepEqual(l[0].agility.tries, [5.62, 5.48]);
    assert.equal(F.agilityBest(l[0].agility), 5.48);
    assert.equal(F.agilityText(l[0].agility), "5.48 (5.62, 5.48)");
    assert.equal(F.agilityText({ tries: [6.1] }), "6.10");
    assert.equal(F.cleanTry(1.5), null); assert.equal(F.cleanTry(45), null); assert.equal(F.cleanTry(""), null);
    assert.equal(F.parseSeconds("5.6"), 5.6); assert.equal(F.parseSeconds("5,62"), 5.62); assert.equal(F.parseSeconds("5"), 5); assert.equal(F.parseSeconds("abc"), null);
    l = F.setTry(l, "Maya", "2027-01-05", 1, null); l = F.setTry(l, "Maya", "2027-01-05", 2, null);
    assert.equal(l[0].agility, undefined, "no tries left removes the test");
    assert.equal(l[0].mile.seconds, 480);
    const only = F.setTry([], "Eli", "2027-01-05", 1, 6.2);
    assert.deepEqual(F.setTry(only, "Eli", "2027-01-05", 1, null), [], "a row with nothing left goes");
    assert.equal(F.clearTest(only, "Eli", "2027-01-05", "mile").length, 1, "clearing another test keeps a 5-10-5 row");
    assert.deepEqual(F.parse(F.serialize(only)), only);
});

test("5-10-5: try 1 for everyone in order, then try 2; skipped players come back last", async () => {
    const F = await import("../js/playbook/fitnessModel.js");
    const names = ["Ava", "Eli", "Sam"], d = "2027-01-05";
    let l = [];
    assert.deepEqual(F.nextRunner(names, l, d), { name: "Ava", n: 1 });
    l = F.setTry(l, "Ava", d, 1, 5.9);
    assert.deepEqual(F.nextRunner(names, l, d, ["Eli"]), { name: "Sam", n: 1 });
    l = F.setTry(l, "Sam", d, 1, 6.0);
    assert.deepEqual(F.nextRunner(names, l, d, ["Eli"]), { name: "Eli", n: 1 }, "the skipped player is not lost");
    l = F.setTry(l, "Eli", d, 1, 5.7);
    assert.deepEqual(F.nextRunner(names, l, d), { name: "Ava", n: 2 });
    for (const n of names) l = F.setTry(l, n, d, 2, 5.5);
    assert.equal(F.nextRunner(names, l, d), null);
});

test("5-10-5: merges on first sync and reads in each player's change", async () => {
    const F = await import("../js/playbook/fitnessModel.js");
    const mine = F.setResult([], { name: "Eli", date: "2027-01-05", test: "mile", value: { seconds: 480, nonstop: true } });
    const theirs = F.setTry([], "Eli", "2027-01-05", 1, 5.8);
    assert.deepEqual(F.mergeResults(mine, theirs)[0].agility.tries, [5.8]);
    let l = F.setTry([], "Eli", "2027-01-05", 1, 5.8);
    l = F.setTry(l, "Eli", "2027-01-15", 1, 5.6);
    assert.equal(F.byPlayer(l)[0].change.agility, "5-10-5: 0.20 s faster than the first test");
    assert.match(F.summaryText(l), /5-10-5 5\.60/);
});
