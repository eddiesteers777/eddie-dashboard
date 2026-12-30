import test from "node:test";
import assert from "node:assert/strict";
import {
    STEPS, agesFor, cleanRequest, stepProblem, requestReady, lastOpenStep, toApplication, toStartAnswers,
    requestRows, opensSoccerRequest, kindFromLink, sessionFromLink, NOTE_MAX
} from "../js/soccerRequest.js";
import { applicationLines } from "../js/applicationForm.js";
import { cleanStart } from "../js/startFlow.js";

const full = {
    who: "child", age: "10-13", kind: "one", coached: "never", focus: "tryout", level: "club",
    days: ["sat", "tue"], start: "month", name: "Sam Parent", player: "Riley", phone: "205-555-0100", email: "", heard: "friend", note: "Plays wing."
};

test("a full request becomes an application the rules accept", () => {
    assert.ok(requestReady(full));
    const app = toApplication(full);
    assert.deepEqual(app.services, ["soccer_1on1"]);
    assert.equal(app.who, "child");
    assert.equal(app.athleteName, "Riley");
    assert.equal(app.ageRange, "10-13");
    assert.equal(app.goal, "Get ready for a tryout. Level: Club");
    assert.equal(app.message, "Days that usually work: Tue, Sat.\nPlays wing.");
    // Every field validApplication() requires a value for (firestore.rules).
    for (const key of ["name", "ageRange", "goal", "startWhen", "coachedBefore", "heardFrom"]) assert.ok(app[key], key);
    assert.ok(applicationLines(app).some(l => l.includes("1-on-1 Soccer")));
});

test("the longest note still fits the rules", () => {
    const app = toApplication({ ...full, kind: "unsure", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], note: "x".repeat(5000) });
    assert.ok(app.message.length <= 1000);
    assert.equal(app.message.split("\n").at(-1).length, NOTE_MAX);
    assert.deepEqual(app.services, ["soccer_1on1", "soccer_group"]);
});

test("each screen says what's missing", () => {
    for (const step of STEPS) assert.ok(stepProblem(step, {}), step);
    for (const step of STEPS) assert.equal(stepProblem(step, full), null, step);
    assert.equal(stepProblem("contact", { ...full, phone: "", email: "" }).field, "phone");
    assert.equal(stepProblem("contact", { ...full, phone: "", email: "sam@" }).field, "email");
    assert.equal(stepProblem("contact", { ...full, phone: "12" }).field, "phone");
    assert.equal(stepProblem("contact", { ...full, phone: "", email: "sam@example.com" }), null);
});

test("you can't jump past an unanswered screen", () => {
    assert.equal(lastOpenStep({}), 0);
    assert.equal(lastOpenStep({ who: "child", age: "u10" }), 1);
    assert.equal(lastOpenStep(full), STEPS.length - 1);
});

test("a player under 14 comes through a parent, and changing who clears an age that no longer fits", () => {
    assert.deepEqual(agesFor("child").map(o => o.value), ["u10", "10-13", "14-18"]);
    assert.ok(!agesFor("self").some(o => ["u10", "10-13"].includes(o.value)));
    assert.equal(cleanRequest({ who: "self", age: "u10" }).age, "");
    assert.equal(cleanRequest({ who: "self", player: "Riley" }).player, "");
});

test("the taps carry into an account without the parent's name as the player's", () => {
    assert.equal(toStartAnswers(full).name, "");
    assert.deepEqual(cleanStart(toStartAnswers(full)), { sport: "soccer", goal: "tryout", now: "club", days: ["tue", "sat"], name: "", mark: "" });
    assert.equal(cleanStart(toStartAnswers({ ...full, level: "new" })).now, "");
});

test("which Get started opens", () => {
    for (const s of ["", "?sport=soccer", "?service=soccer_group", "?sport=Soccer&service=soccer_1on1"]) assert.ok(opensSoccerRequest(s), s);
    for (const s of ["?for=Jake&sport=soccer", "?sport=running", "?sport=strength", "?other=1"]) assert.ok(!opensSoccerRequest(s), s);
    assert.equal(kindFromLink("?service=soccer_group"), "group");
    assert.equal(kindFromLink("?service=online_coaching"), "");
});

test("rows show what's picked", () => {
    assert.deepEqual(requestRows(full).map(r => r.value), ["Riley, age 10–13", "One-on-one", "A tryout, club", "Tue, Sat", "Within a month"]);
    assert.ok(requestRows({}).every(r => r.value === ""));
});

test("a spot in a dated group session travels with the request", () => {
    assert.equal(sessionFromLink("?service=soccer_group&session=2027-06-05"), "2027-06-05");
    for (const bad of ["", "?session=soon", "?session=2027-13-45", "?session=<b>"]) assert.equal(sessionFromLink(bad), "", bad);
    const app = toApplication({ ...full, kind: "group", session: "2027-06-05" });
    assert.ok(app.message.startsWith("Asking for a spot in the group session on Sat, Jun 5."));
    assert.equal(requestRows({ ...full, kind: "group", session: "2027-06-05" })[1].value, "Small group, Sat, Jun 5");
    assert.ok(!toApplication({ ...full, kind: "one", session: "2027-06-05" }).message.includes("group session on"));
});
