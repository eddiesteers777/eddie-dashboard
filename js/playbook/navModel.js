// Southbound Playbook: the navigation model, five bottom-bar places (pure; tested in tests/playbookNav.test.mjs).
// Week is the home page; Plan, Game, Team and Library each hold a short row of tools. Each page belongs to one place.
export const GROUPS = Object.freeze([
    { id: "week", label: "Week", icon: "home", file: "playbook.html", tools: [] },
    { id: "plan", label: "Plan", icon: "target", file: "playbook-board.html", tools: [
        { file: "playbook-board.html", label: "Board" },
        { file: "playbook-practice.html", label: "Practice" },
        { file: "playbook-conditioning.html", label: "Conditioning" },
        { file: "playbook-season.html", label: "Season" }
    ] },
    // Game (2026-12-20): the plan for a game and its live clock sit together; they were split
    // between Team ("Lineup") and Run ("Game day"), and both pages were titled Game day.
    { id: "game", label: "Game", icon: "flag", file: "playbook-game.html", tools: [
        { file: "playbook-game.html", label: "Game plan" },
        { file: "playbook-live.html", label: "Game clock" }
    ] },
    { id: "team", label: "Team", icon: "users", file: "playbook-roster.html", tools: [
        { file: "playbook-roster.html", label: "Roster" },
        { file: "playbook-players.html", label: "Players" },
        { file: "playbook-team.html", label: "Attendance" },
        { file: "playbook-fitness.html", label: "Fitness" }
    ] },
    { id: "library", label: "Library", icon: "bookOpen", file: "playbook-drills.html", tools: [
        { file: "playbook-drills.html", label: "Drills" }
    ] }
]);

// Pages that are a step inside a tool: they belong to the tool's place and highlight it.
const INSIDE = Object.freeze({ "playbook-run.html": "playbook-practice.html", "playbook-results.html": "playbook-fitness.html", "playbook-player.html": "playbook-players.html", "playbook-skills.html": "playbook-players.html" });
// Pages that run on their own and keep the screen to themselves (no bottom bar).
export const FOCUS_PAGES = Object.freeze(["playbook-run.html"]);

const fileOf = (path = "") => String(path).split("?")[0].split("#")[0].split("/").pop() || "";

// Which place and tool is this page? The home page and unknown pages: Week, no tool highlighted.
export function locate(path) {
    const f = fileOf(path), target = INSIDE[f] || f;
    for (const g of GROUPS) {
        const t = g.tools.find(x => x.file === target);
        if (t) return { group: g.id, file: t.file };
    }
    return { group: GROUPS[0].id, file: "" };
}

export const toolsOf = id => (GROUPS.find(g => g.id === id) || GROUPS[0]).tools;
export const hasDock = path => !FOCUS_PAGES.includes(fileOf(path));
