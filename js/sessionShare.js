/* ==========================================
   Southbound — share a completed session as an image

   shareSession(session): a run opens the simple picture (js/runShare.js);
   a strength workout or a cross-training session its own card
   (js/executionShare.js sessionCardModel), in the person's Strength unit.
   Both use the one share dialog. Shares and saves are noted on the session
   (workout-shares).
========================================== */

import { sessionCardModel, openCardDialog } from "./executionShare.js";

function unit() {
    try { return JSON.parse(localStorage.getItem("strength-settings") || "null")?.unit === "kg" ? "kg" : "lb"; }
    catch { return "lb"; }
}

export function shareSession(session) {
    // A run: the simple picture every run gets (js/runShare.js).
    if (session?.type === "run") {
        return Promise.all([import("./runCardData.js"), import("./runShare.js")])
            .then(async ([data, share]) => share.sharePicture(await data.runForSession(session)));
    }
    let model = null;
    try { model = sessionCardModel(session, { unit: unit() }); } catch { model = null; }
    return openCardDialog(model, { date: session?.date, sessionId: session?.id || null });
}
