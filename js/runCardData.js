/* ==========================================
   Southbound — a completed run's share picture, from this device's data

   runForSession(session)  what js/runShare.js sharePicture needs for a
       completed run (js/completedSessions.js shape): the COROS run it was
       (a logged run finds its watch run that day), its name and the planned
       workout (Eddie's marathon plan, or the plan the app shows that day).
   cardKindFor(session)    "reps" | "splits" | null, for Recent Workouts' tags
   prefetchRecentLaps()    asks COROS for the laps of the last 14 days' runs
                           not saved yet (a few a visit, at most every 10
                           minutes per device), so the pictures are ready
                           without opening Analytics; fires sb:laps-updated.
========================================== */

import { hasTargets } from "./runCard.js";
import { runGraphicModel } from "./runGraphic.js";
import { HISTORY_KEY, runsBetween, emptyHistory, addDays } from "./corosHistory.js";
import { corosRunOn } from "./planLaps.js";

const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
};
const PREFETCH_KEY = "sb-laps-prefetch-at";
const MILE = 1609.344;

export const lapsOf = labelId => {
    const e = read("coros-laps", {})[labelId];
    return e?.laps?.length ? e : null;
};

function corosRun(labelId, date) {
    const runs = runsBetween(read(HISTORY_KEY, null) || emptyHistory(), date, date);
    return runs.find(r => String(r.labelId) === String(labelId)) || null;
}

// The planned run on a day: Eddie's marathon plan, else the plan the app shows that day.
let marathonDays = null;
async function planOn(date) {
    const { showsPersonalPlan } = await import("./role.js");
    if (showsPersonalPlan()) {
        if (!marathonDays) {
            marathonDays = new Map();
            try {
                const [{ WEEKS, getAdjustedWeekDays, PACES, weekStart }, { planDayFromMarathon, marathonTitle }] = await Promise.all([
                    import("./marathonData.js"), import("./marathonCoros.js")
                ]);
                WEEKS.forEach((_, wi) => getAdjustedWeekDays(wi + 1).forEach((day, di) => {
                    if (!day?.miles) return;
                    // Plan days carry no date: Monday of the week + the day's place.
                    const d = new Date(weekStart(wi + 1)); d.setDate(d.getDate() + di);
                    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    const planDay = planDayFromMarathon(day, PACES);
                    marathonDays.set(date, { workout: planDay?.workout || null, title: marathonTitle(day.session, Number(day.miles) || 0), miles: Number(day.miles) || 0 });
                }));
            } catch { /* no plan on this device */ }
        }
        if (marathonDays.has(date)) return marathonDays.get(date);
    }
    // A coach's plan, or one of their own.
    try {
        const { getActiveProgramEntriesForDate } = await import("./activeProgramSources.js");
        const day = getActiveProgramEntriesForDate(date).map(p => p.entry).find(d => Number(d?.miles) > 0 && !["strength", "cross"].includes(d.type));
        if (day) return { workout: day.workout || null, title: day.session || "", miles: Number(day.miles) || 0 };
    } catch { /* no plans here */ }
    return null;
}

// The COROS run behind a session: its own, the one a log entry was imported from, or for a
// logged run the watch's run that day when the distance agrees (within 20%) or wasn't typed.
function watchRunFor(session) {
    const own = session?.id?.startsWith("c:") ? session.id.slice(2) : session?.corosActivityId;
    if (own) return corosRun(own, session.date);
    if (!/^[lr]:/.test(session?.id || "")) return null;
    const run = corosRunOn(session.date), typed = Number(session.run?.meters) || 0;
    return run && (!typed || Math.abs(run.distance - typed) / typed <= 0.2) ? run : null;
}

/** { run, date, name, workout, sessionId } for js/runShare.js sharePicture. */
export async function runForSession(session) {
    const run = watchRunFor(session) || {
        source: session?.source, date: session?.date, distance: session?.run?.meters, duration: session?.durationSec
    };
    const plan = await planOn(session.date);
    // The plan's workout only judges this run when it's the day's main run (not a 2-mile shakeout).
    const fits = plan && (!plan.miles || !run.distance || run.distance / MILE >= plan.miles * 0.6);
    return {
        run, date: session.date, sessionId: session.id || null, workout: fits ? plan.workout : null,
        name: fits && plan.title ? plan.title : session.title || "Run"
    };
}

/** What Recent Workouts can promise without asking COROS: "reps", "splits" or null. */
export async function cardKindFor(session) {
    if (session?.type !== "run" || !session.id?.startsWith("c:")) return null;
    const entry = lapsOf(session.id.slice(2));
    if (!entry) return null;
    const { run, workout } = await runForSession(session);
    const { mode } = runGraphicModel({ run, entry, workout: hasTargets(workout) ? workout : null });
    return mode === "reps" ? "reps" : mode === "laps" ? "splits" : null;
}

/** Laps for the last `days` days' COROS runs not saved yet, a few a visit. */
export async function prefetchRecentLaps({ today = null, days = 14, max = 4, every = 10 * 60000 } = {}) {
    try {
        const last = Number(localStorage.getItem(PREFETCH_KEY) || 0);
        if (Date.now() - last < every) return false;
        const { isCorosConnected } = await import("./corosClient.js");
        if (!isCorosConnected()) return false;
        const d = new Date();
        const to = today || `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const saved = read("coros-laps", {});
        const todo = runsBetween(read(HISTORY_KEY, null) || emptyHistory(), addDays(to, -(days - 1)), to)
            .filter(r => r.labelId && Number(r.distance) > 800 && !saved[r.labelId])
            .sort((a, b) => b.date.localeCompare(a.date))
            .map(run => ({ date: run.date, run }));
        localStorage.setItem(PREFETCH_KEY, String(Date.now()));
        if (!todo.length) return false;
        const { fetchLaps } = await import("./trendsData.js");
        const got = await fetchLaps(todo, { max });
        if (got) window.dispatchEvent(new CustomEvent("sb:laps-updated"));
        return got;
    } catch { return false; }
}
