// Guests get the public site (home.html and friends), not a
// half-empty version of the app. Only redirects once Firebase has
// actually resolved to "signed out" -- if auth itself can't load
// (offline, SDK blocked) this does nothing, so a signed-in user is
// never bounced out of their own app by a network hiccup.
// site-check.html is a diagnostics page that must work signed out.
// GUEST_PAGES are app pages open to everyone: the Fueling calculator
// (js/guestFuel.js). A guest stays, sees the page without the app's
// tabs (html.sb-guest, css/style.css), and their work stays on the device.
// Southbound dialogs/toasts (js/ui.js) for every app page, including
// inline page scripts, which reach them as window.SB.
import("./ui.js").catch(error => console.warn("Southbound: UI helpers unavailable.", error));
// ?loadcheck shows how this page's load went on this device (js/loadCheck.js). Opt-in, never on its own.
try {
    const ask = new URLSearchParams(location.search).get("loadcheck");
    if (ask === "off") sessionStorage.removeItem("sb-loadcheck");
    else if (ask !== null) sessionStorage.setItem("sb-loadcheck", "1");
    if (sessionStorage.getItem("sb-loadcheck") === "1") import("./loadCheck.js").catch(() => {});
} catch { /* storage unavailable */ }
// The tab dock and other bottom bars stay off the form on a phone (js/viewportFix.js).
import("./viewportFix.js").catch(() => {});
// The old-print night with forest glass (js/appLook.js); the Playbook keeps its own look.
if (!document.documentElement.classList.contains("pb-app")) import("./appLook.js").then(m => m.applyAppLook()).catch(() => {});

const GUEST_PAGES = ["fueling.html"];

(async () => {
    const page = window.location.pathname.split("/").pop() || "index.html";
    if (page === "site-check.html") return;
    try {
        const { waitForUser } = await import("./auth.js");
        if (await waitForUser()) return;
        if (GUEST_PAGES.includes(page)) {
            // A visitor with no plan link lands on the Free tools page, where the calculator now lives beside the others.
            if (page === "fueling.html" && !window.location.search) { window.location.replace("tools.html#fueling"); return; }
            document.documentElement.classList.add("sb-guest");
            // So a guest's fueling work is set aside, not wiped, when they sign in (js/auth.js).
            try { localStorage.setItem("sb-guest-fueling", "1"); } catch { /* storage unavailable */ }
            return;
        }
        // Signed out. If a sign-in just "worked" and we are back here again, say so instead of looping.
        const { trail, readTrail, recentBounces } = await import("./signInTrail.js");
        trail("bounce", page);
        if (recentBounces(readTrail(), Date.now()) >= 3) {
            const { sbAlert } = await import("./ui.js");
            await sbAlert("Sign-in didn't stick on this device. If this is the Home Screen app, open southboundcoaching.com in Safari and sign in there. Your data is safe in your account.", { title: "Still signed out" });
        }
        window.location.replace("home.html");
    } catch {
        // Fail open -- leave the page as-is.
    }
})();

// Pages an account's services don't cover (js/navAccess.js PAGE_REQUIRES:
// Eddie's own tools and the coach's pages, Running for a soccer-only
// client, Schedule for a training-only client...) send a client who
// opens one by link back to Today, with a short note there. Only acts on
// access read from the profile or remembered from it: an account whose
// profile didn't load (fallback) is never sent away, and the coach has
// everything. UX only; Firestore rules are the real boundary.
const LEFT_PAGE_KEY = "sb-left-page";
function leaveIfNotEntitled(access, { pageAllowed, homeInstead }) {
    const page = window.location.pathname.split("/").pop() || "index.html";
    const home = homeInstead(page, access);
    if (home) { window.location.replace(home); return true; }
    if (!access || pageAllowed(page, access)) return false;
    try { sessionStorage.setItem(LEFT_PAGE_KEY, page); } catch {}
    window.location.replace("index.html");
    return true;
}
import("./navAccess.js")
    .then(m => leaveIfNotEntitled(m.cachedNavAccess(), m))
    .catch(() => {});

// The mobile app shell (bottom tab bar + the pill row that lets a
// tab covering several real pages switch between them) is built
// here and injected at runtime rather than duplicated into every
// page's own markup. Desktop keeps the existing dropdown navbar
// untouched; both are simply hidden/shown by a CSS breakpoint.
const BOTTOM_TABS = [
    { key: "today", label: "Today", icon: "home", href: "index.html", color: "var(--primary)", requires: "!soccerCoach,both" },
    // A soccer coach's home is their coaching day; if they don't train with us themselves, it's their Today.
    { key: "coach", label: "Today", icon: "home", href: "soccer-coach.html", color: "var(--primary)", requires: "soccerCoach+!both" },
    // A client's week and plan (js/myPlan.js). The coach's own tools stay as they were.
    { key: "plan", label: "Plan", icon: "calendar", href: "plan.html", color: "var(--primary)", requires: "client+plan" },
    // Someone who only books sessions (soccer, no plan) gets them as a tab
    // of their own; with a plan, they're in the Plan tab's week.
    { key: "sessions", label: "Soccer", icon: "calendar", href: "schedule.html?tab=book", color: "var(--primary)", requires: "client+sessions+!nutrition+!fueling", pages: ["schedule.html", "homework.html", "session-summaries.html"] },
    // Five tabs at most (redesign step 3, Eddie 2026-10-14): training
    // clients get Today · Plan · Train · Fuel · More, the coach Today ·
    // Coach · Train · Fuel · More. Habits stays a tab only for accounts
    // without Fuel (soccer); everyone else checks habits off on Today
    // and finds the page in More. A coach who is also a client gets Today ·
    // Plan · Coach · Train · More, with Fuel and Habits in More.
    { key: "coach", label: "Coach", icon: "users", href: "coach.html", color: "var(--primary)", requires: "coach+!soccerCoach" },
    { key: "coach", label: "Coach", icon: "users", href: "soccer-coach.html", color: "var(--primary)", requires: "soccerCoach+both" },
    { key: "train", label: "Train", icon: "dumbbell", href: "train.html", color: "var(--primary)", requires: "running,strength,crossTraining" },
    { key: "health", label: "Fuel", icon: "fuel", href: "nutrition.html", color: "var(--primary)", requires: "!both+nutrition,!both+fueling" },
    { key: "habits", label: "Habits", icon: "checkCircle", href: "habits.html", color: "var(--primary)", requires: "!both+habits+!nutrition+!fueling" },
    { key: "more", label: "More", icon: "grid", href: "more.html", color: "var(--primary)" }
];

