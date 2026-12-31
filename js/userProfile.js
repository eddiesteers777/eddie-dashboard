/* ==========================================
   Southbound — Account Profile

   The account/role data model described in
   docs/PRODUCT_ARCHITECTURE.md. A profile document gets created the
   first time someone signs in. The approval workflow (Clients ->
   Pending) and the internal nav (js/navAccess.js) both now read it
   -- the nav hides sections a client's role/services don't cover,
   though that's still just a UX simplification, not the real access
   boundary; firestore.rules is what actually enforces anything.

   Critically: role is self-reported and grants nothing by itself.
   isCoachApproved can only ever be flipped by a write from an
   account that is ALREADY isCoachApproved (enforced in
   firestore.rules, not here) -- so a normal user picking "Coach"
   never gains coach access on their own. The very first coach has
   to be bootstrapped manually in the Firebase Console, since by
   definition no approved coach exists yet to approve them.
========================================== */

import { db } from "./firebase.js";
import { waitForUser } from "./auth.js";
import {
    doc, getDoc, setDoc, updateDoc, deleteDoc,
    collection, query, where, getDocs,
    serverTimestamp, deleteField
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

import { cleanServices } from "./services.js";

// The service list lives in js/services.js (pure, shared with the nav,
// Today, emails and the tests).
export { SERVICES } from "./services.js";

function profileDoc(uid) {
    return doc(db, "userProfiles", uid);
}

function clientDirectoryDoc(uid) {
    return doc(db, "clientDirectory", uid);
}

// Never blocks or breaks the profile read: a failed directory save (rules
// not published yet, offline) used to make getMyProfile() fail, and with
// it the account's menu and pages (Phase 11 step 6). The coach's
// Approve / services edits write it too.
function syncDirectoryQuietly(profile) {
    syncClientDirectory(profile).catch(error =>
        console.warn("Southbound: client directory not updated this time.", error?.code || error));
}

async function syncClientDirectory(profile) {
    if (!profile || profile.role !== "client" || profile.isCoachApproved === true) return;
    // Only pending and active accounts belong in the coach's directory.
    if (!["pending", "active"].includes(profile.status)) return;
    const payload = {
        uid: profile.uid,
        displayName: String(profile.displayName || ""),
        email: String(profile.email || ""),
        services: Array.isArray(profile.services) ? [...profile.services] : [],
        status: profile.status,
        updatedAt: serverTimestamp()
    };
    if (profile.status === "pending") {
        payload.requestedServices = Array.isArray(profile.requestedServices) ? [...profile.requestedServices] : [];
        payload.applicationMessage = String(profile.applicationMessage || "");
        payload.applicationSubmittedAt = profile.applicationSubmittedAt || null;
    }
    await setDoc(clientDirectoryDoc(profile.uid), payload);
}

// Creates this user's profile the first time it's missing (new
// sign-in), otherwise just returns the existing one. Always starts
// unapproved and pending -- see firestore.rules for why a create
// can't set anything else.
// This account's own profile, read once per page load and shared by every
// caller (loadHeader's ensureProfile + nav access, the pages that check
// the role). A write to it here clears the copy.
let myProfile = null;
function forgetMyProfile() { myProfile = null; }

async function pendingInvite(uid) {
    try {
        const { START_PENDING_KEY, cleanStart } = await import("./startFlow.js");
        const stash = JSON.parse(localStorage.getItem(START_PENDING_KEY) || "null");
        const answers = stash?.uid === uid ? cleanStart(stash.answers) : {};
        return answers.by && answers.by !== uid ? { by: answers.by, from: answers.from } : null;
    } catch { return null; }
}

export async function ensureProfile() {
    const user = await waitForUser();
    if (!user) return null;

    const ref = profileDoc(user.uid);
    const existing = await getMyProfile();
    if (existing) return existing;
    forgetMyProfile();

    const profile = {
        uid: user.uid,
        role: "client",
        isCoachApproved: false,
        status: "pending",
        services: [],
        displayName: user.displayName || "",
        email: user.email || "",
        createdAt: serverTimestamp()
    };
    // Came through another coach's invite link (js/startFlow.js): Eddie sees it when he approves them.
    const invite = await pendingInvite(user.uid);
    if (invite) profile.invitedBy = invite.by;
    await setDoc(ref, profile);
    forgetMyProfile();
    syncDirectoryQuietly(profile);
    // The coach hears about a new sign-up; sign-in never waits on the email.
    import("./emailNotify.js").then(m => m.sendSignupEmail({ name: profile.displayName, email: profile.email, invitedBy: invite?.from || "" })).catch(() => {});
    return profile;
}

export async function getMyProfile() {
    if (!myProfile) {
        myProfile = (async () => {
            const user = await waitForUser();
            if (!user) return null;
            const snap = await getDoc(profileDoc(user.uid));
            if (!snap.exists()) return null;
            const profile = { uid: user.uid, ...snap.data() };
            syncDirectoryQuietly(profile);
            return profile;
        })();
        // A failed read (offline, rules) is tried again next time.
        myProfile.catch(forgetMyProfile);
    }
    return myProfile;
}

export async function getProfile(uid) {
    const snap = await getDoc(profileDoc(uid));
    return snap.exists() ? { uid, ...snap.data() } : null;
}

export async function isApprovedCoach() {
    const profile = await getMyProfile();
    return Boolean(profile?.isCoachApproved);
}

// ---- Coach-side approval (all writes here rely on firestore.rules
// actually enforcing that the caller is already isCoachApproved --
// these functions don't check that themselves, same as every other
// write in this app trusts the deployed rules as the real boundary) ----

export async function listPendingProfiles() {
    const user = await waitForUser();
    if (!user) return [];
    const snap = await getDocs(query(collection(db, "clientDirectory"), where("status", "==", "pending")));
    return snap.docs
        .map(d => ({ uid: d.id, ...d.data() }))
        .filter(p => p.uid !== user.uid);
}

// The main approval action: activates the account as a client with
// whichever services the coach granted. Never touches
// isCoachApproved -- promoting someone to coach is a separate,
// deliberate action (see makePendingCoach) so it can't happen by
// accident while approving an ordinary client.
export async function approveClient(uid, services, identity = {}) {
    const cleanServices = Array.isArray(services) ? [...services] : [];
    await updateDoc(profileDoc(uid), {
        status: "active",
        services: cleanServices,
        approvedAt: serverTimestamp()
    });
    await setDoc(clientDirectoryDoc(uid), {
        uid,
        displayName: String(identity.displayName || ""),
        email: String(identity.email || ""),
        services: cleanServices,
        status: "active",
        updatedAt: serverTimestamp()
    });
}

// Change what an approved client has (their menu follows it: js/navAccess.js).
export async function setClientServices(uid, services) {
    const clean = cleanServices(services);
    await updateDoc(profileDoc(uid), { services: clean });
    const directory = await getDoc(clientDirectoryDoc(uid));
    if (directory.exists() && directory.data().status === "active") {
        const data = directory.data();
        await setDoc(clientDirectoryDoc(uid), {
            uid,
            displayName: String(data.displayName || ""),
            email: String(data.email || ""),
            services: clean,
            status: "active",
            updatedAt: serverTimestamp()
        });
    }
}

export async function denyProfile(uid) {
    await updateDoc(profileDoc(uid), { status: "archived" });
    await deleteDoc(clientDirectoryDoc(uid));
}

// Admin only (the rules enforce it): make an account an admin, online or
// soccer coach, or ("none") take coach access away again. The person keeps
// their account, their services and their own coach link.
export async function setCoachScope(uid, scope) {
    if (scope === "none") {
        // Their players first: a link alone still opens a player's record.
        const { removeCoachAccess } = await import("./camps.js");
        await removeCoachAccess(uid);
        await updateDoc(profileDoc(uid), { role: "client", isCoachApproved: false, coachScope: deleteField() });
        return;
    }
    if (!["admin", "online", "soccer"].includes(scope)) throw new Error("unknown-scope");
    // The clientDirectory doc stays: they remain normal clients of Eddie too.
    await updateDoc(profileDoc(uid), { role: "coach", isCoachApproved: true, coachScope: scope, status: "active" });
}

// A pending account becomes a coach with the role the admin picked. Their
// waiting entry goes, so they leave the Pending list.
export async function makePendingCoach(uid, scope) {
    await setCoachScope(uid, scope);
    await deleteDoc(clientDirectoryDoc(uid));
}

// ---- Guest application (public site) ----

// A guest fills this in on apply.html after signing in. It writes
// onto their OWN profile (their "self" fields -- requestedServices,
// applicationMessage -- are separate from the coach-granted
// `services` field, so applying never grants anything by itself; it
// only tells the coach what to look at in the Pending tab). Allowed
// by the existing self-update rule since it never touches
// isCoachApproved or status.
export async function submitApplication(requestedServices, message) {
    const user = await waitForUser();
    if (!user) throw new Error("not-signed-in");
    await ensureProfile();
    await updateDoc(profileDoc(user.uid), {
        requestedServices: requestedServices || [],
        applicationMessage: message || "",
        applicationSubmittedAt: serverTimestamp()
    });
    forgetMyProfile();
    await getMyProfile();   // re-reads and refreshes the directory entry
}

// "Last in the app" for the coach (the Client Hub, "Hasn't opened the app
// in N days"). At most once every 6 hours per device; the rules only
// accept the server's clock. Never blocks or fails anything.
const LAST_SEEN_KEY = "sb-last-seen-ping";
export async function touchLastSeen() {
    try {
        const last = Number(localStorage.getItem(LAST_SEEN_KEY) || 0);
        if (Date.now() - last < 6 * 3600 * 1000) return false;
        const user = await waitForUser();
        if (!user) return false;
        await updateDoc(doc(db, "userProfiles", user.uid), { lastSeenAt: serverTimestamp() });
        localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
        return true;
    } catch {
        return false;
    }
}
