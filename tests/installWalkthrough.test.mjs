import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WALKS, iphoneWalkFor, sceneAt, stepStart } from "../js/installWalkthrough.js";

const phone = readFileSync(new URL("../js/installPhone.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../install.html", import.meta.url), "utf8");
const UA = (v, extra = "") => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${extra}Version/${v} Mobile/15E148 Safari/604.1`;

test("every tap lands on something the phone draws", () => {
    for (const walk of Object.values(WALKS)) for (const { tap } of walk.scenes) {
        if (tap && tap !== "homeic") assert.ok(phone.includes(`data-t="${tap}"`), tap);
    }
});
test("scenes run forward, end before the video does, and light every step in order", () => {
    for (const { scenes, steps, end } of Object.values(WALKS)) {
        scenes.forEach((s, i) => i && assert.ok(s.t > scenes[i - 1].t + 1 && s.step >= scenes[i - 1].step));
        assert.ok(end > scenes.at(-1).t + 1);
        assert.deepEqual([...new Set(scenes.map(s => s.step))], steps.map((_, i) => i));
    }
});
test("jumping to a step shows that step", () => {
    for (const { scenes, steps } of Object.values(WALKS)) {
        steps.forEach((_, i) => assert.equal(scenes[sceneAt(scenes, stepStart(scenes, i))].step, i));
    }
});
test("opens on the visitor's own Safari, or keeps the written steps", () => {
    assert.equal(iphoneWalkFor(UA("27.1")), "ios27");
    assert.equal(iphoneWalkFor(UA("26.0")), "ios26");
    assert.equal(iphoneWalkFor(UA("18.5")), null);
    assert.equal(iphoneWalkFor(UA("27.0", "CriOS/140.0 ")), null);
    assert.equal(iphoneWalkFor("Mozilla/5.0 (Windows NT 10.0)"), "ios27");
});
test("the written guide, shown without the script, names the same buttons", () => {
    for (const words of ["View More", "Add to Home Screen", "Open as Web App", "Install app"]) assert.ok(page.includes(words), words);
});
