/* ==========================================
   Southbound — does a planned workout have something to check a lap against?
   (pure; a pace, a rep time, an effort word or a mixed repeat)
   The picture a run gets from it: js/runGraphic.js, opened by js/runShare.js.
========================================== */

export function hasTargets(workout) {
    return Boolean(workout?.sets?.some(s => s.pace || s.repTime || s.parts || (s.effort && s.effort !== "easy" && s.effort !== "recovery")));
}
