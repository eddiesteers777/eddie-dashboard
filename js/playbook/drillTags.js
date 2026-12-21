// Playbook drill tags: pure data + lookup (no DOM). They feed the practice builder ("Tonight mode").
// Starter drill tags live here, matched by drill name like the diagrams in drillDiagramData.js,
// so nothing is written to a coach's saved drills (no migration, no sync change).
// DRAFT 2026-12-21: filled in from each drill's own text, waiting on Eddie's review.
import { TOPICS } from "./drillModel.js";

// Where a drill goes in a session. Keepers and Solo are kept out of a team plan's main blocks.
export const SLOTS = Object.freeze(["Warm-up", "Technique", "Opposed", "Game", "Fitness", "Cool-down", "Keepers", "Solo"]);
export const MOVING = Object.freeze(["Low", "Medium", "High"]); // how much of the time players are moving
export const SPACES = Object.freeze(["Wall", "Small grid", "Third", "Half", "Full"]);
// Problems a coach sees in a game, in plain words. Used by "Fix a problem".
export const PROBLEMS = Object.freeze([
    ["bunching", "Bunching around the ball"],
    ["touch", "Heavy first touch"],
    ["backward", "Only passing backward or sideways"],
    ["winback", "Slow to win the ball back"],
    ["talk", "Nobody talks"],
    ["weakfoot", "Avoiding the weak foot"],
    ["finishing", "Missing chances in front of goal"],
    ["divingin", "Defenders diving in"],
    ["width", "No width"],
    ["shape", "Losing our shape"],
    ["setpieces", "Lost at set pieces"],
    ["energy", "Low energy"]
]);
const PROBLEM_IDS = new Set(PROBLEMS.map(p => p[0]));

// name, slot, second theme ("" = none), fixes, most players (null = solo/partner), moving, space, needs a keeper
const T = (name, slot, theme2, fixes, maxPlayers, moving, space, keeper = false) => ({ name, slot, theme2, fixes, maxPlayers, moving, space, keeper });

