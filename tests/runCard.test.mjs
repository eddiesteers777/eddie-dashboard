// Which picture a run gets (js/runCard.js) and the splits card (js/executionShare.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasTargets } from "../js/runCard.js";
import { runGraphicModel } from "../js/runGraphic.js";
import { splitRows, splitsCardModel, captionText, cardHeight, MIN_H } from "../js/executionShare.js";
import { planDayFromMarathon } from "../js/marathonCoros.js";
import { PACES } from "../js/marathonData.js";

const MI = 1609.344;
let n = 0;
const lap = (m, s, hr = 150) => ({ i: ++n, m, s, hr });
const miles = paces => { n = 0; return paces.map((p, i) => lap(MI, p, 140 + i)); };

test("auto mile laps read as Mile 1… with pace, the last partial lap by its distance", () => {
    n = 0;
    const { unit, rows } = splitRows({ laps: [lap(MI, 500), lap(MI, 490), lap(0.32 * MI, 155), lap(40, 30)] });
    assert.equal(unit, "mile");
    assert.deepEqual(rows.map(r => r.label), ["Mile 1", "Mile 2", "0.32 mi"], "a 40 m scrap is left out");
    assert.equal(rows[2].partial, true);
});

test("the splits card: every mile with pace, fastest and slowest, halves, no target invented", () => {
    const m = splitsCardModel({ laps: miles([520, 515, 510, 505, 500, 498, 495, 470]) }, { date: "2026-10-03", name: "16 mi long run", category: "long_run", runMeters: 8 * MI, runSec: 4013, avgHr: 145 });
    assert.equal(m.kind, "splits");
    assert.equal(m.title, "Long Run");
    assert.equal(m.sets[0].head, "Mile splits");
    assert.match(m.sets[0].sub, /^avg 8:2\d\/mi$/);
    assert.equal(m.sets[0].rows.length, 8);
    assert.equal(m.sets[0].rows[7].result, "Fastest");
    assert.equal(m.sets[0].rows[0].result, "Slowest");
    assert.equal(m.sets[0].rows[0].actual, "8:40/mi");
    // Every mile faster than the one before: a progression (which says more than "negative split").
    assert.match(m.sets[0].summary, /^Progression · every split faster, 8:40 → 7:50\/mi · HR 140–147$/);
    const neg = splitsCardModel({ laps: miles([520, 500, 515, 495, 505, 490, 498, 470]) }, { date: "2026-10-03" });
    assert.match(neg.sets[0].summary, /^Negative split · 2nd half 0:\d\d\/mi faster/);
    assert.deepEqual(m.stats.map(s => s.label), ["Distance", "Time", "Avg pace", "Avg HR"]);
    assert.ok(!m.stats.some(s => /target/i.test(s.label)));
    assert.ok(cardHeight(m) >= MIN_H);
    assert.match(captionText(m), /Mile splits \(avg 8:2\d\/mi\): 8:40\/mi, 8:35\/mi/);
});

test("a long run's 16+ miles go to two columns instead of a giant image", () => {
    const m = splitsCardModel({ laps: miles(Array.from({ length: 18 }, () => 500)) }, { date: "2026-10-03" });
    assert.ok(cardHeight(m) < 2300);
    assert.equal(m.sets[0].summary.startsWith("Even halves"), true);
});

test("laps pressed by hand (not miles) read as Lap n with time and pace", () => {
    n = 0;
    const m = splitsCardModel({ laps: [lap(800, 170), lap(400, 120), lap(800, 168)] }, { date: "2026-10-03" });
    assert.equal(m.sets[0].head, "Laps");
    assert.deepEqual(m.sets[0].rows.map(r => [r.label, r.actual]), [["Lap 1", "2:50.0"], ["Lap 2", "2:00.0"], ["Lap 3", "2:48.0"]]);
    assert.match(m.sets[0].rows[0].delta, /\/mi$/);
});

