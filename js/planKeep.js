/* ==========================================
   Southbound — keep a plan as written when it's resumed (pure)

   Activating or resuming a Training Plan used to rebuild it from its
   settings every time, which wiped any day changed by hand or pushed
   from a chat (Eddie, 2026-12-13). A plan marked keepAsWritten (a plan
   pushed by the My Plan connector, or one edited through it), or one with
   a day edited in the app, keeps its stored weeks; any other plan is
   still built from its settings.
   Unit-tested in tests/planKeep.test.mjs.
========================================== */

/** True when the stored weeks are the plan and must not be rebuilt:
 *  it is marked keepAsWritten, or a day in it was edited in the app. */
export function keepsAsWritten(plan) {
    const weeks = plan?.generatedPlan?.weeks;
    if (!weeks?.length) return false;
    return Boolean(plan.keepAsWritten) || weeks.some(w => (w.days || []).some(d => d?.edited));
}

/** True for a whole plan pushed from a chat (its lifts are on its days, not the Strength plan). */
export function isPushedPlan(plan) {
    return plan?.origin === "pushed";
}

/**
 * What Activate puts on the calendar: the stored plan when it is kept as
 * written, otherwise a fresh build from its settings with `generate`.
 * -> { generatedPlan, warnings, kept }
 */
export function planForActivation(plan, generate) {
    if (keepsAsWritten(plan)) return { generatedPlan: plan.generatedPlan, warnings: [], kept: true };
    const built = generate(plan?.settings || {});
    return { generatedPlan: built.generatedPlan, warnings: built.warnings || [], kept: false };
}
