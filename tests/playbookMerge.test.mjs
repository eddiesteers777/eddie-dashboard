// Two devices, one team (2026-12-28): item-by-item joins, ids that clash, and changes kept from an ended session.
import test from "node:test";
import assert from "node:assert/strict";
import { KEYS } from "../js/playbook/store.js";
import { planSync, withStash, mergeStates } from "../js/playbook/syncModel.js";
import { mergeText, renameIds } from "../js/playbook/mergeModel.js";
import { unsentPlaybookKeys, unsentBase } from "../js/playbook/unsentModel.js";
import * as T from "../js/playbook/teamModel.js";
import * as F from "../js/playbook/fitnessModel.js";
import * as R from "../js/playbook/rosterModel.js";
import * as GL from "../js/playbook/gameLogModel.js";
import * as SK from "../js/playbook/skillModel.js";

const day = "2027-01-05";
const res = (...rows) => F.serialize(rows.reduce((l, [name, test, value]) => F.setResult(l, { name, date: day, test, value }), []));
const mile = s => ({ seconds: s, nonstop: true });
const team = fn => { const o = T.openSession(T.emptyTeam(), day, "conditioning"); return T.serializeTeam(fn(o.team, o.id)); };
const readTeam = t => T.parseTeam(t);

test("attendance on one phone and a new game on another both stay, whichever was later", () => {
    const base = team(t => t);
    const phone = team((t, s) => T.setMark(T.markAll(t, s, ["r1", "r2"], "here"), s, "r2", "absent"));
    const lap = team(t => T.openSession(t, "2027-01-20", "game").team);
    for (const newer of [true, false]) {
        const t = readTeam(mergeText(KEYS.team, base, phone, lap, newer));
        assert.deepEqual(t.sessions.map(s => s.kind).sort(), ["conditioning", "game"]);
        assert.deepEqual(t.sessions.find(s => s.kind === "conditioning").marks, { r1: "here", r2: "absent" });
        assert.equal(t.runs.length, 1);
    }
});

test("the first tap on two phones at once: 'here' gives way to the mark that was tapped", () => {
    const base = team(t => t);
    const a = team((t, s) => T.quickTap(t, s, ["r1", "r2"], "r1")), b = team((t, s) => T.quickTap(t, s, ["r1", "r2"], "r2"));
    assert.deepEqual(readTeam(mergeText(KEYS.team, base, a, b)).sessions[0].marks, { r1: "absent", r2: "absent" });
    assert.equal(readTeam(mergeText(KEYS.team, base, a, b)).runs.length, 2, "and both runs are owed");
});

test("the same mark changed twice goes to the newer side, and an owed run follows the mark that won", () => {
    const base = team((t, s) => T.setMark(t, s, "r1", "late"));
    const abs = team((t, s) => T.setMark(t, s, "r1", "absent")), here = team((t, s) => T.setMark(t, s, "r1", "here"));
    const hereWins = readTeam(mergeText(KEYS.team, base, here, abs, true)), absWins = readTeam(mergeText(KEYS.team, base, here, abs, false));
    assert.equal(hereWins.sessions[0].marks.r1, "here"); assert.equal(hereWins.runs.length, 0);
    assert.equal(absWins.sessions[0].marks.r1, "absent"); assert.equal(absWins.runs.length, 1);
});

test("fitness results: each player, test and try joins; a removed result stays removed", () => {
    const base = res(["Ava", "mile", mile(400)], ["Ben", "mile", mile(410)]);
    const mine = F.serialize(F.setTry(F.removeResult(F.parse(base), "Ben", day), "Ava", day, 1, 5.5));
    const theirs = F.serialize(F.setTry(F.setResult(F.parse(base), { name: "Ava", date: day, test: "beep", value: { level: 6, shuttle: 2 } }), "Ava", day, 2, 5.4));
    const out = F.parse(mergeText(KEYS.baseline, base, mine, theirs));
    assert.equal(out.length, 1);
    assert.deepEqual([out[0].mile.seconds, out[0].beep.level, out[0].agility.tries], [400, 6, [5.5, 5.4]]);
    // Removed here, changed there since: kept, because someone worked on it.
    const kept = F.parse(mergeText(KEYS.baseline, base, F.serialize(F.removeResult(F.parse(base), "Ben", day)), F.serialize(F.setResult(F.parse(base), { name: "Ben", date: day, test: "mile", value: mile(390) }))));
    assert.equal(kept.find(x => x.name === "Ben").mile.seconds, 390);
});

test("games and skill tests join by day and by player", () => {
    const g = (us, mins) => GL.serializeLog(GL.saveGame(GL.emptyLog(), { date: day, us, them: 0, mins }));
    const l = GL.parseLog(mergeText(KEYS.games, g(1, { r1: 10 }), g(2, { r1: 10 }), g(1, { r1: 10, r2: 30 })));
    assert.equal(l.games[0].us, 2); assert.deepEqual(l.games[0].mins, { r1: 10, r2: 30 });
    const k = r => SK.serializeSkills(SK.setEntry(SK.emptySkills(), "juggle", r, day, 12));
    assert.equal(SK.parseSkills(mergeText(KEYS.skills, null, k("r1"), k("r2"))).entries.length, 2);
});

