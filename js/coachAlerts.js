/* ==========================================
   Southbound — where a coach's alerts go

   Eddie's alerts use the "Coach alert" email, whose address lives inside
   EmailJS. Every other coach (a Soccer or Online role) keeps their own
   address on their availability doc (coachAvailability/{coach}.alertEmail),
   which only they write and only their linked clients read, so a request,
   a message or a pain flag from their client goes to them. js/emailNotify.js
   asks alertEmailOf; no address means Eddie gets it, as before.
========================================== */

import { db } from "./firebase.js";
import { deleteField, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { waitForUser } from "./auth.js";
import { withTimeout } from "./syncTimeout.js";

const KEY = "sb-coach-alerts";   // what this device last saved, so it writes once
const refOf = uid => doc(db, "coachAvailability", uid);
export const looksLikeEmail = v => typeof v === "string" && v.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

// A coach opened the app: keep their address current. An admin has none here.
export async function keepAlertEmail(access) {
    const user = await waitForUser();
    if (!user || !access?.isCoach || access.source === "fallback") return;
    const own = ["online", "soccer"].includes(access.coachScope) && looksLikeEmail(user.email) ? user.email : "";
    const mark = `${user.uid}:${own ? "own" : "eddie"}`;
    if (localStorage.getItem(KEY) === mark) return;
    if (own) await setDoc(refOf(user.uid), { alertEmail: own }, { merge: true });
    else if ((await getDoc(refOf(user.uid))).data()?.alertEmail) await setDoc(refOf(user.uid), { alertEmail: deleteField() }, { merge: true });
    localStorage.setItem(KEY, mark);
}

// "" = send it to Eddie. Never throws, never waits long.
export async function alertEmailOf(coachUid) {
    try {
        const email = (await withTimeout(getDoc(refOf(coachUid)), 5000, "alert-email")).data()?.alertEmail;
        return looksLikeEmail(email) ? email : "";
    } catch { return ""; }
}
