/* ==========================================
   Southbound — the workout COROS had planned on a day

   A run planned outside Southbound (a plan sent straight to COROS) reaches
   Southbound as words only ("Long run 5.5 mi with 3x5 min threshold"), with
   no target pace. COROS keeps the real steps, the ones the watch ran, so the
   share graphic asks COROS for them instead of guessing from the words.

   planCourses(text)          pure: every course in a COROS reply
   workoutFromCourse(course)  pure: a course -> the js/runWorkout.js shape,
                              or null when a step has no length (lap button)
   corosPlanOn(date)          asks COROS (read only, kept for this visit);
                              [{ name, workout }], [] when it can't say
   Unit-tested in tests/runGraphic.test.mjs.
========================================== */

const MILE = 1609.344;
const WARM = 1, WORK = 2, REST = 3, COOL = 4;   // COROS sectionType
const textOf = reply => {
    const t = (reply?.content || []).map(c => c?.text || "").join("\n");
    try { const p = JSON.parse(t); if (typeof p === "string") return p; } catch { /* plain text */ }
    return t;
};

// The {...} starting at `from`, minding quotes.
function objectAt(text, from) {
    let depth = 0, quoted = false;
    for (let i = from; i < text.length; i++) {
        const c = text[i];
        if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; continue; }
        if (c === '"') quoted = true;
        else if (c === "{") depth++;
        else if (c === "}" && !--depth) { try { return { value: JSON.parse(text.slice(from, i + 1)), end: i }; } catch { return null; } }
    }
    return null;
}

export function planCourses(text) {
    const out = [];
    for (let i = text.indexOf("{"); i >= 0; i = text.indexOf("{", i + 1)) {
        const hit = objectAt(text, i);
        if (!hit) continue;
        const course = hit.value?.course || hit.value;
        if (Array.isArray(course?.sections)) out.push(course);
        i = hit.end;
    }
    return out;
}

const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function stepOf(s) {
    const n = Number(s.targetValue);
    if (!(n > 0)) return null;
    let out;
    if (s.targetType === 2) out = { amount: n / 60, unit: "min" };
    else if (s.targetType === 1) {
        const mi = Math.round(n / MILE * 10) / 10;
        out = mi && Math.abs(mi * MILE - n) <= 2 ? { amount: mi, unit: "mi" } : { amount: n, unit: "m" };
    } else return null;
    // Pace targets come in seconds per km.
    const lo = Number(s.intensityValueStart), hi = Number(s.intensityValueEnd);
    if (s.intensityType === 2 && lo > 0 && hi > 0) {
        const [a, b] = [Math.min(lo, hi), Math.max(lo, hi)].map(v => mmss(Math.round(v * MILE / 1000)));
        out.pace = a === b ? a : `${a}-${b}`;
    }
    return out;
}

export function workoutFromCourse(course) {
    if (Number(course?.sportType) !== 1) return null;
    const out = { warmup: null, sets: [], cooldown: null };
    for (const s of course.sections || []) {
        if (s.intervalGroup) {
            const parts = (s.sets || []).map(p => ({ type: p.sectionType, step: stepOf(p) }));
            if (!parts.length || parts.some(p => !p.step)) return null;
            const repeat = Number(s.repeats) || 1;
            if (parts[0].type === WORK && (parts.length === 1 || (parts.length === 2 && parts[1].type === REST))) {
                out.sets.push({ repeat, ...parts[0].step, recovery: parts[1] ? { ...parts[1].step, note: "jog" } : null });
            } else {
                out.sets.push({ repeat, amount: 0, unit: "mi", recovery: null, parts: parts.map(p => ({ ...p.step, ...(p.type === REST ? { recovery: true, note: "jog" } : p.type === WORK ? {} : { effort: "easy" }) })) });
            }
            continue;
        }
        const step = stepOf(s);
        if (!step) return null;
        const last = out.sets.at(-1);
        if (s.sectionType === WARM && !out.warmup && !out.sets.length) out.warmup = { ...step, note: "easy" };
        else if (s.sectionType === COOL && !out.cooldown) out.cooldown = { ...step, note: "easy" };
        else if (s.sectionType === REST && last && last.repeat === 1 && !last.recovery && !last.parts) last.recovery = { ...step, note: "jog" };
        else out.sets.push({ repeat: 1, ...step, ...(s.sectionType === WORK ? {} : { effort: "easy" }), recovery: null });
    }
    return out.sets.length ? out : null;
}

const asked = new Map();

export function corosPlanOn(date) {
    if (!asked.has(date)) {
        asked.set(date, ask(date).catch(error => {
            console.warn("Southbound: COROS didn't give the planned workout.", error?.message || error);
            asked.delete(date);
            return [];
        }));
    }
    return asked.get(date);
}

async function ask(date) {
    const { callTool, isCorosConnected } = await import("./corosClient.js");
    if (!isCorosConnected()) { asked.delete(date); return []; }
    const day = date.replace(/-/g, "");
    const schedule = textOf(await callTool("queryTrainingSchedule", { startDate: day, endDate: day }));
    const courses = [];
    const plans = new Set([...schedule.matchAll(/^\s*Plan ID:\s*(\d+)/gim)].map(m => m[1]));
    for (const planId of plans) courses.push(...planCourses(textOf(await callTool("queryTrainingPlanDetails", { planId, startDay: day, endDay: day }))));
    // Workouts put on the schedule one by one have no Plan ID in their block.
    for (const block of schedule.split(/\n\s*\n/)) {
        const id = block.match(/^\s*idInPlan:\s*(\d+)/im)?.[1];
        if (id && !/^\s*Plan ID:/im.test(block)) courses.push(...planCourses(textOf(await callTool("queryScheduledWorkoutDetails", { date: day, idInPlan: id }))));
    }
    return courses.map(c => ({ name: String(c.courseName || ""), workout: workoutFromCourse(c) })).filter(c => c.workout);
}
