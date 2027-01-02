// The run-complete scene on the real app pages (each page brings its own CSS), signed in as a test client with no real data.
// Serve the repo on 8934 first. Usage: node scripts/run-scene-pages.mjs [outDir] [page filter]
// Fails if a page's CSS changes the size of the scene's drawing, or the summary, mountain and buttons overlap.
import { mkdirSync } from "node:fs";
import { chromium, newContext } from "./fakeBrowser.mjs";
const out = process.argv[2] || "/tmp/rs-pages", only = process.argv[3] || ""; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const WEEK = { runsDone: 4, runsPlanned: 4, milesDone: 16.5, milesPlanned: 16.5 };
const CASES = [["index.html", 390, 797], ["index.html", 320, 568], ["index.html", 375, 620], ["index.html", 1280, 800], ["plan.html", 390, 797], ["workout.html", 390, 797], ["strength.html", 390, 797]]
    .filter(c => c.join("-").includes(only));
let bad = 0;
const ok = (n, c, d = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n, d); };
for (const [url, w, h] of CASES) {
    const ctx = await newContext(b, w, "client", { viewport: { width: w, height: h } }), page = await ctx.newPage(), errs = [], n = `${url} ${w}x${h}`;
    await page.goto(`http://localhost:8934/${url}`); await page.waitForTimeout(1500);
    page.on("pageerror", e => errs.push(String(e)));
    await page.evaluate(async week => { const m = await import("/js/celebrate.js"); m.celebrateRun({ kind: "run", title: "Long run", miles: 5.5, week, offline: innerWidth < 380, next: "How did it feel?" }); }, WEEK);
    await page.waitForSelector(".rs-cv", { state: "attached" }); await page.waitForTimeout(1600);
    await page.screenshot({ path: `${out}/${url}-${w}-globe.png` });
    await page.evaluate(() => document.querySelector(".cr-scene-slot").click()); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${url}-${w}-end.png` });
    const s = await page.evaluate(() => {
        const r = q => { const x = document.querySelector(q)?.getBoundingClientRect(); return x && { l: x.left, t: x.top, r: x.right, b: x.bottom, w: x.width, h: x.height }; };
        const px = e => { const c = document.querySelector(e), k = document.createElement("canvas"); k.width = 60; k.height = 120; return [c.width / c.height]; };
        return { layer: r(".cr-scene"), cv: r(".rs-cv"), gl: r(".rs-globe"), ov: r(".rs-ov"), ratio: px(".rs-cv")[0], stats: r(".cr-stats"), slot: r(".cr-scene-slot"), flag: r(".rs-flag"), start: r(".rs-start"),
            week: r(".cr-week"), line: r(".cr-line"), note: r(".cr-offline"), act: r(".cr-actions"), go: r(".cr-go"), close: r(".cr-close"), tap: getComputedStyle(document.querySelector(".cr-tap")).display, scroll: document.querySelector(".sb-cr").scrollHeight - innerHeight, ih: innerHeight };
    });
    const same = (a, c) => ["l", "t", "w", "h"].every(k => Math.abs(a[k] - c[k]) < 1.5);
    ok(`${n}: both canvases and the markers fill the same box`, same(s.cv, s.layer) && same(s.gl, s.layer) && same(s.ov, s.layer), `canvas ${Math.round(s.cv.w)}x${Math.round(s.cv.h)} layer ${Math.round(s.layer.w)}x${Math.round(s.layer.h)}`);
    ok(`${n}: drawing is not stretched`, Math.abs(s.ratio / (s.cv.w / s.cv.h) - 1) < .01, s.ratio.toFixed(3));
    ok(`${n}: flag and start sit between the numbers and the week`, s.flag.t >= s.stats.b - 2 && s.start.b <= s.week.t + 2, `flag ${Math.round(s.flag.t)} numbers end ${Math.round(s.stats.b)}`);
    const above = s.note || s.line;
    ok(`${n}: space above the button`, s.go.t - above.b >= 10, `${Math.round(s.go.t - above.b)}px`);
    ok(`${n}: main button on screen`, s.go.b <= s.ih, `bottom ${Math.round(s.go.b)} of ${s.ih}, scroll ${s.scroll}`);
    ok(`${n}: skip hint gone at the end`, s.tap === "none", s.tap);
    ok(`${n}: no page errors`, !errs.length, errs.join(" | "));
    await ctx.close();
}
await b.close();
process.exit(bad ? 1 : 0);