const PAGE_TAB = {
    "index.html": "today",
    "train.html": "train",
    "running.html": "train",
    "strength.html": "train",
    "cross-training.html": "train",
    "habits.html": "habits",
    "prayer.html": "habits",
    "bible.html": "habits",
    "homework.html": "homework",
    "camp.html": "homework",
    "nutrition.html": "health",
    "fueling.html": "health",
    "analytics.html": "more",
    "weekly-review.html": "more",
    "planning.html": "more",
    "marathon.html": "more",
    "75day.html": "more",
    "programs.html": "more",
    "pace-calculator.html": "more",
    "routes.html": "more",
    "tools.html": "more",
    "75.html": "more",
    "settings.html": "more",
    "playbook.html": "more", "playbook-board.html": "more", "playbook-drills.html": "more", "playbook-practice.html": "more", "playbook-run.html": "more", "playbook-fitness.html": "more", "playbook-results.html": "more", "playbook-conditioning.html": "more", "playbook-season.html": "more", "playbook-roster.html": "more", "playbook-team.html": "more", "playbook-game.html": "more",
    "clients.html": "coach",
    "client.html": "coach",
    "soccer-preview.html": "coach",
    "soccer-coach.html": "coach",
    "soccer-session.html": "coach",
    "soccer-players.html": "coach",
    "soccer-homework.html": "coach",
    "admin-coaches.html": "coach",
    "profile.html": "more",
    "updates.html": "more",
    "messages.html": "more",
    "plan.html": "plan",
    "workout.html": "plan",
    "progress.html": "more",
    "year-sports.html": "more",
    "coach.html": "coach",
    "coach-messages.html": "coach",
    "schedule.html": "coach",
    "checkin.html": "coach",
    "install.html": "more",
    "more.html": "more"
};

// Only tabs that actually bundle multiple real pages need a way to
// switch between siblings -- Today, Habits, and More are each a
// single destination (More's own page is a menu of everything
// else), so they get none.
const SUBNAV_GROUPS = {
    train: [
        { href: "train.html", label: "Overview", short: "Overview", icon: "chart" },
        { href: "running.html", label: "Running", short: "Running", icon: "activity" },
        { href: "strength.html", label: "Strength", short: "Strength", icon: "dumbbell" },
        { href: "cross-training.html", label: "Cross-Training", short: "Cross", icon: "bike" }
    ],
    health: [
        { href: "nutrition.html", label: "Nutrition", short: "Nutrition", icon: "apple" },
        { href: "fueling.html", label: "Fueling", short: "Fueling", icon: "fuel" }
    ],
    coach: [
        { href: "coach.html", label: "Dashboard", short: "Dashboard", icon: "grid" },
        { href: "clients.html", label: "Clients", short: "Clients", icon: "users" },
        { href: "checkin.html", label: "Check-ins", short: "Check-ins", icon: "clipboard" },
        { href: "coach-messages.html", label: "Inbox", short: "Inbox", icon: "messageSquare" },
        { href: "schedule.html", label: "Schedule", short: "Schedule", icon: "calendar" }
    ],
    // The same tab for a coach with the Soccer role.
    soccerCoach: [
        { href: "soccer-coach.html", label: "Today", short: "Today", icon: "home" },
        { href: "soccer-players.html", label: "Players", short: "Players", icon: "users" },
        { href: "soccer-homework.html", label: "Homework", short: "Homework", icon: "clipboard" },
        { href: "schedule.html", label: "Schedule", short: "Schedule", icon: "calendar" }
    ]
};
// A page without a pill of its own lights the one it belongs to.
const SUBNAV_PARENT = { "client.html": ["clients.html", "soccer-players.html"], "clients.html": ["soccer-players.html"], "soccer-preview.html": ["soccer-players.html"], "soccer-session.html": ["soccer-coach.html"] };

