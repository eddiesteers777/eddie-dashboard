import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { skyState } from "../js/homeSkyModel.js";

const page = { vh: 800, heroH: 740, storyTop: 1500, storyBottom: 5000, closeTop: 7000 };
const at = (scrollY) => skyState({ ...page, scrollY });

test("the top of the page is pure sunset", () => {
    const s = at(0);
    assert.equal(s.dusk, 0); assert.equal(s.night, 0); assert.equal(s.dawn, 0);
    assert.equal(s.hero, 0); assert.equal(s.set, 0);
});

test("it is night in the middle of the story", () => {
    const s = at(3000);
    assert.equal(s.night, 1); assert.equal(s.dawn, 0); assert.equal(s.dusk, 1);
});

test("dawn arrives after the story and night is gone by the close", () => {
    const s = at(6500);
    assert.equal(s.dawn, 1); assert.equal(s.night, 0);
});

test("night and dawn never add up past one", () => {
    for (let y = 0; y <= 8000; y += 50) { const s = at(y); assert.ok(s.night + s.dawn <= 1 + 1e-9, String(y)); }
});

test("every value stays between 0 and 1 for any scroll, even beyond the page", () => {
    for (const y of [-500, 0, 1e5, NaN]) for (const v of Object.values(at(y))) assert.ok(v >= 0 && v <= 1, `${y} ${v}`);
});

test("missing measurements do not throw", () => {
    const s = skyState({ scrollY: 100, vh: 0 });
    for (const v of Object.values(s)) assert.ok(Number.isFinite(v));
});

import { runProgress, chapterIndex, sidewaysProgress, CHAPTERS, PASS_SEQ, PASS_COUNT, PLAYERS, passAt, playerPos } from "../js/homeSkyModel.js";

test("the move starts at kick-off and finishes at the close", () => {
    assert.ok(runProgress({ scrollY: 0, vh: 800, heroH: 740, closeTop: 7000 }) < 0.1);
    assert.equal(runProgress({ scrollY: 9000, vh: 800, heroH: 740, closeTop: 7000 }), 1);
});

test("chapters follow the page: start, warm-up, four steps, services, finish", () => {
    const base = { vh: 800, heroH: 740, storyTop: 1500, storyBottom: 5000, featBottom: 6500, closeTop: 8500, step: 1 };
    assert.equal(CHAPTERS[chapterIndex({ ...base, scrollY: 0 })], "Kick-off");
    assert.equal(CHAPTERS[chapterIndex({ ...base, scrollY: 800 })], "Warm-up");
    assert.equal(CHAPTERS[chapterIndex({ ...base, scrollY: 2500, step: 1 })], "01 · Pick a time");
    assert.equal(CHAPTERS[chapterIndex({ ...base, scrollY: 4000, step: 4 })], "04 · Need to move it?");
    assert.equal(CHAPTERS[chapterIndex({ ...base, scrollY: 5600 })], "After the session");
    assert.equal(CHAPTERS[chapterIndex({ ...base, scrollY: 6700 })], "Coach a team?");
    assert.equal(CHAPTERS[chapterIndex({ ...base, scrollY: 8300 })], "Goal");
});

test("a bad step still gives a valid chapter", () => {
    for (const step of [0, 9, NaN, undefined]) {
        const i = chapterIndex({ vh: 800, heroH: 740, storyTop: 1500, storyBottom: 5000, featBottom: 6500, closeTop: 8500, scrollY: 3000, step });
        assert.ok(i >= 2 && i <= 5, String(step));
    }
});

test("the sideways track only moves inside its travel", () => {
    assert.equal(sidewaysProgress(100, 600), 0);
    assert.equal(sidewaysProgress(-300, 600), 0.5);
    assert.equal(sidewaysProgress(-900, 600), 1);
    assert.equal(sidewaysProgress(-50, 0), 0);
});

import { CLIPS, CLIP_ORDER, STORY_CLIPS, FEATURE_CLIPS, chipsFor, storyClipAt, featureStep, featureClipAt, manualFrac, manualActive, phoneFade } from "../js/homeSkyModel.js";

