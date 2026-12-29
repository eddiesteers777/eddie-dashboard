// Southbound Playbook: where everything is kept (this browser; also the account's private
// sync doc when signed in, see cloud.js).
export const KEYS = Object.freeze({
    board: "sb-playbook-board",
    boardId: "sb-playbook-board-id",
    library: "sb-playbook-boards",
    drills: "sb-playbook-drills",
    practice: "sb-playbook-practice",
    practiceId: "sb-playbook-practice-id",
    practices: "sb-playbook-practices",
    roster: "sb-playbook-roster",
    team: "sb-playbook-team",
    contacts: "sb-playbook-contacts", // device only: not in SYNC_KEYS
    baseline: "sb-playbook-baseline", // Day 1 fitness results (first names); synced since 2026-12-20
    goals: "sb-playbook-goals", // the coach's own fitness goals for the team (2026-12-20), synced
    conditioning: "sb-playbook-conditioning", // the coach's conditioning block; synced since 2026-12-20
    games: "sb-playbook-games", // saved games: minutes, score, scorers (gameLogModel.js), synced
    skills: "sb-playbook-skills", // skill tests and their numbers (skillModel.js), synced
    effort: "sb-playbook-effort", // the team's effort after each session, minutes x effort (conditioningModel.js), synced
    condRun: "sb-playbook-cond-run", // device only: a conditioning block being run right now
    seedsOffered: "sb-playbook-seeds-offered", // device only: how many starter drills this device has been offered
    mileRun: "sb-playbook-mile-run", // device only: a mile test being run right now
    beepRun: "sb-playbook-beep-run", // device only: a beep test being run right now (2026-12-28)
    live: "sb-playbook-live", // device only: the Game day clock for the game being played
    run: "sb-playbook-run", // device only: a practice being run right now
    theme: "sb-playbook-theme"
});

// The first version lived under other names. Copy anything found to the new names once.
const OLD = {
    "calera-board-current": KEYS.board, "calera-board-current-id": KEYS.boardId, "calera-board-library": KEYS.library,
    "calera-board-drills": KEYS.drills, "calera-board-practice-current": KEYS.practice, "calera-board-practice-id": KEYS.practiceId,
    "calera-board-practices": KEYS.practices, "calera-board-roster": KEYS.roster
};
export function migrateOldKeys() {
    try {
        for (const [from, to] of Object.entries(OLD)) {
            const v = localStorage.getItem(from);
            if (v == null) continue;
            if (localStorage.getItem(to) == null) localStorage.setItem(to, v);
            localStorage.removeItem(from);
        }
    } catch { /* storage unavailable: the tool still works for this visit */ }
}

// Colors (2026-12-20): Sideline by day (pb-light), Pitch at night. "auto" follows the phone's
// light or dark setting; "day" or "night" is a pick made on this device. Older "light"/"dark"
// values from the one-tap switch count as auto, so everyone starts on the phone's setting.
const THEME_COLOR = { light: "#F4F1E8", dark: "#0F3220" };
export function themeChoice() {
    let v = null;
    try { v = localStorage.getItem(KEYS.theme); } catch {}
    return v === "day" || v === "night" ? v : "auto";
}
function phoneIsLight() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches); } catch { return false; }
}
let watching = false;
export function applyTheme() {
    const c = themeChoice();
    const light = c === "day" || (c === "auto" && phoneIsLight());
    const html = document.documentElement;
    html.classList.toggle("pb-light", light);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", light ? THEME_COLOR.light : THEME_COLOR.dark);
    if (!watching && typeof window !== "undefined" && window.matchMedia) {
        watching = true;
        try {
            const mq = window.matchMedia("(prefers-color-scheme: light)");
            const again = () => { if (themeChoice() === "auto") { applyTheme(); document.dispatchEvent(new CustomEvent("pb-theme")); } };
            if (mq.addEventListener) mq.addEventListener("change", again); else if (mq.addListener) mq.addListener(again);
        } catch {}
    }
    return light ? "light" : "dark";
}
// Auto, then Day, then Night, then back to Auto.
export function toggleTheme() {
    const next = { auto: "day", day: "night", night: "auto" }[themeChoice()];
    try { if (next === "auto") localStorage.removeItem(KEYS.theme); else localStorage.setItem(KEYS.theme, next); } catch {}
    return applyTheme();
}
export const THEME_LABELS = Object.freeze({ auto: "Colors: Auto", day: "Colors: Day", night: "Colors: Night" });

// Every key the Playbook keeps, for "Clear everything on this device".
export function clearAll() {
    try { for (const k of Object.values(KEYS)) if (k !== KEYS.theme) localStorage.removeItem(k); } catch {}
}
