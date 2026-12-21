import test from "node:test";
import assert from "node:assert/strict";
import { SEED_DRILLS } from "../js/playbook/drillSeed.js";
import { normalizeDrill } from "../js/playbook/drillModel.js";
import { STARTER_TAGS, SLOTS, MOVING, SPACES, PROBLEMS, tagsFor, activeMinutes, problemLabel } from "../js/playbook/drillTags.js";

const key = n => n.trim().toLowerCase();

test("every starter drill has tags, and every tag row names a starter drill", () => {
    const names = new Set(SEED_DRILLS.map(d => key(d.name)));
    for (const d of SEED_DRILLS) assert.ok(STARTER_TAGS[key(d.name)], `no tags for ${d.name}`);
    for (const k of Object.keys(STARTER_TAGS)) assert.ok(names.has(k), `tags for a drill that does not exist: ${k}`);
    assert.equal(Object.keys(STARTER_TAGS).length, SEED_DRILLS.length);
});

test("tag values come from the fixed lists and fit the drill", () => {
    const ids = new Set(PROBLEMS.map(p => p[0]));
    for (const d of SEED_DRILLS) {
        const t = tagsFor(normalizeDrill(d, "d1"));
        assert.equal(t.source, "starter");
        assert.ok(SLOTS.includes(t.slot), d.name);
        assert.ok(MOVING.includes(t.moving), d.name);
        assert.ok(SPACES.includes(t.space), d.name);
        assert.equal(t.themes[0], d.topic, d.name);
        assert.ok(t.themes.length <= 2);
        assert.ok(t.fixes.length <= 3 && t.fixes.every(f => ids.has(f)), d.name);
        if (t.maxPlayers !== null) assert.ok(t.maxPlayers >= d.minPlayers, `${d.name}: max below min`);
        if (t.slot === "Solo") assert.ok(d.minPlayers <= 2, d.name);
    }
});

test("a drill with no tags gets a guess with the same shape", () => {
    const own = normalizeDrill({ name: "My own rondo", topic: "Possession", minPlayers: 6, intensity: "High", space: "Half field" }, "d90");
    const t = tagsFor(own);
    assert.equal(t.source, "guess");
    assert.equal(t.slot, "Opposed");
    assert.deepEqual(t.themes, ["Possession"]);
    assert.equal(t.moving, "High");
    assert.equal(t.space, "Half");
    assert.equal(t.maxPlayers, 30);
    const solo = tagsFor(normalizeDrill({ name: "Backyard touches", topic: "Receiving", minPlayers: 1 }, "d91"));
    assert.equal(solo.slot, "Solo");
    assert.equal(solo.maxPlayers, null);
});

test("matching is by name, ignoring case and spaces", () => {
    assert.equal(tagsFor({ name: "  4V2 RONDO ", topic: "Possession", minPlayers: 6 }).source, "starter");
    assert.equal(tagsFor(null), null);
});

test("active minutes is a rough share of the block", () => {
    assert.equal(activeMinutes(20, "High"), 16);
    assert.equal(activeMinutes(20, "Low"), 7);
    assert.equal(activeMinutes(10, "nope"), 6);
    assert.equal(problemLabel("bunching"), "Bunching around the ball");
    assert.equal(problemLabel("x"), "");
});