test("every recording has a chip label, a title and a sentence", () => {
    assert.equal(CLIP_ORDER.length, 8);
    for (const id of CLIP_ORDER) assert.ok(chipsFor(id).includes(id), id);
    assert.equal(chipsFor("homework"), FEATURE_CLIPS); assert.equal(chipsFor("send"), STORY_CLIPS);
    for (const id of CLIP_ORDER) {
        assert.equal(CLIPS[id].length, 3, id); for (const w of CLIPS[id]) assert.ok(w.length > 2, id);
        for (const f of [`videos/tour/${id}.mp4`, `videos/tour/${id}.webp`, `videos/tour/scrub/${id}.mp4`]) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
    }
});

test("the story books a session start to end: pick, send, booked, change, forwards with the scroll", () => {
    assert.deepEqual(storyClipAt(0), { id: "book", frac: 0 });
    assert.deepEqual(storyClipAt(0.125), { id: "book", frac: 0.5 });
    assert.deepEqual(storyClipAt(0.25), { id: "send", frac: 0 });
    assert.equal(storyClipAt(0.5).id, "booked");
    assert.deepEqual(storyClipAt(0.75), { id: "change", frac: 0 });
    assert.deepEqual(storyClipAt(1), { id: "change", frac: 1 });
});

test("after the session: report, homework, practice, family page, each start to end", () => {
    assert.deepEqual(featureClipAt(0), { id: "report", frac: 0 });
    assert.deepEqual(featureClipAt(0.375), { id: "homework", frac: 0.5 });
    assert.equal(featureClipAt(0.5).id, "practice");
    assert.deepEqual(featureClipAt(1), { id: "family", frac: 1 });
    for (const p of [NaN, -3, 9, undefined]) { const c = featureClipAt(p); assert.ok(FEATURE_CLIPS[featureStep(p)] === c.id && c.frac >= 0 && c.frac <= 1); }
});

test("scrolling back moves the recording back: the position only depends on where you are", () => {
    const ps = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
    const fwd = ps.map(storyClipAt), back = [...ps].reverse().map(storyClipAt).reverse();
    assert.deepEqual(fwd, back);
    for (let i = 1; i < fwd.length; i++) if (fwd[i].id === fwd[i - 1].id) assert.ok(fwd[i].frac >= fwd[i - 1].frac);
});

test("bad progress gives a valid recording and position", () => {
    for (const p of [NaN, -3, 9, undefined]) { const c = storyClipAt(p); assert.ok(CLIP_ORDER.includes(c.id) && c.frac >= 0 && c.frac <= 1); }
});

test("a tapped chip follows the scroll for about a screen and a bit, then lets go", () => {
    assert.equal(manualFrac(0, 800), 0);
    assert.equal(manualFrac(-300, 800), 0);
    assert.equal(manualFrac(480, 800), 0.5);
    assert.equal(manualFrac(5000, 800), 1);
    assert.equal(manualActive(0, 800), true);
    assert.equal(manualActive(-100, 800), true);
    assert.equal(manualActive(-400, 800), false);
    assert.equal(manualActive(2000, 800), false);
});

test("the phone is hidden at the top, shown from the story, gone after the feature section", () => {
    const pg = { vh: 800, storyTop: 1500, featTop: 4900, featH: 3200 };
    assert.deepEqual(phoneFade({ ...pg, scrollY: 0 }), { inn: 0, out: 0 });
    const mid = phoneFade({ ...pg, scrollY: 3000 });
    assert.equal(mid.inn, 1); assert.equal(mid.out, 0);
    assert.equal(phoneFade({ ...pg, scrollY: 8000 }).out, 1);
});

test("the ball is passed from player to player and ends in the goal", () => {
    assert.equal(PASS_SEQ[0], "GK");
    assert.equal(PASS_SEQ.at(-1), "GOAL");
    assert.equal(PASS_COUNT, PASS_SEQ.length - 1);
    for (const k of PASS_SEQ) assert.ok(k === "GOAL" || PLAYERS[k], k);
    for (let i = 0; i < PASS_COUNT; i++) assert.notEqual(PASS_SEQ[i], PASS_SEQ[i + 1], "a player never passes to himself");
    for (const [u, v] of [...Object.values(PLAYERS), playerPos("GOAL")]) { assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1); }
});

