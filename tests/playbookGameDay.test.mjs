// The nine game fixes (2026-12-29): ending a half, saved games kept, the plan after a sub, fixing any tap,
// who came, formations, and two games in one day.
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "../js/playbook/gameModel.js";
import * as GL from "../js/playbook/gameLogModel.js";
import * as L from "../js/playbook/liveModel.js";
import * as S from "../js/playbook/seasonModel.js";
import * as T from "../js/playbook/teamModel.js";
import * as TR from "../js/playbook/trackModel.js";
import * as Rules from "../js/playbook/seasonRules.js";
import { weekView } from "../js/playbook/weekModel.js";
import { KEYS } from "../js/playbook/store.js";
import { mergeText } from "../js/playbook/mergeModel.js";
import { mergeStates } from "../js/playbook/syncModel.js";

const MIN = 60000, T0 = 1e12, day = "2027-02-06";
const ids = Array.from({ length: 16 }, (_, i) => "r" + (i + 1)), roster = ids.map((id, i) => ({ id, name: "P" + (i + 1), pos: i ? "Any" : "GK" }));
const first = ids.slice(0, 11), second = [...ids.slice(0, 6), ...ids.slice(11)]; // r7..r11 off, r12..r16 on
const game = { ...G.newGame(), squad: ids, lineups: [first, second] };
const go = () => L.start(L.newLive(game, day), T0);
const at = m => T0 + m * MIN, mins = (l, now, r) => Math.round(L.playedMs(l, now, r) / MIN);