test("no laps: no splits card", () => {
    assert.equal(splitsCardModel({ laps: [] }, {}), null);
    assert.equal(splitsCardModel(null, {}), null);
});

const RUN = { labelId: "r1", date: "2026-10-06", distance: 8.02 * MI, duration: 3585, avgHr: 158 };
const SPEED = planDayFromMarathon({ session: "2mi WU; 5x1mi @ 6:45-6:55; 90s jog; 1mi CD", miles: 8, pace: "Threshold" }, PACES).workout;

test("the one rule: targets + laps = rep by rep; laps alone = the watch's laps; nothing = plain", () => {
    n = 0;
    const laps = [lap(2 * MI, 1008)];
    [410, 411, 409, 409, 397].forEach(s => { laps.push(lap(MI, s, 160)); laps.push(lap(300, 90, 140)); });
    laps.push(lap(MI, 505));
    assert.ok(hasTargets(SPEED));
    const reps = runGraphicModel({ run: RUN, workout: SPEED, entry: { laps, kind: "laps" }, date: RUN.date });
    assert.equal(reps.mode, "reps");
    assert.equal(reps.title, "5 × 1 mi");
    assert.equal(reps.target.text, "6:45–6:55");
    assert.deepEqual(reps.rows.map(r => r.delta), ["0 s", "+1 s", "−1 s", "−1 s", "−13 s"]);
    const easy = planDayFromMarathon({ session: "Easy run", miles: 8, pace: "Easy" }, PACES).workout;
    assert.equal(hasTargets(easy), false, "an easy run has nothing to judge laps against");
    assert.equal(runGraphicModel({ run: RUN, entry: { laps: miles([500, 498, 497]) }, date: RUN.date }).mode, "laps");
    assert.equal(runGraphicModel({ run: RUN, workout: SPEED, entry: null, date: RUN.date }).mode, "plain", "speed work without laps: no empty rep table");
});

test("watch-workout laps that don't fit the plan show the watch's own laps", () => {
    const laps = [[6, 8.5], [4, 7.75], [3, 7.4], [4, 7.1], [3, 6.9]].map(([mi, p], i) => ({ i: i + 1, m: mi * MI, s: mi * p * 60, hr: 140 + mi }));
    const run = { labelId: "x", distance: 20 * MI, duration: laps.reduce((t, l) => t + l.s, 0), date: "2026-10-11" };
    // The plan says 13 + 4 + 3; the watch ran a 5-step progression.
    const loose = planDayFromMarathon({ session: "13 easy + 4 @ MP + 3 easy", miles: 20, pace: "MP" }, PACES);
    const r = runGraphicModel({ run, workout: loose.workout, entry: { laps, kind: "laps" } });
    assert.equal(r.mode, "laps");
    assert.deepEqual(r.rows.map(x => x.value), ["8:30", "7:45", "7:24", "7:06", "6:54"]);
    // A plan written the way it was run still gets rep by rep.
    const exact = planDayFromMarathon({ session: "6mi WU; 4mi @ MP; 3mi easy; 4mi @ MP; 3mi CD", miles: 20, pace: "MP" }, PACES);
    assert.equal(runGraphicModel({ run, workout: exact.workout, entry: { laps, kind: "laps" } }).mode, "reps");
});

test("share titles: cleaned, capped, keyed by session or by day", async () => {
    const { cleanTitle, titleKey, TITLE_MAX } = await import("../js/executionShare.js");
    assert.equal(cleanTitle("  Progression   20  "), "Progression 20");
    assert.equal(cleanTitle("x".repeat(60)).length, TITLE_MAX);
    assert.equal(titleKey("c:9", { kind: "splits" }, "2026-10-11"), "c:9");
    assert.equal(titleKey(null, { kind: "execution" }, "2026-10-11"), "card:2026-10-11:execution");
    assert.equal(titleKey(null, { kind: "run" }, ""), null);
});