const RAW = [
    // Warm-ups
    T("Dynamic ball warm-up", "Warm-up", "Dribbling", ["touch"], 30, "High", "Half"),
    T("Dynamic warm-up (no ball)", "Warm-up", "Conditioning", ["energy"], 30, "High", "Small grid"),
    T("Ball tag warm-up", "Warm-up", "Dribbling", ["touch", "energy"], 24, "High", "Small grid"),
    T("Red light, green light dribbling", "Warm-up", "Dribbling", ["touch"], 24, "High", "Small grid"),
    T("Acceleration lines", "Warm-up", "Conditioning", ["energy"], 30, "Medium", "Small grid"),
    T("Warm-up with a partner: pass, touch, move", "Warm-up", "Passing", ["touch"], 30, "Medium", "Small grid"),
    // Passing and receiving
    T("Passing squares", "Technique", "Receiving", ["touch", "talk"], 30, "Medium", "Small grid"),
    T("Triangle passing and moving", "Technique", "Receiving", ["touch"], 30, "High", "Small grid"),
    T("Receiving gates", "Technique", "Passing", ["touch"], 24, "Medium", "Small grid"),
    T("Wall pass 1-2 combos", "Technique", "", ["backward"], 18, "Medium", "Small grid"),
    T("Passing diamond", "Technique", "Receiving", ["touch", "talk"], 20, "Medium", "Small grid"),
    T("Switch the point of attack", "Opposed", "Possession", ["width", "bunching"], 18, "High", "Third"),
    T("Third-man combinations", "Technique", "Possession", ["backward"], 18, "Medium", "Small grid"),
    T("Receive, turn, and play forward", "Opposed", "Passing", ["backward", "touch"], 18, "Medium", "Small grid"),
    T("Control and juggling ladder", "Technique", "", ["touch"], 30, "High", "Small grid"),
    // Dribbling
    T("Cone dribbling course", "Technique", "", ["weakfoot"], 16, "Medium", "Small grid"),
    T("1v1 to goal", "Opposed", "Defending", ["divingin"], 16, "Medium", "Small grid"),
    T("Moves and turns on the move", "Technique", "", ["weakfoot"], 30, "High", "Small grid"),
    T("Dribble the gates race", "Technique", "Conditioning", ["touch", "energy"], 30, "High", "Small grid"),
    T("1v1 in the box", "Opposed", "Defending", ["divingin"], 24, "High", "Small grid"),
    // Finishing
    T("Finishing circuit", "Technique", "Receiving", ["finishing"], 16, "Low", "Third", true),
    T("Crossing and finishing", "Technique", "Tactical shape", ["finishing", "width"], 16, "Low", "Third", true),
    T("Lay-off and shoot", "Technique", "Passing", ["finishing"], 14, "Medium", "Third", true),
    T("Volley and half-volley finishing", "Technique", "", ["finishing"], 12, "Low", "Third", true),
    T("2v1 attack waves", "Opposed", "Transitions", ["finishing"], 18, "Medium", "Half", true),
    T("Follow the shot: rebound finishing", "Technique", "", ["finishing"], 14, "Medium", "Third", true),
    T("Penalty shootout game", "Technique", "Set pieces", ["finishing"], 22, "Low", "Third", true),
    // Goalkeeping
    T("Keeper warm-up and handling", "Keepers", "", [], 4, "Medium", "Third", true),
    T("Keeper distribution", "Keepers", "Passing", [], 6, "Low", "Half", true),
    T("Shot-stopping ladder", "Keepers", "", [], 6, "Medium", "Third", true),
    T("Keeper footwork and diving basics", "Keepers", "", [], 4, "Medium", "Third", true),
    // Defending
    T("1v1 defending channel", "Opposed", "Dribbling", ["divingin"], 16, "Medium", "Small grid"),
    T("2v1 and 2v2 defending", "Opposed", "", ["divingin", "talk"], 16, "Medium", "Small grid"),
    T("Jockey and delay", "Opposed", "", ["divingin"], 20, "Medium", "Small grid"),
    T("Defending as a back line", "Technique", "Tactical shape", ["shape", "talk"], 12, "Low", "Half"),
    T("Heading technique (light reps)", "Technique", "", [], 30, "Low", "Small grid"),
    // Possession
    T("4v2 rondo", "Opposed", "Passing", ["touch", "talk"], 30, "High", "Small grid"),
    T("3v1 rondo", "Opposed", "Passing", ["touch", "talk"], 30, "High", "Small grid"),
    T("5v2 rondo", "Opposed", "Passing", ["touch", "talk"], 28, "High", "Small grid"),
    T("Possession 5v5 + 2 neutrals", "Game", "Passing", ["bunching", "talk"], 16, "High", "Third"),
    T("End-zone possession", "Game", "Passing", ["bunching", "width"], 16, "High", "Third"),
    // Transitions and pressing
    T("Transition game (win it, go)", "Game", "Pressing", ["winback"], 16, "High", "Third"),
    T("Counter-attack 3v2 + recover", "Opposed", "Finishing", ["winback", "finishing"], 20, "Medium", "Half", true),
    T("Four-goal game", "Game", "Dribbling", ["width", "winback"], 16, "High", "Third"),
    T("Counter-attack with outlets", "Game", "Pressing", ["winback"], 18, "High", "Half", true),
    T("Pressing triggers 6v6", "Game", "Transitions", ["winback", "talk"], 16, "High", "Half"),
    T("Pressing in pairs", "Opposed", "Defending", ["winback", "talk"], 16, "High", "Small grid"),
    T("Pressing into the sideline", "Opposed", "Defending", ["winback"], 18, "High", "Small grid"),
    // Tactical shape
    T("Shape walk-through 4-4-2", "Technique", "", ["shape", "bunching"], 22, "Low", "Full"),
    T("Build-up from the back", "Game", "Passing", ["shape"], 22, "Medium", "Full", true),
    T("Wing play: overlap and cross", "Technique", "Finishing", ["width"], 14, "Medium", "Half", true),
    T("Offside line awareness", "Technique", "Defending", ["shape", "talk"], 16, "Low", "Half"),
    // Set pieces
    T("Corner kick routines", "Technique", "", ["setpieces"], 22, "Low", "Third", true),
    T("Free kick wall and shot", "Technique", "Finishing", ["setpieces"], 16, "Low", "Third", true),
    T("Throw-in and goal-kick restarts", "Technique", "", ["setpieces"], 22, "Low", "Half", true),
    T("Defending corners", "Technique", "Defending", ["setpieces", "talk"], 22, "Low", "Third", true),
    T("Indirect free-kick routines", "Technique", "", ["setpieces"], 16, "Low", "Half", true),
    // Small-sided games
    T("4v4 + goalkeepers", "Game", "", ["bunching", "finishing"], 20, "High", "Third", true),
    T("Scrimmage 7v7 conditioned", "Game", "Tactical shape", ["width", "shape"], 18, "High", "Half", true),
    T("3v3 with four small goals", "Game", "Transitions", ["bunching", "width"], 12, "High", "Small grid"),
    T("Pass-count game 6v6", "Game", "Possession", ["bunching", "talk"], 16, "High", "Third"),
    T("Everybody-scores game", "Game", "Possession", ["bunching", "backward"], 18, "High", "Third"),
    // Conditioning and cool-down
    T("Make-up run: cone loops", "Fitness", "", ["energy"], 30, "High", "Small grid"),
    T("Ball shuttle relays", "Fitness", "Dribbling", ["energy"], 30, "High", "Small grid"),
    T("30-30 interval runs", "Fitness", "", ["energy"], 30, "High", "Full"),
    T("Relay race fun", "Fitness", "", ["energy"], 30, "Medium", "Small grid"),
    T("Cool-down jog and stretch", "Cool-down", "", [], 30, "Low", "Small grid"),
    T("Team huddle and reflection", "Cool-down", "", ["talk"], 30, "Low", "Small grid"),
    // Solo and partner (1-on-1 work and homework)
    T("Wall passes, both feet", "Solo", "Receiving", ["weakfoot", "touch"], null, "High", "Wall"),
    T("Wall passes, turn and go", "Solo", "Receiving", ["touch"], null, "High", "Wall"),
    T("Target passing", "Solo", "", ["weakfoot"], null, "Medium", "Small grid"),
    T("Pass and move with a partner", "Solo", "Receiving", ["touch"], null, "High", "Small grid"),
    T("Juggling ladder", "Solo", "", ["touch"], null, "High", "Small grid"),
    T("First touch off the wall", "Solo", "", ["touch"], null, "High", "Wall"),
    T("Throw, control and pass", "Solo", "Passing", ["touch"], null, "Medium", "Small grid"),
    T("Cone weave, both feet", "Solo", "", ["weakfoot"], null, "High", "Small grid"),
    T("Figure-eight dribbling", "Solo", "", ["touch"], null, "High", "Small grid"),
    T("Dribble, fake and go", "Solo", "", ["weakfoot"], null, "High", "Small grid"),
    T("Wall target shooting", "Solo", "", ["finishing", "weakfoot"], null, "High", "Wall"),
    T("Cone ladders and sprints", "Solo", "", ["energy"], null, "High", "Small grid")
];