// Destinations the mobile search overlay can jump to -- a quick-jump
// list of real pages, not a search over logged content (runs, meals,
// etc.). Simple on purpose; can grow into real content search later.
// Colors match the same destination everywhere it shows up (bottom
// nav, More's rows, here) instead of everything defaulting to blue.
const SEARCH_DESTINATIONS = [
    { label: "Today", href: "index.html", icon: "home", color: "var(--primary)" },
    { label: "Train", href: "train.html", icon: "dumbbell", color: "var(--primary)", requires: "running,strength,crossTraining", also: ["recent workouts", "share workout", "workouts"] },
    { label: "Running", href: "running.html", icon: "activity", color: "var(--primary-dark)", requires: "running" },
    { label: "Strength", href: "strength.html", icon: "dumbbell", color: "var(--orange)", requires: "strength" },
    { label: "Cross-Training", href: "cross-training.html", icon: "bike", color: "var(--cyan)", requires: "crossTraining" },
    { label: "Habits", href: "habits.html", icon: "checkCircle", color: "var(--purple)", requires: "habits" },
    { label: "Nutrition", href: "nutrition.html", icon: "apple", color: "var(--green)", requires: "nutrition" },
    { label: "Fueling", href: "fueling.html", icon: "fuel", color: "var(--amber)", requires: "fueling" },
    // The coach's personal tools (built around his own race block) --
    // hidden from clients, like their More rows and menu links.
    { label: "75-Day Challenge", href: "75day.html", icon: "flame", color: "var(--green)", requires: "admin" },
    { label: "Analytics", href: "analytics.html", icon: "trendingUp", color: "var(--amber)", requires: "admin" },
    { label: "Weekly Review", href: "weekly-review.html", icon: "clipboard", color: "var(--purple-light)", requires: "admin" },
    { label: "Weekly Planning", href: "planning.html", icon: "edit", color: "var(--primary)", requires: "admin", also: ["plan next week", "chatbot", "brief"] },
    { label: "My Progress", href: "progress.html", icon: "trendingUp", color: "var(--primary)", requires: "client+progress" },
    { label: "Year in sports", href: "year-sports.html", icon: "pin", color: "var(--primary)", requires: "running", also: ["year in review", "wrapped", "map", "globe", "pins", "where i ran", "runs map", "strava"] },
    { label: "Programs", href: "programs.html", icon: "target", color: "var(--indigo)", requires: "running,strength" },
    { label: "Free Tools", href: "tools.html", icon: "timer", color: "var(--primary)", also: ["pace calculator", "fueling calculator", "playbook", "heart rate zones", "race splits", "training paces", "gel", "drills", "tactics board", "75 hard", "75 soft", "75 day challenge", "habit tracker"] },
    { label: "Pace Calculator", href: "pace-calculator.html", icon: "timer", color: "var(--primary)", requires: "running" },
    { label: "Build a Route", href: "routes.html", icon: "pin", color: "var(--primary)", requires: "running", also: ["route builder", "map", "gpx", "loop", "sidewalk", "trail", "plan a run", "watch route"] },
    { label: "Southbound Playbook", href: "playbook.html", icon: "clipboard", color: "var(--sage)", requires: "coach+sessions", also: ["tactical board", "drills", "practice plan", "roster", "lineup", "soccer"] },
    { label: "Messages", href: "messages.html", icon: "messageSquare", color: "var(--primary)", requires: "client+updates", also: ["message coach", "chat", "text coach", "ask coach"] },
    { label: "My Coaches", href: "admin-coaches.html", icon: "users", color: "var(--sky, var(--cyan))", requires: "admin", also: ["coaches", "soccer coach", "online coach", "emma", "emily"] },
    { label: "Coach today", href: "soccer-coach.html", icon: "calendar", color: "var(--purple)", requires: "coach+sessions", also: ["soccer", "sessions", "requests", "who's here", "attendance", "wrap up"] },
    { label: "Soccer players", href: "soccer-players.html", icon: "users", color: "var(--purple)", requires: "coach+homework", also: ["soccer", "assign homework", "share with parent"] },
    { label: "Coach Dashboard", href: "coach.html", icon: "target", color: "var(--red)", requires: "coach+!soccerCoach" },
    { label: "Clients", href: "clients.html", icon: "users", color: "var(--sky, var(--cyan))", requires: "coach" },
    { label: "Soccer", href: "schedule.html?tab=book", icon: "calendar", color: "var(--purple)", requires: "client+sessions", also: ["schedule", "sessions", "book a session"] },
    { label: "Homework", href: "homework.html", icon: "clipboard", color: "var(--primary)", requires: "client+homework", also: ["practice", "drills", "skills"] },
    { label: "Weekly Check-in", href: "checkin.html?tab=mine", icon: "star", color: "var(--amber)", requires: "client+checkins" },
    { label: "Get the App", href: "install.html", icon: "download", color: "var(--green)" },
    { label: "Settings", href: "settings.html", icon: "user", color: "var(--muted)" },
    { label: "More", href: "more.html", icon: "grid", color: "var(--muted)" }
];

function escapeForHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}

