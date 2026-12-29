import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/playbook/shareModel.js";
import * as M from "../js/playbook/boardModel.js";
import * as D from "../js/playbook/drillModel.js";
import * as P from "../js/playbook/practiceModel.js";
import { SEED_DRILLS } from "../js/playbook/drillSeed.js";

test("a board survives the trip through a link, without names or roster links", async () => {
    let b = M.newBoard();
    b = M.editPlayer(b, b.home[3].id, { num: 7, name: "Marcus" });
    b = { ...b, home: b.home.map((p, i) => (i === 3 ? { ...p, rid: "r4" } : p)), title: "Corner routine" };
    b = M.addMark(b, M.makeMark("pass", [{ x: .2, y: .5 }, { x: .6, y: .3 }], 1));
    const token = await S.encodePayload(S.boardPayload(b));
    assert.match(token, /^[zr][A-Za-z0-9_-]+$/);
    assert.ok(token.length < 3000, "board link stays short: " + token.length);
    const got = S.parsePayload(await S.decodePayload(token));
    assert.equal(got.kind, "board");
    assert.equal(got.board.title, "Corner routine");
    assert.equal(got.board.marks.length, 1);
    assert.equal(got.board.home[3].num, 7);
    assert.ok(got.board.home.every(p => p.name === "" && p.rid === ""));
    assert.ok(!token.includes("Marcus") && !JSON.stringify(await S.decodePayload(token)).includes("Marcus"));
});

test("a practice plan travels with the drills it uses and imports without duplicates", async () => {
    const drills = D.mergeSeeds([], SEED_DRILLS);
    const pr = P.suggestPlan({ drills, total: 75, players: 18, equipment: new Set(["goals", "smallGoals", "cones", "pinnies", "balls"]) });
    const practice = { ...P.newPractice(), title: "Tuesday", items: pr.items };
    const token = await S.encodePayload(S.practicePayload(practice, drills));
    assert.ok(token.length < 12000, "plan link length " + token.length);
    const shared = S.parsePayload(await S.decodePayload(token));
    assert.equal(shared.kind, "practice");
    assert.equal(shared.practice.items.length, practice.items.length);
    assert.equal(shared.drills.length, new Set(practice.items.map(i => i.drillId)).size);
    // import into an empty library: every drill is added, the plan points at them
    const a = S.importPractice([], [], shared, 5);
    assert.equal(a.practices.length, 1);
    assert.equal(a.practices[0].practice.items.length, practice.items.length);
    const ids = new Set(a.drills.map(d => d.id));
    assert.ok(a.practice.items.every(i => ids.has(i.drillId)));
    // import again into the same library: same-name drills are reused
    const b = S.importPractice(a.drills, a.practices, shared, 6);
    assert.equal(b.drills.length, a.drills.length);
    assert.equal(b.practices.length, 2);
    assert.notEqual(b.practiceId, a.practiceId);
});

test("bad, huge or tampered links are refused, never thrown", async () => {
    for (const t of ["", "x", "zzzz", "rnot-base64!", "r" + "A".repeat(S.MAX_TOKEN + 5), null, 42]) assert.equal(await S.decodePayload(t), null);
    assert.equal(S.parsePayload(null), null);
    assert.equal(S.parsePayload({ v: 2, k: "board" }), null);
    assert.equal(S.parsePayload({ v: 1, k: "board", board: { junk: true } }), null);
    assert.equal(S.parsePayload({ v: 1, k: "practice", practice: { v: 1 } }), null);
    const evil = S.parsePayload({ v: 1, k: "practice", practice: { ...P.newPractice(), title: "<img src=x onerror=alert(1)>" }, drills: [{ name: "<b>x</b>", boardId: "b9", minutes: 9999 }] });
    assert.equal(evil.drills[0].minutes, 60);
    assert.equal(evil.drills[0].boardId, "");
});

test("the link points at the read-only page", () => {
    assert.equal(S.shareUrl("https://southboundcoaching.com", "zabc"), "https://southboundcoaching.com/playbook-view.html#zabc");
});

