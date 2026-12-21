import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KEYS } from "../js/playbook/store.js";
import { planSync, mergeStates, hasWork, SYNC_KEYS, MAX_VALUE_BYTES } from "../js/playbook/syncModel.js";
import * as RO from "../js/playbook/rosterModel.js";
import * as DR from "../js/playbook/drillModel.js";
import * as PM from "../js/playbook/practiceModel.js";
import * as L from "../js/playbook/boardLibrary.js";
import * as M from "../js/playbook/boardModel.js";

const R = KEYS.roster;

test("sync keys are the work, never the theme", () => {
    assert.ok(SYNC_KEYS.includes(KEYS.roster) && SYNC_KEYS.includes(KEYS.library));
    assert.ok(!SYNC_KEYS.includes(KEYS.theme));
});

test("a local edit is pushed, a remote edit is applied, equal values do nothing", () => {
    const snapshot = { [R]: "a" };
    assert.deepEqual(planSync({ local: { [R]: "b" }, snapshot, remote: { [R]: { v: "a", at: 1 } } }).push, { [R]: "b" });
    assert.deepEqual(planSync({ local: { [R]: "a" }, snapshot, remote: { [R]: { v: "c", at: 5 } } }).apply, { [R]: "c" });
    const none = planSync({ local: { [R]: "a" }, snapshot, remote: { [R]: { v: "a", at: 1 } } });
    assert.deepEqual([none.push, none.apply], [{}, {}]);
});

test("edited on both sides: the newer edit wins", () => {
    const base = { snapshot: { [R]: "a" }, remote: { [R]: { v: "r", at: 100 } } };
    assert.deepEqual(planSync({ ...base, local: { [R]: "l" }, localTimes: { [R]: 200 } }).push, { [R]: "l" });
    assert.deepEqual(planSync({ ...base, local: { [R]: "l" }, localTimes: { [R]: 50 } }).apply, { [R]: "r" });
});

test("clearing a key on one device removes it on the other", () => {
    assert.deepEqual(planSync({ local: { [R]: null }, snapshot: { [R]: "a" }, remote: { [R]: { v: "a", at: 1 } } }).push, { [R]: null });
    assert.deepEqual(planSync({ local: { [R]: "a" }, snapshot: { [R]: "a" }, remote: { [R]: { v: null, at: 9 } } }).apply, { [R]: null });
});

test("a value that is too big is not pushed", () => {
    const big = "x".repeat(MAX_VALUE_BYTES + 1);
    const p = planSync({ local: { [R]: big }, snapshot: {}, remote: {} });
    assert.deepEqual(p.push, {});
    assert.deepEqual(p.tooBig, [R]);
});

test("combining two sets of work keeps both and fixes the links", () => {
    // device: roster Ana(r1); account: roster Ben(r1), Ana(r2); a board linked to Ben, a practice using a drill
    const dev = { [R]: RO.serializeRoster([{ id: "r1", name: "Ana", num: 7, pos: "MID", here: true }]) };
    const acct = { [R]: RO.serializeRoster([{ id: "r1", name: "Ben", num: 9, pos: "FWD", here: true }, { id: "r2", name: "Ana", num: 7, pos: "MID", here: true }]) };
    const board = M.newBoard(); board.home[0].rid = "r1"; board.home[0].name = "Ben";
    let lib = L.saveBoard(L.emptyLibrary(), board, null, 5).lib;
    acct[KEYS.library] = L.serializeLibrary(lib);
    const d = DR.saveDrill([], { ...DR.normalizeDrill({ name: "Rondo", minutes: 10, topic: "Passing" }, "d1"), id: "" });
    acct[KEYS.drills] = DR.serializeDrills(d.list);
    const pr = PM.newPractice(); pr.items = [{ drillId: d.id, minutes: 10 }];
    acct[KEYS.practices] = PM.serializePracticeList(PM.savePractice([], pr, null, 7).list);
    const dev2 = { ...dev, [KEYS.drills]: DR.serializeDrills(DR.saveDrill([], { ...DR.normalizeDrill({ name: "Other", minutes: 8, topic: "Passing" }, "d1"), id: "" }).list) };

    const out = mergeStates(dev2, acct);
    const roster = RO.parseRoster(out[R]);
    assert.deepEqual(roster.map(p => p.name).sort(), ["Ana", "Ben"]);
    const ben = roster.find(p => p.name === "Ben");
    assert.notEqual(ben.id, "r1"); // r1 is Ana on this device
    const merged = L.parseLibrary(out[KEYS.library]).boards;
    assert.equal(merged.length, 1);
    assert.equal(merged[0].board.home[0].rid, ben.id); // the board still points at Ben
    const drills = DR.parseDrills(out[KEYS.drills]);
    assert.deepEqual(drills.map(x => x.name).sort(), ["Other", "Rondo"]);
    const rondo = drills.find(x => x.name === "Rondo");
    assert.notEqual(rondo.id, drills.find(x => x.name === "Other").id);
    const pl = PM.parsePracticeList(out[KEYS.practices]);
    assert.equal(pl[0].practice.items[0].drillId, rondo.id); // the practice still uses Rondo
});

