// The recap cards' pure logic (js/yearRecap.js). Every coordinate and number here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tzOf, startMinute, pastSelf, raceFinish, clockStats, pct, monthName, fmtPace, isOutdoorRun, halfHours, MI } from "../js/yearRecap.js";

const run = (date, pace, hr, km = 8, sport = "Outdoor Run") => ({ sport, date, km, sec: pace * (km / MI), hr });
const many = (ym, n, pace, hr, extra) => Array.from({ length: n }, (_, i) => ({ ...run(`${ym}-${String(i + 1).padStart(2, "0")}`, pace, hr), ...extra }));

test("tzOf picks a zone from invented points and says null when it cannot know", () => {
    assert.equal(tzOf(40.0001, -100.0002), "America/Chicago");
    assert.equal(tzOf(40.0001, -75.0002), "America/New_York");
    assert.equal(tzOf(39.5, -86.0), "America/New_York");       // Indiana band
    assert.equal(tzOf(39.5, -88.5), "America/Chicago");
    assert.equal(tzOf(40.0001, -105.0002), "America/Denver");
    assert.equal(tzOf(38.0, -120.0), "America/Los_Angeles");
    assert.equal(tzOf(33.5, -112.0), "America/Phoenix");
    assert.equal(tzOf(53.0, -113.5), "America/Edmonton");
    assert.equal(tzOf(33.0, -83.0), "America/New_York");       // Georgia side
    assert.equal(tzOf(33.0, -87.0), "America/Chicago");
    assert.equal(tzOf(null, -100), null);
    assert.equal(tzOf(48.85, 2.35), null);
});

test("startMinute reads the local clock in the zone of the start point", () => {
    const ts = Date.UTC(2026, 5, 15, 12, 30) / 1000;          // 12:30 UTC, June (daylight time)
    assert.equal(startMinute(ts, 40.0001, -100.0002), 7 * 60 + 30);   // Central: 7:30
    assert.equal(startMinute(ts, 40.0001, -75.0002), 8 * 60 + 30);    // Eastern: 8:30
    assert.equal(startMinute(ts, 38, -120), 5 * 60 + 30);             // Pacific: 5:30
    const midnight = Date.UTC(2026, 0, 15, 6, 5) / 1000;      // 00:05 Central in January: hour must be 0, not 24
    assert.equal(startMinute(midnight, 40, -100), 5);
});

test("pastSelf needs 8 easy outdoor 3-mile runs in each month", () => {
  const few = [...many("2026-03", 7, 560, 145), ...many("2026-09", 12, 500, 145)];
  assert.equal(pastSelf(few), null);
  const ok = [...many("2026-03", 8, 560, 145), ...many("2026-09", 12, 500, 145)];
  const r = pastSelf(ok);
  assert.ok(r); assert.equal(r.p.ym, "2026-03"); assert.equal(r.q.ym, "2026-09");
  assert.ok(Math.abs(r.p.pace - 560) < 1e-6 && Math.abs(r.q.pace - 500) < 1e-6 && Math.abs(r.g - 60) < 1e-6);
  assert.equal(r.p.n, 8); assert.equal(r.q.n, 12);
});

test("pastSelf ignores indoor, short, and off-heart-rate runs, and a small or hotter gain", () => {
  const noise = [...many("2026-03", 8, 560, 145), ...many("2026-09", 8, 500, 145, { sport: "Indoor Run" })];
  assert.equal(pastSelf(noise), null);
  assert.equal(pastSelf([...many("2026-03", 8, 560, 145), ...many("2026-09", 8, 500, 145, { km: 4 })]), null);
  assert.equal(pastSelf([...many("2026-03", 8, 560, 145), ...many("2026-09", 8, 500, 160)]), null);
  assert.equal(pastSelf([...many("2026-03", 8, 560, 140), ...many("2026-09", 8, 555, 140)]), null, "under 8 s/mi faster");
  assert.equal(pastSelf([...many("2026-03", 8, 560, 140), ...many("2026-09", 8, 500, 142)]), null, "more than 1 bpm higher");
  assert.equal(pastSelf([]), null); assert.equal(pastSelf(null), null);
});

test("pastSelf keeps the biggest gain across months", () => {
  const r = pastSelf([...many("2026-02", 8, 600, 145), ...many("2026-05", 8, 580, 145), ...many("2026-10", 8, 540, 145)]);
  assert.equal(r.p.ym, "2026-02"); assert.equal(r.q.ym, "2026-10");
});

test("raceFinish turns the pace gap into yards over one mile, and the field flag", () => {
  const f = raceFinish({ p: { pace: 600, hr: 146.4 }, q: { pace: 540, hr: 144.2 } });
  const yd = Math.round(MI * 1000 * (1 - 540 / 600) * 1.09361);
  assert.equal(f.yards, yd); assert.equal(f.field, true); assert.equal(f.fewer, 2);
  const small = raceFinish({ p: { pace: 600, hr: 140 }, q: { pace: 590, hr: 141 } });
  assert.equal(small.field, false); assert.equal(small.fewer, 0);
});

test("clockStats: percentages come from the start minutes", () => {
  const mk = (mins, ym = "2026-05") => mins.map(m => ({ m, ym }));
  const prev = mk([360, 1100, 1110, 1120, 1130, 1140, 1150, 1160, 1170, 1180]);                 // 1 of 10 before 7
  const cur = mk([360, 370, 380, 390, 400, 410, 420, 430, 1100, 1110], "2026-05");             // 6 of 10 before 7, 2 after 5
  const s = clockStats(prev, cur, "2025", "2026");
  assert.equal(s.am, 60); assert.equal(s.pm, 20); assert.equal(s.swing, true);
  assert.equal(s.lead, "You became a morning runner");
  assert.match(s.text, /In 2025, 10% of your runs started before 7 AM\. In 2026 it was 60%\./);
  assert.match(s.text, /In May, 6 of 10 did\./);
  assert.equal(s.bins.cur.reduce((a, b) => a + b, 0), 10); assert.equal(s.bins.cur[12], 3);
});

test("clockStats: the other two headlines and a missing earlier year", () => {
  const mk = m => m.map(x => ({ m: x, ym: "2026-01" }));
  const early = clockStats([], mk([360, 380, 400, 1100]), "2025", "2026");
  assert.equal(early.lead, "You run before the world wakes up"); assert.equal(early.swing, false);
  assert.equal(early.text, "75% of your 2026 runs started before 7 AM.");
  const eve = clockStats(mk([1100, 1110]), mk([1100, 1110, 1120, 600]), "2025", "2026");
  assert.equal(eve.lead, "You own the evening"); assert.equal(eve.text, "75% of your 2026 runs started after 5 PM.");
  const tie = clockStats([], mk([600, 700]), "2025", "2026");
  assert.equal(tie.lead, "You own the evening");
});

test("small helpers", () => {
  assert.equal(pct(1, 3), 33); assert.equal(pct(0, 0), 0);
  assert.equal(monthName("2026-03"), "March"); assert.equal(monthName("2026-03", true), "March 2026");
  assert.equal(fmtPace(392), "6:32"); assert.equal(fmtPace(599.6), "10:00");
  assert.equal(isOutdoorRun({ sport: "Trail Run" }), true); assert.equal(isOutdoorRun({ sport: "Indoor Run" }), false); assert.equal(isOutdoorRun({ sport: "Hike" }), false);
  assert.equal(halfHours([{ m: 0 }, { m: 29 }, { m: 30 }, { m: 1439 }])[0], 2);
});
