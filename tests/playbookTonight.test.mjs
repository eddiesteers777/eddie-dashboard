import test from "node:test";
import assert from "node:assert/strict";
import { SEED_DRILLS } from "../js/playbook/drillSeed.js";
import { mergeSeeds } from "../js/playbook/drillModel.js";
import { planTotal } from "../js/playbook/practiceModel.js";
import { tagsFor } from "../js/playbook/drillTags.js";
import { suggestTonight, repeatLast, slotsFor, recentDrillIds } from "../js/playbook/tonightModel.js";

const drills = mergeSeeds([], SEED_DRILLS);
const byId = new Map(drills.map(d => [d.id, d]));
const ALL = ["goals", "smallGoals", "cones", "pinnies", "balls"];

test("the same input gives the same draft, and it fills the minutes", () => {
    const a = suggestTonight({ drills, players: 14, total: 75, theme: "Passing", equipment: ALL });
    const b = suggestTonight({ drills, players: 14, total: 75, theme: "Passing", equipment: ALL });
    assert.deepEqual(a, b);
    assert.equal(planTotal(a.items), 75);
    assert.deepEqual(a.items.map(i => i.slot), ["Warm-up", "Technique", "Opposed", "Game", "Cool-down"]);
});

test("no solo, partner or keeper-only drills in a team draft; headcount respected", () => {
    for (const players of [8, 12, 16, 22]) for (const total of [40, 60, 75, 100]) {
        const r = suggestTonight({ drills, players, total, equipment: ALL });
        for (const it of r.items) {
            const d = byId.get(it.drillId), t = tagsFor(d);
            assert.ok(!["Solo", "Keepers"].includes(t.slot), d.name);
            assert.ok(d.minPlayers <= players, `${d.name} needs ${d.minPlayers}, have ${players}`);
        }
        assert.equal(new Set(r.items.map(i => i.drillId)).size, r.items.length, "no drill twice");
    }
});

test("Fix a problem picks drills tagged for it and says why", () => {
    const r = suggestTonight({ drills, players: 16, total: 75, problem: "bunching", equipment: ALL });
    const fixing = r.items.filter(i => tagsFor(byId.get(i.drillId)).fixes.includes("bunching"));
    assert.ok(fixing.length >= 2);
    assert.ok(fixing.every(i => i.reason.startsWith("Fixes: bunching around the ball.")));
    assert.ok(r.items.every(i => i.reason.endsWith("Fits 16.")));
});

test("game tomorrow: no high intensity, no opposed block", () => {
    const r = suggestTonight({ drills, players: 16, total: 60, gameInDays: 1, equipment: ALL });
    assert.ok(r.items.every(i => i.intensity !== "High"));
    assert.ok(!r.items.some(i => i.slot === "Opposed"));
    assert.ok(r.notes.some(n => /Game tomorrow/.test(n)));
});

test("middle blocks build from easy to hard; Shuffle changes the draft", () => {
    const rank = { Low: 0, Medium: 1, High: 2 };
    const r = suggestTonight({ drills, players: 16, total: 100, equipment: ALL });
    const mid = r.items.filter(i => i.slot === "Technique" || i.slot === "Opposed").map(i => rank[i.intensity]);
    assert.deepEqual(mid, [...mid].sort((a, b) => a - b));
    const s = suggestTonight({ drills, players: 16, total: 100, equipment: ALL, variant: 1 });
    assert.notDeepEqual(r.items.map(i => i.drillId), s.items.map(i => i.drillId));
});

test("recent drills are pushed down, missing equipment and no keeper are respected", () => {
    const first = suggestTonight({ drills, players: 16, total: 75, theme: "Possession", equipment: ALL });
    const again = suggestTonight({ drills, players: 16, total: 75, theme: "Possession", equipment: ALL, recent: new Set(first.items.map(i => i.drillId)) });
    assert.ok(again.items.some(i => !first.items.some(f => f.drillId === i.drillId)));
    const noGoals = suggestTonight({ drills, players: 16, total: 75, equipment: ["cones", "pinnies", "balls"], hasKeeper: false });
    for (const it of noGoals.items) assert.ok(!tagsFor(byId.get(it.drillId)).keeper);
    assert.ok(noGoals.activeTotal > 0 && noGoals.activeTotal < 75);
});

test("slots by length", () => {
    assert.equal(slotsFor(40).length, 3);
    assert.equal(slotsFor(120).filter(s => s === "Game").length, 2);
});

test("Repeat last copies the newest practice, refits it and drops drills that don't fit", () => {
    const big = drills.find(d => d.name === "Scrimmage 7v7 conditioned"); // needs 14
    const small = drills.find(d => d.name === "4v2 rondo");
    const practices = [
        { id: "p1", name: "Old", updatedAt: 1, practice: { date: "2026-12-01", items: [{ drillId: small.id, minutes: 10 }] } },
        { id: "p2", name: "Newest", updatedAt: 2, practice: { date: "2026-12-10", items: [{ drillId: small.id, minutes: 15 }, { drillId: big.id, minutes: 20 }, { drillId: "d999", minutes: 5 }] } }
    ];
    const r = repeatLast({ practices, drills, players: 10, total: 30 });
    assert.equal(r.from.name, "Newest");
    assert.deepEqual(r.items.map(i => i.drillId), [small.id]);
    assert.equal(planTotal(r.items), 30);
    assert.ok(r.notes.some(n => /needs 14/.test(n)) && r.notes.some(n => /deleted/.test(n)));
    assert.deepEqual([...recentDrillIds(practices, 1)].sort(), [small.id, big.id, "d999"].sort());
    assert.equal(repeatLast({ practices: [], drills }).from, null);
});

test("Repeat last skips a practice planned for a later date", () => {
    const small = drills.find(d => d.name === "4v2 rondo");
    const practices = [
        { id: "p1", name: "Ran Monday", updatedAt: 1, practice: { date: "2026-12-14", items: [{ drillId: small.id, minutes: 10 }] } },
        { id: "p2", name: "Planned for January", updatedAt: 5, practice: { date: "2027-01-05", items: [{ drillId: small.id, minutes: 10 }] } }
    ];
    assert.equal(repeatLast({ practices, drills, players: 10, total: 30, today: "2026-12-21" }).from.name, "Ran Monday");
    assert.equal(repeatLast({ practices: [practices[1]], drills, players: 10, total: 30, today: "2026-12-21" }).from.name, "Planned for January");
});
