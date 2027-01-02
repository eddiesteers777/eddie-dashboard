// Every Share button for a run opens the one simple picture (js/runGraphic.js), on the real pages, signed in as a
// test person with invented runs and no COROS connection. A strength workout keeps its own card. Serve the repo on 8934 first.
// Usage: node scripts/run-share-buttons.mjs [outDir] [case]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, newContext } from "./fakeBrowser.mjs";
const out = process.argv[2] || "/tmp/run-share-buttons"; mkdirSync(out, { recursive: true });
const MI = 1609.344, pad = n => String(n).padStart(2, "0");
const iso = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const T = ago(0), Y = ago(1), L = ago(2), S = ago(3);
const lap = (mi, pace) => ({ m: Math.round(mi * MI), s: Math.round(mi * pace), hr: 150 }), number = l => l.map((x, i) => ({ i: i + 1, ...x }));
const REPS = number([lap(2, 510), ...[408, 412, 405, 420].flatMap(p => [lap(1, p), lap(.2, 560)]), lap(1, 505)]);
const MILES = number([505, 500, 498, 502, 495].map(p => lap(1, p)));
const sum = (l, k) => l.reduce((t, x) => t + x[k], 0);
const run = (labelId, date, laps) => ({ labelId, date, startTime: `${date}T07:00:00`, distance: sum(laps, "m"), duration: sum(laps, "s"), sportType: 100, avgHr: 150 });
const workout = { warmup: { amount: 2, unit: "mi" }, sets: [{ repeat: 4, amount: 1, unit: "mi", pace: "6:45-6:55", recovery: { amount: .2, unit: "mi", note: "jog" } }], cooldown: { amount: 1, unit: "mi" } };
const plan = { id: "coach-1", coachPlanId: "coach-1", name: "Spring 5K", status: "active", active: true, generatedPlan: { startDate: ago(6), endDate: T, weeks: [{ weekNumber: 1, startDate: ago(6), endDate: T, days: [
    { date: T, day: "X", type: "quality", miles: 7.8, session: "Mile repeats", workout }, { date: Y, day: "X", type: "easy", miles: 5, session: "Easy run" }] }] } };