import * as GM from "../js/playbook/gameModel.js";
import * as TM from "../js/playbook/teamModel.js";
import * as SP from "../js/playbook/sampleModel.js";

test("team link: first names, lineup and duty only; nothing about absences or contacts", async () => {
    const s = SP.loadSample([], TM.emptyTeam(), new Date(2026, 9, 21));
    const game = GM.autoPlan(GM.setSquad(GM.newGame(), s.roster.map(p => p.id)), s.roster);
    const session = s.team.sessions[2];
    const payload = S.gamePayload("2026-10-24", { ...game, opp: "Pelham" }, s.roster, s.team, session);
    const text = JSON.stringify(payload);
    assert.ok(!/absent|excused|owed|phone|parent|"r\d+"/i.test(text));
    const back = S.parsePayload(await S.decodePayload(await S.encodePayload(payload)));
    assert.equal(back.kind, "game");
    assert.equal(back.game.lineups[0][0], "Maya");
    assert.equal(back.game.opp, "Pelham");
    assert.ok(back.game.duty.length > 0 && back.game.captain);
    assert.equal(S.parsePayload({ v: 1, k: "game", formation: "bad", lineups: "x", duty: 5 }).game.formation, "4-4-2");
});

test("update text: our own Playbook link becomes a button, other links stay text", () => {
    const text = "Try this\nPassing night\nhttps://southboundcoaching.com/playbook-view.html#zAbc-_1\nhttps://evil.example/playbook-view.html#zAbc";
    const out = S.linkifyPlaybook(text, "southboundcoaching.com");
    assert.match(out, /<a class="updates-open" href="https:\/\/southboundcoaching\.com\/playbook-view\.html#zAbc-_1">Open it/);
    assert.ok(!/href="https:\/\/evil/.test(out));
    assert.equal(S.linkifyPlaybook("plain", ""), "plain");
});

test("a shared game carries kickoff, arrive, site and field, and drops bad values", () => {
    const roster = [{ id: "r1", name: "Maya", num: 1, pos: "GK" }];
    const game = { ...GM.newGame(), squad: ["r1"], lineups: [["r1", ...Array(10).fill("")], ["r1", ...Array(10).fill("")]] };
    const session = { time: "10:00", arrive: "09:15", site: "home", place: "Field 2", duty: {}, captain: "" };
    const back = S.parsePayload(S.gamePayload("2026-11-13", game, roster, { jobs: [] }, session));
    assert.equal(back.game.time, "10:00");
    assert.equal(back.game.arrive, "09:15");
    assert.equal(back.game.site, "home");
    assert.equal(back.game.place, "Field 2");
    const bad = S.parsePayload({ v: 1, k: "game", time: "25:99", arrive: 5, site: "moon", place: "x".repeat(200) });
    assert.equal(bad.game.time, "");
    assert.equal(bad.game.arrive, "");
    assert.equal(bad.game.site, "");
    assert.equal(bad.game.place.length, 40);
});

test("names typed into a board's notes or title are found and can be swapped out", async () => {
    const X = await import("../js/playbook/shareModel.js"), M = await import("../js/playbook/boardModel.js");
    const roster = [{ name: "Martin M", num: 11 }, { name: "Martin P", num: 15 }, { name: "Luis", num: 8 }, { name: "Ian", num: null }];
    const b = { ...M.newBoard(), title: "Luis corner", marks: [{ id: "m1", type: "text", pts: [{ x: .5, y: .5 }], text: "martin m near post" }, { id: "m2", type: "text", pts: [{ x: .5, y: .5 }], text: "Ian then Martin, Italian press" }] };
    const people = X.boardPeople(b, roster);
    assert.deepEqual(X.namesTyped(b, people).sort(), ["Ian", "Luis", "Martin", "martin m"].sort());
    const out = X.hideTyped(b, people);
    assert.equal(out.title, "#8 corner");
    assert.deepEqual(out.marks.map(m => m.text), ["#11 near post", "a player then a player, Italian press"]); // two Martins: no guess
    assert.deepEqual(X.namesTyped(out, people), []);
    assert.deepEqual(X.namesTyped({ ...b, title: "Corner", marks: [] }, people), []);
});
