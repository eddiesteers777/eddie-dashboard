// Real-time check of the run-complete mountain in Chromium (software GL). Usage: node scripts/run-scene-check.mjs [outDir]
// Serve the repo on 8934 first. Taps nothing; triggers celebrateRun for real and waits.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "/opt/node22/lib/node_modules/playwright");
import { mkdirSync } from "node:fs";
const out = process.argv[2] || "/tmp/rs-check"; mkdirSync(out, { recursive: true });
const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const b = await chromium.launch({ args });
const res = [];
const ok = (n, c, d = "") => { res.push({ n, c: !!c, d }); console.log(c ? "ok  " : "FAIL", n, d); };
async function open(w, h, opts = {}) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: "block", reducedMotion: opts.reduced ? "reduce" : "no-preference" });
    const page = await ctx.newPage(); const errs = [], reqs = [];
    page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
    page.on("request", r => { if (!r.url().startsWith("http://localhost:8934")) reqs.push(r.url()); });
    await page.goto("http://localhost:8934/privacy.html");
    await page.evaluate(() => { for (const h of ["css/style.css", "css/skin.css"]) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = h; document.head.appendChild(l); } });
    await page.waitForTimeout(400);
    page.__reqs = reqs; return { ctx, page, errs, reqs };
}
const run = page => { page.__reqs?.splice(0); return page.evaluate(async () => { const m = await import("/js/celebrate.js"); window.__r = m.celebrateRun({ kind: "run", title: "Long run", miles: 6.2, durationSec: 3100, week: null, offline: true, next: "Plan tomorrow" }).then(v => (window.__res = v)); }); };
// 1 normal playback on a phone
{
    const { ctx, page, errs, reqs } = await open(390, 844);
    const t0 = Date.now(); await run(page);
    await page.waitForSelector(".sb-cr.has-mtn");
    await page.waitForTimeout(1500); await page.screenshot({ path: out + "/a-globe.png" });
    await page.waitForTimeout(2500); await page.screenshot({ path: out + "/b-zoom.png" });
    await page.waitForSelector(".sb-cr.mtn-end", { timeout: 40000 });
    const secs = (Date.now() - t0) / 1000; await page.waitForTimeout(1500); await page.screenshot({ path: out + "/c-end.png" });
    ok("plays to the flag in normal time", secs > 5 && secs < 35, secs.toFixed(1) + "s");
    const st = await page.evaluate(() => ({ focus: document.activeElement?.className, btn: !!document.querySelector(".cr-go"), emoji: document.querySelectorAll(".cr-burst").length, ovx: document.documentElement.scrollWidth > innerWidth, canv: document.querySelector(".rs-cv")?.width }));
    ok("focus on the main button", st.focus === "cr-go", st.focus); ok("no emojis", st.emoji === 0); ok("no sideways scroll", !st.ovx);
    ok("nothing left the device", reqs.length === 0, reqs.join(","));
    ok("no page errors", errs.length === 0, errs.join(" | "));
    await page.keyboard.press("Escape"); await page.waitForTimeout(700);
    ok("Escape closes", (await page.evaluate(() => [!document.querySelector(".sb-cr"), window.__res])).join() === "true,close");
    await ctx.close();
}
// 2 skip, at several sizes
for (const [w, h] of [[320, 640], [430, 932], [1280, 800]]) {
    const { ctx, page, errs } = await open(w, h); await run(page); await page.waitForSelector(".sb-cr.has-mtn"); await page.waitForTimeout(1200);
    await page.mouse.click(w / 2, 120); await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/skip-${w}.png` });
    const st = await page.evaluate(() => { const g = document.querySelector(".cr-go").getBoundingClientRect(); const s = document.querySelector(".cr-scene-slot").getBoundingClientRect(); return { end: document.querySelector(".sb-cr").classList.contains("mtn-end"), goIn: g.bottom <= innerHeight + 1 && g.top >= 0, slotH: Math.round(s.height), ovx: document.documentElement.scrollWidth > innerWidth }; });
    ok(`skip ${w}px shows the finished screen`, st.end && st.goIn && !st.ovx, JSON.stringify(st)); ok(`skip ${w}px no errors`, errs.length === 0, errs.join("|"));
    await ctx.close();
}
// 3 reduced motion: finished at once
{
    const { ctx, page, errs } = await open(390, 844, { reduced: true }); await run(page); await page.waitForSelector(".sb-cr"); await page.waitForTimeout(2500);
    await page.screenshot({ path: out + "/reduced.png" });
    ok("reduced motion: buttons shown at once", await page.evaluate(() => document.querySelector(".sb-cr").classList.contains("mtn-end")));
    ok("reduced motion no errors", errs.length === 0, errs.join("|")); await ctx.close();
}
// 4 scene fails: classic screen, no emojis
{
    const { ctx, page, errs } = await open(390, 844); await page.route("**/js/runGroundWorker.js", r => r.abort()); await page.route("**/js/runGround.js", r => r.abort());
    await run(page); await page.waitForTimeout(4000);
    const st = await page.evaluate(() => ({ mtn: document.querySelector(".sb-cr")?.classList.contains("has-mtn"), emoji: document.querySelectorAll(".cr-burst").length, go: !!document.querySelector(".cr-go") }));
    await page.screenshot({ path: out + "/fallback.png" });
    ok("failure falls back to the classic screen without emojis", st.mtn === false && st.emoji === 0 && st.go, JSON.stringify(st)); await ctx.close();
}
// 5 no WebGL2
{
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" }); const page = await ctx.newPage();
    await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === "webgl2" ? null : g.call(this, t, ...a); }; });
    await page.goto("http://localhost:8934/privacy.html"); await page.evaluate(() => { for (const h of ["css/style.css", "css/skin.css"]) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = h; document.head.appendChild(l); } });
    await run(page); await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ mtn: document.querySelector(".sb-cr")?.classList.contains("has-mtn"), emoji: document.querySelectorAll(".cr-burst").length }));
    ok("no WebGL2: classic screen, no emojis", st.mtn === false && st.emoji === 0, JSON.stringify(st)); await ctx.close();
}
// 6 closed mid-animation
{
    const { ctx, page, errs } = await open(390, 844); await run(page); await page.waitForSelector(".sb-cr.has-mtn"); await page.waitForTimeout(1800);
    await page.keyboard.press("Escape"); await page.waitForTimeout(1500);
    ok("closing mid-animation leaves no errors or screen", errs.length === 0 && await page.evaluate(() => !document.querySelector(".sb-cr")), errs.join("|")); await ctx.close();
}
await b.close();
process.exit(res.some(r => !r.c) ? 1 : 0);
