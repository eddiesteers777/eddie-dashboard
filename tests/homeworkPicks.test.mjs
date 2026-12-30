import test from "node:test";
import assert from "node:assert/strict";
import { pickItems, suggestAfter, defaultWhen, whenText, inputFor, ownItem, sentItem, drillItem, homeworkLine } from "../js/homeworkPicks.js";
import { cleanAssignment, validAssignment } from "../js/homeworkModel.js";
import { SEED_DRILLS } from "../js/playbook/drillSeed.js";

const T = "2026-12-30";
const sent = [
    { key: "a", title: "Wall passes, left foot", skill: "Weak foot", note: "Left only", cadence: "weekly", timesPerWeek: 4, minutes: 10, videoId: "dQw4w9WgXcQ", startSec: 5, endSec: 60, count: 6 },
    { key: "b", title: "Juggling to 50", skill: "Juggling", note: "", cadence: "goal", goal: 50, count: 4 },
    { key: "c", title: "Juggling ladder", skill: "Juggling", note: "", cadence: "weekly", timesPerWeek: 3, count: 1 }
];
const names = list => list.map(i => i.title);

test("quick picks: two already sent, then solo drills on different skills", () => {
    const list = pickItems({ drills: SEED_DRILLS, sent });
    assert.equal(list.length, 5);
    assert.deepEqual(names(list).slice(0, 2), ["Wall passes, left foot", "Juggling to 50"]);
    assert.equal(new Set(list.slice(2).map(i => i.topic)).size, 3);
    assert.ok(list.slice(2).every(i => (i.drill.minPlayers || 1) === 1));
});
test("day one, nothing sent: starter drills, never empty", () => assert.equal(pickItems({ drills: SEED_DRILLS }).length, 5));
test("every skill chip has a drill one kid can do alone, and no drill shows twice", () => {
    for (const skill of ["Weak foot", "First touch", "Passing", "Dribbling", "Finishing", "Juggling", "Fitness"]) {
        const list = pickItems({ drills: SEED_DRILLS, skill });
        assert.ok(list.some(i => i.drill), skill);
        assert.ok(list.every(i => !i.drill || (i.drill.minPlayers || 1) === 1), skill);
        assert.equal(new Set(names(list)).size, list.length, skill);
    }
});
test("search finds partner drills too, marked, after the solo ones", () => {
    const list = pickItems({ drills: SEED_DRILLS, search: "pass" });
    const partner = list.findIndex(i => /needs a partner/.test(i.sub));
    assert.ok(partner > 0); assert.ok(list.slice(partner).every(i => /needs a partner/.test(i.sub)));
});
test("after a session: a solo drill you did comes first, then the same skill", () => {
    const list = suggestAfter({ drills: SEED_DRILLS, focus: "First touch", parts: [{ name: "First touch off the wall", status: "done" }, { name: "Cone weave, both feet", status: "skipped" }] });
    assert.equal(list[0].title, "First touch off the wall"); assert.equal(list[0].did, true);
    assert.equal(list.filter(i => i.did).length, 1, "skipped parts don't count as done");
    assert.equal(list[1].topic, "Receiving");
});
test("the focus alone is enough; no plan and no focus suggests nothing", () => {
    assert.ok(suggestAfter({ drills: SEED_DRILLS, focus: "Finishing under pressure" }).every(i => i.topic === "Finishing"));
    assert.deepEqual(suggestAfter({ drills: SEED_DRILLS }), []);
    assert.deepEqual(suggestAfter({ drills: SEED_DRILLS, parts: [{ name: "Team talk", status: "done" }] }), []);
});
test("a drill starts at 3 times a week, due in a week; something resent keeps its own", () => {
    const w = defaultWhen(drillItem(SEED_DRILLS[0]), T);
    assert.equal(whenText(w), "3× a week, due Wed, Jan 6");
    assert.equal(defaultWhen(sentItem(sent[0]), T).timesPerWeek, 4);
    assert.equal(whenText(defaultWhen(sentItem(sent[1]), T)), "Goal 50, due Wed, Jan 6");
});
test("what gets saved is valid, with the coach's line above the steps", () => {
    const drill = SEED_DRILLS.find(d => d.name === "Wall passes, both feet");
    for (const [item, line] of [[drillItem(drill), "Left foot only"], [sentItem(sent[0]), ""], [sentItem(sent[1]), ""], [ownItem({ title: "Mine", note: "x", cadence: "once", videoUrl: "", dueDate: "2027-01-02" }), "Go slow"]]) {
        const input = inputFor(item, { ...defaultWhen(item, T), line });
        const a = cleanAssignment(input);
        assert.equal(validAssignment(a, T), "", item.title);
        assert.equal(a.title, item.title);
        if (line) assert.ok(a.note.startsWith(line + "\n"));
    }
    const clip = cleanAssignment(inputFor(sentItem(sent[0]), defaultWhen(sentItem(sent[0]), T)));
    assert.deepEqual([clip.videoId, clip.startSec, clip.endSec], ["dQw4w9WgXcQ", 5, 60]);
    assert.ok(inputFor(drillItem({ ...drill, how: "x".repeat(2000) }), { ...defaultWhen(null, T), line: "y" }).note.length <= 1000);
});
test("the line in the family's email", () => {
    const item = drillItem(SEED_DRILLS.find(d => d.name === "Juggling ladder"));
    assert.equal(homeworkLine(inputFor(item, defaultWhen(item, T))), "Juggling ladder, 8 min, 3× a week, due Wed, Jan 6");
});
