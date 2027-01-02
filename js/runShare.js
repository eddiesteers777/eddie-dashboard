/* ==========================================
   Southbound — share a run as the simple picture (js/runGraphic.js)

   Every Share button for a run comes here, so one run always makes the same
   picture: the ⋮ menu (Today, My Plan), Train's Recent Workouts, Featured
   Runs, Analytics' key workouts, the workout page, the "Run saved" toast.

   sharePicture({ run, date, name, workout, sessionId })  opens the dialog.
       run: { labelId?, source?, distance (m), duration (s) }. The plan to
       hold the laps against: the one COROS ran, else `workout`.
   findRun(item)      the day's COROS run already on this device, or null
   checkForRun(item)  asks COROS for it (a run finished a moment ago)
   shareRun(item)     sharePicture for a week item (js/weekModel.js)
========================================== */

import { corosRunOn, lapEntry, ensureLaps } from "./planLaps.js";
import { runGraphicModel } from "./runGraphic.js";
import { openCardDialog } from "./executionShare.js";
import { hasTargets } from "./runCard.js";

export const findRun = item => corosRunOn(item.source.date);

export async function checkForRun(item) {
    const { refreshRecentRuns } = await import("./corosRuns.js");
    await refreshRecentRuns({ force: true });
    return findRun(item);
}

const within = (ms, promise, fallback) => Promise.race([promise, new Promise(resolve => setTimeout(resolve, ms, fallback))]);

async function pictureModel({ run, date, name = "", workout = null }) {
    const watch = run?.labelId && run.source !== "strava";   // only COROS runs have laps here
    const planned = watch ? within(12000, import("./corosPlanDay.js").then(m => m.corosPlanOn(date)), []).catch(() => []) : [];
    if (watch && !lapEntry(run)) await within(12000, ensureLaps([{ date, run }], { max: 1 }), false).catch(() => false);
    const base = { run, entry: watch ? lapEntry(run) : null, date, name };
    for (const p of await planned) {
        const model = runGraphicModel({ ...base, workout: p.workout, name: p.name || name, fromWatch: true });
        if (model.mode === "reps" && hasTargets(p.workout)) return model;
    }
    return runGraphicModel({ ...base, workout: hasTargets(workout) ? workout : null });
}

export function sharePicture({ sessionId = null, ...about }) {
    return openCardDialog(pictureModel(about), { date: about.date, sessionId: sessionId || (about.run?.labelId ? `c:${about.run.labelId}` : null) });
}

export function shareRun(item, run = findRun(item)) {
    return sharePicture({ run, date: item.source.date, name: item.detail || item.title, workout: item.workout });
}
