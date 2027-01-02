// The simple run graphic (js/runGraphic.js) and COROS's planned workout (js/corosPlanDay.js). Invented numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runGraphicModel, graphicCaption, graphicHeight, graphicScale, deltaWords } from "../js/runGraphic.js";
import { planCourses, workoutFromCourse } from "../js/corosPlanDay.js";
import { canShareRun } from "../js/weekChanges.js";

const MI = 1609.344;
const at = (sec, pace) => ({ s: sec, m: sec / pace * MI });
const lapsOf = list => ({ kind: "laps", laps: list.map((l, i) => ({ i: i + 1, hr: 150, m: Math.round(l.m), s: l.s })) });
// 300 s/km and 304 s/km are 8:03 and 8:09 a mile: the middle is 8:06.
const course = { courseName: "Long run with 3x5 min threshold", sportType: 1, sections: [
    { sectionType: 1, targetType: 1, targetValue: 1609, intensityType: 1, intensityValueStart: 120, intensityValueEnd: 145 },
    { intervalGroup: true, repeats: 3, sets: [
        { sectionType: 2, targetType: 2, targetValue: 300, intensityType: 2, intensityValueStart: 300, intensityValueEnd: 304 },
        { sectionType: 3, targetType: 2, targetValue: 120, intensityType: 1, intensityValueStart: 100, intensityValueEnd: 150 }] },
    { sectionType: 4, targetType: 1, targetValue: 1931 }] };
const workout = workoutFromCourse(course);
const wu = { m: MI, s: 600 }, cd = { m: 1931, s: 720 }, jog = at(120, 600);
const good = [wu, at(300, 476), jog, at(300, 486), jog, at(300, 500), jog, cd];
const run = { distance: good.reduce((t, l) => t + l.m, 0), duration: good.reduce((t, l) => t + l.s, 0) };
const model = (laps, extra = {}) => runGraphicModel({ run, entry: lapsOf(laps), workout, name: course.courseName, date: "2027-03-06", fromWatch: true, ...extra });

test("COROS's course reads into a workout, with the pace per mile", () => {
    assert.deepEqual(workout.warmup, { amount: 1, unit: "mi", note: "easy" });
    assert.deepEqual(workout.sets, [{ repeat: 3, amount: 5, unit: "min", pace: "8:03-8:09", recovery: { amount: 2, unit: "min", note: "jog" } }]);
    assert.equal(workout.cooldown.amount, 1.2);
    const text = `Day 5\nCourse 1 [Completed]\nCourse: a {note}\nCourse JSON: ${JSON.stringify(course)}\nA course is completed.`;
    assert.deepEqual(planCourses(text), [course]);
    assert.deepEqual(planCourses("No workouts."), []);
});

test("a step with no length (lap button) or another sport is not read", () => {
    assert.equal(workoutFromCourse({ sportType: 1, sections: [{ sectionType: 2, targetType: 4 }] }), null);
    assert.equal(workoutFromCourse({ ...course, sportType: 2 }), null);
});

test("each rep against the middle of the target: minus = faster, plus = slower", () => {
    const m = model(good);
    assert.equal(m.mode, "reps");
    assert.equal(m.title, "3 × 5 min threshold");
    assert.equal(m.target.text, "8:03–8:09");
    assert.deepEqual(m.rows.map(r => [r.label, r.value, r.delta]), [["Rep 1", "7:56", "−10 s"], ["Rep 2", "8:06", "0 s"], ["Rep 3", "8:20", "+14 s"]]);
    assert.deepEqual(m.strip.map(s => [s.k, s.v, s.s]).slice(0, 3), [["WU", "10:00", "1.0 mi"], ["CD", "12:00", "1.2 mi"], ["REST", "2:00", "× 3"]]);
    assert.equal(m.strip[3].k, "TOTAL");
    assert.doesNotMatch(graphicCaption(m), /southbound/i);
    const s = graphicScale(m.rows);
    assert.ok(s.of(m.rows[0]) < s.of(m.rows[1]) && s.of(m.rows[1]) < s.of(m.rows[2]), "faster sits to the left");
    assert.ok(m.rows.every(r => s.of(r) > 0 && s.of(r) < 1));
});

test("reps under a mile compare their time", () => {
    const w = { sets: [{ repeat: 2, amount: 400, unit: "m", pace: "6:30-6:38", repTime: "1:37-1:39", recovery: { amount: 90 / 60, unit: "min" } }] };
    const m = model([{ m: 400, s: 95 }, at(90, 600), { m: 400, s: 100 }], { workout: w });
    assert.deepEqual(m.rows.map(r => [r.value, r.delta]), [["1:35", "−3 s"], ["1:40", "+2 s"]]);
    assert.equal(m.target.unit, "per 400 m");
});

test("a rep cut short says so instead of a made-up difference", () => {
    const m = model([wu, at(300, 486), jog, at(300, 486), jog, at(180, 486), cd]);
    assert.equal(m.mode, "reps");
    assert.equal(m.rows[2].delta, "short");
    assert.equal(m.rows[2].at, null);
});

test("a short rep that only fits by joining its rest lap is never shown as a slow rep", () => {
    const m = model([wu, at(300, 486), jog, at(300, 486), jog, at(180, 486), jog, cd]);
    assert.equal(m.mode, "laps");
    assert.ok(m.rows.every(r => r.delta === ""));
});

test("a run that isn't the planned workout shows its own laps, with no target and no minus / plus", () => {
    const m = model([MI, MI, MI, 700].map(d => ({ m: d, s: d / MI * 540 })));
    assert.equal(m.mode, "laps");
    assert.equal(m.target, null);
    assert.deepEqual(m.rows.map(r => r.label), ["Mile 1", "Mile 2", "Mile 3", "0.43 mi"]);
    assert.ok(m.rows.every(r => r.delta === ""));
    // Southbound's own reading of a plan's words needs an exact fit.
    assert.equal(model([wu, at(300, 486), jog, at(300, 486), jog, at(180, 486), jog, cd], { fromWatch: false }).mode, "laps");
});

test("no reps, or no laps at all", () => {
    assert.equal(model(good, { workout: null, name: "Easy run" }).title, "Easy run");
    const m = runGraphicModel({ run, name: "Easy run", date: "2027-03-06" });
    assert.equal(m.mode, "plain");
    assert.deepEqual(m.strip.map(s => s.k), ["TIME", "PACE"]);
    assert.equal(graphicHeight(m), 1350);
    assert.ok(graphicHeight(model(good)) === 1350);
});

test("words for a difference", () => {
    assert.deepEqual([-10.6, 0.3, 4.6, 75].map(deltaWords), ["−11 s", "0 s", "+5 s", "+1:15"]);
});

test("Share is offered on a run that's today or past, done or not; never a skipped, future or other workout", () => {
    const it = (o = {}) => ({ kind: "run", done: true, source: { type: "plan", date: "2027-03-06" }, ...o });
    assert.equal(canShareRun(it(), "2027-03-06"), true);
    assert.equal(canShareRun(it({ done: false }), "2027-03-07"), true);
    assert.equal(canShareRun(it(), "2027-03-05"), false);
    assert.equal(canShareRun(it({ skipped: true }), "2027-03-06"), false);
    assert.equal(canShareRun(it({ kind: "strength" }), "2027-03-06"), false);
});