const seedFor = runs => ({
    "coach-plans": [plan], "coros-run-history": { v: 1, version: 1, runs: Object.fromEntries(runs.map(([r]) => [r.labelId, r])) },
    "coros-laps": Object.fromEntries(runs.map(([r, laps]) => [r.labelId, { date: r.date, laps }])),
    "running-log": { entries: [{ id: "log1", date: L, miles: 4, name: "Lunch run", type: "Easy" }] },
    [`workout-session-s1`]: { v: 1, id: "s1", type: "strength", source: "app", status: "completed", date: S, completedAt: Date.now() - 2.6e8, title: "Lower body", note: "", durationSec: 2400, strength: { dayId: null, exercises: [{ name: "Squat", mode: "reps", sets: [{ w: 135, r: 5 }, { w: 135, r: 5 }] }] } }
});
const mine = seedFor([[run("1", T, REPS), REPS], [run("2", Y, MILES), MILES]]);
// Analytics reads the marathon plan, so that page runs on a day inside it.
const RACE = "2026-10-20", oct = Array.from({ length: 40 }, (_, i) => { const d = new Date("2026-10-20T12:00:00"); d.setDate(d.getDate() - i); return iso(d); });
const SIX = number([lap(1, 505), ...Array.from({ length: 6 }, (_, i) => [lap(1, 412 + i), lap(.15, 600)]).flat(), lap(1, 500)]);
const CASES = [
    { id: "train-reps", page: "train.html", persona: "client", seed: mine, btn: '[data-share="c:1"]', title: "4 × 1 mi", black: true },
    { id: "train-easy", page: "train.html", persona: "client", seed: mine, btn: '[data-share="c:2"]', title: "Easy run", black: true },
    { id: "train-log", page: "train.html", persona: "client", seed: mine, btn: '[data-share="l:log1"]', title: "Lunch run", black: true },
    { id: "train-strength", page: "train.html", persona: "client", seed: mine, btn: '[data-share="s1"]', title: "Lower body", black: false },
    { id: "workout-reps", page: `workout.html?program=coach-1&date=${T}`, persona: "client", seed: mine, btn: "[data-ex-share]", title: "4 × 1 mi", black: true },
    { id: "workout-easy", page: `workout.html?program=coach-1&date=${Y}`, persona: "client", seed: mine, btn: "[data-ex-share]", title: "", black: true },
    { id: "analytics", page: "analytics.html", persona: "coach", now: RACE, seed: seedFor(oct.map((d, i) => [run(`9${i}`, d, i ? MILES : SIX), i ? MILES : SIX])), btn: "[data-ex-share]", title: "Short MP-specific reps", black: true, w: 1280 }
];
let bad = 0;
const ok = (n, c, x = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n, x); };
async function one(b, c) {
    const w = c.w || 390, ctx = await newContext(b, w, c.persona, { viewport: { width: w, height: 844 } });
    await ctx.route(/^https:\/\/[^/]*coros\.com\//, r => r.abort());
    await ctx.addInitScript(seed => { if (localStorage.getItem("seeded")) return; localStorage.setItem("seeded", "1"); for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); }, c.seed);
    const page = await ctx.newPage(), errs = [];
    if (c.now) await page.clock.setFixedTime(new Date(`${c.now}T12:00:00`));
    page.on("pageerror", e => errs.push(String(e)));
    await page.goto(`http://localhost:8934/${c.page}`, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(500);   // the lists redraw once as their data arrives
    const btn = page.locator(c.btn).first();
    await btn.waitFor({ state: "attached", timeout: 12000 }).catch(() => {});
    if (!await btn.count()) { ok(`${c.id}: Share button`, false, (await page.evaluate(() => (document.querySelector("#trendsWorkouts") || document.body).textContent)).replace(/\s+/g, " ").slice(0, 500)); await page.screenshot({ path: `${out}/${c.id}.png`, fullPage: true }); return ctx.close(); }
    await btn.evaluate(e => { for (let d = e.closest("details"); d; d = d.parentElement.closest("details")) d.open = true; });
    await btn.scrollIntoViewIfNeeded(); await btn.click();
    await page.waitForSelector(".ex-share-preview img", { timeout: 15000 }).catch(async e => {
        await page.screenshot({ path: `${out}/${c.id}-stuck.png` });
        throw new Error([...errs, e.message.split("\n")[0]].join(" | "));
    });
    const pic = await page.evaluate(async () => {
        const i = document.querySelector(".ex-share-preview img"); await i.decode();
        const k = document.createElement("canvas"); k.width = i.naturalWidth; k.height = i.naturalHeight; const g = k.getContext("2d"); g.drawImage(i, 0, 0);
        return { bg: [...g.getImageData(4, 4, 1, 1).data].slice(0, 3).join(), data: k.toDataURL(), title: document.querySelector("#exShareTitle").value };
    });
    writeFileSync(`${out}/${c.id}.png`, Buffer.from(pic.data.split(",")[1], "base64"));
    ok(`${c.id}: ${c.black ? "the simple black picture" : "its own card"}`, (pic.bg === "15,17,20") === c.black, pic.bg);
    ok(`${c.id}: title`, pic.title.startsWith(c.title), pic.title);
    ok(`${c.id}: no page errors`, !errs.length, errs.join(" | "));
    await ctx.close();
}
const only = process.argv[3], b = await chromium.launch(), queue = CASES.filter(c => !only || c.id.startsWith(only));
await Promise.all([1, 2, 3].map(async () => { for (let c; (c = queue.shift());) await one(b, c).catch(e => ok(c.id, false, e.message.slice(0, 300))); }));
await b.close();
process.exit(bad ? 1 : 0);
