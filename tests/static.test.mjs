// Fast checks that need no browser or emulator: every script parses,
// every local link/asset/import points at a real file, and the site
// manifest that site-check.html reads is current. Run: npm run test:static
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest, precacheBlock, currentPrecacheBlock } from "../scripts/build-manifest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = buildManifest();
const read = path => readFileSync(join(root, path), "utf8");

// Photo slots on the public pages fall back to a styled placeholder
// until the real photos are uploaded (see images/README.md).
const OPTIONAL_PREFIXES = ["images/"];

function isLocal(ref) {
    return ref && ref !== "..." && !/^(https?:|\/\/|#|mailto:|tel:|data:|javascript:|blob:)/i.test(ref)
        && !ref.includes("${") && !ref.includes("{{");
}

function resolveRef(fromFile, ref, baseIsRoot = false) {
    const clean = ref.split(/[?#]/)[0];
    if (!clean) return null;
    const base = baseIsRoot ? "" : dirname(fromFile);
    return normalize(join(base, clean)).replace(/\\/g, "/");
}

test("site-manifest.json is up to date (run `npm run manifest` if this fails)", () => {
    assert.deepEqual(JSON.parse(read("site-manifest.json")), manifest);
});

// The service worker serves these files from the phone and only fetches
// new copies when their fingerprint in sw.js changes: a file changed
// without re-running the manifest would stay old on installed phones.
test("sw.js precache list matches the files (run `npm run manifest` if this fails)", () => {
    assert.equal(currentPrecacheBlock(read("sw.js")), precacheBlock());
});

test("every script parses", () => {
    for (const file of manifest.scripts) {
        try {
            execFileSync(process.execPath, ["--check", join(root, file)], { stdio: "pipe" });
        } catch (error) {
            assert.fail(`${file} has a syntax error:\n${error.stderr}`);
        }
    }
});

test("every local link, script, stylesheet and image in the HTML exists", () => {
    const missing = [];
    const htmlFiles = [...manifest.pages, ...manifest.partials];
    for (const file of htmlFiles) {
        const html = read(file);
        // Partials are injected into root-level pages, so their links resolve from the root.
        const fromRoot = file.startsWith("components/");
        for (const [, ref] of html.matchAll(/\s(?:src|href)="([^"]+)"/g)) {
            if (!isLocal(ref)) continue;
            const target = resolveRef(file, ref, fromRoot);
            if (!target || OPTIONAL_PREFIXES.some(p => target.startsWith(p))) continue;
            if (!existsSync(join(root, target))) missing.push(`${file} -> ${ref}`);
        }
    }
    assert.deepEqual(missing, [], `Broken local references:\n${missing.join("\n")}`);
});

test("every relative JS import points at a real module", () => {
    const missing = [];
    for (const file of manifest.scripts) {
        const src = read(file);
        const refs = [
            ...src.matchAll(/\bfrom\s+["'](\.{1,2}\/[^"']+)["']/g),
            ...src.matchAll(/\bimport\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g)
        ];
        for (const [, ref] of refs) {
            const target = resolveRef(file, ref);
            if (!existsSync(join(root, target))) missing.push(`${file} -> ${ref}`);
        }
    }
    assert.deepEqual(missing, [], `Broken imports:\n${missing.join("\n")}`);
});

test("logout clears known account-sensitive browser storage", () => {
    const auth = read("js/auth.js");
    const requiredLocal = [
        "__cloudSyncMeta",
        "__cloudSyncSnapshot",
        "__cloudSyncKeyTimes",
        "__eddieos_strava_oauth_v1",
        "__eddieos_strava_data_snapshot_v1",
        "strava-history",
        "plan-coach-notes",
        "sb-email-outbox",
        "sb-plan-release-day"
    ];
    const requiredSession = [
        "__eddieos_strava_oauth_pending_v1",
        "sb-apply-draft",
        "sb-profile-updated"
    ];
    for (const key of requiredLocal) {
        assert.match(auth, new RegExp(`["']${key.replace(/[.*+?^\${}()|[\]\\]/g, "\\\\$&")}["']`), `logout cleanup is missing ${key}`);
    }
    for (const key of requiredSession) {
        assert.match(auth, new RegExp(`["']${key.replace(/[.*+?^\${}()|[\]\\]/g, "\\\\$&")}["']`), `logout cleanup is missing session key ${key}`);
    }
});

test("auth consumers wait for account isolation", () => {
    const auth = read("js/auth.js");
    assert.match(auth, /ACCOUNT_STORAGE_OWNER_KEY = ["']sb-account-storage-owner["']/);
    assert.match(auth, /function hasLegacyAccountState\(\)/);
    assert.match(auth, /legacyAccountState = nextUid && !owner && hasLegacyAccountState\(\)/);
    assert.match(auth, /onAuthStateChanged\(auth, \(user\) => \{\s*queueAccountPreparation\(user\)\.then\(async result => \{[\s\S]*?const \{ ensureProfile \} = await import\("\.\/userProfile\.js"\)[\s\S]*?await ensureProfile\(\)[\s\S]*?reloadAfterAccountTransition\(result\.changed\)/);
    assert.match(auth, /await waitForAccountIsolation\(\)/);
    assert.match(auth, /accountReloadRequested = false/);
    assert.match(auth, /reloadAfterAccountTransition\(result\.changed\)/);
    assert.match(auth, /queueAccountPreparation\(user\)\.then\(result => \{[\s\S]*resolve\(user\)/);
    assert.match(auth, /setStorageOwner\(null\);\s*await clearOfflineCopy\(\);\s*preparedAccountUid = null/);
    assert.match(auth, /const \{ ensureProfile \} = await import\("\.\/userProfile\.js"\)/);
    assert.match(auth, /await ensureProfile\(\)/);
});

test("client profiles repair their directory projection when loaded", () => {
    const profile = read("js/userProfile.js");
    assert.match(
        profile,
        /const profile = \{ uid: user\.uid, \.\.\.snap\.data\(\) \};\s*syncDirectoryQuietly\(profile\);\s*return profile;/
    );
    assert.match(profile, /async function syncClientDirectory\(profile\)/);
    // ...without waiting on it: a refused save must never fail the profile
    // read (Phase 11 step 6).
    assert.match(profile, /function syncDirectoryQuietly\(profile\) \{\s*syncClientDirectory\(profile\)\.catch\(/);
});

test("client assignment search refreshes the directory per search", () => {
    const clients = read("js/clients.js");
    const start = clients.indexOf("async function getAssignableClients()");
    const end = clients.indexOf("function renderAssignmentResults", start);
    assert.ok(start >= 0 && end > start, "assignment search loader must exist");
    const block = clients.slice(start, end);
    assert.doesNotMatch(block, /if\s*\(assignableClients\)\s*return\s+assignableClients/);
    assert.match(block, /assignableClientsPromise\s*=\s*\(async \(\) => \{/);
    assert.match(block, /if \(!\(await isApprovedCoach\(\)\)\) throw new Error\("not-approved-coach"\)/);
    assert.match(block, /const rows = await listAssignableClients\(\)/);
});

test("Firestore uses single-tab persistent caching", () => {
    const firebase = read("js/firebase.js");
    assert.match(firebase, /persistentLocalCache\(\{\s*tabManager:\s*persistentSingleTabManager\(\)\s*\}\)/);
    assert.doesNotMatch(firebase, /persistentMultipleTabManager/);
});

test("a device that saw the Firestore hang keeps its data in memory instead of the saved copy", () => {
    const firebase = read("js/firebase.js");
    assert.match(firebase, /memoryOnly \? memoryLocalCache\(\)/);
    assert.match(firebase, /__cloudSyncSdkHungAt/);
    assert.match(firebase, /__fsMemoryCacheAt/);
});

test("auth-dependent modules use the centralized isolation guard", () => {
    const firestore = read("js/firestore.js");
    const settings = read("js/settings.js");
    assert.match(firestore, /import \{ waitForUser \} from ["']\.\/auth\.js["']/);
    assert.doesNotMatch(firestore, /onAuthStateChanged/);
    assert.match(settings, /import \{ logout, listenForAuth \} from ["']\.\/auth\.js["']/);
    assert.doesNotMatch(settings, /onAuthStateChanged/);
});

test("Firebase auth-state listeners are centralized", () => {
    for (const file of manifest.scripts.filter(file => file !== "js/auth.js")) {
        assert.doesNotMatch(read(file), /\bonAuthStateChanged\s*\(/, file + " must use js/auth.js auth listeners");
    }
});

test("every cloud-synced local key is included in account cleanup", () => {
    const auth = read("js/auth.js");
    const sync = read("js/cloudSync.js");
    const exact = sync.match(/EXACT_KEYS\s*=\s*\[([\s\S]*?)\]/);
    const prefixes = sync.match(/KEY_PREFIXES\s*=\s*\[([\s\S]*?)\]/);
    const accountKeys = auth.match(/ACCOUNT_LOCAL_STORAGE_KEYS\s*=\s*\[([\s\S]*?)\]/);
    const accountPrefixes = auth.match(/ACCOUNT_LOCAL_STORAGE_PREFIXES\s*=\s*\[([\s\S]*?)\]/);
    assert.ok(exact && prefixes && accountKeys && accountPrefixes, "account/sync storage registries must exist");
    const readStrings = block => [...block.matchAll(/["']([^"']+)["']/g)].map(m => m[1]);
    const syncedKeys = readStrings(exact[1]);
    const syncedPrefixes = readStrings(prefixes[1]);
    const cleanupKeys = readStrings(accountKeys[1]);
    const cleanupPrefixes = readStrings(accountPrefixes[1]);
    assert.deepEqual(syncedKeys.filter(key => !cleanupKeys.includes(key)), [], "a cloud-synced key is missing from account cleanup");
    assert.deepEqual(syncedPrefixes.filter(prefix => !cleanupPrefixes.includes(prefix)), [], "a cloud-synced prefix is missing from account cleanup");
});
test("cloud sync cannot reuse account A state for account B", () => {
    const sync = read("js/cloudSync.js");
    assert.match(sync, /let syncUserUid = null/);
    assert.match(sync, /if\(syncUserUid!==user\.uid\)\{\s*syncUserUid=user\.uid;\s*syncedCache=undefined;/);
    assert.match(sync, /function currentAccountIs\(uid\)/);
    assert.match(sync, /if\(!currentAccountIs\(uid\)\) return \{ok:false,applied:0,stale:true\}/);
    assert.match(sync, /mirrorPlansToShared\(localData,finalTimes,uid\)/);
    assert.match(sync, /pullSharedPlanUpdates\(localTimes, uid\)/);
});

test("a pull never marks an unpushed change as synced", () => {
    // Pushes only send keys that differ from the last-synced snapshot, so a
    // pull may only mark what the cloud also holds (markPulled). A plain
    // markSynced() there kept offline changes on the phone (2026-10-03).
    const sync = read("js/cloudSync.js");
    const pull = sync.slice(sync.indexOf("export async function pullFromCloud"), sync.indexOf("export async function pushToCloud"));
    assert.ok(pull.length > 100, "pullFromCloud and pushToCloud must both exist");
    assert.doesNotMatch(pull, /markSynced\(/);
    assert.equal((pull.match(/markPulled\(/g) || []).length, 2, "both the empty-cloud and the full pull use markPulled");
});

test("shared plan sync verifies the source account before applying data", () => {
    const coachAccess = read("js/coachAccess.js");
    assert.match(coachAccess, /mirrorPlansToShared\(localData, localTimes, expectedUid = null\)/);
    assert.match(coachAccess, /user\.uid !== expectedUid/);
    assert.match(coachAccess, /getCurrentUser\(\)\?\.uid !== user\.uid/);
    assert.match(coachAccess, /pullSharedPlanUpdates\(localTimes, expectedUid = null\)/);
});

test("firestore.rules has no leftover wide-open rules", () => {
    // One collection is public on purpose: posted group sessions, which hold no
    // names (tests/rules.test.mjs covers what may be written there).
    const PUBLIC = /match \/publicSessions\/\{eventId\} \{\n\s+allow read: if true;/;
    const all = read("firestore.rules");
    assert.match(all, PUBLIC);
    const rules = all.replace(PUBLIC, "");
    assert.ok(!/allow\s+(read|write|read,\s*write)\s*:\s*if\s+true/.test(rules), "a rule allows everyone");
    assert.ok(!/allow read:\s*if request\.auth != null;/.test(rules), "a rule lets any signed-in user read everything in a collection");
});

const PUBLIC_PAGES = ["home.html", "about.html", "packages.html", "coaching.html", "soccer.html", "contact.html", "install.html", "privacy.html", "terms.html", "pace.html", "tools.html", "75.html", "routes.html", "fuel.html", "fueling.html", "playbook.html", "playbook-board.html", "playbook-drills.html", "playbook-practice.html", "playbook-run.html", "playbook-fitness.html", "playbook-results.html", "playbook-conditioning.html", "playbook-season.html", "playbook-roster.html", "playbook-players.html", "playbook-player.html", "playbook-skills.html", "playbook-team.html", "playbook-game.html", "playbook-live.html", "playbook-view.html"];

test("public pages have a search description and share preview", () => {
    for (const page of PUBLIC_PAGES) {
        const html = read(page);
        assert.match(html, /<meta name="description" content="[^"]{50,160}">/, `${page} needs a 50-160 character meta description`);
        assert.match(html, /<meta property="og:title"/, `${page} needs og:title`);
        assert.match(html, /<meta property="og:image"/, `${page} needs og:image`);
    }
});

test("public pages name their one address, and search engines get a sitemap", () => {
    const SITE = "https://southboundcoaching.com/";
    for (const page of PUBLIC_PAGES) {
        const html = read(page);
        const canonical = html.match(/<link rel="canonical" href="([^"]+)">/);
        assert.ok(canonical, `${page} needs a canonical link`);
        assert.ok(canonical[1].startsWith(SITE), `${page}'s canonical link uses the domain`);
        const og = html.match(/<meta property="og:url" content="([^"]+)">/);
        assert.equal(canonical[1], og && og[1], `${page}: canonical link and og:url agree`);
    }
    const robots = read("robots.txt");
    assert.match(robots, /^Sitemap: https:\/\/southboundcoaching\.com\/sitemap\.xml$/m);
    assert.ok(!/^Disallow: \/\s*$/m.test(robots), "robots.txt must not block the whole site");
    const urls = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    assert.ok(urls.length >= 8, "sitemap lists the public pages");
    for (const url of urls) {
        assert.ok(url.startsWith(SITE), `${url} uses the domain`);
        const page = url.slice(SITE.length);
        assert.ok(PUBLIC_PAGES.includes(page), `${page} in the sitemap is a public page`);
        assert.match(read(page), new RegExp(`<link rel="canonical" href="${url.replace(/\./g, "\\.")}">`), `${page} is its own canonical page`);
    }
    for (const left of ["privacy.html", "fuel.html", "site-check.html"]) {
        assert.ok(!urls.includes(SITE + left), `${left} stays out of the sitemap`);
    }
});

test("structured data on Home and Packages parses and claims no price, street address or rating", () => {
    for (const page of ["home.html", "packages.html"]) {
        const blocks = [...read(page).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
        assert.ok(blocks.length === 1, `${page} has one structured data block`);
        const data = JSON.parse(blocks[0][1]);
        assert.equal(data["@context"], "https://schema.org");
        const text = JSON.stringify(data);
        assert.ok(!/"(price|priceRange|address|aggregateRating|review)"/.test(text), `${page}: only facts already on the site`);
        // Phone and email are already public on the Contact page; Home may carry them, never a postal code.
        assert.ok(!/postalCode|streetAddress/.test(text), `${page}: no street address or postal code`);
        assert.match(text, /"Service"/, `${page} lists the services`);
    }
});

test("every Pace calculator field has a name a screen reader can read", () => {
    for (const page of ["pace.html", "pace-calculator.html"]) {
        const html = read(page);
        const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
        const labelled = new Set([...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map(m => m[1]));
        const controls = [...html.matchAll(/<(input|select|textarea)\b[^>]*>/g)].map(m => m[0]);
        assert.ok(controls.length >= 15, `${page} has its calculator fields`);
        for (const tag of controls) {
            if (/type="hidden"/.test(tag)) continue;
            const id = (tag.match(/\sid="([^"]+)"/) || [])[1];
            const named = /aria-label="[^"]+"/.test(tag) || (id && labelled.has(id)) ||
                ((tag.match(/aria-labelledby="([^"]+)"/) || [])[1] || "").split(" ").some(x => ids.has(x));
            assert.ok(named, `${page}: ${tag.slice(0, 80)} has no label`);
        }
        for (const [, ref] of html.matchAll(/aria-labelledby="([^"]+)"/g)) {
            assert.ok(ids.has(ref), `${page}: aria-labelledby points at #${ref}`);
        }
    }
});

test("public pages show no leftover placeholder text", () => {
    for (const page of PUBLIC_PAGES) {
        // Visible text only: drop comments, scripts and tags first.
        const text = read(page)
            .replace(/<!--[\s\S]*?-->/g, "")
            .replace(/<script[\s\S]*?<\/script>/g, "")
            .replace(/<[^>]+>/g, " ");
        for (const marker of ["$—", "[Replace", "[Add ", "lorem ipsum", "[YOUR"]) {
            assert.ok(!text.includes(marker), `${page} still shows placeholder text "${marker}"`);
        }
    }
});

// The app talks through js/ui.js (Southbound dialogs and toasts), never
// the browser's grey alert()/confirm()/prompt() boxes. A plain call is
// only allowed as the fallback side of a ternary (`window.SB ? ... : confirm(...)`)
// in inline scripts that run before js/ui.js may have loaded.
test("no browser alert/confirm/prompt dialogs", () => {
    const offenders = [];
    const sources = [
        ...manifest.scripts.filter(f => f !== "js/ui.js").map(f => [f, read(f)]),
        ...manifest.pages.map(f => [f, (read(f).match(/<script[\s\S]*?<\/script>/g) || []).join("\n")])
    ];
    for (const [file, src] of sources) {
        const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
        for (const m of code.matchAll(/(^|[^.\w])((?:window\.)?(alert|confirm|prompt))\s*\(/g)) {
            const before = code.slice(Math.max(0, m.index - 2), m.index + m[1].length);
            if (/:\s*$/.test(before)) continue;
            const line = code.slice(0, m.index).split("\n").length;
            offenders.push(`${file}:${line} ${m[2]}()`);
        }
    }
    assert.deepEqual(offenders, [], `Use toast/sbAlert/sbConfirm/sbPrompt from js/ui.js instead:\n${offenders.join("\n")}`);
});

// Visible copy reads like a finished product: a real dash (—), never a
// typed "--", and never the old "EddieOS" name. EddieOS survives only in
// data identifiers (eddieos-* keys, the backup file's app field, the COROS
// client name), which live in code, not copy.
const stringLiterals = code => [...code
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .matchAll(/\/\/[^\n]*|`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g)]
    .map(m => m[0]).filter(t => !t.startsWith("//"));

test("visible copy uses real dashes and the Southbound name", () => {
    const offenders = [];
    const IDENTIFIERS = { "js/cloudSync.js": 1, "js/corosData.js": 1 };
    for (const page of [...manifest.pages, ...manifest.partials]) {
        const text = read(page)
            .replace(/<!--[\s\S]*?-->/g, "")
            .replace(/<script[\s\S]*?<\/script>/g, "")
            .replace(/<style[\s\S]*?<\/style>/g, "")
            .replace(/<[^>]+>/g, " ");
        // A lone "--" on its own line is a value placeholder ("-- mi"), not a dash.
        if (/\S -- \S/.test(text)) offenders.push(`${page}: "--" in the page text`);
        if (/eddie\s*os/i.test(text)) offenders.push(`${page}: says EddieOS`);
        if (/operating system/i.test(read(page).replace(/<!--[\s\S]*?-->/g, ""))) offenders.push(`${page}: says "operating system" (the old EddieOS tagline)`);
    }
    for (const file of manifest.scripts) {
        const src = read(file);
        const strings = stringLiterals(src);
        // Whole code minus comments too, so a "--" inside a template nested
        // in another template (which the string scan can't see) is caught.
        const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
        for (const line of code.split("\n").filter(l => /[^\s-] -- [^\s-]/.test(l))) offenders.push(`${file}: ${line.trim().slice(0, 70)}`);
        const names = strings.filter(t => /eddie\s*os/i.test(t.replace(/eddieos[-_:]\w*/gi, "")));
        if (names.length > (IDENTIFIERS[file] || 0)) offenders.push(`${file}: says EddieOS`);
    }
    assert.deepEqual(offenders, [], `Use " — " for a dash and "Southbound" for the name:\n${offenders.join("\n")}`);
});

test("fonts are self-hosted (no Google Fonts) and every font file exists", () => {
    const css = manifest.styles.map(f => [f, read(f)]);
    for (const [file, src] of css) {
        assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(src), `${file} still loads Google Fonts`);
        for (const [, ref] of src.matchAll(/url\(['"]?([^'")]+\.woff2)['"]?\)/g)) {
            const target = resolveRef(file, ref);
            assert.ok(existsSync(join(root, target)), `${file} -> ${ref} is missing`);
        }
    }
    for (const page of [...manifest.pages, ...manifest.partials]) {
        assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(read(page)), `${page} still loads Google Fonts`);
    }
});

// Public photos load phone-sized WebP copies (scripts/build-images.py).
// Replacing a photo without rebuilding them would keep the old picture.
test("photo size copies match their photos (run `python3 scripts/build-images.py` if this fails)", async () => {
    const { createHash } = await import("node:crypto");
    const sizes = JSON.parse(read("images/sizes.json"));
    for (const [name, { sha256, widths, crops = [] }] of Object.entries(sizes)) {
        const hash = createHash("sha256").update(readFileSync(join(root, "images", name))).digest("hex").slice(0, 16);
        assert.equal(hash, sha256, `images/${name} changed: rebuild its sizes`);
        for (const w of widths) assert.ok(existsSync(join(root, "images", name.replace(/\.jpe?g$/i, `-${w}.webp`))), `missing ${name} ${w}w`);
        for (const c of crops) assert.ok(existsSync(join(root, "images", name.replace(/\.jpe?g$/i, `-${c}.webp`))), `missing ${name} crop ${c}`);
    }
});

// The neon palette from before the Southbound rebrand (Tailwind greens,
// reds, purples...) clashed with forest + gold. Every color now comes
// from the earthy tokens in css/style.css ("--green" is a sage, "--red" a
// brick...), so a typed-in neon color is a regression.
test("no neon colors from before the rebrand (use the tokens in css/style.css)", () => {
    const NEON = ["22C55E", "16A34A", "4ADE80", "10B981", "34D399", "FACC15", "EAB308", "FB923C", "F97316", "EF4444", "DC2626", "F87171",
        "A78BFA", "7C3AED", "8B5CF6", "A855F7", "EC4899", "DB2777", "F472B6", "06B6D4", "0EA5E9", "3B82F6", "2563EB", "60A5FA", "2D7FFF",
        "22D3EE", "14B8A6", "2FB6B0", "FFB020", "F59E0B", "FBBF24", "6366F1", "818CF8",
        "FCA5A5", "FECACA", "86EFAC", "DCFCE7", "C4B5FD", "7DD3FC", "FB7185", "64C7FF", "38BDF8", "2FD4C0", "6C8CFF", "F0A742"];
    const rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(",\\s*");
    const hexRe = new RegExp(`#(${NEON.join("|")})\\b`, "i");
    const rgbRe = new RegExp(`rgba?\\(\\s*(${NEON.map(rgb).join("|")})\\s*[,)]`);
    const offenders = [];
    for (const file of [...manifest.styles, ...manifest.scripts, ...manifest.pages, ...manifest.partials]) {
        read(file).split("\n").forEach((line, i) => {
            if (hexRe.test(line) || rgbRe.test(line)) offenders.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    assert.deepEqual(offenders, [], `Use a color token (var(--green) etc.) instead:\n${offenders.join("\n")}`);
});


test("shared dialogs expose accessible names and restore focus to their opener", () => {
    const ui = readFileSync(join(root, "js", "ui.js"), "utf8");
    assert.match(ui, /dialogId/);
    assert.match(ui, /setAttribute\("aria-labelledby", titleId\)/);
    assert.match(ui, /setAttribute\("aria-describedby", messageId\)/);
    assert.match(ui, /opener\?\.focus\(\)/);
    assert.match(ui, /if \(!onOpen\) dialog\.querySelector\("\.sb-dialog-actions button"\)\?\.focus\(\)/);
});


test("dashboard This Week decision has an accessible compact disclosure", () => {
    const source = read("js/thisWeekCard.js");
    assert.match(source, /data-tw="toggle"/);
    assert.match(source, /aria-expanded=/);
    assert.match(source, /aria-controls="twDetails"/);
    assert.match(source, /if \(act === "toggle"\)/);
    assert.match(source, /detailsExpanded/);
});

test("desktop and mobile app navigation use floating capsule surfaces", () => {
    const css = read("css/style.css");
    assert.match(css, /SOUTHBOUND PERFORMANCE SHELL/);
    assert.match(css, /\.eos-nav-links\s*\{[\s\S]*?border-radius:\s*999px/);
    assert.match(css, /\.eos-bottomnav\s*\{[\s\S]*?border-radius:\s*999px/);
});
