// Unit tests for what each account sees (js/navAccess.js, Phase 11 step 2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { accessFromProfile, fallbackAccess, meets, pageAllowed, PAGE_REQUIRES } from "../js/navAccess.js";
import { CAPABILITIES } from "../js/services.js";

const client = (services, extra = {}) => accessFromProfile({ status: "active", services, isCoachApproved: false, ...extra }, extra);
const people = {
    coach: accessFromProfile({ status: "active", services: [], isCoachApproved: true, role: "coach" }),
    running: client(["running"]),
    strength: client(["strength"]),
    online: client(["online_coaching"]),
    soccer: client(["soccer_1on1"]),
    soccerWithPlan: accessFromProfile({ status: "active", services: ["soccer_group"] }, { hasCoachPlan: true }),
    hybrid: client(["running", "soccer_1on1"]),
    noServices: client([]),
    pending: accessFromProfile({ status: "pending", services: [] }),
    archived: accessFromProfile({ status: "archived", services: ["running"] }),
    signedOut: accessFromProfile(null)
};
const allowed = who => Object.keys(PAGE_REQUIRES).filter(p => pageAllowed(p, people[who])).sort();

test("requirements: any of a,b; all of a+b; client = not the coach", () => {
    const a = { isCoach: false, caps: ["running", "sessions"] };
    assert.equal(meets("", a), true);
    assert.equal(meets("strength,running", a), true);
    assert.equal(meets("strength", a), false);
    assert.equal(meets("client+sessions", a), true);
    assert.equal(meets("client+sessions", { isCoach: true, caps: [...CAPABILITIES] }), false, "the coach reaches Schedule through the Coach section");
    assert.equal(meets("running+sessions,coach", a), true);
    assert.equal(meets("coach", a), false);
    // "!" = not (Phase 8: the Sessions tab is for clients who book and have no plan).
    assert.equal(meets("client+sessions+!plan", a), true);
    assert.equal(meets("client+sessions+!plan", { isCoach: false, caps: ["sessions", "plan"] }), false);
    assert.equal(meets("!client", a), false);
});

test("the Sessions tab: soccer clients without a plan, nobody else", () => {
    const sessionsTab = "client+sessions+!plan";
    const gets = Object.keys(people).filter(who => meets(sessionsTab, people[who])).sort();
    assert.deepEqual(gets, ["soccer"], "with a coach plan, sessions live in the Plan tab's week; the coach has the Coach tab");
});

test("training clients: the training pages, no Schedule, no coach pages", () => {
    for (const who of ["running", "strength", "online"]) {
        assert.deepEqual(allowed(who), ["bible.html", "checkin.html", "clients.html", "cross-training.html", "habits.html",
            "messages.html", "nutrition.html", "pace-calculator.html", "plan.html", "prayer.html", "profile.html", "programs.html", "progress.html", "running.html",
            "strength.html", "train.html", "updates.html", "workout.html", "year-sports.html"], who);
    }
});

test("Year in sports needs the Running capability: running clients and every coach who has it, nobody else", () => {
    assert.equal(PAGE_REQUIRES["year-sports.html"], "running");
    for (const who of ["running", "online", "hybrid"]) assert.ok(pageAllowed("year-sports.html", people[who]), who);
    assert.ok(!pageAllowed("year-sports.html", people.soccer));
    assert.ok(pageAllowed("year-sports.html", accessFromProfile({ status: "active", isCoachApproved: true, role: "coach" })), "Eddie (admin coach, no client side)");
});

test("Build a Route is a free tool: any signed-in account can open it", () => {
    for (const who of Object.keys(people)) assert.ok(pageAllowed("routes.html", people[who]), who);
});

test("soccer clients: Schedule and Habits; Plan + check-in only with a coach plan; no nutrition (the fueling calculator is for everyone)", () => {
    assert.deepEqual(allowed("soccer"), ["bible.html", "camp.html", "clients.html", "habits.html", "homework.html", "messages.html", "prayer.html", "profile.html", "progress.html", "schedule.html", "session-summaries.html", "updates.html"]);
    assert.deepEqual(allowed("soccerWithPlan"), ["bible.html", "camp.html", "checkin.html", "clients.html", "habits.html", "homework.html", "messages.html", "plan.html", "prayer.html", "profile.html", "progress.html", "schedule.html", "session-summaries.html", "updates.html", "workout.html"]);
    assert.ok(pageAllowed("fueling.html", people.soccerWithPlan) && !pageAllowed("nutrition.html", people.soccerWithPlan));
    assert.ok(pageAllowed("schedule.html", people.hybrid) && pageAllowed("running.html", people.hybrid));
});

test("pending, archived, no services, signed out", () => {
    assert.deepEqual(allowed("pending"), ["profile.html"]);
    assert.deepEqual(allowed("archived"), []);
    assert.deepEqual(allowed("noServices"), ["clients.html", "messages.html", "profile.html", "updates.html"]);
    assert.deepEqual(allowed("signedOut"), []);
    for (const who of Object.keys(people)) assert.ok(pageAllowed("index.html", people[who]) && pageAllowed("settings.html", people[who]) && pageAllowed("more.html", people[who]), who);
});