test("a half can end with time showing: only the time played counts, and a wrong tap goes back", () => {
    const l = L.endPeriod(go(), at(25));
    assert.ok(L.isOver(l, at(25))); assert.equal(mins(l, at(40), "r1"), 25);
    assert.equal(TR.minuteOf(l, game, at(40)), 25);
    const back = L.keepPlaying(L.parseLive(L.serializeLive(l)));
    assert.equal(back.status, "running"); assert.equal(L.remaining(back, at(26)), 4 * MIN); assert.equal(mins(back, at(26), "r1"), 26);
    const next = L.start(L.nextPeriod(l, game, at(35)), at(35));
    assert.equal(next.early, undefined); assert.equal(L.remaining(next, at(35)), 30 * MIN); assert.equal(mins(next, at(45), "r1"), 35);
    const paused = L.endPeriod(L.pause(go(), at(10)), at(12));
    assert.equal(L.keepPlaying(paused).leftMs, 20 * MIN);
    assert.equal(L.endPeriod(L.newLive(game, day), T0).status, "ready"); // nothing to end yet
});
test("full time tapped too soon goes back to the end of the last half", () => {
    let l = L.endPeriod(L.start(L.nextPeriod(L.endPeriod(go(), at(30)), game, at(30)), at(30)), at(50));
    l = L.nextPeriod(l, game, at(50));
    assert.ok(L.isFinal(l));
    const r = L.reopen(l); assert.ok(L.isOver(r, at(51))); assert.equal(mins(r, at(51), "r1"), 50);
});
test("one early sub: every planned starter still starts the 2nd half", () => {
    const l = TR.subOut(go(), game, at(12), "r9", "r13"); // r13 was due to start the 2nd half anyway
    const up = TR.nextUp(L.pause(l, at(29)), game, at(29));
    assert.deepEqual([...up.field].sort(), [...second].sort()); assert.deepEqual(up.sits, []);
    const l2 = TR.subOut(go(), game, at(12), "r7", "r8"); assert.equal(l2.onField.includes("r8"), true); // r8 is on already: refused
    // Someone the plan sits comes on for a player the plan leaves on: that sub stands.
    const keep = TR.subOut(TR.subOut(go(), game, at(5), "r7", "r12"), game, at(12), "r2", "r7");
    assert.ok(TR.nextUp(keep, game, at(29)).field.includes("r7")); assert.ok(!TR.nextUp(keep, game, at(29)).field.includes("r2"));
});
test("a change made at the break is kept, and says which planned starter it leaves out", () => {
    let l = TR.subOut(L.endPeriod(go(), at(30)), game, at(31), "r7", "r16"); // what the plan wanted anyway
    assert.deepEqual([...TR.nextUp(l, game, at(31)).field].sort(), [...second].sort());
    l = TR.subOut(L.endPeriod(go(), at(30)), game, at(31), "r3", "r12"); // r3 is planned to stay on
    let up = TR.nextUp(l, game, at(31));
    assert.ok(!up.field.includes("r3")); assert.ok(up.field.includes("r12")); assert.equal(up.field.filter(Boolean).length, 11);
    assert.equal(new Set(up.field).size, 11);
    const short = { ...game, lineups: [first, [...first.slice(0, 10), "r12"]] }; // r11 -> r12 planned
    l = TR.subOut(L.endPeriod(L.start(L.newLive(short, day), T0), at(30)), short, at(31), "r11", "r15");
    up = TR.nextUp(l, short, at(31));
    assert.ok(up.field.includes("r15")); assert.deepEqual(up.sits, ["r12"]);
    assert.equal(TR.nextUp(TR.undo(l, at(32)), short, at(32)).field.includes("r12"), true); // Undo gives the plan back
});
test("no plan for the 2nd half: the same players carry on", () => {
    const one = { ...game, lineups: [first, Array(11).fill("")] };
    assert.deepEqual(TR.nextUp(L.start(L.newLive(one, day), T0), one, at(30)).field, first);
});
test("random subs never put a player on twice or leave a spot empty at the break", () => {
    let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 400; k++) {
        let l = go(), now = T0;
        const act = () => { const on = l.onField, off = on[rnd(11)], b = TR.bench(l, ids, now); l = TR.subOut(l, game, now, off, b[rnd(b.length)]); };
        for (let i = rnd(5); i > 0; i--) { now += 4 * MIN; act(); }
        l = L.endPeriod(l, now + MIN); now += 2 * MIN;
        for (let i = rnd(4); i > 0; i--) act();
        const f = TR.nextUp(l, game, now).field;
        assert.equal(f.filter(Boolean).length, 11, `round ${k}`); assert.equal(new Set(f).size, 11, `round ${k}`);
        for (const b of l.brk) if (!l.brk.some(x => x !== b && (x.off === b.on || x.on === b.off))) { assert.ok(f.includes(b.on), `on ${k}`); assert.ok(!f.includes(b.off), `off ${k}`); }
    }
});
test("undo after filling a spot takes back the fill, not the goal before it", () => {
    const short = { ...game, lineups: [[...first.slice(0, 10), ""], second] };
    let l = TR.goal(L.start(L.newLive(short, day), T0), short, at(3), "r5");
    l = TR.fillSpot(l, at(4), 10, "r15");
    l = TR.undo(l, at(5));
    assert.equal(l.us, 1); assert.equal(l.onField[10], "");
});
test("any line can be fixed later: a wrong goal, scorer, card, hurt or sub", () => {
    let l = TR.goal(go(), game, at(2), "r5", "r6");
    l = TR.goalAgainst(l, game, at(3)); l = TR.goal(l, game, at(4), "r7"); l = TR.goalLater(l, game, at(5));
    l = TR.removeEvent(l, at(20), 0);
    assert.deepEqual([l.us, l.them, l.scorers.map(s => s.by)], [2, 1, ["r7", ""]]);
    l = TR.fixGoal(l, 2, "r8", "r7");
    assert.deepEqual(l.scorers, [{ by: "r7", ast: "" }, { by: "r8", ast: "r7" }]); assert.equal(l.events[2].by, "r8");
    l = TR.removeEvent(l, at(20), 0); assert.equal(l.them, 0);
    assert.equal(TR.undo(l, at(21)).them, 1);
    l = TR.card(l, game, at(22), "r3", "r"); l = TR.removeEvent(l, at(23), 2);
    assert.ok(TR.bench(l, ids, at(23)).includes("r3")); // no longer sent off
    l = TR.subOut(l, game, at(24), "r4", "r14"); l = TR.removeEvent(l, at(26), 2);
    assert.ok(l.onField.includes("r4") && !l.onField.includes("r14")); assert.equal(mins(l, at(26), "r14"), 2);
    l = TR.hurt(l, game, at(27), "r4", "out", "r14"); l = TR.removeEvent(l, at(28), 2);
    assert.equal(l.hurt.r4, undefined);
});
test("a saved game opens finished, with its score and minutes", () => {
    const rec = GL.cleanGame({ date: day, opp: "Oak", us: 1, them: 0, done: true, mins: { r1: 60, r2: 41 }, goals: [{ by: "r2", ast: "" }] });
    const l = L.fromSaved(rec, game, day);
    assert.ok(L.isFinal(l)); assert.equal(l.us, 1); assert.equal(mins(l, T0, "r2"), 41);
    assert.deepEqual(GL.fromLive(l, { opp: "Oak", ids, played: r => L.playedMs(l, T0, r) }).mins, rec.mins);
});
test("a goal taken off the clock never hands its fixed scorer to another goal", () => {
    let l = TR.goalLater(TR.goalLater(go(), game, at(1)), game, at(2));
    const keep = { goals: [{ by: "r3", ast: "" }, { by: "r4", ast: "" }] };
    const rec = x => GL.fromLive(x, { ids, played: () => 0, keep }).goals.map(g => g.by);
    assert.deepEqual(rec(l), ["r3", "r4"]);
    assert.deepEqual(rec(TR.removeEvent(l, at(3), 0)), [""]);
});
test("absent and excused players leave the plan, late and here come back, open spots fill from the bench", () => {
    const m = { r2: "absent", r12: "excused", r3: "late" };
    assert.deepEqual(G.awayIn(game, m), ["r2", "r12"]);
    const g = G.useMarks(game, m);
    assert.ok(!g.squad.includes("r2") && !g.lineups.flat().includes("r2")); assert.ok(g.squad.includes("r3"));
    assert.equal(G.gaps(g), 3); // r2 in both halves, r12 in the second
    const f = G.fillGaps(g, roster, { r7: 200 });
    assert.equal(G.gaps(f), 0); assert.ok(f.lineups.every(r => new Set(r).size === 11 && r.every(Boolean)));
    assert.equal(f.lineups[1][1], "r8"); // fewest minutes, counting the season, not r7
    assert.ok(G.useMarks(g, { ...m, r2: "here" }).squad.includes("r2"));
    assert.equal(G.useMarks(game, { r1: "here" }), game);
    assert.equal(G.gaps(G.newGame()), 0);
});
test("two games in one day are two games everywhere", () => {
    let t = S.saveItem(T.emptyTeam(), { date: day, kind: "game", opp: "Oak", time: "09:00" }).team;
    t = S.saveItem(t, { date: day, kind: "game", opp: "Elm", time: "13:00" }).team;
    const [a, b] = T.gamesOn(t, day);
    assert.equal(T.findSession(t, day, "game").id, a.id); assert.equal(T.findSession(t, day, "game", 2).id, b.id); assert.equal(T.findSession(t, day, "game", 3), null);
    assert.equal(S.gameQuery(a), `date=${day}`); assert.equal(S.gameQuery(b), `date=${day}&g=2`);
    let log = GL.byHand(GL.emptyLog(), { date: day, opp: "Oak", us: 2, them: 1 });
    log = GL.saveGame(log, GL.fromLive({ ...L.start(L.newLive(game, day, 2), T0), us: 0 }, { opp: "Elm", ids, played: () => 12 * MIN }));
    assert.deepEqual(log.games.map(g => [g.n || 1, g.opp, g.us]), [[1, "Oak", 2], [2, "Elm", 0]]);
    assert.deepEqual(GL.parseLog(GL.serializeLog(log)), log); assert.equal(GL.nextNo(log, day), 3);
    assert.equal(GL.gamesBefore(log, GL.gameKey(day, 2)), 1); assert.equal(GL.gamesBefore(log, day), 0); // game 1 counts toward game 2's fair lineup
    assert.equal(GL.removeGame(log, GL.gameKey(day, 2)).games[0].opp, "Oak");
    const played = s => !!GL.findGame(log, GL.gameKey(s.date, T.gameNo(s)))?.done;
    assert.equal(S.gameToOpen(t, day, played).id, b.id); assert.equal(S.nextGame(t, day, played).session.id, b.id);
    assert.equal(weekView(t, new Date(day + "T11:00:00"), played).game.n, 2); assert.equal(weekView(t, new Date(day + "T08:00:00")).game.n, 1);
    // a clock belongs to one of the two
    const l = L.parseLive(L.serializeLive(L.newLive(game, day, 2)));
    assert.ok(L.fits(l, day, game, 2)); assert.ok(!L.fits(l, day, game));
    // game 1 deleted: game 2 is still found
    assert.equal(T.findSession(S.removeItem(t, a.id), day, "game").id, b.id);
    // attendance once: game 2 uses the day's marks
    assert.deepEqual(T.gameMarks(T.setMark(t, a.id, "r1", "absent"), b), { r1: "absent" });
    t = S.saveItem(t, { date: "2027-02-05", kind: "practice" }).team;
    const rows = Rules.suggestions(t, "2027-02-01").map(x => x.id); assert.equal(new Set(rows).size, rows.length);
});
test("two games in one day survive two devices and a first sign-in", () => {
    const one = S.saveItem(T.emptyTeam(), { date: day, kind: "game", opp: "Oak" }).team, two = S.saveItem(one, { date: day, kind: "game", opp: "Elm" }).team;
    const marked = T.setMark(one, "s1", "r1", "here"), s = T.serializeTeam;
    for (const newer of [true, false]) {
        const t = T.parseTeam(mergeText(KEYS.team, s(one), s(two), s(marked), newer));
        assert.deepEqual(T.gamesOn(t, day).map(x => x.opp), ["Oak", "Elm"]); assert.deepEqual(t.sessions[0].marks, { r1: "here" });
    }
    const g1 = GL.byHand(GL.emptyLog(), { date: day, opp: "Oak", us: 1, them: 0 }), g2 = GL.byHand(GL.emptyLog(), { date: day, n: 2, opp: "Elm", us: 0, them: 3 });
    const j = GL.parseLog(mergeText(KEYS.games, GL.serializeLog(GL.emptyLog()), GL.serializeLog(g1), GL.serializeLog(g2)));
    assert.deepEqual(j.games.map(g => g.opp), ["Oak", "Elm"]); assert.equal(GL.mergeLogs(g1, g2).games.length, 2);
    const m = mergeStates({ [KEYS.team]: s(one) }, { [KEYS.team]: s(two) });
    assert.deepEqual(T.gamesOn(T.parseTeam(m[KEYS.team]), day).map(x => x.opp), ["Oak", "Elm"]);
});
test("a pasted schedule keeps both games of a tournament day and never doubles them", () => {
    const list = "2/6 vs Oak 9:00\n2/6 vs Elm 1:00\n2/9 at Ash 4:30", games = S.parseSchedule(list, "2027-01-20").games;
    const a = S.addGames(T.emptyTeam(), games); assert.equal(a.added, 3);
    assert.equal(S.addGames(a.team, games).added, 0);
    assert.equal(S.addGames(a.team, S.parseSchedule("2/9 at Ashville 5:00", "2027-01-20").games).added, 0); // a corrected name isn't a second game
});
