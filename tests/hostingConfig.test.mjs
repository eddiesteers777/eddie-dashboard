import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

// What Firebase Hosting would publish, using the deploy tool's own file listing.
const { listFiles } = createRequire(import.meta.url)("firebase-tools/lib/listFiles.js");
const { hosting } = JSON.parse(readFileSync(new URL("../firebase.json", import.meta.url), "utf8"));

test("the deploy never publishes credentials, rules, tests or notes, and does publish the site", () => {
    const dir = mkdtempSync(join(tmpdir(), "hosting-"));
    const keepOut = ["gha-creds-0123abcd.json", "firebase-debug.log", "firestore.rules", "firebase.json", "package.json", "CLAUDE.md", ".github/workflows/x.yml", ".git/config", "node_modules/a/b.js", "docs/a.html", "tests/a.mjs", "functions/index.js", "scripts/a.mjs"];
    const publish = ["index.html", "sw.js", "js/auth.js", "js/playbook/cloud.js", "css/playbook.css", "vendor/sortable/a.js", "brand/sb-mark.svg", "auth-return.html", "oauth/client-metadata.json"];
    for (const f of [...keepOut, ...publish]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), "x"); }
    assert.deepEqual(listFiles(dir, hosting.ignore).sort(), publish.sort());
});