const key = name => String(name || "").trim().toLowerCase();
export const STARTER_TAGS = Object.freeze(Object.fromEntries(RAW.map(t => [key(t.name), Object.freeze(t)])));

// Best guess for a drill with no tags (the coach's own drills, or a renamed starter).
const SLOT_BY_TOPIC = { "Warm-up": "Warm-up", "Cool-down": "Cool-down", Conditioning: "Fitness", Goalkeeping: "Keepers", "Small-sided": "Game", Possession: "Opposed", Pressing: "Opposed", Transitions: "Game", Defending: "Opposed" };
function guessSpace(text) {
    const t = text.toLowerCase();
    if (/\bwall\b/.test(t)) return "Wall";
    if (/full field/.test(t)) return "Full";
    if (/half|two-thirds/.test(t)) return "Half";
    if (/penalty|third|box|40x|45x|50x/.test(t)) return "Third";
    return "Small grid";
}

// Tags for any drill: starter table by name, else a guess from its own fields. Always the same shape.
export function tagsFor(drill) {
    if (!drill) return null;
    const topic = TOPICS.includes(drill.topic) ? drill.topic : "Small-sided";
    const t = STARTER_TAGS[key(drill.name)];
    const solo = (drill.minPlayers || 0) <= 2 && !/keeper/i.test(drill.name || "");
    const base = t || {
        slot: solo ? "Solo" : SLOT_BY_TOPIC[topic] || "Technique",
        theme2: "",
        fixes: [],
        maxPlayers: solo ? null : 30,
        moving: drill.intensity === "High" ? "High" : drill.intensity === "Low" ? "Low" : "Medium",
        space: guessSpace(String(drill.space || "")),
        keeper: /keeper/i.test(`${drill.setup || ""} ${drill.how || ""}`) && /goal/i.test((drill.equipment || []).join(" "))
    };
    return {
        slot: base.slot,
        themes: [topic, base.theme2].filter((x, i, a) => x && a.indexOf(x) === i),
        fixes: base.fixes.filter(f => PROBLEM_IDS.has(f)),
        minPlayers: drill.minPlayers || 1,
        maxPlayers: base.maxPlayers,
        moving: base.moving,
        space: base.space,
        keeper: !!base.keeper,
        source: t ? "starter" : "guess"
    };
}

// Rough active minutes: a share of the block. Shown as "about", never as a measurement.
const SHARE = { Low: 0.35, Medium: 0.55, High: 0.8 };
export const activeMinutes = (minutes, moving) => Math.round((Number(minutes) || 0) * (SHARE[moving] || SHARE.Medium));
export const problemLabel = id => (PROBLEMS.find(p => p[0] === id) || [])[1] || "";