test("passAt walks the whole move, in order, for any input", () => {
    assert.deepEqual([passAt(0).index, passAt(0).t], [0, 0]);
    const end = passAt(1);
    assert.equal(end.index, PASS_COUNT - 1); assert.equal(end.t, 1); assert.equal(end.to, "GOAL");
    let last = 0;
    for (let p = 0; p <= 1; p += 0.01) { const a = passAt(p); assert.ok(a.index >= last && a.t >= 0 && a.t <= 1); last = a.index; assert.equal(a.from, PASS_SEQ[a.index]); assert.equal(a.to, PASS_SEQ[a.index + 1]); }
    for (const p of [NaN, -4, 9, undefined]) { const a = passAt(p); assert.ok(a.index >= 0 && a.index < PASS_COUNT && a.t >= 0 && a.t <= 1); }
});

import { CHAT, bubbleOn } from "../js/homeSkyModel.js";
test("every recording has two chat messages, and the bubbles grow in then pop out", () => {
    for (const id of CLIP_ORDER) assert.equal(CHAT[id]?.length, 2, id);
    assert.equal(bubbleOn(0, 0.02), false); assert.equal(bubbleOn(0, 0.5), true); assert.equal(bubbleOn(0, 0.95), false);
    assert.equal(bubbleOn(1, 0.3), false); assert.equal(bubbleOn(1, 0.6), true); assert.equal(bubbleOn(1, 0.95), false);
    for (const f of [0.45, 0.6, 0.8]) assert.ok(!bubbleOn(0, f, "practice") && !bubbleOn(1, f, "practice"), "nothing covers the finish");
});

import { sceneAt, stepOffset, sceneLength, clipTime, phoneSceneFade, ballStage, SCENE_IDS } from "../js/homeSkyModel.js";

test("the scene runs eight steps with one turn between booking and after the session", () => {
    const S = 100, T = 60, at = (o) => sceneAt({ offset: o, stepPx: S, turnPx: T });
    assert.equal(at(0).id, "book");
    assert.equal(at(399).id, "change");
    assert.equal(at(420).block, "story");
    assert.equal(at(440).id, "report", "past the middle of the turn the report is showing");
    assert.equal(at(440).block, "feat");
    assert.equal(at(460).id, "report");
    assert.equal(at(99999).id, "family");
    assert.equal(sceneLength(S, T), 860);
    SCENE_IDS.forEach((id, i) => assert.equal(at(stepOffset(i, S, T) + 1).id, id));
    assert.equal(at(-50).id, "book");
    assert.equal(at(NaN).id, "book");
});

test("the family recording starts on a frame with content, others at the start", () => {
    assert.equal(clipTime("book", 0, 7), 0);
    assert.ok(clipTime("family", 0, 7.2) >= 1);
    assert.equal(clipTime("family", 1, 7.2), 7.2);
    assert.ok(clipTime("family", 0, 1) <= 0.5, "a very short clip never starts past its middle");
});

test("the phone arrives before the pin and leaves after it, once", () => {
    const o = { vh: 600, y0: 3000, y1: 6000 };
    assert.equal(phoneSceneFade({ scrollY: 0, ...o }).inn, 0);
    assert.equal(phoneSceneFade({ scrollY: 3060, ...o }).inn, 1);
    assert.equal(phoneSceneFade({ scrollY: 4500, ...o }).out, 0);
    assert.equal(phoneSceneFade({ scrollY: 2800, ...o }).lift, -200, "on the way in it sits as far below its place as the captions do");
    assert.equal(phoneSceneFade({ scrollY: 4500, ...o }).lift, 0);
    assert.equal(phoneSceneFade({ scrollY: 7000, ...o }).out, 1);
});

test("the ball rests, passes once at the turn, and scores at the close", () => {
    const o = { vh: 600, turnY: 5000, closeTop: 9000 };
    assert.equal(ballStage({ scrollY: 100, ...o }), 0);
    assert.equal(ballStage({ scrollY: 5000, ...o }), 1);
    assert.equal(ballStage({ scrollY: 8500, ...o }), 2);
});

test("the family recording's poster is a frame with content, others use their own", async () => {
    const { clipPoster } = await import("../js/homeSkyModel.js");
    assert.equal(clipPoster("book"), "videos/tour/book.webp");
    assert.equal(clipPoster("family"), "videos/tour/family-start.webp");
    assert.ok(existsSync(new URL("../videos/tour/family-start.webp", import.meta.url)));
});