test("the coach opens everything; clients never open the coach's pages", () => {
    assert.deepEqual(allowed("coach"), Object.keys(PAGE_REQUIRES).sort());
    for (const page of ["coach.html", "client.html", "marathon.html", "75day.html", "analytics.html", "weekly-review.html", "planning.html"]) {
        for (const who of Object.keys(people).filter(w => w !== "coach")) assert.ok(!pageAllowed(page, people[who]), `${who} ${page}`);
    }
    // A role on the profile grants nothing; only isCoachApproved === true.
    assert.equal(accessFromProfile({ status: "active", role: "coach", isCoachApproved: "yes", services: [] }).isCoach, false);
});

test("failing open shows the client app, never the coach's, and sends no one away", () => {
    const open = fallbackAccess();
    assert.equal(open.isCoach, false);
    assert.ok(!open.caps.includes("coach") && open.caps.includes("running") && open.caps.includes("sessions"));
    assert.ok(pageAllowed("marathon.html", open), "a fallback never redirects");
    assert.equal(meets("coach", open), false);
});

test("every data-requires and tab/search requirement names a real capability", () => {
    const known = new Set([...CAPABILITIES, "client", "both", "soccerCoach"]);
    const root = new URL("../", import.meta.url);
    const files = [
        ...readdirSync(root).filter(f => f.endsWith(".html")),
        "components/header.html",
        ...readdirSync(new URL("js/", root)).filter(f => f.endsWith(".js")).map(f => "js/" + f)
    ];
    const bad = [];
    for (const f of files) {
        const src = readFileSync(new URL(f, root), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
        for (const m of src.matchAll(/data-requires="([^"]*)"|requires: "([^"]*)"/g)) {
            for (const part of (m[1] ?? m[2]).split(/[,+]/).map(s => s.trim().replace(/^!/, "")).filter(Boolean)) if (!known.has(part)) bad.push(`${f}: ${part}`);
        }
    }
    assert.deepEqual(bad, []);
    for (const page of Object.keys(PAGE_REQUIRES)) assert.ok(existsSync(new URL(page, root)), page);
});

test("coach roles: admin keeps everything, soccer and online coaches get their own side", async () => {
    const { capabilitiesFor, CAPABILITIES } = await import("../js/services.js");
    const admin = capabilitiesFor({ isCoachApproved: true });
    assert.deepEqual([...admin].sort(), [...CAPABILITIES].sort());
    assert.ok(capabilitiesFor({ isCoachApproved: true, coachScope: "admin" }).has("admin"));
    const soccer = capabilitiesFor({ isCoachApproved: true, coachScope: "soccer" });
    assert.ok(soccer.has("coach") && soccer.has("sessions") && soccer.has("homework"));
    assert.ok(!soccer.has("admin") && !soccer.has("running") && !soccer.has("plan"));
    const online = capabilitiesFor({ isCoachApproved: true, coachScope: "online" });
    assert.ok(online.has("coach") && online.has("running") && online.has("plan"));
    assert.ok(!online.has("admin") && !online.has("sessions") && !online.has("homework"));
    const odd = capabilitiesFor({ isCoachApproved: true, coachScope: "wat" });
    assert.ok(odd.has("coach") && !odd.has("admin") && !odd.has("sessions"));
    const both = capabilitiesFor({ isCoachApproved: true, coachScope: "soccer", services: ["running"], status: "active" });
    assert.ok(both.has("coach") && both.has("homework") && both.has("running") && both.has("plan") && !both.has("admin"));
    assert.equal(accessFromProfile({ status: "active", services: [], isCoachApproved: true, role: "coach", coachScope: "soccer" }).coachScope, "soccer");
    const emma = accessFromProfile({ status: "active", services: ["running"], isCoachApproved: true, role: "coach", coachScope: "soccer" });
    assert.equal(pageAllowed("running.html", emma), true);
    assert.equal(accessFromProfile({ status: "active", services: [], isCoachApproved: true, role: "coach" }).coachScope, "admin");
    assert.equal(accessFromProfile({ status: "active", services: ["running"], isCoachApproved: false }).coachScope, null);
    assert.equal(pageAllowed("analytics.html", accessFromProfile({ status: "active", services: [], isCoachApproved: true, role: "coach", coachScope: "soccer" })), false);
    assert.equal(pageAllowed("schedule.html", accessFromProfile({ status: "active", services: [], isCoachApproved: true, role: "coach", coachScope: "soccer" })), true);
    assert.equal(pageAllowed("admin-coaches.html", accessFromProfile({ status: "active", services: [], isCoachApproved: true, role: "coach", coachScope: "soccer" })), false);
    assert.equal(pageAllowed("admin-coaches.html", accessFromProfile({ status: "active", services: [], isCoachApproved: true, role: "coach" })), true);
});

test("a coach who is also a client gets both sides; a coach with no services, and the admin, get only the coach's", () => {
    const coach = (coachScope, services, extra = {}) => accessFromProfile({ status: "active", role: "coach", isCoachApproved: true, coachScope, services }, extra);
    const emily = coach("soccer", ["running"]);
    for (const need of ["both", "client", "client+plan", "client+checkins", "client+updates", "client+progress", "coach+sessions", "coach+homework"]) assert.ok(meets(need, emily), need);
    // Their coaching doesn't turn into sessions of their own, nor their training into coaching.
    for (const need of ["client+sessions", "client+homework", "coach+checkins", "client+coach", "admin", "!both+nutrition"]) assert.ok(!meets(need, emily), need);
    for (const page of ["plan.html", "messages.html", "checkin.html", "soccer-coach.html", "schedule.html"]) assert.ok(pageAllowed(page, emily), page);

    for (const only of [coach("soccer", []), coach("online", []), coach("admin", ["running"]), coach(undefined, ["running"])]) {
        assert.deepEqual(only.own, []);
        assert.ok(!meets("client", only) && !meets("both", only) && !meets("client+updates", only));
        assert.ok(meets("coach", only) && meets("!both+homework,!both+fueling", only));
    }
    // An online coach who books soccer sessions, and a soccer coach with a plan and no training service.
    const online = coach("online", ["soccer_1on1"]);
    assert.ok(meets("client+sessions", online) && !meets("coach+sessions", online) && meets("coach+checkins", online) && !meets("client+checkins", online));
    assert.ok(meets("client+plan", coach("soccer", ["soccer_group"], { hasCoachPlan: true })));
    // Access remembered before `own` existed: a plain coach until the profile is read again.
    assert.ok(!meets("client", { isCoach: true, caps: ["coach", "plan"] }));
    assert.ok(!meets("both", people.running) && !meets("both", fallbackAccess()));
});

test("the phone tab bar never has more than five tabs", () => {
    const src = readFileSync(new URL("../js/loadHeader.js", import.meta.url), "utf8");
    const list = src.slice(src.indexOf("const BOTTOM_TABS"), src.indexOf("const PAGE_TAB")).replace(/\/\/.*$/gm, "");
    const tabs = [...list.matchAll(/\{ key: "(\w+)"[^\n]*/g)].map(m => ({ key: m[1], requires: m[0].match(/requires: "([^"]*)"/)?.[1] }));
    const shown = access => tabs.filter(t => meets(t.requires, access)).map(t => t.key);
    const coach = (coachScope, services) => accessFromProfile({ status: "active", isCoachApproved: true, coachScope, services }, {});
    assert.deepEqual(shown(coach("soccer", ["running"])), ["today", "plan", "coach", "train", "more"]);
    assert.deepEqual(shown(coach("soccer", [])), ["coach", "habits", "more"]);
    assert.deepEqual(shown(coach("online", ["running"])), ["today", "plan", "coach", "train", "more"]);
    assert.deepEqual(shown(coach("online", [])), ["today", "coach", "train", "health", "more"]);
    assert.deepEqual(shown(people.coach), ["today", "coach", "train", "health", "more"]);
    assert.deepEqual(shown(people.running), ["today", "plan", "train", "health", "more"]);
    for (const a of [...Object.values(people), coach("soccer", []), coach("soccer", ["soccer_1on1"]), coach("online", ["soccer_1on1"])]) assert.ok(shown(a).length <= 5, shown(a).join());
});

test("a soccer coach has one coach home; the admin and online coaches keep the Dashboard", async () => {
    const { homeInstead } = await import("../js/navAccess.js");
    const coach = (coachScope, services = []) => accessFromProfile({ status: "active", isCoachApproved: true, coachScope, services });
    const alone = coach("soccer"), runner = coach("soccer", ["running"]), online = coach("online"), admin = coach("admin");
    assert.equal(homeInstead("coach.html", alone), "soccer-coach.html");
    assert.equal(homeInstead("coach.html", runner), "soccer-coach.html");
    assert.equal(homeInstead("index.html", alone), "soccer-coach.html");
    // Their own training day stays theirs, and the home page itself never sends anyone on.
    assert.equal(homeInstead("index.html", runner), "");
    for (const a of [alone, runner]) assert.equal(homeInstead("soccer-coach.html", a), "");
    for (const a of [online, admin, people.running, fallbackAccess(), null]) for (const p of ["index.html", "coach.html"]) assert.equal(homeInstead(p, a), "");
    for (const a of [alone, runner, admin]) for (const p of ["soccer-coach.html", "soccer-players.html"]) assert.ok(pageAllowed(p, a), p);
    assert.ok(!pageAllowed("soccer-players.html", online) && !pageAllowed("soccer-players.html", people.running));
    assert.ok(!meets("soccerCoach", admin) && !meets("soccerCoach", people.running) && meets("coach+!soccerCoach", admin) && meets("coach+!soccerCoach", online));
});