test("combining with an empty side returns the other side's work", () => {
    const acct = { [R]: RO.serializeRoster([{ id: "r1", name: "Ben", num: 9, pos: "FWD", here: true }]) };
    assert.equal(RO.parseRoster(mergeStates({}, acct)[R])[0].name, "Ben");
    assert.equal(hasWork({}), false);
    assert.equal(hasWork(acct), true);
});

test("sign-out and account switches clear Playbook work that is linked to an account", () => {
    const src = readFileSync(new URL("../js/auth.js", import.meta.url), "utf8");
    assert.match(src, /sb-playbook-owner/);
    assert.match(src, /clearLinkedPlaybook\(\);/);
    assert.match(src, /PLAYBOOK_KEEP = new Set\(\["sb-playbook-theme"/);
    // Unsent changes are kept aside for the same account, never silently lost (2026-12-21).
    assert.match(src, /unsentPlaybookKeys\(localStorage\)/);
});

import * as TM from "../js/playbook/teamModel.js";
test("combining team days keeps both days and re-links players and runs", () => {
    const dev = { [R]: RO.serializeRoster([{ id: "r1", name: "Ana", num: 7, pos: "MID", here: true }]) };
    const acct = { [R]: RO.serializeRoster([{ id: "r1", name: "Ben", num: 9, pos: "FWD", here: true }, { id: "r2", name: "Ana", num: 7, pos: "MID", here: true }]) };
    let a = TM.openSession(TM.emptyTeam(), "2026-10-01"); let ta = TM.setMark(a.team, a.id, "r1", "here");
    dev[KEYS.team] = TM.serializeTeam(ta);
    let b = TM.openSession(TM.emptyTeam(), "2026-10-02"); let tb = TM.setMark(b.team, b.id, "r1", "absent"); tb = TM.setMark(tb, b.id, "r2", "late");
    acct[KEYS.team] = TM.serializeTeam(tb);
    const out = mergeStates(dev, acct);
    const roster = RO.parseRoster(out[R]);
    const ben = roster.find(p => p.name === "Ben").id, ana = roster.find(p => p.name === "Ana").id;
    const t = TM.parseTeam(out[KEYS.team]);
    assert.equal(t.sessions.length, 2);
    const day2 = t.sessions.find(s => s.date === "2026-10-02");
    assert.equal(day2.marks[ben], "absent");
    assert.equal(day2.marks[ana], "late");
    assert.equal(t.runs.length, 1);
    assert.equal(t.runs[0].rid, ben);
    assert.equal(t.runs[0].sid, day2.id);
    assert.equal(t.sessions.find(s => s.date === "2026-10-01").marks[ana], "here");
});

test("parent contacts never sync", () => {
    assert.ok(!SYNC_KEYS.includes(KEYS.contacts));
    assert.ok(Object.keys(mergeStates({ [KEYS.contacts]: "x" }, { [KEYS.contacts]: "y" })).every(k => k !== KEYS.contacts));
});

// ---- the opt-in sync check (?pbcheck) ----
import { describeCheck } from "../js/playbook/syncCheckModel.js";
const roster = n => RO.serializeRoster(Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}`, name: `P${i + 1}`, pos: "MID" })));
const line = (d, label) => d.lines.find(l => l[0] === label)[1];

test("sync check: account has 18, phone has none, offers to load them", () => {
    const d = describeCheck({ signedIn: true, linked: "yes", state: "Synced to your account", local: null, snapshot: null,
        remote: { v: roster(18), at: Date.UTC(2026, 10, 10, 20, 5) }, read: { ok: true, ms: 420, hadDoc: true }, changed: [] });
    assert.equal(line(d, "Roster on this phone"), "none saved");
    assert.equal(line(d, "Roster in your account"), "18 players, saved 2026-11-10 20:05 UTC");
    assert.equal(d.canLoad, true);
    assert.equal(d.inAccount, 18);
});

test("sync check: a failed read says why and offers nothing", () => {
    const d = describeCheck({ signedIn: true, linked: "yes", state: "Synced to your account", local: null, snapshot: null,
        remote: undefined, read: { ok: false, error: "permission-denied" }, changed: [] });
    assert.equal(line(d, "Last account read"), "failed: permission-denied");
    assert.equal(line(d, "Roster in your account"), "couldn't read");
    assert.equal(d.canLoad, false);
});

test("sync check: same roster on both sides offers nothing", () => {
    const d = describeCheck({ signedIn: true, linked: "yes", state: "Synced to your account", local: roster(18), snapshot: roster(18),
        remote: { v: roster(18), at: 1 }, read: { ok: true, ms: 90, hadDoc: true }, changed: [] });
    assert.equal(line(d, "Roster on this phone"), "18 players");
    assert.equal(d.canLoad, false);
});

// 2026-12-20: fitness results and the conditioning block follow the account, and the offline list holds the Playbook's scripts.
test("fitness results and conditioning sync; live clocks stay on the device", () => {
    assert.ok(SYNC_KEYS.includes(KEYS.baseline) && SYNC_KEYS.includes(KEYS.conditioning));
    for (const k of [KEYS.live, KEYS.run, KEYS.mileRun, KEYS.contacts]) assert.ok(!SYNC_KEYS.includes(k));
});

// 2026-12-21: the team effort log follows the account; a block being run stays on the device.
test("effort log syncs and merges; the running block does not sync", async () => {
    const C = await import("../js/playbook/conditioningModel.js");
    assert.ok(SYNC_KEYS.includes(KEYS.effort) && !SYNC_KEYS.includes(KEYS.condRun));
    const mine = C.serializeEffort([{ d: "2027-01-05", m: 30, e: 6, at: 1 }]);
    const theirs = C.serializeEffort([{ d: "2027-01-05", m: 32, e: 7, at: 2 }, { d: "2027-01-04", m: 20, e: 5, at: 1 }]);
    const got = C.parseEffort(mergeStates({ [KEYS.effort]: mine }, { [KEYS.effort]: theirs })[KEYS.effort]);
    assert.deepEqual(got.map(x => `${x.d}:${x.e}`), ["2027-01-04:5", "2027-01-05:7"]);
});

test("first link merges fitness results from both sides", async () => {
    const F = await import("../js/playbook/fitnessModel.js");
    let mine = F.setResult([], { name: "Eli", date: "2027-01-05", test: "mile", value: { seconds: 480, nonstop: true } });
    let theirs = F.setResult([], { name: "eli", date: "2027-01-05", test: "beep", value: { level: 6, shuttle: 3 } });
    theirs = F.setResult(theirs, { name: "Sam", date: "2027-01-05", test: "mile", value: { seconds: 560, nonstop: false } });
    const out = mergeStates({ [KEYS.baseline]: F.serialize(mine) }, { [KEYS.baseline]: F.serialize(theirs), [KEYS.conditioning]: "c" });
    const rows = F.parse(out[KEYS.baseline]);
    assert.equal(rows.length, 2);
    const eli = rows.find(r => r.name === "Eli");
    assert.equal(eli.mile.seconds, 480);
    assert.equal(eli.beep.level, 6);
    assert.equal(out[KEYS.conditioning], "c");
});

test("offline list holds every Playbook script", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
    for (const f of readdirSync(new URL("../js/playbook/", import.meta.url)).filter(f => f.endsWith(".js"))) assert.ok(sw.includes(`"js/playbook/${f}"`), f);
});

// ---- 2026-12-21 re-audit: real players folded into sample or same-name players; full storage ----
import { linkRoom, syncRoom } from "../js/playbook/syncModel.js";
const team = (...ps) => RO.serializeRoster(ps.map(([name, num, note = ""], i) => ({ id: "r" + (i + 1), name, num, pos: "Any", here: true, note })));
const merged = (a, b) => RO.parseRoster(mergeStates({ [KEYS.roster]: a }, { [KEYS.roster]: b })[KEYS.roster]).map(p => `${p.name} ${p.num ?? "-"}${p.note ? " " + p.note : ""}`);

test("combining keeps a real player apart from a sample player with the same name", () => {
    assert.deepEqual(merged(team(["Sam", 3, "Sample"]), team(["Sam", 13])), ["Sam 3 Sample", "Sam 13"]);
});
test("combining keeps two players who share a first name", () => {
    assert.deepEqual(merged(team(["Martin", 11]), team(["Martin", 11], ["Martin", 15])), ["Martin 11", "Martin 15"]);
    assert.deepEqual(merged(team(["Martin", null]), team(["Martin", null], ["Martin", null])), ["Martin -", "Martin -"]);
    assert.deepEqual(merged(team(["Martin", 15]), team(["Martin", 11], ["Martin", 15])), ["Martin 15", "Martin 11"]);
});
test("combining still joins the same player when only one side has a number", () => {
    assert.deepEqual(merged(team(["Ian", null]), team(["Ian", 25])), ["Ian 25"]);
    assert.deepEqual(merged(team(["Ian", 25]), team(["Ian", 25])), ["Ian 25"]);
});
test("room needed covers the copy, the record of the last sync and any growth", () => {
    const a = { [KEYS.roster]: "x".repeat(100) }, b = { [KEYS.roster]: "y".repeat(500) };
    assert.ok(linkRoom(a, b) >= 500 + 600);
    const snap = JSON.stringify(Object.fromEntries(SYNC_KEYS.map(k => [k, a[k] ?? null])));
    assert.ok(syncRoom({ local: a, apply: b, oldSnap: snap }) >= 400 + 400);
    assert.ok(syncRoom({ local: a, oldSnap: snap }) < 1000, "nothing changed: only a little spare");
});
