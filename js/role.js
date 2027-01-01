/* ==========================================
   Southbound — Account role on this device

   js/marathonData.js is Eddie's own race block (Indianapolis,
   3:05 goal). It's his personal plan, not a client's, so only a
   coach account should see it on Today, the Running calendar, etc.

   Those pages render synchronously, before the profile has loaded
   from Firestore, so the role is remembered per device here.
   js/navAccess.js writes it every time it reads the profile, and
   js/loadHeader.js reloads the page once if it changed (e.g. the very
   first visit on a new device), so the page is right from then on.
   Unknown (never signed in here) counts as "not a coach".
========================================== */

import { habitList, startsAsPlayer } from "./habitDefaults.js";

const KEY = "sb-account-role";

export function cachedRole() {
    try {
        return localStorage.getItem(KEY);
    } catch {
        return null;
    }
}

export function setCachedRole(role) {
    try {
        if (role) localStorage.setItem(KEY, role);
        else localStorage.removeItem(KEY);
    } catch {
        // Storage blocked -- nothing to remember; pages treat it as a client.
    }
}

// Whether to show the coach's personal marathon plan (js/marathonData.js).
// Admin coach only: a soccer or online coach has their own plan, not this one.
export function showsPersonalPlan() {
    if (cachedRole() !== "coach") return false;
    try {
        const scope = JSON.parse(localStorage.getItem("sb-nav-access") || "null")?.coachScope;
        return !scope || scope === "admin";
    } catch {
        return true;
    }
}

// A coach (never the admin) who also has services of their own: Eddie coaches
// them too, so they keep their plan, messages and check-in (js/navAccess.js `own`).
export function alsoClient() {
    if (cachedRole() !== "coach") return false;
    try {
        const access = JSON.parse(localStorage.getItem("sb-nav-access") || "null");
        return Boolean(access?.isCoach && access.own?.length);
    } catch {
        return false;
    }
}

// Whether a client page shows this account its own things.
export function hasClientSide() {
    return cachedRole() !== "coach" || alsoClient();
}

const stored = (key, fallback) => {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};

// Whether this account is on the soccer player's starting habits.
export function onPlayerHabits() {
    return !showsPersonalPlan() && startsAsPlayer(stored("sb-nav-access", null), stored("entries", {}));
}

// This account's habit list, as every page should read it.
export function myHabits() {
    return habitList(stored("habits", null), showsPersonalPlan(), onPlayerHabits());
}
