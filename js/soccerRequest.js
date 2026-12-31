/* ==========================================
   Southbound: the soccer request on Get started (pure)

   A parent (or a player) says who's training, what kind of session, what to
   work on and which days work, then leaves a name and a phone or email.
   No account. It is saved as an application (js/applicationForm.js shape,
   the same rules in firestore.rules), so the Coach Dashboard lists it and
   ties it to their account by email if they sign in later.
   Nothing here talks to the network. Tested in tests/soccerRequest.test.mjs.
   The screens are js/startSoccer.js.
========================================== */
import { AGE_RANGES, START_WHEN, COACHED_BEFORE, HEARD_FROM, LIMITS, validEmail, cleanApplication } from "./applicationForm.js";
import { GOALS, NOW, DAY_LABELS } from "./startFlow.js";
import { SOCCER_SERVICES } from "./services.js";

export const REQUEST_KEY = "sb-soccer-request";

export const WHO_TRAINS = [
    { value: "child", label: "My child", sub: "I'm the parent or guardian" },
    { value: "self", label: "Me", sub: "I'm the player" }
];

export const KINDS = [
    { value: "one", label: "One-on-one", sub: "One player, one coach", services: ["soccer_1on1"] },
    { value: "group", label: "Small group", sub: "Train with a few other players", services: ["soccer_group"] },
    { value: "unsure", label: "Not sure yet", sub: "I'll help you pick", services: SOCCER_SERVICES }
];

export const FOCUS = GOALS.soccer.map(({ value, label, sub }) => ({ value, label, sub }));
const FOCUS_TEXT = {
    tryout: "Get ready for a tryout", season: "Get ready for a season",
    tournament: "Get ready for a tournament", sharper: "Get sharper on the ball"
};
export const LEVELS = [{ value: "new", label: "Just starting" }, ...NOW.soccer.options];
export const NOTE_MAX = 600;

export const STEPS = ["who", "kind", "focus", "when", "contact"];

const ids = list => list.map(o => o.value);
const pick = (list, value) => (ids(list).includes(value) ? value : "");
const text = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const labelOf = (list, value) => list.find(o => o.value === value)?.label || "";

// Under 13 comes from a parent or guardian (privacy.html, terms.html), so "Me" starts at 14.
export const agesFor = who => (who === "child" ? AGE_RANGES.slice(0, 3) : AGE_RANGES.slice(2));

export function cleanRequest(input = {}) {
    const a = input && typeof input === "object" ? input : {};
    const who = pick(WHO_TRAINS, a.who);
    return {
        who,
        age: who ? pick(agesFor(who), a.age) : "",
        kind: pick(KINDS, a.kind),
        session: /^20\d\d-\d\d-\d\d$/.test(a.session || "") && !Number.isNaN(Date.parse(a.session)) ? a.session : "",
        coached: pick(COACHED_BEFORE, a.coached),
        focus: pick(FOCUS, a.focus),
        level: pick(LEVELS, a.level),
        days: DAY_LABELS.map(d => d[0]).filter(d => Array.isArray(a.days) && a.days.includes(d)),
        start: pick(START_WHEN, a.start),
        name: text(a.name, LIMITS.name),
        player: who === "child" ? text(a.player, LIMITS.athleteName) : "",
        phone: text(a.phone, LIMITS.phone),
        email: text(a.email, LIMITS.email),
        heard: pick(HEARD_FROM, a.heard),
        note: String(a.note ?? "").trim().slice(0, NOTE_MAX)
    };
}