test("a cleared or unreadable copy is never joined", () => {
    assert.equal(mergeText(KEYS.roster, "a", null, "b"), null);
    assert.equal(mergeText(KEYS.roster, "a", "l", "r"), null);
    assert.equal(mergeText(KEYS.board, "a", "{}", "{}"), null);
    const p = planSync({ local: { [KEYS.roster]: null }, snapshot: { [KEYS.roster]: "a" }, remote: { [KEYS.roster]: { v: "b", at: 5 } }, localTimes: { [KEYS.roster]: 9 } });
    assert.deepEqual(p.push, { [KEYS.roster]: null }, "Clear everything still clears");
});

test("two phones add a different player while apart: both stay, with their own marks", () => {
    const ros = (...names) => R.serializeRoster(names.reduce((l, n) => R.savePlayer(l, { name: n }).list, []));
    const base = { [KEYS.roster]: ros("Ava"), [KEYS.team]: team(t => t) };
    const local = { [KEYS.roster]: ros("Ava", "Kobe"), [KEYS.team]: team((t, s) => T.setMark(t, s, "r2", "absent")) };
    const remote = { [KEYS.roster]: { v: ros("Ava", "Omar"), at: 1 }, [KEYS.team]: { v: team((t, s) => T.setMark(t, s, "r2", "here")), at: 1 } };
    const p = planSync({ local, snapshot: base, remote, localTimes: { [KEYS.roster]: 2, [KEYS.team]: 2 } });
    assert.deepEqual(R.parseRoster(p.push[KEYS.roster]).map(x => x.id + x.name).sort(), ["r1Ava", "r2Omar", "r3Kobe"]);
    const t = readTeam(p.push[KEYS.team]);
    assert.deepEqual(t.sessions[0].marks, { r2: "here", r3: "absent" }); assert.equal(t.runs[0].rid, "r3");
    assert.equal(p.apply[KEYS.team], p.push[KEYS.team], "this phone gets the joined copy too");
    assert.equal(p.ids.get("r2"), "r3");
    // The same new player on both phones is one player.
    const same = planSync({ local: { [KEYS.roster]: ros("Ava", "Omar") }, snapshot: base, remote: { [KEYS.roster]: { v: R.serializeRoster([{ id: "r1", name: "Ava" }, { id: "r5", name: "Omar" }]), at: 1 } } });
    assert.deepEqual([...same.ids], [["r2", "r5"]]);
});

test("a new id is never one a deleted player's marks still use", () => {
    const ros = (...names) => R.serializeRoster(names.reduce((l, n) => R.savePlayer(l, { name: n }).list, []));
    const old = team((t, s) => T.setMark(t, s, "r3", "here")); // r3 was deleted, his mark is still there
    const p = planSync({ local: { [KEYS.roster]: ros("Ava", "Kobe"), [KEYS.team]: old }, snapshot: { [KEYS.roster]: ros("Ava"), [KEYS.team]: old }, remote: { [KEYS.roster]: { v: ros("Ava", "Omar"), at: 1 }, [KEYS.team]: { v: old, at: 1 } } });
    assert.equal(p.ids.get("r2"), "r4");
});

test("renaming ids leaves the coach's words alone", () => {
    const out = JSON.parse(renameIds(JSON.stringify({ name: "r2", marks: { r2: "late" }, list: ["r2", "r3"] }), new Map([["r2", "r9"]])));
    assert.deepEqual(out, { name: "r2", marks: { r9: "late" }, list: ["r9", "r3"] });
});

test("changes kept from an ended session go back onto newer work, and a guest's results stay", () => {
    const old = res(["Ava", "mile", mile(400)]), unsent = res(["Ava", "mile", mile(400)], ["Ben", "mile", mile(410)]), newer = res(["Ava", "mile", mile(400)], ["Cal", "mile", mile(420)]);
    const box = { "sb-playbook-synced": JSON.stringify({ [KEYS.baseline]: old }), [KEYS.baseline]: unsent };
    const store = { getItem: k => box[k] ?? null }, keys = unsentPlaybookKeys(store);
    const acct = withStash({ [KEYS.baseline]: { v: newer, at: 9 } }, { at: 5, keys, base: unsentBase(store, keys) });
    assert.deepEqual(F.parse(acct[KEYS.baseline]).map(x => x.name).sort(), ["Ava", "Ben", "Cal"]);
    const both = mergeStates({ [KEYS.baseline]: res(["Dee", "mile", mile(430)]) }, acct);
    assert.deepEqual(F.parse(both[KEYS.baseline]).map(x => x.name).sort(), ["Ava", "Ben", "Cal", "Dee"]);
    // Kept by an older version, with no note of what the account held: still nothing lost.
    assert.equal(F.parse(withStash({ [KEYS.baseline]: { v: newer, at: 9 } }, { at: 5, keys })[KEYS.baseline]).length, 3);
});

test("combining the same day keeps both sides' marks", () => {
    const ros = R.serializeRoster([{ id: "r1", name: "Ava" }, { id: "r2", name: "Ben" }]);
    const out = mergeStates({ [KEYS.roster]: ros, [KEYS.team]: team((t, s) => T.setMark(t, s, "r1", "here")) }, { [KEYS.roster]: ros, [KEYS.team]: team((t, s) => T.setMark(t, s, "r2", "absent")) });
    const t = readTeam(out[KEYS.team]);
    assert.deepEqual(t.sessions[0].marks, { r1: "here", r2: "absent" }); assert.equal(t.runs.length, 1);
});
