import test from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { campChanges, assignChanges, changeCount, offeredFor, campError, campDates, campGroups, linkIdOf, isOwnLink } from "../js/campModel.js";

const link = (coachUid, clientUid, campIds) => ({ id: linkIdOf(coachUid, clientUid), coachUid, clientUid, ...(campIds ? { campIds } : {}) });
// What the app writes, applied to a plain list of links.
function apply(links, { create, change, remove }) {
    const map = new Map(links.filter(l => !remove.includes(l.id)).map(l => [l.id, l]));
    for (const c of create) map.set(linkIdOf(c.coachUid, c.clientUid), link(c.coachUid, c.clientUid, c.campIds));
    for (const c of change) { const { campIds, ...rest } = map.get(c.id); map.set(c.id, c.campIds ? { ...rest, campIds: c.campIds } : rest); }
    return [...map.values()];
}

test("a new camp links every coach to every player, but not a coach to themselves", () => {
    const c = campChanges("c1", { coachUids: ["em", "gr"], playerUids: ["a", "b", "em"] }, []);
    assert.deepEqual(c.create.map(x => `${x.coachUid}_${x.clientUid}`), ["em_a", "em_b", "gr_a", "gr_b", "gr_em"]);
    assert.equal(changeCount(c), 5);
});

test("a coach's own player is left alone by a camp starting and ending", () => {
    const own = [link("em", "a")];
    assert.equal(changeCount(campChanges("c1", { coachUids: ["em"], playerUids: ["a"] }, own)), 0);
    assert.equal(changeCount(campChanges("c1", null, own)), 0);
});

test("ending one camp keeps a player who is still in another", () => {
    const links = [link("em", "a", ["c1", "c2"]), link("em", "b", ["c1"])];
    assert.deepEqual(campChanges("c1", null, links), { create: [], change: [{ id: "em_a", campIds: ["c2"] }], remove: ["em_b"] });
});

test("taking a player or a coach off a camp takes only that away", () => {
    const links = apply([], campChanges("c1", { coachUids: ["em", "gr"], playerUids: ["a", "b"] }, []));
    const after = apply(links, campChanges("c1", { coachUids: ["em"], playerUids: ["b"] }, links));
    assert.deepEqual(after.map(l => l.id), ["em_b"]);
});

test("assigning a camp player makes them the coach's own; unassigning gives the camp link back", () => {
    const camps = [{ id: "c1", coachUids: ["em"], playerUids: ["a"] }];
    let links = [link("em", "a", ["c1"])];
    links = apply(links, assignChanges("em", ["a", "b"], links, camps));
    assert.ok(links.every(isOwnLink) && links.length === 2);
    links = apply(links, assignChanges("em", [], links, camps));
    assert.deepEqual(links, [link("em", "a", ["c1"])]);
});

test("property: after any run of camps and assignments, a coach sees exactly their own plus their camps' players", () => {
    const coach = fc.constantFrom("em", "gr"), player = fc.constantFrom("a", "b", "c", "d");
    const step = fc.oneof(
        fc.record({ kind: fc.constant("camp"), id: fc.constantFrom("c1", "c2"), coachUids: fc.uniqueArray(coach), playerUids: fc.uniqueArray(player) }),
        fc.record({ kind: fc.constant("end"), id: fc.constantFrom("c1", "c2") }),
        fc.record({ kind: fc.constant("own"), coach, players: fc.uniqueArray(player) })
    );
    fc.assert(fc.property(fc.array(step, { maxLength: 12 }), steps => {
        let links = [];
        const camps = new Map(), own = { em: new Set(), gr: new Set() };
        for (const s of steps) {
            if (s.kind === "camp") { camps.set(s.id, s); links = apply(links, campChanges(s.id, s, links)); }
            else if (s.kind === "end") { camps.delete(s.id); links = apply(links, campChanges(s.id, null, links)); }
            else { own[s.coach] = new Set(s.players); links = apply(links, assignChanges(s.coach, s.players, links.filter(l => l.coachUid === s.coach), [...camps.values()])); }
            for (const c of ["em", "gr"]) {
                const want = new Set([...own[c], ...[...camps.values()].filter(k => k.coachUids.includes(c)).flatMap(k => k.playerUids)]);
                assert.deepEqual(links.filter(l => l.coachUid === c).map(l => l.clientUid).sort(), [...want].sort());
                assert.deepEqual(links.filter(l => l.coachUid === c && isOwnLink(l)).map(l => l.clientUid).sort(), [...own[c]].sort());
            }
            // Saving the same camp again changes nothing.
            for (const k of camps.values()) assert.equal(changeCount(campChanges(k.id, k, links)), 0);
        }
    }));
});

test("who is offered follows the coach's side, and keeps anyone they already have", () => {
    const people = [{ uid: "s", services: ["soccer_group"] }, { uid: "r", services: ["running"] }, { uid: "n", services: [] }];
    assert.deepEqual(offeredFor("soccer", people).map(p => p.uid), ["s"]);
    assert.deepEqual(offeredFor("online", people, ["n"]).map(p => p.uid), ["r", "n"]);
    assert.equal(offeredFor("admin", people).length, 3);
});

test("camp form problems, dates and groups", () => {
    assert.match(campError({ name: " " }), /name/);
    assert.match(campError({ name: "A", startDate: "2027-07-29", endDate: "2027-07-27" }), /before/);
    assert.equal(campError({ name: "A" }), "");
    assert.equal(campDates({ startDate: "2027-07-27", endDate: "2027-07-29" }), "Jul 27 – Jul 29");
    assert.equal(campDates({ startDate: "2027-07-27", endDate: "" }), "Jul 27");
    assert.deepEqual(campGroups([{ id: "c1", name: "Camp", playerUids: ["a", "z"] }, { id: "c2", name: "None", playerUids: ["z"] }], [{ uid: "a" }]), [{ id: "c1", label: "Camp", uids: ["a"] }]);
});
