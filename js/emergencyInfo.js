/* ==========================================
   Southbound — emergency info for one player (pure)

   Who to call first and what to know, from the client profile
   (js/clientRecordSchema.js). Nothing new is stored. The sheet is
   js/emergencySheet.js. Unit-tested in tests/coachExtras.test.mjs.
========================================== */

import { healthYeses } from "./clientRecordSchema.js";
import { isNoneAnswer } from "./intakeFlow.js";

const text = v => String(v || "").trim();
// "None", "n/a", "No injuries": an answer, but nothing to warn about.
const nothing = v => isNoneAnswer(text(v)) || /^(no|none|nope|n\/?a|nothing|no injuries|none right now)\.?$/i.test(text(v));
export const telHref = phone => { const t = text(phone).replace(/(?!^\+)[^\d]/g, ""); return t.replace(/\D/g, "").length >= 7 ? `tel:${t}` : ""; };

// { calls: [{ who, role, phone, href }], know: [text], filled }
export function emergencyInfo(record) {
    const r = record || {}, calls = [];
    const add = (who, role, phone) => {
        const p = text(phone), href = telHref(p);
        if ((who || p) && !(href && calls.some(c => c.href === href))) calls.push({ who: text(who) || role, role: text(who) ? role : "", phone: p, href });
    };
    if (text(r.emergencyName) || text(r.emergencyPhone)) add(r.emergencyName, text(r.emergencyRelation) || "Emergency contact", r.emergencyPhone);
    if (r.whoTrains !== "child" && (text(r.guardianName) || text(r.guardianPhone))) add(r.guardianName, "Parent or guardian", r.guardianPhone);
    if (text(r.phone)) add("", r.whoTrains === "child" ? "Parent who signed up" : "Player's own phone", r.phone);
    const know = [
        text(r.injuries) && !nothing(r.injuries) ? `Injuries or limits: ${text(r.injuries)}` : "",
        healthYeses(r).length ? `Health check, said yes to: ${healthYeses(r).join(", ")}` : "",
        text(r.healthNote) && !nothing(r.healthNote) ? `Their note: ${text(r.healthNote)}` : ""
    ].filter(Boolean);
    return { calls, know, answered: Number(r.healthCheckedAt) > 0, filled: calls.some(c => c.href) };
}
