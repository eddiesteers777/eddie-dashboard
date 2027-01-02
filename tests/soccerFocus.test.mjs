import test from "node:test";
import assert from "node:assert/strict";
import { FOCUSES, pieceAt, focusById } from "../js/soccerFocus.js";

test("four focuses, each with a note and homework and nothing empty", () => {
    assert.deepEqual(FOCUSES.map((f) => f.label), ["First touch", "Finishing", "Speed", "Decisions"]);
    for (const f of FOCUSES) { assert.ok(f.title && f.note && f.homework && f.pieces.length); }
});
test("pieces start where they say and end at the end of their last move", () => {
    for (const f of FOCUSES) for (const p of f.pieces) {
        assert.deepEqual(pieceAt(p, 0), p.at);
        const last = p.moves.at(-1);
        assert.deepEqual(pieceAt(p, 1), last ? last[1] : p.at);
    }
});
test("a piece is between its two points part way through a move", () => {
    const p = focusById("speed").pieces[0], [a, b, s, e] = p.moves[0], [x] = pieceAt(p, (s + e) / 2);
    assert.ok(x > a[0] && x < b[0]);
});
test("unknown id falls back to the first focus", () => assert.equal(focusById("nope").id, "touch"));