fetch("components/header.html")
    .then(response => response.text())
    .then(async (data) => {

        document.getElementById("header").innerHTML = data;

        // ---- Universal cloud sync bootstrap ----
        // Previously only 75day.html and marathon.html called
        // initCloudSync() themselves, so every other page never
        // pulled anything from the cloud on load -- changes made on
        // another device only showed up here if the user happened to
        // land on one of those two pages first, or tapped the manual
        // sync button. This file loads on every page, so firing it
        // here once fixes that everywhere instead of repeating the
        // same snippet across 16 more files. Deliberately not
        // awaited -- it runs in the background and shouldn't hold up
        // the rest of the header. initCloudSync() no-ops harmlessly
        // for guests (nothing to pull).
        (async () => {
            try {
                const { initCloudSync } = await import("./cloudSync.js");
                const { applied } = await initCloudSync();

                // Clients: bring down any newer version of a plan their
                // coach published (js/coachPlanSync.js). Same one-reload
                // rule as above; the copy then matches, so no loop.
                let plansChanged = false;
                const { hasClientSide } = await import("./role.js");
                // The coach too: a plan they publish to themselves is addressed to their own account, and
                // the check lists only plans addressed to this uid (nothing else comes down).
                {
                    const { syncCoachPlans } = await import("./coachPlanSync.js");
                    plansChanged = (await syncCoachPlans()).changed;
                }

                // Only this first pull on a fresh page load reloads
                // to show what came in -- initCloudSync only pulls
                // once per page load (later background syncs are
                // push-only, see cloudSync.js), so this can't loop,
                // and it means a background sync later in the
                // session never yanks the page out from under
                // something the user is mid-typing.
                // Never on a Playbook page: it shows none of this data, and a reload would stop a beep
                // test or a mile in the middle (js/playbook/cloud.js brings Playbook work down itself).
                if ((applied > 0 || plansChanged) && !/\/playbook(-[a-z]+)?(\.html)?$/.test(location.pathname)) {
                    window.location.reload();
                } else if (hasClientSide()) {
                    // Clients: put the coach's next two weeks on their COROS watch
                    // when they've connected it (js/corosAutoSend.js; no-op otherwise).
                    import("./corosAutoSend.js").then(m => m.runCorosAutoSend()).catch(() => {});
                }
            } catch (error) {
                // Covers the dynamic import itself failing too (e.g.
                // the Firebase SDK fetch from gstatic.com is blocked
                // or offline) -- not just initCloudSync() throwing.
                console.warn("Southbound: cloud sync bootstrap failed this session.", error);
            }
        })();

        // ---- Account profile bootstrap + nav access ----
        // Creates this account's userProfiles/{uid} doc the first
        // time it's missing (see docs/PRODUCT_ARCHITECTURE.md and
        // js/userProfile.js), then filters the nav to what that
        // account's role/services actually cover (js/navAccess.js --
        // roadmap step 5). ensureProfile() runs first and is awaited
        // before the access check, so a brand-new profile always
        // exists before anything reads it -- no race where a
        // still-being-created profile gets misread as "no access".
        // navAccess.js fails OPEN on any error (full nav, not an
        // empty one), so a problem here degrades to this app's
        // long-standing fully-open behavior rather than locking
        // anyone out of their own dashboard.
        let navFilterReady = (async () => {
            try {
                const { ensureProfile } = await import("./userProfile.js");
                await ensureProfile();
                const { showsPersonalPlan, alsoClient } = await import("./role.js");
                const viewNow = () => showsPersonalPlan() ? "coach" : alsoClient() ? "both" : "client";
                const shownView = viewNow();
                const { getNavAccess, applyNavAccess, pageAllowed, homeInstead, meets } = await import("./navAccess.js");
                const access = await getNavAccess();
                applyNavAccess(document, access);
                window.dispatchEvent(new CustomEvent("sb:access"));
                if (access.source !== "fallback") import("./account.js").then(m => m.paintRole(access.isCoach ? "coach" : "client")).catch(() => {});
                // Coaches: open each client's next week of their plan when it's due
                // (clients see this week and next; js/planRelease.js, once a day).
                if (access.isCoach) {
                    import("./coachAlerts.js").then(m => m.keepAlertEmail(access)).catch(() => {});
                    import("./planRelease.js").then(m => m.releaseDuePlans()).catch(() => {});
                }
                // Clients: let the coach see when they last opened the app.
                if (meets("client", access) && access.status === "active") {
                    import("./userProfile.js").then(m => m.touchLastSeen()).catch(() => {});
                    // Their athlete-model history for a coach they share it with
                    // (js/athleteShare.js; at most every 6 hours, clears it when they don't).
                    import("./athleteShare.js").then(m => m.syncSharedAthleteModel()).catch(() => {});
                }
                // Keep every pending account's standing invite fresh so the
                // coach's "Approve" can link them (js/coachAccess.js). Most
                // applied without an account (apply.html), so there's no
                // application on the profile to wait for.
                if (access.status === "pending") {
                    import("./coachAccess.js").then(m => m.ensureApplyCode()).catch(() => {});
                }
                if (leaveIfNotEntitled(access, { pageAllowed, homeInstead })) return access;
                // This page rendered before the account's role was known on
                // this device (first visit, the role changed, or the device's
                // copy was cleared): reload so the coach's personal plan shows
                // or hides correctly (js/role.js). At most once per role per
                // browser session, so it can never loop. (It used to be once per
                // session in total: a second clear left a coach on the client's
                // Today, with "From Your Coach", until the browser was closed.)
                const nowRole = viewNow();
                let reloadedFor = null;
                try { reloadedFor = sessionStorage.getItem("sb-role-reloaded") || ""; } catch { /* storage unavailable: never reload, it couldn't be guarded */ }
                if (reloadedFor !== null && nowRole !== shownView && !reloadedFor.split(",").includes(nowRole)) {
                    try {
                        sessionStorage.setItem("sb-role-reloaded", [reloadedFor, nowRole].filter(Boolean).join(","));
                        window.location.reload();
                    } catch { /* storage unavailable */ }
                }
                return access;
            } catch (error) {
                console.warn("Southbound: account profile / nav access bootstrap failed this session.", error);
                const { fallbackAccess } = await import("./navAccess.js");
                return fallbackAccess();
            }
        })();

        // Sent back here from a page their services don't cover (above).
        try {
            const left = sessionStorage.getItem(LEFT_PAGE_KEY);
            if (left) {
                sessionStorage.removeItem(LEFT_PAGE_KEY);
                import("./ui.js").then(m => m.toast("That page isn't part of your coaching. Ask your coach if you'd like it added.", { type: "info", duration: 6000 })).catch(() => {});
            }
        } catch { /* storage unavailable: no note */ }

        // The header's icons are injected after icons.js's own
        // DOMContentLoaded hydration already ran, so this content
        // needs a manual pass.
        const { hydrate, icon } = await import("./icons.js");
        hydrate();

        // The side menu: fold to icons on a computer, a drawer from the top bar's Menu on a phone (step 5).
        import("./sideMenu.js").then(m => m.wireSideMenu()).catch(() => {});

        // Southbound reactions on every <textarea data-emoji> (js/emojiPicker.js).
        import("./emojiPicker.js").then(m => m.enableEmojiPickers()).catch(() => {});

        const page = window.location.pathname.split("/").pop() || "index.html";

        // Same entitlement check as the desktop dropdowns (js/navAccess.js)
        // -- a tab that isn't relevant to this account's role/services
        // is left out of the array entirely rather than rendered and
        // hidden, since the bottom nav is built fresh here rather than
        // toggling existing static markup.
        // The tab bar is drawn from what this device last knew about the
        // account (js/navAccess.js) the moment the header arrives, and
        // redrawn only if the fresh profile says something different, so
        // a slow or offline connection never leaves a phone without
        // navigation. A first visit (nothing remembered) waits as before.
        const { cachedNavAccess, meets, PAGE_REQUIRES } = await import("./navAccess.js");
        let navAccess = cachedNavAccess();
        let drawnAccess = null;
        const accessKey = access => access ? [access.isCoach, ...(access.caps || []), "own", ...(access.own || []), "coach", ...(access.coachCaps || [])].join() : "";

        function drawBottomNav(access) {
            if (drawnAccess !== null && accessKey(access) === drawnAccess) return;
            drawnAccess = accessKey(access);
            const visibleTabs = BOTTOM_TABS.filter(tab => meets(tab.requires, access));

            // Schedule and Check-in belong to the Coach tab for a coach, but
            // a client uses them too and has no Coach tab -- fall back to
            // More so they still get a highlighted tab and never see the
            // coach-only subnav pills.
            // A visible tab that claims this page (the Sessions tab claims
            // Schedule) wins over the page's usual tab.
            // A coach who is also a client: their own check-in and booking aren't Coach pages.
            const tabAsked = new URLSearchParams(location.search).get("tab");
            const ownSide = meets("both", access) && ((page === "checkin.html" && tabAsked !== "review" && (tabAsked === "mine" || !meets("coach+checkins", access)))
                || (page === "schedule.html" && tabAsked === "book"));
            let activeTab = visibleTabs.find(tab => tab.pages?.includes(page) && (ownSide || page !== "schedule.html" || !meets("coach", access)))?.key || (ownSide ? "more" : PAGE_TAB[page]) || null;
            if (activeTab && !visibleTabs.some(tab => tab.key === activeTab)) activeTab = "more";

            document.querySelector(".eos-bottomnav")?.remove();
            document.querySelector(".eos-subnav")?.remove();
            document.body.classList.add("has-bottomnav");
            document.body.insertAdjacentHTML("beforeend", `
                <nav class="eos-bottomnav" aria-label="Primary">
                    ${visibleTabs.map(tab => `
                        <a href="${tab.href}" class="eos-bottomnav-item ${tab.key === activeTab ? "active" : ""}"${tab.key === activeTab ? ` aria-current="page"` : ""} style="--tab-color:${tab.color}">
                            <span class="eos-bottomnav-icon">${icon(tab.icon)}</span>
                            <span>${tab.label}</span>
                        </a>
                    `).join("")}
                </nav>
            `);

            // Only the sibling pages this account has (a client with Running
            // but not Cross-Training never sees a chip that sends them away).
            // The Coach pills follow what their coaching covers, not their own training.
            const needs = p => (PAGE_REQUIRES[p.href] || "").split(",").map(o => activeTab === "coach" ? `coach+${o}` : o).join(",");
            const subnavPages = SUBNAV_GROUPS[activeTab === "coach" && meets("soccerCoach", access) ? "soccerCoach" : activeTab]?.filter(p => meets(needs(p), access));

            if (subnavPages?.length > 1) {
                const currentHref = subnavPages.find(p => p.href === page || SUBNAV_PARENT[page]?.includes(p.href))?.href;
                document.getElementById("header").insertAdjacentHTML("afterend", `
                    <nav class="eos-subnav" aria-label="Section pages" style="--subnav-count:${subnavPages.length}">
                        ${subnavPages.map(p => {
                            const current = p.href === currentHref;
                            return `<a href="${p.href}" class="eos-subnav-link ${current ? "active" : ""}"${current ? ` aria-current="page"` : ""} aria-label="${p.short === p.label ? p.label : p.short + ", " + p.label}"><span class="eos-subnav-icon">${icon(p.icon)}</span><span class="eos-subnav-label">${p.short}</span></a>`;
                        }).join("")}
                    </nav>
                `);
                wireSubnavSwipe(subnavPages.map(p => p.href), currentHref);
            }
        }

        if (navAccess) {
            const { applyNavAccess } = await import("./navAccess.js");
            applyNavAccess(document, navAccess);
            drawBottomNav(navAccess);
        }
        const freshAccess = navFilterReady.then(access => {
            navAccess = access;
            drawBottomNav(access);
            return access;
        });
        if (!navAccess) navAccess = await freshAccess;

        // ---- Quick add (Start a workout / Add a run), in the account sheet ----

        const quickAddWorkoutLink = document.getElementById("quickAddWorkoutLink");

        if (quickAddWorkoutLink) {

            // Point "Start a Workout" at today's actual scheduled
            // workout when there is one, same lookup the dashboard's
            // own Today card uses -- falls back to plain
            // strength.html (its default href) otherwise.
            try {
                const today = new Date();
                const scheduleKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
                const schedule = JSON.parse(localStorage.getItem("strength-schedule") || "null");
                const plan = JSON.parse(localStorage.getItem("strength-plan") || "null");
                const planDayIds = new Set((plan?.days || []).map(day => day.id));

                const todayItem = (schedule?.items || []).find(
                    item => item.date === scheduleKey && !item.completed
                );

                const dayId = todayItem?.workoutId?.startsWith("plan-")
                    ? todayItem.workoutId.slice(5)
                    : null;

                if (dayId && planDayIds.has(dayId)) {
                    quickAddWorkoutLink.href = `strength.html?startWorkout=${dayId}`;
                }
            } catch {
                // No schedule data -- link already defaults to strength.html.
            }

        }

        // ---- Mobile search overlay ----

        const searchBtn = document.getElementById("mobileSearchBtn");
        const searchOverlay = document.getElementById("searchOverlay");
        const searchInput = document.getElementById("searchInput");
        const searchResults = document.getElementById("searchResults");
        const searchCloseBtn = document.getElementById("searchCloseBtn");

        function renderSearchResults(query) {
            if (!searchResults) return;

            const q = query.trim().toLowerCase();
            const allowed = SEARCH_DESTINATIONS.filter(d => meets(d.requires, navAccess));
            const matches = q
                ? allowed.filter(d => d.label.toLowerCase().includes(q) || d.also?.some(word => word.includes(q)))
                : allowed;

            searchResults.innerHTML = matches.length
                ? matches.map(d => `
                    <a href="${d.href}" class="eos-search-result">
                        <span class="eos-search-result-icon" style="color:${d.color}">${icon(d.icon)}</span>
                        <span>${escapeForHtml(d.label)}</span>
                    </a>
                `).join("")
                : `<div class="eos-search-empty">No matches for "${escapeForHtml(query)}"</div>`;
        }

        function openSearch() {
            if (!searchOverlay) return;
            renderSearchResults("");
            searchOverlay.classList.add("open");
            searchInput?.focus();
        }

        function closeSearch() {
            if (!searchOverlay) return;
            searchOverlay.classList.remove("open");
            if (searchInput) searchInput.value = "";
        }

        if (searchBtn && searchOverlay) {

            searchBtn.addEventListener("click", openSearch);
            // The side menu's Search on a computer opened nothing before step 5 (2026-11-25); it opens the same search.
            document.querySelector(".eos-navbar .search-btn")?.addEventListener("click", openSearch);
            document.addEventListener("keydown", event => {
                if (event.key === "Escape" && searchOverlay.classList.contains("open")) closeSearch();
            });
            // On a computer the search is a panel over the dimmed page: a click on the dim closes it.
            searchOverlay.addEventListener("click", event => {
                if (event.target === searchOverlay && window.matchMedia("(min-width:901px)").matches) closeSearch();
            });
            searchCloseBtn?.addEventListener("click", closeSearch);
            searchInput?.addEventListener("input", () => renderSearchResults(searchInput.value));

            searchInput?.addEventListener("keydown", event => {
                if (event.key === "Enter") {
                    searchResults?.querySelector(".eos-search-result")?.click();
                }
            });

        }

        // The bell: what needs attention from the coach and the plan (js/notifications.js).
        // Its buttons carry data-requires="client+updates", so only someone with a coach of their own sees one.
        import("./notifications.js").then(m => m.initNotifications()).catch(() => {});

        // The account circle: opens the account sheet (js/account.js). Its photo or initials are painted by the auth listener below.
        import("./account.js").then(m => m.initAccount()).catch(() => {});

        document.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            if (searchOverlay?.classList.contains("open")) closeSearch();
        });

        document.querySelectorAll(".nav-links a").forEach(link => {

            // Some pages are linked from two dropdowns (Coach for a
            // coach, Tools for a client) with one copy hidden -- only
            // the visible one should light up its section.
            if (link.hidden) return;

            if (link.getAttribute("href").split("?")[0] === (page.startsWith("playbook") ? "playbook.html" : page)) {
                link.classList.add("active");

                // Also give the parent dropdown's own trigger a
                // persistent highlight, so it's clear which section
                // you're in even after the menu itself closes --
                // not just the one link inside it.
                const parentDropdown = link.closest(".eos-dropdown");
                const trigger = parentDropdown?.querySelector(".eos-dropdown-trigger");
                trigger?.classList.add("section-active");
            }

        });

        // ---- Dropdown coordination ----
        // Native <details> elements have zero built-in awareness of
        // each other or of clicks elsewhere on the page: opening one
        // doesn't close another, and clicking outside does nothing.
        // Both are needed for the menu to feel like one coordinated
        // nav bar rather than five independent widgets.

        const dropdowns = Array.from(document.querySelectorAll(".eos-dropdown"));

        // On a computer the menu is a left sidebar (2026-10-17): sections stay
        // open like an accordion, so a click elsewhere or a link doesn't close
        // them, and the section you're in starts open.
        const sidebarMode = () => window.matchMedia("(min-width:901px)").matches;
        const activeSection = dropdowns.find(d => d.querySelector(".section-active"));
        if (activeSection && sidebarMode()) activeSection.open = true;

        function closeAllDropdowns(except = null) {
            dropdowns.forEach(dropdown => {
                if (dropdown !== except && dropdown.open) {
                    dropdown.open = false;
                }
            });
        }

        dropdowns.forEach(dropdown => {

            dropdown.addEventListener("toggle", () => {
                if (dropdown.open) {
                    closeAllDropdowns(dropdown);
                }
            });

            dropdown.querySelectorAll(".eos-dropdown-link").forEach(link => {
                // Close immediately on selection rather than leaving
                // the menu open while the page navigates away.
                link.addEventListener("click", () => {
                    if (sidebarMode()) return;
                    dropdown.open = false;
                });
            });

        });

        document.addEventListener("click", event => {
            if (!sidebarMode() && !event.target.closest(".eos-dropdown")) {
                closeAllDropdowns();
            }
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && !sidebarMode()) {
                closeAllDropdowns();
            }
        });

        // ---- Wire up Google Sign-In / Sign-Out ----
        // auth.js pulls in the Firebase SDK from gstatic.com -- if
        // that fetch ever fails (offline, a blocked domain, a CDN
        // hiccup), the dynamic import throws. Previously nothing
        // downstream of it was wrapped, so that one failure silently
        // killed dropdown coordination, the mobile quick-add menu,
        // search, everything else this function still had left to
        // wire up. No-op stubs here mean a broken/unavailable auth.js
        // just leaves sign-in non-functional (the only thing it
        // actually can't do without Firebase) instead of taking the
        // rest of the header down with it.

        let login = async () => false;
        let logout = async () => {};
        let listenForAuth = () => {};

        try {
            ({ login, logout, listenForAuth } = await import("./auth.js"));
        } catch (error) {
            console.warn("Southbound: auth.js unavailable this session — sign-in features disabled.", error);
        }

        const userName = document.getElementById("user-name");
        const loginBtn = document.getElementById("loginBtn");
        const logoutBtn = document.getElementById("logoutBtn");
        const syncBtn = document.getElementById("syncStatusBtn");
        const syncText = document.getElementById("syncStatusText");

        function formatRelativeTime(ts) {

            if (!ts) return "never synced on this device";

            const diffSec = Math.round((Date.now() - ts) / 1000);

            if (diffSec < 10) return "just now";
            if (diffSec < 60) return diffSec + "s ago";

            const diffMin = Math.round(diffSec / 60);

            if (diffMin < 60) return diffMin + "m ago";

            const diffHr = Math.round(diffMin / 60);

            if (diffHr < 24) return diffHr + "h ago";

            return Math.round(diffHr / 24) + "d ago";

        }

        let syncStatusTimer = null;

        async function refreshSyncStatus() {

            if (!syncBtn || !syncText) return;

            const { getSyncStatus } = await import("./cloudSync.js");

            const status = getSyncStatus();

            const { syncStatusLine } = await import("./syncGuard.js");
            const line = syncStatusLine(status, navigator.onLine === false ? false : true, formatRelativeTime);
            syncBtn.classList.toggle("sync-error", line.error);
            syncText.textContent = line.text;
            syncBtn.title = navigator.onLine === false ? "Changes save on this device and sync when you're back online"
                : status.lastError && status.lastError !== "not-signed-in" ? "Last sync error: " + status.lastError
                : line.error ? "Tap to load your saved data from the cloud" : "Click to sync now";

        }

        if (syncBtn) {

            syncBtn.addEventListener("click", async () => {

                syncBtn.disabled = true;
                syncBtn.classList.add("sync-syncing");
                syncText.textContent = "Syncing\u2026";

                const { pullFromCloud, pushToCloud } = await import("./cloudSync.js");

                // Pull first (grab anything newer from another device),
                // then push (make sure this device's current state is
                // saved too) \u2014 a manual tap should leave both sides
                // fully caught up, not just check one direction.
                await pullFromCloud({ force: true });
                await pushToCloud();

                syncBtn.classList.remove("sync-syncing");
                syncBtn.disabled = false;

                // Reload so whatever was just pulled actually shows up
                // on screen, instead of sitting correctly in
                // localStorage but not reflected in this page's render.
                window.location.reload();

            });

        }

        if (loginBtn) {

            loginBtn.addEventListener("click", async () => {

                loginBtn.disabled = true;
                loginBtn.textContent = "Signing in…";

                const success = await login();

                if (success) {

                    window.location.reload();

                } else {

                    loginBtn.disabled = false;
                    loginBtn.textContent = "Sign In";

                }

            });

        }

        if (logoutBtn) {

            logoutBtn.addEventListener("click", async () => {

                await logout();
                window.location.reload();

            });

        }

        if (userName && loginBtn && logoutBtn) {

            listenForAuth((user) => {

                // The avatar (Google photo or initials) and the account sheet's guest / signed-in parts.
                import("./account.js").then(m => m.paintAccount(user)).catch(() => {});

                if (user) {

                    userName.textContent = user.displayName ? user.displayName.split(" ")[0] : "Runner";

                    loginBtn.style.display = "none";
                    logoutBtn.style.display = "inline-block";

                    if (syncBtn) {

                        syncBtn.style.display = "inline-flex";

                        refreshSyncStatus();

                        // Keep the displayed "Xm ago" honest without
                        // requiring a reload: sync events redraw it at
                        // once, a slow timer keeps the "ago" current.
                        if (!syncStatusTimer) {
                            syncStatusTimer = setInterval(() => { if (!document.hidden) refreshSyncStatus(); }, 30000);
                            window.addEventListener("sb:sync-status", refreshSyncStatus);
                            window.addEventListener("online", refreshSyncStatus);
                            window.addEventListener("offline", refreshSyncStatus);
                        }

                    }

                } else {

                    userName.textContent = "Guest";

                    loginBtn.style.display = "inline-block";
                    logoutBtn.style.display = "none";

                    if (syncBtn) syncBtn.style.display = "none";

                }

            });

        }

        // ---- Sign-in prompt ----
        // Nudges a guest to sign in, once per browser session
        // (same gating pattern as the launch splash), regardless of
        // which page happens to be the first one this session lands
        // on. Dismissible -- this is a nudge, not a hard gate; guest
        // use stays fully functional, just device-local.

        const SIGNIN_PROMPT_KEY = "eddieos-signin-prompt-shown";

        function closeSigninPrompt() {
            const overlay = document.getElementById("signinPromptOverlay");

            if (!overlay) return;

            overlay.classList.remove("open");
            setTimeout(() => overlay.remove(), 250);
        }

        function showSigninPrompt() {
            if (document.getElementById("signinPromptOverlay")) return;

            document.body.insertAdjacentHTML("beforeend", `
                <div class="eos-signin-overlay" id="signinPromptOverlay">
                    <div class="eos-signin-modal">
                        <div class="eos-signin-icon">${icon("cloud")}</div>
                        <h2>Sign in to save your progress</h2>
                        <p>
                            You're using Southbound as a guest. Changes you make --
                            workouts, habits, nutrition logs, and more — are only
                            saved on this device. Sign in with Google to back
                            everything up and keep it in sync if you ever switch
                            devices.
                        </p>
                        <div class="eos-signin-actions">
                            <button type="button" class="eos-signin-btn primary" id="signinPromptLoginBtn">
                                Sign In with Google
                            </button>
                            <button type="button" class="eos-signin-btn secondary" id="signinPromptDismissBtn">
                                Continue as Guest
                            </button>
                        </div>
                    </div>
                </div>
            `);

            const overlay = document.getElementById("signinPromptOverlay");
            const promptLoginBtn = document.getElementById("signinPromptLoginBtn");
            const dismissBtn = document.getElementById("signinPromptDismissBtn");

            requestAnimationFrame(() => overlay.classList.add("open"));

            overlay.addEventListener("click", event => {
                if (event.target === overlay) closeSigninPrompt();
            });

            dismissBtn.addEventListener("click", closeSigninPrompt);

            promptLoginBtn.addEventListener("click", async () => {
                promptLoginBtn.disabled = true;
                promptLoginBtn.textContent = "Signing in…";

                const success = await login();

                if (success) {
                    window.location.reload();
                } else {
                    promptLoginBtn.disabled = false;
                    promptLoginBtn.textContent = "Sign In with Google";
                }
            });
        }

        listenForAuth(user => {
            if (user) return;
            // A page open to guests offers sign-in on the page itself, never as a pop-up.
            if (GUEST_PAGES.includes(window.location.pathname.split("/").pop() || "index.html")) return;

            let alreadyShown = false;

            try {
                alreadyShown = !!sessionStorage.getItem(SIGNIN_PROMPT_KEY);
                sessionStorage.setItem(SIGNIN_PROMPT_KEY, "1");
            } catch {
                // Storage unavailable -- fall through and show it
                // this once rather than nag on every render.
            }

            if (!alreadyShown) {
                showSigninPrompt();
            }
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                closeSigninPrompt();
            }
        });

    });


