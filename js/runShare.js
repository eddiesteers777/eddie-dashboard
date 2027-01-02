/* ==========================================
   Southbound — Share workout, from a run's ⋮ menu

   findRun(item)      the day's COROS run already on this device, or null
   checkForRun(item)  asks COROS for it (a run finished a moment ago)
   shareRun(item)     opens the share dialog with the simple graphic
                      (js/runGraphic.js). The plan to hold the laps against:
                      the one COROS ran, else the plan day's own steps.
   item: js/weekModel.js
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

async function modelFor(item, run) {
    const date = item.source.date;
    const planned = within(12000, import("./corosPlanDay.js").then(m => m.corosPlanOn(date)), []).catch(() => []);
    if (!lapEntry(run)) await within(12000, ensureLaps([{ date, run }], { max: 1 }), false).catch(() => false);
    const base = { run, entry: lapEntry(run), date, name: item.detail || item.title };
    for (const p of await planned) {
        const model = runGraphicModel({ ...base, workout: p.workout, name: p.name || base.name, fromWatch: true });
        if (model.mode === "reps" && hasTargets(p.workout)) return model;
    }
    return runGraphicModel({ ...base, workout: hasTargets(item.workout) ? item.workout : null });
}

export function shareRun(item, run = findRun(item)) {
    return openCardDialog(modelFor(item, run), { date: item.source.date, sessionId: `c:${run.labelId}` });
}
