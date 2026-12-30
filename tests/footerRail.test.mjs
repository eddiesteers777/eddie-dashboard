import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { RAIL_CARDS, railHtml } from "../js/footerRail.js";

test("every rail card has its photo sizes and a real page to open", () => {
    for (const c of RAIL_CARDS) {
        for (const w of c.widths) assert.ok(fs.existsSync(`images/${c.photo}-${w}.webp`), `${c.photo}-${w}.webp is missing`);
        assert.ok(fs.existsSync(c.href.split("?")[0]), `${c.href} is missing`);
        assert.ok(c.alt.length > 10, `${c.photo} needs alt text`);
    }
});

test("the rail leads with soccer, and each card is a link", () => {
    assert.deepEqual(RAIL_CARDS.map(c => c.tag), ["Soccer", "Soccer", "Online"]);
    const html = railHtml();
    assert.equal((html.match(/class="pub-rail-card"/g) || []).length, RAIL_CARDS.length);
    assert.ok(html.includes('aria-label="Scroll photos right"'));
});

test("the rail shows only on the pages about the services", async () => {
    const { mountRail } = await import("../js/footerRail.js");
    const doc = { querySelector: () => { throw new Error("should not look for the footer"); } };
    for (const path of ["/soccer.html", "/contact.html", "/packages.html", "/tools.html", "/install.html", "/privacy.html", "/playbook.html", "/75.html"]) mountRail(doc, path);
});
