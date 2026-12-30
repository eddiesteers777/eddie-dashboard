/* ==========================================
   Southbound — what to send as homework (pure)

   The choices in the quick sheet (js/homeworkSend.js) and in Wrap up
   (js/soccerSession.js): homework the coach already sent, most used first,
   then Playbook drills one kid can do alone. Suggestions after a session
   come from what was done in it. Unit-tested in tests/homeworkPicks.test.mjs.
========================================== */

import { TOPICS_FOR_SKILL } from "./prepModel.js";
import { prefillFrom } from "./homeworkOverview.js";
import { assignmentFor } from "./playbook/drillHomework.js";
import { addDays, cadenceText } from "./homeworkModel.js";

const norm = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
const solo = d => (d.minPlayers || 1) <= 1;
const BOTH_FEET = /both feet|each foot|weak(er)? foot|left foot|with the left/i;

export const drillItem = d => ({
    key: `drill:${norm(d.name)}`, title: d.name, topic: d.topic, minutes: d.minutes || null, drill: d,
    sub: [d.minutes ? `${d.minutes} min` : "", (d.equipment || []).join(", ").toLowerCase(), solo(d) ? "" : "needs a partner"].filter(Boolean).join(" · ")
});
// `i`: a row of library() in js/homeworkOverview.js.
export const sentItem = i => ({
    key: `sent:${i.key}`, title: i.title, skill: i.skill, minutes: i.minutes, sent: i,
    sub: [i.minutes ? `${i.minutes} min` : "", i.videoId ? "video" : "", `sent ${i.count} ${i.count === 1 ? "time" : "times"}`].filter(Boolean).join(" · ")
});
// Something the coach wrote or pasted just now (the long form's values).
export const ownItem = values => ({ key: `own:${norm(values.title)}`, title: values.title, minutes: values.minutes, own: values, sub: [values.minutes ? `${values.minutes} min` : "", values.videoUrl ? "video" : "", "yours"].filter(Boolean).join(" · ") });

const drillHasSkill = (d, skill) => skill === "Weak foot"
    ? BOTH_FEET.test(`${d.name} ${d.how || ""}`)
    : skill === "Juggling" ? /juggl/i.test(d.name) : (TOPICS_FOR_SKILL[skill] || []).includes(d.topic);

/**
 * The list to show. drills: Playbook drills. sent: library() rows.
 * No skill and no search = quick picks: up to two already sent, then solo drills, `limit` in all.
 */
export function pickItems({ drills = [], sent = [], skill = "", search = "", limit = 5 } = {}) {
    const q = norm(search);
    const taken = new Set();
    const add = (out, item) => { const k = norm(item.title); if (!taken.has(k)) { taken.add(k); out.push(item); } return out; };
    if (q) {
        const out = sent.filter(i => norm(i.title).includes(q)).map(sentItem).reduce(add, []);
        return drills.filter(d => norm(d.name).includes(q)).sort((a, b) => Number(solo(b)) - Number(solo(a))).map(drillItem).reduce(add, out).slice(0, 30);
    }
    if (skill) {
        const out = sent.filter(i => i.skill === skill).map(sentItem).reduce(add, []);
        return drills.filter(d => solo(d) && drillHasSkill(d, skill)).map(drillItem).reduce(add, out).slice(0, 30);
    }
    const out = sent.slice(0, 2).map(sentItem).reduce(add, []);
    return mixed(drills).map(drillItem).reduce(add, out).slice(0, limit);
}

// One drill from each topic in turn, so the first few aren't all passing.
function mixed(drills, topics = ["Passing", "Receiving", "Dribbling", "Finishing"]) {
    const lists = topics.map(t => drills.filter(d => d.topic === t && solo(d)));
    const out = [];
    for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
    return out;
}

const WORDS = [["Receiving", /touch|receiv|control|juggl|trap/i], ["Passing", /pass|rondo|possession/i], ["Dribbling", /dribbl|1v1|weave|fake|beat (a|the) (man|player|defender)/i], ["Finishing", /finish|shoot|shot|strik/i]];

/**
 * After a session. parts: [{ name, status }] from Wrap up. Returns [{ ...item, did }], best first:
 * a solo drill you did, then solo drills on what you worked on. [] when the session says nothing.
 */
export function suggestAfter({ parts = [], focus = "", drills = [], limit = 3 } = {}) {
    const done = parts.filter(p => p.name && p.status !== "skipped");
    const by = new Map(drills.map(d => [norm(d.name), d]));
    const matched = done.map(p => by.get(norm(p.name))).filter(Boolean);
    const out = matched.filter(solo).filter(d => !["Cool-down", "Warm-up"].includes(d.topic)).map(d => ({ ...drillItem(d), did: true }));
    const text = [focus, ...done.map(p => p.name)].join(" ");
    const topics = [...new Set([
        ...WORDS.filter(([, re]) => re.test(focus)).map(([t]) => t),
        ...matched.map(d => (d.topic === "Possession" ? "Passing" : d.topic)),
        ...WORDS.filter(([, re]) => re.test(text)).map(([t]) => t)
    ])].filter(t => WORDS.some(([w]) => w === t));
    const have = new Set(out.map(i => norm(i.title)));
    for (const d of mixed(drills, topics)) if (!have.has(norm(d.name))) { have.add(norm(d.name)); out.push({ ...drillItem(d), did: false }); }
    return out.slice(0, limit);
}

// How often and by when, to start from. A drill is 3 times a week, due in a week.
export function defaultWhen(item, today) {
    const src = item?.sent || item?.own;
    return {
        cadence: src?.cadence || "weekly", timesPerWeek: src?.timesPerWeek || 3, goal: src?.goal || null,
        dueDate: item?.own ? item.own.dueDate || "" : addDays(today, 7), line: ""
    };
}
export function whenText(when) {
    const due = when.dueDate ? new Date(`${when.dueDate}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
    return [cadenceText(when), due ? `due ${due}` : "no due date"].join(", ");
}

// The values assignHomework takes. The coach's own line goes above the drill's steps.
export function inputFor(item, when, { diagram = "" } = {}) {
    const base = item.drill ? assignmentFor(item.drill, { diagram }) : item.own ? { ...item.own } : { ...prefillFrom(item.sent) };
    const line = String(when.line || "").trim();
    return {
        ...base, cadence: when.cadence, timesPerWeek: when.timesPerWeek, goal: when.cadence === "goal" ? when.goal : null, dueDate: when.dueDate || null,
        note: [line, base.note].filter(Boolean).join("\n").slice(0, 1000)
    };
}

// "First touch off the wall, 10 min, 3× a week, due Jan 6" for the family's email.
export function homeworkLine(input) {
    return [input.title, input.minutes ? `${input.minutes} min` : "", whenText(input)].filter(Boolean).join(", ");
}