// Swipe the page sideways to move to the next or previous section tab on a
// phone. The page that opens slides in from the side the finger came from.
const SWIPE_DIR_KEY = "sb-subnav-swipe";
function wireSubnavSwipe(pages, current) {
    if (!current) return;
    try {
        const dir = sessionStorage.getItem(SWIPE_DIR_KEY);
        sessionStorage.removeItem(SWIPE_DIR_KEY);
        if (dir && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            document.body.setAttribute("data-subnav-in", dir === "1" ? "next" : "prev");
            setTimeout(() => document.body.removeAttribute("data-subnav-in"), 400);
        }
    } catch { /* storage unavailable */ }
    if (window.__sbSubnavSwipe) return;
    window.__sbSubnavSwipe = true;
    let start = null;
    document.addEventListener("touchstart", e => {
        start = null;
        if (e.touches.length !== 1 || window.innerWidth > 900) return;
        const t = e.touches[0];
        start = { x: t.clientX, y: t.clientY, at: Date.now(), target: e.target };
    }, { passive: true });
    document.addEventListener("touchend", async e => {
        const s = start; start = null;
        if (!s) return;
        const t = e.changedTouches[0];
        const m = await import("./subnavSwipe.js");
        if (m.ownsSwipe(s.target)) return;
        const direction = m.swipeDirection({ dx: t.clientX - s.x, dy: t.clientY - s.y, ms: Date.now() - s.at });
        const next = m.neighbourPage(pages, current, direction);
        if (!next) return;
        try { sessionStorage.setItem(SWIPE_DIR_KEY, String(direction)); } catch { /* storage unavailable */ }
        window.location.href = next;
    }, { passive: true });
}
