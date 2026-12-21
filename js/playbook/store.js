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

// Light or dark, remembered on this device. Dark is the Southbound default.
export function applyTheme() {
    let t = "dark";
    try { t = localStorage.getItem(KEYS.theme) === "light" ? "light" : "dark"; } catch {}
    document.documentElement.classList.toggle("pb-light", t === "light");
    return t;
}
export function toggleTheme() {
    const next = document.documentElement.classList.contains("pb-light") ? "dark" : "light";
    try { localStorage.setItem(KEYS.theme, next); } catch {}
    return applyTheme();
}

// Every key the Playbook keeps, for "Clear everything on this device".
export function clearAll() {
    try { for (const k of Object.values(KEYS)) if (k !== KEYS.theme) localStorage.removeItem(k); } catch {}
}