// Can they move on? "" or the reason, with the field it's about.
export function stepProblem(step, input) {
    const a = cleanRequest(input);
    const no = (field, message) => ({ field, message });
    switch (step) {
        case "who": return !a.who ? no("who", "Pick who's training.") : !a.age ? no("age", "Pick an age.") : null;
        case "kind": return !a.kind ? no("kind", "Pick one.") : !a.coached ? no("coached", "Tell me if there's been a private coach before.") : null;
        case "focus": return !a.focus ? no("focus", "Pick what to work on.") : !a.level ? no("level", "Pick a level.") : null;
        case "when": return !a.days.length ? no("days", "Pick at least one day.") : !a.start ? no("start", "Pick when to start.") : null;
        case "contact":
            if (!a.name) return no("name", "Add your name.");
            if (!a.phone && !a.email) return no("phone", "Add a phone number or an email so I can reach you.");
            if (a.phone && a.phone.replace(/\D/g, "").length < 7) return no("phone", "That phone number looks short.");
            if (a.email && !validEmail(a.email)) return no("email", "That email address doesn't look right.");
            if (!a.heard) return no("heard", "Tell me how you heard about me.");
            return null;
        default: return null;
    }
}

export const requestReady = a => STEPS.every(s => !stepProblem(s, a));

// The furthest step they've earned: every one before it is answered.
export function lastOpenStep(a) {
    const at = STEPS.findIndex(s => stepProblem(s, a));
    return at === -1 ? STEPS.length - 1 : at;
}

const dayNames = days => DAY_LABELS.filter(([id]) => days.includes(id)).map(([, n]) => n).join(", ");

const sessionDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

// Request -> the application that gets saved.
export function toApplication(input) {
    const a = cleanRequest(input);
    const message = [
        a.session && a.kind !== "one" ? `Asking for a spot in the group session on ${sessionDay(a.session)}.` : "",
        a.days.length ? `Days that usually work: ${dayNames(a.days)}.` : "",
        a.kind === "unsure" ? "Not sure yet between one-on-one and a small group." : "",
        a.note
    ].filter(Boolean).join("\n");
    return cleanApplication({
        name: a.name, email: a.email, phone: a.phone,
        who: a.who, athleteName: a.player, ageRange: a.age,
        services: KINDS.find(k => k.value === a.kind)?.services || [],
        goal: [FOCUS_TEXT[a.focus], a.level ? `Level: ${labelOf(LEVELS, a.level)}` : ""].filter(Boolean).join(". "),
        startWhen: a.start, coachedBefore: a.coached, heardFrom: a.heard,
        message
    });
}

// The same answers as Get started's taps, for the account if they sign in afterwards (js/startCarry.js).
export function toStartAnswers(input) {
    const a = cleanRequest(input);
    return { sport: "soccer", goal: a.focus, now: a.level === "new" ? "" : a.level, days: a.days, name: a.who === "self" ? a.name.split(" ")[0] || "" : "", mark: "" };
}

// What they've picked so far, a row each.
export function requestRows(input) {
    const a = cleanRequest(input);
    return [
        { label: "Player", value: a.who ? [a.who === "child" ? a.player || "My child" : "Me", a.age ? `age ${labelOf(AGE_RANGES, a.age).replace("Under", "under")}` : ""].filter(Boolean).join(", ") : "" },
        { label: "Training", value: [labelOf(KINDS, a.kind), a.session && a.kind === "group" ? sessionDay(a.session) : ""].filter(Boolean).join(", ") },
        { label: "Working on", value: a.focus ? `${labelOf(FOCUS, a.focus)}${a.level ? `, ${labelOf(LEVELS, a.level).toLowerCase()}` : ""}` : "" },
        { label: "Days", value: dayNames(a.days) },
        { label: "Starting", value: labelOf(START_WHEN, a.start) }
    ];
}

// Which Get started opens: the soccer request, unless it's a personal invite, another sport or "something else".
export function opensSoccerRequest(search) {
    const p = new URLSearchParams(search || "");
    if (p.has("for") || p.has("by") || p.has("other")) return false;
    const sport = (p.get("sport") || "").toLowerCase().trim();
    return !sport || sport === "soccer";
}

// Links from the Soccer page and Packages carry the kind of session (?service=soccer_group).
export function kindFromLink(search) {
    const service = new URLSearchParams(search || "").get("service");
    return KINDS.find(k => k.services.length === 1 && k.services[0] === service)?.value || "";
}

// "Save a spot" on the home page banner carries the date of the group session.
export const sessionFromLink = search => cleanRequest({ session: new URLSearchParams(search || "").get("session") || "" }).session;
