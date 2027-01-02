// Share workout in a run's ⋮ on the real Today and My Plan pages, signed in as a test person, with invented runs
// and a stand-in COROS (the same wording its server uses). Serve the repo on 8934 first.
// Usage: node scripts/run-share-pages.mjs [outDir] [case]   Saves the menu, the dialog and the picture of each case.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, newContext } from "./fakeBrowser.mjs";
const out = process.argv[2] || "/tmp/run-share"; mkdirSync(out, { recursive: true });
const MI = 1609.344, d = new Date(), pad = n => String(n).padStart(2, "0");
const iso = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`, today = iso(d), ymd = today.replace(/-/g, "");
const monday = new Date(d); monday.setDate(d.getDate() - (d.getDay() + 6) % 7);
const end = new Date(monday); end.setDate(end.getDate() + 6);
const lap = (sec, pace) => ({ m: Math.round(sec / pace * MI), s: sec }), jog = lap(120, 560);
const REPS = [lap(760, 506), lap(300, 424), jog, lap(300, 408), jog, lap(300, 417), jog, lap(600, 500)];
const MILES = [505, 500, 498, 502, 495].map(p => ({ m: 1609, s: p })).concat([{ m: 805, s: 246 }]);
const SHORT = [lap(760, 506), ...Array.from({ length: 12 }, (_, i) => [{ m: 400, s: 92 + i % 5 }, { m: 200, s: 75 }]).flat(), lap(600, 500)];
const rep = (repeats, work, rest) => ({ intervalGroup: true, repeats, sets: [{ sectionType: 2, ...work }, { sectionType: 3, ...rest }] });
const course = (name, set) => ({ courseName: name, sportType: 1, sections: [{ sectionType: 1, targetType: 1, targetValue: 2414 }, set, { sectionType: 4, targetType: 1, targetValue: 1931 }] });
const THRESH = course("Long run 5.5 mi with 3x5 min threshold", rep(3, { targetType: 2, targetValue: 300, intensityType: 2, intensityValueStart: 258, intensityValueEnd: 261 }, { targetType: 2, targetValue: 120 }));
const FAST = course("12x400m", rep(12, { targetType: 1, targetValue: 400, intensityType: 2, intensityValueStart: 232, intensityValueEnd: 240 }, { targetType: 1, targetValue: 200 }));
const CASES = [
    { id: "reps", laps: REPS, course: THRESH, mode: "3 × 5 min threshold" },
    { id: "reps-late", laps: REPS, course: THRESH, late: true, mode: "3 × 5 min threshold" },
    { id: "twelve", laps: SHORT, course: FAST, session: "12x400m", mode: "12 × 400 m" },
    { id: "easy", laps: MILES, session: "Easy run", mode: "Easy run" },
    { id: "mismatch", laps: MILES, course: THRESH, mode: "Long run 5.5 mi" },
    { id: "nolaps", laps: [], session: "Easy run", mode: "Easy run" },
    { id: "undone", laps: REPS, course: THRESH, undone: true, mode: "3 × 5 min threshold" },
    { id: "none", laps: null, mode: "" },
    { id: "plan", laps: REPS, course: THRESH, page: "plan.html", persona: "client", mode: "3 × 5 min threshold" },
    { id: "desktop", laps: REPS, course: THRESH, w: 1280, mode: "3 × 5 min threshold" },
    { id: "small", laps: REPS, course: THRESH, w: 320, mode: "3 × 5 min threshold" }
];
let bad = 0;
const ok = (n, c, x = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n, x); };
async function one(b, c) {
    const w = c.w || 390, session = c.session || "Long run 5.5 mi with 3x5 min threshold", n = c.id;
    const ctx = await newContext(b, w, c.persona || "coach", { viewport: { width: w, height: 844 }, deviceScaleFactor: 2 });
    const sum = k => (c.laps || []).reduce((t, l) => t + l[k], 0), dist = sum("m") || 8800, dur = sum("s") || 2650;
    const record = { labelId: "900001", date: today, distance: dist, duration: dur, sportType: 100, avgHr: 150, start: `${today}T07:00:00` };
    const asked = [];
    await ctx.route(/^https:\/\/[^/]*coros\.com\//, async r => {
        const q = r.request().postDataJSON?.() || {}, name = q.params?.name; asked.push(name || q.method);
        const text = name === "queryTrainingSchedule" ? (c.course ? `Training Schedule\n====\n\n${today}\n${c.course.courseName}\nPlan ID: 77\nidInPlan: 5\nDistance: 8.69 km\n` : "No workouts")
            : name === "queryTrainingPlanDetails" ? `Training Plan Detail\nDay 5 - ${today}\nCourse 1 [Completed]\nCourse JSON: ${JSON.stringify({ dayNo: 5, ...c.course })}\n`
            : name === "queryActivityLapData" ? JSON.stringify({ lapGroups: (c.laps || []).length ? [{ type: 2, laps: c.laps.map((l, i) => ({ lapIndex: i + 1, distance: l.m * 100, time: l.s, avgHr: 150 })) }] : [] })
            : name === "querySportRecords" && c.late ? `Sport Records\n\n1. Outdoor Run — ${today}\n   Location: Run\n   Time Window: startTimestamp=${Math.floor(d / 1000) - 4000} | endTimestamp=${Math.floor(d / 1000) - 1000}\n   Duration: ${Math.floor(dur / 60)}:${pad(Math.round(dur % 60))} | Distance: ${(dist / 1000).toFixed(2)} km\n   LabelId: 900001 | SportType: 100\n` : "No records";
        const result = q.method === "tools/list" ? { tools: [{ name: "querySportRecords", inputSchema: { properties: { startDate: {}, endDate: {} } } }] } : { content: [{ type: "text", text }] };
        await r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ jsonrpc: "2.0", id: q.id, result }) });
    });
    const plan = { id: "p1", name: "Spring 5K", source: "generated", status: "active", active: true, createdAt: today, generatedPlan: { startDate: iso(monday), endDate: iso(end), weeks: [{ weekNumber: 1, startDate: iso(monday), endDate: iso(end), phase: "Base", days: [{ date: today, day: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][d.getDay()], type: "long", miles: 5.5, session, completed: !c.undone }], supplemental: [] }] } };
    await ctx.addInitScript(({ plan, record, late, none, today }) => {
        if (localStorage.getItem("seeded")) return; localStorage.setItem("seeded", "1");
        localStorage.setItem("training-programs", JSON.stringify([plan]));
        localStorage.setItem("__eddieos_coros_oauth_v2", JSON.stringify({ access_token: "test", expires_at: Date.now() + 9e8 }));
        localStorage.setItem("coros-run-history", JSON.stringify({ v: 1, runs: late || none ? {} : { [record.labelId]: record }, from: today, through: today }));
    }, { plan, record, late: c.late, none: c.laps === null, today });
    const page = await ctx.newPage(), errs = [];
    page.on("pageerror", e => errs.push(String(e)));
    await page.goto(`http://localhost:8934/${c.page || "index.html"}`);
    const dots = page.locator('[data-change="plan:p1:' + today + '"]').first();
    await dots.waitFor({ timeout: 12000 }).catch(() => {});
    if (!await dots.count()) { ok(`${n}: ⋮ on a done run`, false, await page.evaluate(() => `${document.querySelector("#todayItems,#planBody")?.innerText.slice(0, 200)} | ${localStorage.getItem("training-programs")?.slice(0, 80)}`)); await page.screenshot({ path: `${out}/${n}-page.png` }); return ctx.close(); }
    if (c.undone) {
        await dots.click();
        await page.locator('[data-pick="share"]').waitFor();
        const rows = await page.locator("[data-pick]").evaluateAll(x => x.map(e => e.dataset.pick));
        ok(`${n}: move and skip are still in the menu`, rows.length > 2, rows.join(", "));
        await page.screenshot({ path: `${out}/${n}-before.png` });
        await page.keyboard.press("Escape");
        await page.locator("#todayItems button", { hasText: "Mark done" }).first().click();
        await page.waitForFunction(() => JSON.parse(localStorage.getItem("training-programs"))[0].generatedPlan.weeks[0].days[0].completed === true, null, { timeout: 8000 });
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${out}/${n}-after.png` });
    }
    const box = await dots.boundingBox();
    ok(`${n}: ⋮ on a done run`, box.width >= 40 && box.height >= 40, `${Math.round(box.width)}x${Math.round(box.height)}`);
    await dots.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${out}/${n}-page.png` });
    await dots.click();
    const share = page.locator('[data-pick="share"]'); await share.waitFor();
    if (c.laps === null) {
        await page.waitForFunction(() => /arrives/.test(document.querySelector('[data-pick="share"]').innerText));
        ok(`${n}: greyed out until the run is here`, await share.isDisabled());
        await page.screenshot({ path: `${out}/${n}-menu.png` });
    } else {
        await page.waitForFunction(() => !document.querySelector('[data-pick="share"]').disabled, null, { timeout: 10000 });
        await page.screenshot({ path: `${out}/${n}-menu.png` });
        await share.click();
        await page.waitForSelector(".ex-share-preview img", { timeout: 20000 }); await page.waitForTimeout(300);
        await page.screenshot({ path: `${out}/${n}-dialog.png` });
        const pic = await page.evaluate(async () => {
            const i = document.querySelector(".ex-share-preview img"), r = i.getBoundingClientRect(), u = await (await fetch(i.src)).blob();
            const data = await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(u); });
            return { w: i.naturalWidth, h: i.naturalHeight, ratio: r.width / r.height, data, title: document.querySelector("#exShareTitle").value, wide: document.documentElement.scrollWidth - innerWidth };
        });
        writeFileSync(`${out}/${n}-picture.png`, Buffer.from(pic.data.split(",")[1], "base64"));
        ok(`${n}: picture`, pic.w === 1080 && pic.h >= 1350 && Math.abs(pic.ratio - pic.w / pic.h) < .02, `${pic.w}x${pic.h}`);
        ok(`${n}: title`, pic.title.startsWith(c.mode), pic.title);
        ok(`${n}: no sideways scroll`, pic.wide <= 0);
    }
    ok(`${n}: no page errors`, !errs.length, errs.join(" | "));
    await ctx.close();
}
const b = await chromium.launch();
const only = process.argv[3], queue = CASES.filter(c => !only || c.id === only);
await Promise.all([1, 2, 3].map(async () => { for (let c; (c = queue.shift());) await one(b, c).catch(e => ok(c.id, false, e.message.slice(0, 300))); }));
await b.close();
process.exit(bad ? 1 : 0);
