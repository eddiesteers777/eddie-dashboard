// Writes site-manifest.json: every page, partial, script and stylesheet
// in the site. site-check.html reads it instead of a hand-typed list
// (which drifted out of date), and tests/static.test.mjs fails if it's
// stale -- run `npm run manifest` after adding, removing OR CHANGING files.
//
// It also writes the service worker's precache list into sw.js (between
// the "precache" markers): every file the app needs to open offline,
// each with a short fingerprint of its contents, plus the Firebase SDK
// files the code imports from gstatic. A new fingerprint means a new
// sw.js, which is how phones learn there's a new version; they then
// download only the files whose fingerprint changed.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const list = (dir, ext) => readdirSync(join(root, dir))
    .filter(f => (ext instanceof RegExp ? ext.test(f) : f.endsWith(ext)))
    .map(f => (dir === "." ? f : `${dir}/${f}`))
    .sort();

export function buildManifest() {
    return {
        pages: list(".", ".html"),
        partials: list("components", ".html"),
        // js/playbook/ is the one script folder below js/: listed too, so the Playbook works with no signal.
        scripts: [...list("js", ".js"), ...list("js/playbook", ".js")],
        styles: list("css", ".css")
    };
}

// What the service worker keeps for offline use. Photos (images/) and
// the share image aren't here: they're cached as they're viewed.
export function precacheFiles() {
    const m = buildManifest();
    return [
        ...m.pages, ...m.partials, ...m.scripts, ...m.styles,
        "manifest.json",
        ...list("fonts", ".woff2"),
        ...list("data/runglobe", ".webp"),
        // The fueling PDF's fonts (scripts/build-pdf-fonts.py), so a PDF made offline still looks like Southbound.
        ...list("fonts/pdf", ".ttf"),
        ...list("brand", ".svg"),
        ...list("icons", /\.(png|svg)$/).filter(f => f !== "icons/og-image.png"),
        ...list("emoji", ".svg"),
        ...list("habit-icons", ".svg"),
        // Leaflet, the map library for Build a Route (BSD-2, vendor/leaflet/LICENSE.txt).
        ...list("vendor/leaflet", /\.(js|css)$/),
        ...list("vendor/leaflet/images", ".png"),
        // SortableJS, drag to reorder in Run practice (MIT, vendor/sortable/LICENSE.txt).
        ...list("vendor/sortable", ".js")
        // Not here on purpose (Year in sports): vendor/maplibre (about 1 MB) and data/yearmap (about 2.4 MB of
        // bundled map data). Only a few people open that page, so every phone does not download 3.4 MB
        // up front. sw.js already keeps any other same-origin file the first time it is fetched
        // (networkFirst into sb-runtime; images staleWhileRevalidate), so after one visit with a
        // signal the globe works offline too. Its own small files (year-sports.html, js/year*.js,
        // css/yearSports.css) ARE precached above with every other page, script and stylesheet.
    ].sort();
}

const hash = text => createHash("sha256").update(text).digest("hex").slice(0, 12);

export function buildPrecache() {
    const files = {};
    for (const f of precacheFiles()) files[f] = hash(readFileSync(join(root, f)));
    // The Firebase SDK files the app imports (versioned URLs, safe to keep).
    const sdk = new Set();
    for (const f of buildManifest().scripts) {
        for (const m of readFileSync(join(root, f), "utf8").matchAll(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-[a-z]+\.js/g)) sdk.add(m[0]);
    }
    const cdn = [...sdk].sort();
    const version = hash(JSON.stringify([files, cdn]));
    return { version, files, cdn };
}

const START = "// ---- precache (written by `npm run manifest`; don't edit by hand) ----";
const END = "// ---- end precache ----";

export function precacheBlock(p = buildPrecache()) {
    return [
        START,
        `const VERSION = ${JSON.stringify(p.version)};`,
        `const PRECACHE = ${JSON.stringify(p.files, null, 1).replace(/\n\s*/g, " ")};`,
        `const CDN_PRECACHE = ${JSON.stringify(p.cdn)};`,
        END
    ].join("\n");
}

export function currentPrecacheBlock(swSource) {
    const a = swSource.indexOf(START), b = swSource.indexOf(END);
    return a < 0 || b < 0 ? null : swSource.slice(a, b + END.length);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    writeFileSync(join(root, "site-manifest.json"), JSON.stringify(buildManifest(), null, 2) + "\n");
    const swPath = join(root, "sw.js");
    const sw = readFileSync(swPath, "utf8");
    const old = currentPrecacheBlock(sw);
    if (!old) throw new Error("sw.js is missing its precache markers");
    writeFileSync(swPath, sw.replace(old, precacheBlock()));
    console.log("site-manifest.json and sw.js precache updated");
}
