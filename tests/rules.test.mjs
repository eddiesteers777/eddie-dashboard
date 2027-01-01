// Firestore security rules tests. Run with `npm run test:rules`, which
// starts the local Firestore emulator and runs this file against
// firestore.rules. Every attack from the security review has a test
// here, next to the legitimate flow it must not break.
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
    initializeTestEnvironment, assertFails, assertSucceeds
} from "@firebase/rules-unit-testing";
import {
    doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch,
    collection, getDocs, query, where, serverTimestamp, Timestamp, deleteField, arrayUnion
} from "firebase/firestore";

let env;
const DAY = 24 * 60 * 60 * 1000;

before(async () => {
    env = await initializeTestEnvironment({
        projectId: "demo-eddie",
        firestore: { rules: readFileSync("firestore.rules", "utf8") }
    });
});

after(async () => {
    await env?.cleanup();
});

beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "userProfiles/coach"), { uid: "coach", role: "coach", isCoachApproved: true, status: "active", services: [], displayName: "Coach One", email: "coach@example.com" });
        await setDoc(doc(db, "userProfiles/coach2"), { uid: "coach2", role: "coach", isCoachApproved: true, status: "active", services: [], displayName: "Coach Two", email: "coach2@example.com" });
        await setDoc(doc(db, "userProfiles/client"), { uid: "client", role: "client", isCoachApproved: false, status: "active", services: ["online_coaching"], email: "client@example.com", displayName: "Cam Client" });
        await setDoc(doc(db, "clientDirectory/client"), {
            uid: "client", displayName: "Cam Client", email: "client@example.com",
            services: ["online_coaching"], status: "active", updatedAt: Timestamp.now()
        });
        await setDoc(doc(db, "userProfiles/stranger"), { uid: "stranger", role: "client", isCoachApproved: false, status: "pending", services: [] });
        await setDoc(doc(db, "clientDirectory/stranger"), {
            uid: "stranger", displayName: "Pending Client", email: "pending@example.com",
            services: [], status: "pending", requestedServices: ["running"],
            applicationMessage: "I want coaching.", applicationSubmittedAt: Timestamp.now(),
            updatedAt: Timestamp.now()
        });
        await setDoc(doc(db, "clientRecords/client"), {
            clientUid: "client",
            updatedBy: "client",
            updatedAt: Timestamp.now(),
            whoTrains: "",
            primarySport: "",
            yearsRunning: "",
            runStart: "",
            strengthExperience: "",
            availabilityDays: [],
            timeOfDay: [],
            sessionLength: "",
            trainWhere: [],
            equipment: [],
            soccerPosition: "",
            soccerLevel: "",
            strongFoot: "",
            yearsPlaying: "",
            eventType: "",
            targetDate: "",
            feedbackStyle: "",
            obstacle: "",
            injuryAreas: [],
            injuryStatus: "",
            healthFlags: ""
        });
        await setDoc(doc(db, "inviteCodes/GOOD01"), { clientUid: "client", clientName: "Cam", clientEmail: "client@example.com", createdAt: Timestamp.now() });
        await setDoc(doc(db, "inviteCodes/OLD001"), { clientUid: "client", clientName: "Cam", clientEmail: "client@example.com", createdAt: Timestamp.fromMillis(Date.now() - 8 * DAY) });
        await setDoc(doc(db, "inviteCodes/OTHER1"), { clientUid: "other", clientName: "Oz", clientEmail: "", createdAt: Timestamp.now() });
        await setDoc(doc(db, "sharedPlans/client"), { trainingPrograms: [] });
    });
});

const as = uid => env.authenticatedContext(uid).firestore();

function redeem(db, coachUid, clientUid, code) {
    const batch = writeBatch(db);
    batch.set(doc(db, `coachLinks/${coachUid}_${clientUid}`), {
        coachUid,
        coachName: coachUid === "coach2" ? "Coach Two" : "Coach One",
        coachEmail: coachUid === "coach2" ? "coach2@example.com" : "coach@example.com",
        clientUid,
        clientName: "Cam Client",
        clientEmail: "client@example.com",
        inviteCode: code,
        linkedAt: serverTimestamp()
    });
    batch.delete(doc(db, `inviteCodes/${code}`));
    return batch.commit();
}

async function seedLinkAndBooking() {
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "coachLinks/coach_client"), { coachUid: "coach", clientUid: "client", inviteCode: "USED01" });
        await setDoc(doc(db, "bookingRequests/b1"), {
            coachUid: "coach", clientUid: "client", status: "requested", coachNote: "",
            dates: ["2026-10-01"], startTime: "09:00", endTime: "10:00", slotId: "s1"
        });
        await setDoc(doc(db, "checkins/client_2026-09-21"), {
            clientUid: "client", coachUid: "coach", weekOf: "2026-09-21",
            rating: 4, notes: "good week", status: "submitted", coachFeedback: ""
        });
    });
}

// ---- Forged coach links (critical) ----

test("a stranger cannot create a coach link to someone without an invite code", async () => {
    await assertFails(setDoc(doc(as("stranger"), "coachLinks/stranger_client"), { coachUid: "stranger", clientUid: "client" }));
});

test("even an approved coach cannot create a link without burning a code", async () => {
    await assertFails(setDoc(doc(as("coach"), "coachLinks/coach_client"), { coachUid: "coach", clientUid: "client", inviteCode: "GOOD01" }));
});

test("an unapproved account cannot redeem a valid code", async () => {
    await assertFails(redeem(as("stranger"), "stranger", "client", "GOOD01"));
});

test("client directory rejects forged identity, access fields, and inactive promotion", async () => {
    await assertFails(setDoc(doc(as("stranger"), "clientDirectory/stranger"), {
        uid: "stranger", displayName: "Pending Client", email: "pending@example.com",
        services: ["running"], status: "active", isCoachApproved: true, updatedAt: serverTimestamp()
    }));
    await assertFails(setDoc(doc(as("coach"), "clientDirectory/fake"), {
        uid: "fake", displayName: "Fake", email: "fake@example.com",
        services: [], status: "active", updatedAt: serverTimestamp()
    }));
    await assertFails(updateDoc(doc(as("stranger"), "clientDirectory/stranger"), {
        status: "active", updatedAt: serverTimestamp()
    }));
});

test("an active client can repair a missing directory projection using the app's write shape", async () => {
    await env.withSecurityRulesDisabled(async ctx => {
        await deleteDoc(doc(ctx.firestore(), "clientDirectory/client"));
    });

    await assertSucceeds(setDoc(doc(as("client"), "clientDirectory/client"), {
        uid: "client",
        displayName: "Cam Client",
        email: "client@example.com",
        services: ["online_coaching"],
        status: "active",
        updatedAt: serverTimestamp()
    }));

    await assertSucceeds(getDoc(doc(as("coach"), "clientDirectory/client")));
});

test("an approved coach can directly assign an active client without an invite", async () => {
    const db = as("coach");

    // Before the relationship exists, the client's coaching profile is private.
    await assertFails(getDoc(doc(db, "clientRecords/client")));

    const link = doc(db, "coachLinks/coach_client");
    // Reading a link that doesn't exist yet is refused (the rule reads the
    // stored doc), so assignClient must write without checking first: that
    // pre-read made every assignment fail on the live site (2026-10-03).
    // (The admin coach may read any link since 2026-11-15, so this pre-read is
    // allowed for the admin and returns "missing"; a scoped coach still fails.)
    assert.equal((await getDoc(link)).exists(), false);
    await assertSucceeds(setDoc(link, {
        coachUid: "coach",
        coachName: "Coach One",
        coachEmail: "coach@example.com",
        clientUid: "client",
        clientName: "Cam Client",
        clientEmail: "client@example.com",
        inviteCode: "",
        linkedAt: serverTimestamp()
    }));

    await assertSucceeds(getDoc(link));
    // Assigning again is refused (links are never updated); the app then
    // tells "already your client" apart by listing its links.
    await assertFails(setDoc(link, {
        coachUid: "coach", coachName: "Coach One", coachEmail: "coach@example.com",
        clientUid: "client", clientName: "Cam Client", clientEmail: "client@example.com",
        inviteCode: "", linkedAt: serverTimestamp()
    }));
    // The new relationship immediately unlocks the existing Client Hub profile boundary.
    await assertSucceeds(getDoc(doc(db, "clientRecords/client")));
});

test("direct assignment still supports multiple coaches for one client", async () => {
    await assertSucceeds(setDoc(doc(as("coach"), "coachLinks/coach_client"), {
        coachUid: "coach",
        coachName: "Coach One",
        coachEmail: "coach@example.com",
        clientUid: "client",
        clientName: "Cam Client",
        clientEmail: "client@example.com",
        inviteCode: "",
        linkedAt: serverTimestamp()
    }));

    await assertSucceeds(setDoc(doc(as("coach2"), "coachLinks/coach2_client"), {
        coachUid: "coach2",
        coachName: "Coach Two",
        coachEmail: "coach2@example.com",
        clientUid: "client",
        clientName: "Cam Client",
        clientEmail: "client@example.com",
        inviteCode: "",
        linkedAt: serverTimestamp()
    }));

    await assertSucceeds(getDoc(doc(as("coach"), "coachLinks/coach_client")));
    await assertSucceeds(getDoc(doc(as("coach2"), "coachLinks/coach2_client")));
    await assertSucceeds(getDoc(doc(as("client"), "coachLinks/coach_client")));
    await assertSucceeds(getDoc(doc(as("client"), "coachLinks/coach2_client")));
});

test("direct assignment refuses pending clients, coach accounts, self-links, fake invites, and unapproved coaches", async () => {
    const direct = (db, coachUid, clientUid, extra = {}) => setDoc(
        doc(db, "coachLinks/" + coachUid + "_" + clientUid),
        {
            coachUid,
            coachName: coachUid === "coach2" ? "Coach Two" : "Coach One",
            coachEmail: coachUid === "coach2" ? "coach2@example.com" : "coach@example.com",
            clientUid,
            clientName: clientUid === "client" ? "Cam Client" : "Other",
            clientEmail: clientUid === "client" ? "client@example.com" : "",
            inviteCode: "",
            linkedAt: serverTimestamp(),
            ...extra
        }
    );

    // Pending "stranger" is not an assignable active client.
    await assertFails(direct(as("coach"), "coach", "stranger"));

    // Another approved coach account is not a client.
    await assertFails(direct(as("coach"), "coach", "coach2"));

    // A coach cannot assign themselves.
    await assertFails(direct(as("coach"), "coach", "coach"));

    // An arbitrary non-empty invite string does not bypass the real invite path.
    await assertFails(direct(as("coach"), "coach", "client", { inviteCode: "FAKE01" }));

    // The relationship identity must match the authoritative client profile.
    await assertFails(direct(as("coach"), "coach", "client", { clientName: "Forged Name" }));

    // Extra fields cannot be smuggled into the relationship document.
    await assertFails(direct(as("coach"), "coach", "client", { extra: "not-allowed" }));

    // The admin assigns to a real, approved coach only.
    await assertFails(direct(as("coach"), "ghost", "client"));

    // Unapproved accounts cannot use direct assignment.
    await assertFails(direct(as("stranger"), "stranger", "client"));
});

test("an approved coach redeems a valid code atomically, and only once", async () => {
    await assertSucceeds(redeem(as("coach"), "coach", "client", "GOOD01"));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedPlans/client")));
    await env.withSecurityRulesDisabled(async ctx => {
        const code = await getDoc(doc(ctx.firestore(), "inviteCodes/GOOD01"));
        if (code.exists()) throw new Error("code should have been burned");
    });
    await assertFails(redeem(as("coach"), "coach", "client", "GOOD01"));
});

test("an expired code cannot be redeemed", async () => {
    await assertFails(redeem(as("coach"), "coach", "client", "OLD001"));
});

test("a code from one client cannot link a coach to a different client", async () => {
    await assertFails(redeem(as("coach"), "coach", "client", "OTHER1"));
});

test("without a link, nobody else can read a client's shared plans", async () => {
    await assertFails(getDoc(doc(as("stranger"), "sharedPlans/client")));
    await assertFails(getDoc(doc(as("coach"), "sharedPlans/client")));
    await assertSucceeds(getDoc(doc(as("client"), "sharedPlans/client")));
});

// ---- Wearable sharing consent (Phase 7) ----

test("wearable sharing: only a linked client can create and control their consent", async () => {
    await seedLinkAndBooking();
    const id = "coach_client";
    const base = {
        version: 1,
        coachUid: "coach",
        clientUid: "client",
        status: "active",
        permissions: { activity: true, performance: true, recovery: false },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    };
    const ref = doc(as("client"), "wearableShares/" + id);
    // Not there yet: even the client's own read is refused, so
    // saveWearableShare treats a refused read as "first share".
    await assertFails(getDoc(ref));
    await assertSucceeds(setDoc(ref, base, { merge: true }));
    await assertSucceeds(getDoc(doc(as("coach"), "wearableShares/" + id)));
    await assertSucceeds(getDoc(doc(as("client"), "wearableShares/" + id)));

    await assertSucceeds(updateDoc(ref, {
        permissions: { activity: true, performance: false, recovery: true },
        status: "active",
        updatedAt: serverTimestamp()
    }));
    await assertSucceeds(updateDoc(ref, {
        permissions: { activity: false, performance: false, recovery: false },
        status: "revoked",
        updatedAt: serverTimestamp()
    }));

    const coachRef = doc(as("coach"), "wearableShares/" + id);
    await assertFails(updateDoc(coachRef, { permissions: { activity: true, performance: true, recovery: true }, updatedAt: serverTimestamp(), status: "active" }));
    await assertFails(deleteDoc(coachRef));

    await assertFails(getDoc(doc(as("stranger"), "wearableShares/" + id)));
    await assertFails(setDoc(doc(as("stranger"), "wearableShares/" + id), { ...base, clientUid: "stranger" }));

    await assertFails(setDoc(doc(as("client"), "wearableShares/other_client"), { ...base, coachUid: "coach2", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { coachUid: "coach2", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));

    await assertFails(setDoc(doc(as("client"), "wearableShares/bad1"), { ...base, permissions: { activity: true, performance: false, recovery: false, extra: true }, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as("client"), "wearableShares/bad2"), { ...base, status: "active", permissions: { activity: false, performance: false, recovery: false }, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as("client"), "wearableShares/bad3"), { ...base, status: "revoked", permissions: { activity: true, performance: false, recovery: false }, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
});

test("shared COROS activity: coach access follows Training activity consent", async () => {
    await seedLinkAndBooking();
    const shareRef = doc(as("client"), "wearableShares/coach_client");
    const activityRef = doc(as("client"), "sharedWearableActivity/coach_client");
    const consent = {
        version: 1,
        coachUid: "coach",
        clientUid: "client",
        status: "active",
        permissions: { activity: true, performance: false, recovery: false },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    };
    await assertSucceeds(setDoc(shareRef, consent));

    const activity = {
        version: 1,
        source: "coros",
        coachUid: "coach",
        clientUid: "client",
        windowFrom: "2026-09-03",
        windowTo: "2026-09-30",
        summary: { runCount: 4, distanceMiles: 24.2, durationSeconds: 12900 },
        recentRuns: [
            { date: "2026-09-29", startTime: "", distanceMiles: 6.1, durationSeconds: 3300 }
        ],
        updatedAt: serverTimestamp()
    };
    await assertSucceeds(setDoc(activityRef, activity));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedWearableActivity/coach_client")));
    await assertSucceeds(getDoc(activityRef));
    await assertFails(getDoc(doc(as("stranger"), "sharedWearableActivity/coach_client")));
    await assertFails(updateDoc(doc(as("coach"), "sharedWearableActivity/coach_client"), {
        summary: { runCount: 99, distanceMiles: 999, durationSeconds: 1 }, updatedAt: serverTimestamp()
    }));
    await assertFails(updateDoc(activityRef, {
        recentRuns: [{ date: "2026-09-29", startTime: "", distanceMiles: 6, durationSeconds: 3000, secret: "nope" }],
        updatedAt: serverTimestamp()
    }));

    // Performance-only consent must not expose an activity projection.
    await assertSucceeds(updateDoc(shareRef, {
        status: "active",
        permissions: { activity: false, performance: true, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertFails(getDoc(doc(as("coach"), "sharedWearableActivity/coach_client")));
    await assertFails(setDoc(activityRef, activity));

    // Re-enabling Training activity restores the coach's read/write path.
    await assertSucceeds(updateDoc(shareRef, {
        status: "active",
        permissions: { activity: true, performance: true, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertSucceeds(updateDoc(activityRef, {
        summary: { runCount: 5, distanceMiles: 29.2, durationSeconds: 15900 },
        recentRuns: [],
        updatedAt: serverTimestamp()
    }));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedWearableActivity/coach_client")));

    // Revoking all wearable sharing removes the coach's read path.
    await assertSucceeds(updateDoc(shareRef, {
        status: "revoked",
        permissions: { activity: false, performance: false, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertFails(getDoc(doc(as("coach"), "sharedWearableActivity/coach_client")));
    await assertSucceeds(deleteDoc(activityRef));
    await assertFails(getDoc(activityRef));
});

test("shared COROS performance: coach access follows Performance consent", async () => {
    await seedLinkAndBooking();
    const shareRef = doc(as("client"), "wearableShares/coach_client");
    const performanceRef = doc(as("client"), "sharedWearablePerformance/coach_client");

    await assertSucceeds(setDoc(shareRef, {
        version: 1,
        coachUid: "coach",
        clientUid: "client",
        status: "active",
        permissions: { activity: false, performance: true, recovery: false },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    }));

    const performance = {
        version: 1,
        source: "coros",
        coachUid: "coach",
        clientUid: "client",
        windowFrom: "2026-09-03",
        windowTo: "2026-09-30",
        summary: {
            runCount: 5,
            averagePaceSecondsPerMile: 522,
            averageHeartRate: 151,
            bestPaceSecondsPerMile: 475,
            bestPaceDistanceMiles: 5.1,
            vo2Max: 55.2,
            thresholdPaceSecondsPerMile: 450,
            marathonPrediction: "3:10:00",
            trainingLoadRatio: 1.12,
            shortTermLoad: 410,
            longTermLoad: 385
        },
        recentRuns: [
            {
                date: "2026-09-29",
                startTime: "",
                distanceMiles: 6.1,
                durationSeconds: 3180,
                paceSecondsPerMile: 521,
                avgHeartRate: 154
            }
        ],
        updatedAt: serverTimestamp()
    };

    await assertSucceeds(setDoc(performanceRef, performance));
    await assertSucceeds(getDoc(doc(as("client"), "sharedWearablePerformance/coach_client")));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedWearablePerformance/coach_client")));
    await assertFails(getDoc(doc(as("stranger"), "sharedWearablePerformance/coach_client")));
    await assertFails(updateDoc(performanceRef, { secret: "nope", updatedAt: serverTimestamp() }));

    // Activity-only consent must not expose Performance.
    await assertSucceeds(updateDoc(shareRef, {
        status: "active",
        permissions: { activity: true, performance: false, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertFails(getDoc(doc(as("coach"), "sharedWearablePerformance/coach_client")));
    await assertFails(setDoc(performanceRef, performance));

    // Re-enabling Performance restores the coach read/write boundary.
    await assertSucceeds(updateDoc(shareRef, {
        status: "active",
        permissions: { activity: true, performance: true, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertSucceeds(updateDoc(performanceRef, {
        summary: { ...performance.summary, runCount: 6 },
        updatedAt: serverTimestamp()
    }));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedWearablePerformance/coach_client")));

    // Revoking wearable sharing removes the coach's read path.
    await assertSucceeds(updateDoc(shareRef, {
        status: "revoked",
        permissions: { activity: false, performance: false, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertFails(getDoc(doc(as("coach"), "sharedWearablePerformance/coach_client")));
    await assertSucceeds(deleteDoc(performanceRef));
    await assertFails(getDoc(performanceRef));
});

test("shared COROS recovery: coach access follows Recovery consent", async () => {
    await seedLinkAndBooking();
    const shareRef = doc(as("client"), "wearableShares/coach_client");
    const recoveryRef = doc(as("client"), "sharedWearableRecovery/coach_client");

    await assertSucceeds(setDoc(shareRef, {
        version: 1,
        coachUid: "coach",
        clientUid: "client",
        status: "active",
        permissions: { activity: false, performance: false, recovery: true },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    }));

    const recovery = {
        version: 1,
        source: "coros",
        coachUid: "coach",
        clientUid: "client",
        windowFrom: "2026-09-03",
        windowTo: "2026-09-30",
        summary: {
            daysWithData: 2,
            averageSleepScore: 85,
            averageAsleepMinutes: 435,
            averageHrv: 77,
            averageRestingHeartRate: 49,
            averageStress: 28,
            averageRecoveryPercent: 76,
            latestSleepScore: 88,
            latestAsleepMinutes: 450,
            latestHrv: 81,
            latestRestingHeartRate: 48,
            latestRecoveryPercent: 76,
            latestRecoveryStatus: "Moderate training recommended",
            latestRecoveryHours: 34
        },
        recentDays: [{
            date: "2026-09-29",
            sleepScore: 88,
            asleepMinutes: 450,
            hrvAvg: 81,
            hrvStatus: "Normal",
            restingHeartRate: 48,
            stressAvg: 25,
            stressLevel: "Relaxed",
            recoveryPercent: 76,
            recoveryStatus: "Moderate training recommended",
            recoveryHours: 34
        }],
        updatedAt: serverTimestamp()
    };

    await assertSucceeds(setDoc(recoveryRef, recovery));
    await assertSucceeds(getDoc(doc(as("client"), "sharedWearableRecovery/coach_client")));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedWearableRecovery/coach_client")));
    await assertFails(getDoc(doc(as("stranger"), "sharedWearableRecovery/coach_client")));
    await assertFails(updateDoc(recoveryRef, {
        recentDays: [{ ...recovery.recentDays[0], secret: "nope" }],
        updatedAt: serverTimestamp()
    }));

    // Activity + Performance consent without Recovery must not expose Recovery.
    await assertSucceeds(updateDoc(shareRef, {
        status: "active",
        permissions: { activity: true, performance: true, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertFails(getDoc(doc(as("coach"), "sharedWearableRecovery/coach_client")));
    await assertFails(setDoc(recoveryRef, recovery));

    // Re-enabling Recovery restores the coach read/write boundary.
    await assertSucceeds(updateDoc(shareRef, {
        status: "active",
        permissions: { activity: true, performance: true, recovery: true },
        updatedAt: serverTimestamp()
    }));
    await assertSucceeds(updateDoc(recoveryRef, {
        summary: { ...recovery.summary, daysWithData: 3 },
        updatedAt: serverTimestamp()
    }));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedWearableRecovery/coach_client")));

    // Revoking wearable sharing removes the coach read path.
    await assertSucceeds(updateDoc(shareRef, {
        status: "revoked",
        permissions: { activity: false, performance: false, recovery: false },
        updatedAt: serverTimestamp()
    }));
    await assertFails(getDoc(doc(as("coach"), "sharedWearableRecovery/coach_client")));
    await assertSucceeds(deleteDoc(recoveryRef));
    await assertFails(getDoc(recoveryRef));
});

test("shared athlete model: only with Athlete model consent, compact text only, the client owns it", async () => {
    await seedLinkAndBooking();
    const shareRef = doc(as("client"), "wearableShares/coach_client");
    const modelRef = doc(as("client"), "sharedAthleteModel/coach_client");
    const consent = (model, extra = {}) => ({
        version: 1, coachUid: "coach", clientUid: "client",
        status: model || extra.recovery ? "active" : "revoked",
        permissions: { activity: false, performance: false, recovery: false, model, ...extra },
        updatedAt: serverTimestamp()
    });
    const shared = {
        version: 1, coachUid: "coach", clientUid: "client", through: "2026-10-04",
        runs: "c4701234,4ldb,1mx0k8,1zt,9f0,,8e,a1,c,w,6;c4701240,4ldd,,2s8,b1c",
        health: "4ldb,3c,30,44,3d,1c,ci,4u",
        checkins: "4ldb,2,4,4;4ldc,3,2,2,sp",
        updatedAt: serverTimestamp()
    };

    // An older app's three-key consent still saves; "model" alone is a real choice.
    await assertSucceeds(setDoc(shareRef, { ...consent(false, { recovery: true }), createdAt: serverTimestamp() }));
    await assertFails(setDoc(modelRef, shared), "no model consent yet");
    await assertSucceeds(updateDoc(shareRef, consent(true)));
    await assertFails(updateDoc(shareRef, { ...consent(true), permissions: { activity: false, performance: false, recovery: false, model: "yes" } }));
    await assertFails(updateDoc(shareRef, { ...consent(true), status: "revoked" }), "revoked with model on");

    await assertSucceeds(setDoc(modelRef, shared));
    await assertSucceeds(getDoc(modelRef));
    await assertSucceeds(getDoc(doc(as("coach"), "sharedAthleteModel/coach_client")));
    await assertFails(getDoc(doc(as("stranger"), "sharedAthleteModel/coach_client")));
    await assertFails(getDoc(doc(as("coach2"), "sharedAthleteModel/coach_client")));
    await assertSucceeds(setDoc(modelRef, { ...shared, through: "2026-10-05" }), "the client refreshes it");

    // Only the client writes it, only the known lists, only the fixed alphabet, within the limits.
    await assertFails(setDoc(doc(as("coach"), "sharedAthleteModel/coach_client"), shared));
    await assertFails(setDoc(modelRef, { ...shared, runs: "c1,4ldb,Long run with Sam" }), "names don't fit the alphabet");
    await assertFails(setDoc(modelRef, { ...shared, checkins: "4ldb,2,4,4,knee hurts" }));
    await assertFails(setDoc(modelRef, { ...shared, runs: "1".repeat(80001) }));
    await assertSucceeds(setDoc(modelRef, { ...shared, runs: "1".repeat(80000) }), "a full year fits");
    await assertFails(setDoc(modelRef, { ...shared, notes: "x" }));
    await assertFails(setDoc(modelRef, { ...shared, through: "Oct 4" }));
    await assertFails(setDoc(modelRef, { ...shared, updatedAt: new Date("2020-01-01") }));
    await assertFails(setDoc(doc(as("client"), "sharedAthleteModel/coach2_client"), { ...shared, coachUid: "coach2" }), "not linked");

    // Laps of the key workouts (structured workouts step 4): optional, same alphabet, within 30,000.
    const laps = "c4701234,4ldb,l,2hf~25wk~3r,go~ls~4o,96~sg~3w;c4701240,4ldd,a,18p~cw0~4a";
    await assertSucceeds(setDoc(modelRef, { ...shared, laps }), "laps ride along");
    await assertSucceeds(getDoc(doc(as("coach"), "sharedAthleteModel/coach_client")), "the coach reads them with the rest");
    await assertSucceeds(setDoc(modelRef, { ...shared, laps: "1".repeat(30000) }));
    await assertFails(setDoc(modelRef, { ...shared, laps: "1".repeat(30001) }));
    await assertFails(setDoc(modelRef, { ...shared, laps: "c1,4ldb,l,Track session" }), "no words in laps");
    await assertFails(setDoc(modelRef, { ...shared, laps: ["c1"] }), "a string only");
    await assertSucceeds(setDoc(modelRef, shared), "an older app without laps still saves");

    // Turning it off: the coach can't read it even before the client's app clears it.
    await assertSucceeds(updateDoc(shareRef, consent(false, { recovery: true })));
    await assertFails(getDoc(doc(as("coach"), "sharedAthleteModel/coach_client")));
    await assertFails(setDoc(modelRef, shared));
    await assertSucceeds(deleteDoc(modelRef));
    await assertFails(getDoc(doc(as("coach"), "sharedAthleteModel/coach_client")));
});

// ---- Profile privacy (critical) ----

test("other users cannot read or list profiles", async () => {
    await assertFails(getDoc(doc(as("stranger"), "userProfiles/client")));
    await assertFails(getDocs(collection(as("stranger"), "userProfiles")));
    await assertFails(getDocs(query(collection(as("client"), "userProfiles"), where("status", "==", "pending"))));
});

test("profiles stay private while coaches use the minimal directory projection", async () => {
    await assertSucceeds(getDoc(doc(as("client"), "userProfiles/client")));
    await assertSucceeds(getDoc(doc(as("brandnew"), "userProfiles/brandnew")));
    await assertFails(getDoc(doc(as("coach"), "userProfiles/client")));
    await assertFails(getDocs(query(collection(as("coach"), "userProfiles"), where("status", "==", "pending"))));
    await assertSucceeds(getDocs(query(collection(as("coach"), "clientDirectory"), where("status", "==", "pending"))));
    await assertSucceeds(getDoc(doc(as("coach"), "clientDirectory/stranger")));
    await assertFails(getDoc(doc(as("stranger"), "clientDirectory/client")));
});

test("a new profile can only start as a pending client with no services", async () => {
    const base = { uid: "brandnew", role: "client", isCoachApproved: false, status: "pending", services: [] };
    await assertSucceeds(setDoc(doc(as("brandnew"), "userProfiles/brandnew"), base));
    await assertFails(setDoc(doc(as("new2"), "userProfiles/new2"), { ...base, uid: "new2", services: ["online_coaching"] }));
    await assertFails(setDoc(doc(as("new3"), "userProfiles/new3"), { ...base, uid: "new3", role: "coach" }));
    await assertFails(setDoc(doc(as("new4"), "userProfiles/new4"), { ...base, uid: "new4", isCoachApproved: true }));
});

test("users can apply but cannot grant themselves access", async () => {
    const mine = doc(as("stranger"), "userProfiles/stranger");
    await assertSucceeds(updateDoc(mine, { requestedServices: ["soccer_1on1"], applicationMessage: "hi" }));
    await assertFails(updateDoc(mine, { services: ["online_coaching"] }));
    await assertFails(updateDoc(mine, { status: "active" }));
    await assertFails(updateDoc(mine, { isCoachApproved: true }));
    await assertFails(updateDoc(mine, { role: "coach" }));
});

test("an approved coach can approve a pending account", async () => {
    await assertSucceeds(updateDoc(doc(as("coach"), "userProfiles/stranger"), { status: "active", services: ["soccer_group"] }));
});

// ---- Invite codes (high) ----

test("invite codes cannot be listed, or read or deleted by strangers", async () => {
    await assertFails(getDocs(collection(as("stranger"), "inviteCodes")));
    await assertFails(getDoc(doc(as("stranger"), "inviteCodes/GOOD01")));
    await assertFails(deleteDoc(doc(as("stranger"), "inviteCodes/GOOD01")));
    await assertFails(deleteDoc(doc(as("coach"), "inviteCodes/GOOD01")));
});

test("a client can create, read and withdraw their own code", async () => {
    const db = as("client");
    await assertSucceeds(setDoc(doc(db, "inviteCodes/NEW001"), { clientUid: "client", clientName: "Cam", clientEmail: "", createdAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(db, "inviteCodes/NEW001")));
    await assertSucceeds(deleteDoc(doc(db, "inviteCodes/NEW001")));
    await assertFails(setDoc(doc(db, "inviteCodes/NEW002"), { clientUid: "client", createdAt: Timestamp.fromMillis(0) }));
    await assertFails(setDoc(doc(as("stranger"), "inviteCodes/NEW003"), { clientUid: "client", clientName: "", clientEmail: "", createdAt: serverTimestamp() }));
});

// ---- Booking requests (high) ----

test("a client cannot approve their own booking or change its details", async () => {
    await seedLinkAndBooking();
    const req = doc(as("client"), "bookingRequests/b1");
    await assertFails(updateDoc(req, { status: "approved" }));
    await assertFails(updateDoc(req, { status: "cancelled", dates: ["2026-12-25"] }));
    await assertFails(updateDoc(req, { coachNote: "approved by coach" }));
    await assertFails(deleteDoc(req));
    await assertSucceeds(updateDoc(req, { status: "cancelled", respondedAt: serverTimestamp() }));
});

test("the coach can approve or deny, but cannot rewrite the booking", async () => {
    await seedLinkAndBooking();
    const req = doc(as("coach"), "bookingRequests/b1");
    await assertFails(updateDoc(req, { status: "approved", startTime: "06:00" }));
    await assertSucceeds(updateDoc(req, { status: "approved", coachNote: "See you there", respondedAt: serverTimestamp() }));
});

test("booking requests must start as requested and need a coach link", async () => {
    await seedLinkAndBooking();
    const fresh = { coachUid: "coach", clientUid: "client", coachNote: "", dates: ["2026-10-02"] };
    // In-person sessions are soccer only: an online-coaching client can't ask (Phase 11 step 6)...
    await assertFails(setDoc(doc(as("client"), "bookingRequests/b0"), { ...fresh, status: "requested" }));
    // ...a soccer client can, while active.
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "userProfiles/client"), { services: ["running", "soccer_1on1"] }));
    await assertSucceeds(setDoc(doc(as("client"), "bookingRequests/b2"), { ...fresh, status: "requested" }));
    await assertFails(setDoc(doc(as("client"), "bookingRequests/b3"), { ...fresh, status: "approved" }));
    await assertFails(setDoc(doc(as("stranger"), "bookingRequests/b4"), { ...fresh, clientUid: "stranger", status: "requested" }));
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "userProfiles/client"), { status: "archived" }));
    await assertFails(setDoc(doc(as("client"), "bookingRequests/b5"), { ...fresh, status: "requested" }), "an archived account can't book");
});

test("a date the coach already gave away can't be asked for again (the soccer double-booking bug)", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await updateDoc(doc(db, "userProfiles/client"), { services: ["soccer_1on1"] });
        await setDoc(doc(db, "coachAvailability/coach"), {
            slots: [{ id: "s1", dayOfWeek: 2, startTime: "17:00", endTime: "18:00", capacity: 1, active: true }],
            blackoutDates: []
        });
    });
    const ask = (id, dates) => setDoc(doc(as("client"), `bookingRequests/${id}`), {
        coachUid: "coach", clientUid: "client", slotId: "s1", status: "requested", coachNote: "", dates
    });
    // Before anything is approved, the slot is open.
    await assertSucceeds(ask("r1", ["2026-10-20"]));

    // The coach approves it in one go with the slot's taken dates, as js/scheduling.js approveRequest does.
    const coachDb = as("coach");
    const batch = writeBatch(coachDb);
    batch.update(doc(coachDb, "bookingRequests/r1"), { status: "approved", coachNote: "", respondedAt: serverTimestamp() });
    batch.update(doc(coachDb, "coachAvailability/coach"), { bookedCounts: { s1: { "2026-10-20": 1 } }, fullDates: { s1: ["2026-10-20"] } });
    await assertSucceeds(batch.commit());

    // Now that date is taken: alone, or inside a recurring request.
    await assertFails(ask("r2", ["2026-10-20"]));
    await assertFails(ask("r3", ["2026-10-13", "2026-10-20", "2026-10-27"]));
    // Other weeks, and other slots, are still open.
    await assertSucceeds(ask("r4", ["2026-10-27", "2026-11-03"]));
    await assertSucceeds(setDoc(doc(as("client"), "bookingRequests/r5"), {
        coachUid: "coach", clientUid: "client", slotId: "s2", status: "requested", coachNote: "", dates: ["2026-10-20"]
    }));
    // Only the coach can change what's taken.
    await assertFails(updateDoc(doc(as("client"), "coachAvailability/coach"), { fullDates: {} }));
});

test("a coach can only give the five known services", async () => {
    const ref = doc(as("coach"), "userProfiles/client");
    await assertSucceeds(updateDoc(ref, { services: ["running", "soccer_group"] }));
    await assertSucceeds(updateDoc(ref, { services: [] }));
    await assertFails(updateDoc(ref, { services: ["running", "vip_everything"] }));
    await assertFails(updateDoc(ref, { services: ["Running"] }), "ids, not labels");
    // Other coach edits on a profile still work, services untouched.
    await assertSucceeds(updateDoc(ref, { status: "active", approvedAt: serverTimestamp() }));
    // The client still can't give themselves any.
    await assertFails(updateDoc(doc(as("client"), "userProfiles/client"), { services: ["running"] }));
});

// ---- Undo, offers and sessions on the website (2026-12-30) ----

test("the coach can undo an approval or offer another time; nobody else can", async () => {
    await seedLinkAndBooking();
    const at = who => doc(as(who), "bookingRequests/b1");
    const offer = { slotId: "s1", date: "2026-10-27" };
    // Offers: from the coach, on a waiting request, with exactly these fields.
    await assertFails(updateDoc(at("client"), { status: "denied", offer, respondedAt: serverTimestamp() }));
    await assertFails(updateDoc(at("coach"), { status: "denied", offer: { ...offer, note: "x" }, respondedAt: serverTimestamp() }));
    await assertFails(updateDoc(at("coach"), { status: "denied", offer: { slotId: "s1" }, respondedAt: serverTimestamp() }));
    await assertFails(updateDoc(at("coach"), { status: "approved", offer, respondedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at("coach"), { status: "approved", coachNote: "", respondedAt: serverTimestamp() }));
    await assertFails(updateDoc(at("client"), { status: "requested", respondedAt: null }));
    await assertFails(updateDoc(at("coach"), { status: "requested", dates: ["2026-12-25"] }));
    await assertSucceeds(updateDoc(at("coach"), { status: "requested", coachNote: "", respondedAt: null }));
    await assertSucceeds(updateDoc(at("coach"), { status: "denied", coachNote: "", offer, respondedAt: serverTimestamp() }));
    // A declined or cancelled one can't be brought back by the client or the coach.
    await assertFails(updateDoc(at("coach"), { status: "requested", respondedAt: null }));
});

test("a session on the website: anyone reads it, only the admin coach writes it, and it holds no names", async () => {
    await seedLinkAndBooking();
    const good = { coachUid: "coach", title: "Finishing", date: "2027-01-23", startTime: "10:00", endTime: "11:30", place: "Field", ages: "U11", price: "$20", bring: "Ball", capacity: 8, spotsLeft: 3, updatedAt: serverTimestamp() };
    const ref = who => doc(as(who), "publicSessions/e1");
    await assertFails(setDoc(ref("client"), { ...good, coachUid: "client" }));
    await assertFails(setDoc(ref("coach"), { ...good, players: ["Jordan"] }));
    await assertFails(setDoc(ref("coach"), { ...good, spotsLeft: 9 }));
    await assertFails(setDoc(ref("coach"), { ...good, title: "x".repeat(81) }));
    await assertFails(setDoc(ref("coach"), { ...good, coachUid: "someoneElse" }));
    await assertSucceeds(setDoc(ref("coach"), good));
    await assertSucceeds(setDoc(ref("coach"), { ...good, spotsLeft: 2 }));
    const guest = env.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(guest, "publicSessions/e1")));
    await assertSucceeds(getDocs(query(collection(guest, "publicSessions"), where("date", ">=", "2027-01-01"))));
    await assertFails(setDoc(doc(guest, "publicSessions/e2"), good));
    await assertFails(deleteDoc(ref("client")));
    // A soccer-only coach can't put things on Eddie's website.
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "userProfiles/coach"), { coachScope: "soccer" }));
    await assertFails(setDoc(ref("coach"), good));
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "userProfiles/coach"), { coachScope: "admin" }));
    await assertSucceeds(deleteDoc(ref("coach")));
});

// ---- Booking waitlist (Phase D) ----

test("waitlist: a soccer client joins and leaves; nobody forges or edits one", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "userProfiles/client"), { services: ["soccer_group"] }));
    const entry = { coachUid: "coach", clientUid: "client", clientName: "Cam", slotId: "s1", date: "2026-12-01", startTime: "17:00", label: "", createdAt: serverTimestamp() };
    const id = "coach_client_s1_2026-12-01";
    await assertSucceeds(setDoc(doc(as("client"), `bookingWaitlist/${id}`), entry));
    // Wrong id, someone else's name, extra fields and a stranger are all refused.
    await assertFails(setDoc(doc(as("client"), "bookingWaitlist/anything"), entry));
    await assertFails(setDoc(doc(as("client"), `bookingWaitlist/${id}x`), entry));
    await assertFails(setDoc(doc(as("stranger"), `bookingWaitlist/${id}`), { ...entry, clientUid: "stranger" }));
    await assertFails(setDoc(doc(as("stranger"), "bookingWaitlist/coach_stranger_s1_2026-12-01"), { ...entry, clientUid: "stranger" }));
    await assertFails(setDoc(doc(as("client"), "bookingWaitlist/coach_client_s1_2026-12-02"), { ...entry, date: "2026-12-02", extra: 1 }));
    // Read: only the coach and the client. No edits.
    await assertSucceeds(getDoc(doc(as("client"), `bookingWaitlist/${id}`)));
    await assertSucceeds(getDoc(doc(as("coach"), `bookingWaitlist/${id}`)));
    await assertFails(getDoc(doc(as("stranger"), `bookingWaitlist/${id}`)));
    await assertFails(updateDoc(doc(as("client"), `bookingWaitlist/${id}`), { date: "2026-12-09" }));
    await assertFails(deleteDoc(doc(as("stranger"), `bookingWaitlist/${id}`)));
    await assertSucceeds(deleteDoc(doc(as("client"), `bookingWaitlist/${id}`)));
    await assertSucceeds(setDoc(doc(as("client"), `bookingWaitlist/${id}`), entry));
    await assertSucceeds(deleteDoc(doc(as("coach"), `bookingWaitlist/${id}`)));
});

test("waitlist: an online-only client cannot join", async () => {
    await seedLinkAndBooking();
    const entry = { coachUid: "coach", clientUid: "client", clientName: "Cam", slotId: "s1", date: "2026-12-01", startTime: "17:00", label: "", createdAt: serverTimestamp() };
    await assertFails(setDoc(doc(as("client"), "bookingWaitlist/coach_client_s1_2026-12-01"), entry));
});

// ---- Weekly check-ins ----

test("check-ins: the client can't self-review and the coach can't edit the client's answers", async () => {
    await seedLinkAndBooking();
    await assertFails(updateDoc(doc(as("client"), "checkins/client_2026-09-21"), { status: "reviewed" }));
    await assertFails(updateDoc(doc(as("coach"), "checkins/client_2026-09-21"), { status: "reviewed", rating: 5 }));
    await assertSucceeds(updateDoc(doc(as("coach"), "checkins/client_2026-09-21"), { status: "reviewed", coachFeedback: "Nice work", reviewedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("client"), "checkins/client_2026-09-21"), { status: "submitted", rating: 3, notes: "tired" }));
});

test("check-ins: a linked client can send this week's first check-in, exactly as js/checkins.js writes it", async () => {
    await seedLinkAndBooking();
    const ref = doc(as("client"), "checkins/client_2026-09-28");
    // Reading a check-in that doesn't exist yet is refused (the read rule
    // needs resource.data), which is why submitCheckin treats
    // permission-denied as "new". This is the bug that blocked every
    // first check-in on the live site until 2026-09-25.
    await assertFails(getDoc(ref));
    const payload = {
        clientUid: "client", clientName: "Cam", clientEmail: "client@example.com",
        coachUid: "coach", coachName: "Eddie", weekOf: "2026-09-28",
        rating: 4, notes: "Legs heavy", status: "submitted", reviewedAt: null,
        submittedAt: serverTimestamp(), coachFeedback: ""
    };
    await assertSucceeds(setDoc(ref, payload, { merge: true }));
    // A resubmit (no coachFeedback key) still works.
    const { coachFeedback, ...resubmit } = payload;
    await assertSucceeds(setDoc(ref, { ...resubmit, rating: 5 }, { merge: true }));
    // Someone who isn't linked to that coach can't create one.
    await assertFails(setDoc(doc(as("stranger"), "checkins/stranger_2026-09-28"),
        { ...payload, clientUid: "stranger" }, { merge: true }));
});

// ---- Website questions (public Contact page, no sign-in) ----

const guest = () => env.unauthenticatedContext().firestore();

function inquiry(overrides = {}) {
    return {
        name: "Pat Parent", email: "pat@example.com", phone: "", interest: "soccer_1on1",
        who: "child", athleteAge: "12", message: "Do you train 12 year olds on Saturdays?",
        status: "new", createdAt: serverTimestamp(), ...overrides
    };
}

test("anyone can send a question without signing in, but can't read it back", async () => {
    await assertSucceeds(setDoc(doc(guest(), "inquiries/q1"), inquiry()));
    await assertSucceeds(setDoc(doc(guest(), "inquiries/q2"), inquiry({ email: "", phone: "555-0100", who: "self", athleteAge: "" })));
    await assertFails(getDoc(doc(guest(), "inquiries/q1")));
    await assertFails(getDocs(collection(guest(), "inquiries")));
    await assertFails(getDocs(collection(as("client"), "inquiries")));
});

test("questions must be well-formed: contact info, known values, sane sizes, new status", async () => {
    await assertFails(setDoc(doc(guest(), "inquiries/bad1"), inquiry({ email: "", phone: "" })));
    await assertFails(setDoc(doc(guest(), "inquiries/bad2"), inquiry({ email: "not-an-email" })));
    await assertFails(setDoc(doc(guest(), "inquiries/bad3"), inquiry({ status: "handled" })));
    await assertFails(setDoc(doc(guest(), "inquiries/bad4"), inquiry({ interest: "free_money" })));
    await assertFails(setDoc(doc(guest(), "inquiries/bad5"), inquiry({ message: "x".repeat(2001) })));
    await assertFails(setDoc(doc(guest(), "inquiries/bad6"), inquiry({ name: "" })));
    await assertFails(setDoc(doc(guest(), "inquiries/bad7"), inquiry({ isCoachApproved: true })));
    await assertFails(setDoc(doc(guest(), "inquiries/bad8"), inquiry({ createdAt: Timestamp.fromMillis(0) })));
});

test("a sent question can't be edited or deleted by its sender", async () => {
    await assertSucceeds(setDoc(doc(guest(), "inquiries/q1"), inquiry()));
    await assertFails(updateDoc(doc(guest(), "inquiries/q1"), { message: "changed" }));
    await assertFails(deleteDoc(doc(guest(), "inquiries/q1")));
    await assertFails(updateDoc(doc(as("client"), "inquiries/q1"), { status: "handled" }));
});

test("the coach can list questions and mark them handled, but not rewrite them", async () => {
    await assertSucceeds(setDoc(doc(guest(), "inquiries/q1"), inquiry()));
    await assertSucceeds(getDocs(collection(as("coach"), "inquiries")));
    await assertSucceeds(updateDoc(doc(as("coach"), "inquiries/q1"), { status: "handled", handledAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "inquiries/q1"), { status: "new", handledAt: null }));
    await assertFails(updateDoc(doc(as("coach"), "inquiries/q1"), { message: "rewritten" }));
    await assertFails(updateDoc(doc(as("coach"), "inquiries/q1"), { status: "deleted" }));
});

// ---- Applications without an account (apply.html) ----

function application(overrides = {}) {
    return {
        name: "Pat Parent", email: "pat@example.com", phone: "555-0100", who: "child", athleteName: "Jamie",
        ageRange: "10-13", services: ["soccer_1on1"], goal: "Make the team", startWhen: "month",
        coachedBefore: "never", heardFrom: "friend", heardDetail: "Sam", contactBy: ["text"], contactTime: ["evening"],
        message: "", status: "new", createdAt: serverTimestamp(), ...overrides
    };
}

test("applications: anyone can apply without an account, only the coach reads them", async () => {
    await assertSucceeds(setDoc(doc(guest(), "applications/a1"), application()));
    await assertSucceeds(setDoc(doc(guest(), "applications/a2"), application({ email: "", who: "self", athleteName: "", services: ["running", "strength"] })));
    // Someone signed in may attach their own uid, never someone else's.
    await assertSucceeds(setDoc(doc(as("stranger"), "applications/a3"), application({ uid: "stranger" })));
    await assertFails(setDoc(doc(as("stranger"), "applications/a4"), application({ uid: "client" })));
    await assertFails(setDoc(doc(guest(), "applications/a5"), application({ uid: "client" })));
    await assertFails(getDoc(doc(guest(), "applications/a1")));
    await assertFails(getDocs(collection(guest(), "applications")));
    await assertFails(getDocs(collection(as("client"), "applications")));
    await assertSucceeds(getDocs(collection(as("coach"), "applications")));
});

test("applications: every answer must be one of the choices, with contact info", async () => {
    const bad = [
        { email: "", phone: "" }, { email: "nope" }, { name: "" }, { who: "coach" }, { ageRange: "12" },
        { services: [] }, { services: ["free_money"] }, { goal: "" }, { goal: "x".repeat(301) },
        { startWhen: "yesterday" }, { coachedBefore: "maybe" }, { heardFrom: "radio" }, { contactBy: ["pigeon"] },
        { contactTime: ["midnight"] }, { message: "x".repeat(1001) }, { status: "handled" },
        { createdAt: Timestamp.fromMillis(0) }, { isCoachApproved: true }
    ];
    for (const [i, change] of bad.entries()) {
        await assertFails(setDoc(doc(guest(), `applications/bad${i}`), application(change)));
    }
    const { goal, ...missing } = application();
    await assertFails(setDoc(doc(guest(), "applications/missing"), missing));
});

test("applications: the coach marks them handled and matches them to an account; nobody rewrites them", async () => {
    await assertSucceeds(setDoc(doc(guest(), "applications/a1"), application()));
    await assertFails(updateDoc(doc(guest(), "applications/a1"), { goal: "changed" }));
    await assertFails(deleteDoc(doc(guest(), "applications/a1")));
    await assertFails(updateDoc(doc(as("client"), "applications/a1"), { matchedUid: "client" }));
    await assertSucceeds(updateDoc(doc(as("coach"), "applications/a1"), { status: "handled", handledAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "applications/a1"), { matchedUid: "client", matchedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "applications/a1"), { matchedUid: null, matchedAt: null }));
    await assertFails(updateDoc(doc(as("coach"), "applications/a1"), { goal: "rewritten" }));
    await assertFails(updateDoc(doc(as("coach"), "applications/a1"), { status: "deleted" }));
    await assertSucceeds(deleteDoc(doc(as("coach"), "applications/a1")));
});

// ---- Applying leaves a standing invite; "Approve" links in one step ----
// (js/coachAccess.js ensureApplyCode + linkApplicant). No rules change:
// it's the same code-burning batch as a typed invite code.

test("an applicant's standing code lets an approved coach link them on approval, once", async () => {
    const applicant = as("stranger");
    const code = "APPLY-stranger";
    // The client can't read a code that doesn't exist yet (reads as denied)...
    await assertFails(getDoc(doc(applicant, `inviteCodes/${code}`)));
    // ...so it creates one, and can read, replace and withdraw its own.
    await assertSucceeds(setDoc(doc(applicant, `inviteCodes/${code}`), {
        clientUid: "stranger", clientName: "Sam", clientEmail: "", createdAt: serverTimestamp()
    }));
    await assertSucceeds(getDoc(doc(applicant, `inviteCodes/${code}`)));
    await assertFails(updateDoc(doc(applicant, `inviteCodes/${code}`), { createdAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(applicant, `inviteCodes/${code}`)));
    await assertSucceeds(setDoc(doc(applicant, `inviteCodes/${code}`), {
        clientUid: "stranger", clientName: "Sam", clientEmail: "", createdAt: serverTimestamp()
    }));
    // Nobody can plant a standing code for someone else.
    await assertFails(setDoc(doc(as("client"), "inviteCodes/APPLY-other"), {
        clientUid: "other", clientName: "Oz", clientEmail: "", createdAt: serverTimestamp()
    }));
    // Only an approved coach can use it, and only once.
    await assertFails(redeem(as("client"), "client", "stranger", code));
    await assertSucceeds(redeem(as("coach"), "coach", "stranger", code));
    await assertFails(redeem(as("coach"), "coach", "stranger", code));
});

// ---- Client profiles (clientRecords) ----

function profile(clientUid, by, extra = {}) {
    return {
        clientUid, whoTrains: "self", preferredName: "Cam", athleteName: "", birthYear: 1994,
        phone: "555-0100", primarySport: "running", teamOrLevel: "", currentTraining: "3 runs a week",
        weeklyMileage: 18.5, strengthExperience: "some", availabilityDays: ["tue", "thu", "sat"],
        availabilityNotes: "Mornings", primaryGoal: "Sub-45 10K", secondaryGoals: "", targetEvent: "Fall 10K",
        targetDate: "2026-10-11", coachingWants: "", workedBefore: "", notWorked: "", injuries: "Old ankle sprain",
        intakeComplete: true, updatedAt: serverTimestamp(), updatedBy: by, ...extra
    };
}

test("client profiles: a brand-new account can save the taps from the Get started page", async () => {
    const { mergedRecord } = await import("../js/startFlow.js");
    const { nextConfirmedAt } = await import("../js/profileChecks.js");
    const taps = { sport: "running", goal: "half", now: "run20", days: ["tue", "thu", "sat", "sun"], name: "Sam", mark: "ball" };
    const fields = mergedRecord(taps, null);
    // The same payload js/clientRecords.js saveClientRecord() sends for a first save.
    const payload = {
        ...fields, clientUid: "client", intakeComplete: false,
        confirmedAt: nextConfirmedAt(undefined, null, fields, [], Date.now()),
        updatedAt: serverTimestamp(), updatedBy: "client"
    };
    const mine = doc(as("client"), "clientRecords/client");
    await assertSucceeds(setDoc(mine, payload, { merge: true }));
    // Someone else's taps can never land on this account's record.
    await assertFails(setDoc(doc(as("stranger"), "clientRecords/client"), { ...payload, updatedBy: "stranger" }, { merge: true }));
    await assertFails(setDoc(doc(as("client"), "clientRecords/stranger"), { ...payload, clientUid: "stranger" }, { merge: true }));
});

test("client profiles: the client fills theirs in and their linked coach can read and edit it", async () => {
    await seedLinkAndBooking();
    const mine = doc(as("client"), "clientRecords/client");
    await assertSucceeds(getDoc(mine)); // reading before it exists is fine
    await assertSucceeds(setDoc(mine, profile("client", "client", { intakeCompletedAt: serverTimestamp() })));
    await assertSucceeds(getDoc(doc(as("coach"), "clientRecords/client")));
    await assertSucceeds(setDoc(doc(as("coach"), "clientRecords/client"),
        { primaryGoal: "Sub-44 10K", clientUid: "client", updatedAt: serverTimestamp(), updatedBy: "coach" }, { merge: true }));
});

test("client profiles: nobody else can read or write them", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => {
        await setDoc(doc(ctx.firestore(), "userProfiles/coach2"), { uid: "coach2", role: "coach", isCoachApproved: true, status: "active", services: [] });
        await setDoc(doc(ctx.firestore(), "clientRecords/client"), profile("client", "client", { updatedAt: Timestamp.now() }));
    });
    // An approved coach who isn't linked, and a random account.
    await assertFails(getDoc(doc(as("coach2"), "clientRecords/client")));
    await assertFails(getDoc(doc(as("stranger"), "clientRecords/client")));
    await assertFails(setDoc(doc(as("stranger"), "clientRecords/client"), profile("client", "stranger")));
    // A client can't write someone else's.
    await assertFails(setDoc(doc(as("client"), "clientRecords/stranger"), profile("stranger", "client")));
    // Nobody deletes it.
    await assertFails(deleteDoc(doc(as("client"), "clientRecords/client")));
    await assertFails(deleteDoc(doc(as("coach"), "clientRecords/client")));
    // Once the client removes the coach, the coach loses access.
    await assertSucceeds(deleteDoc(doc(as("client"), "coachLinks/coach_client")));
    await assertFails(getDoc(doc(as("coach"), "clientRecords/client")));
});

test("client profiles: only known fields, sane values, honest who/when", async () => {
    await seedLinkAndBooking();
    const mine = doc(as("client"), "clientRecords/client");
    await assertFails(setDoc(mine, profile("client", "client", { isCoachApproved: true })));
    await assertFails(setDoc(mine, profile("client", "client", { primaryGoal: "x".repeat(501) })));
    await assertFails(setDoc(mine, profile("client", "client", { whoTrains: "coach" })));
    await assertFails(setDoc(mine, profile("client", "client", { availabilityDays: ["mon", "funday"] })));
    await assertFails(setDoc(mine, profile("client", "client", { targetDate: "next spring" })));
    await assertFails(setDoc(mine, profile("client", "client", { birthYear: "1994" })));
    await assertFails(setDoc(mine, profile("client", "client", { clientUid: "stranger" })));
    await assertFails(setDoc(mine, profile("client", "coach"))); // can't sign it as someone else
    await assertFails(setDoc(mine, profile("client", "client", { updatedAt: Timestamp.fromMillis(0) })));
    // The completion time is set once, by the server clock, and then kept.
    await assertSucceeds(setDoc(mine, profile("client", "client", { intakeCompletedAt: serverTimestamp() })));
    await assertFails(setDoc(mine, { intakeCompletedAt: Timestamp.fromMillis(0), clientUid: "client", updatedAt: serverTimestamp(), updatedBy: "client" }, { merge: true }));
    await assertSucceeds(setDoc(mine, { phone: "555-0199", clientUid: "client", updatedAt: serverTimestamp(), updatedBy: "client" }, { merge: true }));
});

test("client profiles: 'still right?' confirmations are ms times for known answers only", async () => {
    await seedLinkAndBooking();
    const mine = doc(as("client"), "clientRecords/client");
    const now = Date.now();
    const confirm = confirmedAt => ({ clientUid: "client", confirmedAt, updatedAt: serverTimestamp(), updatedBy: "client" });
    await assertSucceeds(setDoc(mine, profile("client", "client", { intakeCompletedAt: serverTimestamp(), confirmedAt: { weeklyMileage: now, injuries: now } })));
    // "Yes, still right" on one answer merges into the map.
    await assertSucceeds(setDoc(mine, confirm({ availabilityDays: now }), { merge: true }));
    // The linked coach editing the profile stamps what changed.
    await assertSucceeds(setDoc(doc(as("coach"), "clientRecords/client"),
        { primaryGoal: "Sub-44 10K", confirmedAt: { primaryGoal: now }, clientUid: "client", updatedAt: serverTimestamp(), updatedBy: "coach" }, { merge: true }));
    // Only the tracked answers, only numbers, not years ahead.
    await assertFails(setDoc(mine, confirm({ isCoachApproved: now }), { merge: true }));
    await assertFails(setDoc(mine, confirm({ injuries: "yesterday" }), { merge: true }));
    await assertSucceeds(setDoc(mine, confirm({ injuries: now + 3 * 86400000 }), { merge: true })); // a phone clock a few days off still saves
    await assertFails(setDoc(mine, confirm({ injuries: now + 400 * 86400000 }), { merge: true }));
    await assertFails(setDoc(mine, confirm("today"), { merge: true }));
    // Someone who isn't linked can't confirm anything.
    await assertFails(setDoc(doc(as("stranger"), "clientRecords/client"), { ...confirm({ injuries: now }), updatedBy: "stranger" }, { merge: true }));
});

test("client profiles: the linked coach can ask for an update, and the client clears it", async () => {
    await seedLinkAndBooking();
    const now = Date.now();
    await assertSucceeds(setDoc(doc(as("client"), "clientRecords/client"), profile("client", "client", { intakeCompletedAt: serverTimestamp() })));
    const ask = (who, askedAt) => ({ clientUid: "client", askedAt, updatedAt: serverTimestamp(), updatedBy: who });
    await assertSucceeds(setDoc(doc(as("coach"), "clientRecords/client"), ask("coach", { level: now, limits: now }), { merge: true }));
    // Answering deletes that ask.
    await assertSucceeds(setDoc(doc(as("client"), "clientRecords/client"),
        { ...ask("client", { level: deleteField() }), confirmedAt: { weeklyMileage: now } }, { merge: true }));
    const left = (await getDoc(doc(as("client"), "clientRecords/client"))).data().askedAt;
    assert.deepEqual(Object.keys(left), ["limits"]);
    // Only the known questions, as times; strangers can't ask.
    await assertFails(setDoc(doc(as("coach"), "clientRecords/client"), ask("coach", { phone: now }), { merge: true }));
    await assertFails(setDoc(doc(as("coach"), "clientRecords/client"), ask("coach", { level: "please" }), { merge: true }));
    await assertFails(setDoc(doc(as("stranger"), "clientRecords/client"), ask("stranger", { level: now }), { merge: true }));
});

test("client profiles: the tap answers, contacts and health check take only their choices", async () => {
    await seedLinkAndBooking();
    const mine = doc(as("client"), "clientRecords/client");
    const taps = {
        emergencyName: "Pat Client", emergencyPhone: "555-0111", emergencyRelation: "Partner",
        guardianName: "", guardianPhone: "", runsPerWeek: 4, longestRun: 8.5, yearsRunning: "3-5", runStart: "running",
        timeOfDay: ["early", "evening"], sessionLength: "60", trainWhere: ["outside", "gym"], equipment: ["dumbbells", "bands"],
        soccerPosition: "", soccerLevel: "", strongFoot: "", yearsPlaying: "", eventType: "10k",
        feedbackStyle: "direct", obstacle: "time", injuryAreas: ["ankle"], injuryStatus: "past",
        healthFlags: ["joints"], healthNote: "Old ankle sprain", healthCheckedAt: Date.now()
    };
    await assertSucceeds(setDoc(mine, profile("client", "client", { intakeCompletedAt: serverTimestamp(), ...taps })));
    // The coach can correct them too.
    await assertSucceeds(setDoc(doc(as("coach"), "clientRecords/client"),
        { soccerPosition: "midfield", clientUid: "client", updatedAt: serverTimestamp(), updatedBy: "coach" }, { merge: true }));
    const bad = extra => setDoc(mine, { clientUid: "client", updatedAt: serverTimestamp(), updatedBy: "client", ...extra }, { merge: true });
    await assertFails(bad({ runsPerWeek: 9 }));
    await assertFails(bad({ runsPerWeek: 3.5 }));
    await assertFails(bad({ longestRun: 250 }));
    await assertFails(bad({ eventType: "ironman" }));
    await assertFails(bad({ sessionLength: 60 }));
    await assertFails(bad({ equipment: ["dumbbells", "yacht"] }));
    await assertFails(bad({ injuryAreas: "knee" }));
    await assertFails(bad({ healthFlags: ["heart", "nosy"] }));
    await assertFails(bad({ healthCheckedAt: "today" }));
    await assertFails(bad({ healthCheckedAt: Date.now() + 400 * 86400000 }));
    await assertFails(bad({ emergencyPhone: "5".repeat(31) }));
    await assertSucceeds(bad({ guardianEmail: "jo@example.com" }));
    await assertFails(bad({ guardianEmail: `${"j".repeat(120)}@example.com` }));
    await assertSucceeds(bad({ healthFlags: [], healthCheckedAt: Date.now() })); // "none of these"
    await assertSucceeds(bad({ runsPerWeek: null, longestRun: null }));
    // Everything answered at once, with every confirmation and ask: still
    // within Firestore's 1,000-check limit per save.
    const now = Date.now();
    const all = { primaryGoal: now, targetEvent: now, availabilityDays: now, weeklyMileage: now, strengthExperience: now, injuries: now };
    await assertSucceeds(setDoc(doc(as("coach"), "clientRecords/client"), profile("client", "coach", {
        ...taps, guardianName: "Jo Parent", guardianPhone: "555-0199", guardianEmail: "jo@example.com", soccerPosition: "gk", soccerLevel: "academy",
        strongFoot: "both", yearsPlaying: "10+", availabilityDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
        timeOfDay: ["early", "morning", "midday", "afternoon", "evening"], trainWhere: ["gym", "home", "outside", "trails", "track", "field"],
        equipment: ["bodyweight", "bands", "dumbbells", "kettlebells", "barbell", "machines", "treadmill"],
        injuryAreas: ["neck", "shoulder", "back", "hip", "hamstring", "quad", "knee", "shin", "calf", "ankle", "foot", "other"],
        healthFlags: ["heart", "chest", "dizzy", "chronic", "meds", "joints", "supervised"],
        confirmedAt: all, askedAt: { goal: now, days: now, level: now, limits: now }, intakeCompletedAt: serverTimestamp()
    }), { merge: true }));
    // Still private: an approved coach who isn't linked can't read the health answers.
    await env.withSecurityRulesDisabled(async ctx => {
        await setDoc(doc(ctx.firestore(), "userProfiles/coach2"), { uid: "coach2", role: "coach", isCoachApproved: true, status: "active", services: [] });
    });
    await assertFails(getDoc(doc(as("coach2"), "clientRecords/client")));
});

// ---- Private coach notes + client updates ----

const note = (coachUid, clientUid, extra = {}) => ({
    coachUid, clientUid, text: "Be conservative with mileage; left Achilles.", pinned: false,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra
});
const update = (coachUid, clientUid, extra = {}) => ({
    coachUid, coachName: "Eddie", clientUid, text: "Great week. Same structure next week.",
    createdAt: serverTimestamp(), readAt: null, ...extra
});

test("private notes: only the coach who wrote them can ever read them -- never the client", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(setDoc(doc(as("coach"), "coachNotes/n1"), note("coach", "client")));
    await assertSucceeds(getDoc(doc(as("coach"), "coachNotes/n1")));
    await assertSucceeds(getDocs(query(collection(as("coach"), "coachNotes"), where("coachUid", "==", "coach"), where("clientUid", "==", "client"))));
    // The client the note is about can't read it, get it or list it.
    await assertFails(getDoc(doc(as("client"), "coachNotes/n1")));
    await assertFails(getDocs(query(collection(as("client"), "coachNotes"), where("clientUid", "==", "client"))));
    await assertFails(getDoc(doc(as("stranger"), "coachNotes/n1")));
    // The client can't plant, edit or delete one either.
    await assertFails(setDoc(doc(as("client"), "coachNotes/n2"), note("client", "client")));
    await assertFails(updateDoc(doc(as("client"), "coachNotes/n1"), { text: "hi", pinned: false, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("client"), "coachNotes/n1")));
});

test("private notes: a coach can only write about linked clients, and can't re-point a note", async () => {
    await seedLinkAndBooking();
    await assertFails(setDoc(doc(as("coach"), "coachNotes/n3"), note("coach", "stranger")));
    await assertFails(setDoc(doc(as("coach"), "coachNotes/n4"), note("client", "client"))); // can't write as someone else
    await assertFails(setDoc(doc(as("coach"), "coachNotes/n5"), note("coach", "client", { text: "" })));
    await assertFails(setDoc(doc(as("coach"), "coachNotes/n6"), note("coach", "client", { shareWithClient: true })));
    await assertSucceeds(setDoc(doc(as("coach"), "coachNotes/n1"), note("coach", "client")));
    await assertSucceeds(updateDoc(doc(as("coach"), "coachNotes/n1"), { text: "Updated", pinned: true, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), "coachNotes/n1"), { clientUid: "stranger", updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(as("coach"), "coachNotes/n1")));
});

test("client updates: the linked coach sends, the client reads and can only mark read", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(setDoc(doc(as("coach"), "clientUpdates/u1"), update("coach", "client")));
    await assertSucceeds(getDocs(query(collection(as("client"), "clientUpdates"), where("clientUid", "==", "client"))));
    await assertSucceeds(updateDoc(doc(as("client"), "clientUpdates/u1"), { readAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "clientUpdates/u1"), { text: "I rewrote this" }));
    await assertFails(deleteDoc(doc(as("client"), "clientUpdates/u1")));
    await assertFails(getDoc(doc(as("stranger"), "clientUpdates/u1")));
    // Only a linked coach can send, as themselves, a well-formed update.
    await assertFails(setDoc(doc(as("client"), "clientUpdates/u2"), update("client", "client")));
    await assertFails(setDoc(doc(as("coach"), "clientUpdates/u3"), update("coach", "stranger")));
    await assertFails(setDoc(doc(as("coach"), "clientUpdates/u4"), update("coach", "client", { readAt: serverTimestamp() })));
    await assertFails(setDoc(doc(as("coach"), "clientUpdates/u5"), update("coach", "client", { text: "x".repeat(2001) })));
    await assertSucceeds(deleteDoc(doc(as("coach"), "clientUpdates/u1")));
});

// ---- Messages ----

const message = (from, extra = {}) => ({
    coachUid: "coach", clientUid: "client", from, senderName: from === "coach" ? "Eddie" : "Sam",
    text: "How did the long run feel?", createdAt: serverTimestamp(), readAt: null, ...extra
});

test("messages: either side of a linked pair writes as themselves; the other only marks read; unsend while unread", async () => {
    await seedLinkAndBooking();
    // Both directions.
    await assertSucceeds(setDoc(doc(as("coach"), "messages/m1"), message("coach")));
    await assertSucceeds(setDoc(doc(as("client"), "messages/m2"), message("client", { text: "Legs were heavy :sb_recovery:" })));
    // Each lists the thread by their own side.
    await assertSucceeds(getDocs(query(collection(as("client"), "messages"), where("clientUid", "==", "client"))));
    await assertSucceeds(getDocs(query(collection(as("coach"), "messages"), where("coachUid", "==", "coach"))));
    await assertSucceeds(getDocs(query(collection(as("coach"), "messages"), where("coachUid", "==", "coach"), where("clientUid", "==", "client"))));
    await assertFails(getDocs(query(collection(as("stranger"), "messages"), where("clientUid", "==", "client"))));
    await assertFails(getDoc(doc(as("stranger"), "messages/m1")));
    // Pretending to be the other side, or writing for someone you're not linked to.
    await assertFails(setDoc(doc(as("client"), "messages/x1"), message("coach")));
    await assertFails(setDoc(doc(as("coach"), "messages/x2"), message("client")));
    await assertFails(setDoc(doc(as("stranger"), "messages/x3"), message("client", { clientUid: "stranger" })));
    await assertFails(setDoc(doc(as("coach"), "messages/x4"), message("coach", { clientUid: "stranger" })));
    // Well-formed only.
    await assertFails(setDoc(doc(as("coach"), "messages/x5"), message("coach", { text: "" })));
    await assertFails(setDoc(doc(as("coach"), "messages/x6"), message("coach", { text: "x".repeat(2001) })));
    await assertFails(setDoc(doc(as("coach"), "messages/x7"), message("coach", { readAt: serverTimestamp() })));
    await assertFails(setDoc(doc(as("coach"), "messages/x8"), message("coach", { createdAt: new Date(2020, 0, 1) })));
    await assertFails(setDoc(doc(as("coach"), "messages/x9"), message("coach", { pinned: true })));
    await assertFails(setDoc(doc(as("coach"), "messages/x10"), message("teacher")));
    // Only the recipient marks it read, only readAt, only with the server's clock.
    await assertFails(updateDoc(doc(as("coach"), "messages/m1"), { readAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "messages/m1"), { text: "edited" }));
    await assertFails(updateDoc(doc(as("client"), "messages/m1"), { readAt: new Date(2030, 0, 1) }));
    await assertSucceeds(updateDoc(doc(as("client"), "messages/m1"), { readAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "messages/m2"), { readAt: serverTimestamp() }));
    // Read already: can't be stamped again or taken back.
    await assertFails(updateDoc(doc(as("client"), "messages/m1"), { readAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("coach"), "messages/m1")));
    // Unsend while unread, only by the sender.
    await assertSucceeds(setDoc(doc(as("client"), "messages/m3"), message("client", { text: "Oops, wrong thread" })));
    await assertFails(deleteDoc(doc(as("coach"), "messages/m3")));
    await assertFails(deleteDoc(doc(as("stranger"), "messages/m3")));
    await assertSucceeds(deleteDoc(doc(as("client"), "messages/m3")));
});

test("messageTyping: each side pings only their own field, only the pair reads, nothing once unlinked", async () => {
    await seedLinkAndBooking();
    const ref = who => doc(as(who), "messageTyping/coach_client");
    const base = { coachUid: "coach", clientUid: "client" };
    await assertSucceeds(setDoc(ref("coach"), { ...base, coachTypingAt: serverTimestamp() }, { merge: true }));
    await assertSucceeds(setDoc(ref("client"), { ...base, clientTypingAt: serverTimestamp() }, { merge: true }));
    await assertSucceeds(setDoc(ref("coach"), { ...base, coachTypingAt: serverTimestamp() }, { merge: true }));
    // Not the other side's field, not an old clock, not extra fields.
    await assertFails(setDoc(ref("coach"), { ...base, clientTypingAt: serverTimestamp() }, { merge: true }));
    await assertFails(setDoc(ref("client"), { ...base, clientTypingAt: new Date(2020, 0, 1) }, { merge: true }));
    await assertFails(setDoc(ref("client"), { ...base, clientTypingAt: serverTimestamp(), note: "x" }, { merge: true }));
    await assertFails(setDoc(doc(as("stranger"), "messageTyping/coach_client"), { ...base, clientTypingAt: serverTimestamp() }, { merge: true }));
    await assertFails(setDoc(doc(as("coach"), "messageTyping/wrong_id"), { ...base, coachTypingAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref("coach")));
    // Reading: the pair by query, nobody else.
    await assertSucceeds(getDocs(query(collection(as("client"), "messageTyping"), where("coachUid", "==", "coach"), where("clientUid", "==", "client"))));
    await assertFails(getDocs(query(collection(as("stranger"), "messageTyping"), where("clientUid", "==", "client"))));
    await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), "coachLinks/coach_client")); });
    await assertFails(setDoc(ref("coach"), { ...base, coachTypingAt: serverTimestamp() }, { merge: true }));
});

test("messages: replies and reactions (own key only, valid emoji ids, nothing else)", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(setDoc(doc(as("coach"), "messages/r1"), message("coach")));
    // A reply quotes another message; malformed quotes fail.
    const quote = { id: "r1", from: "coach", text: "How did the long run feel?" };
    await assertSucceeds(setDoc(doc(as("client"), "messages/r2"), message("client", { replyTo: quote })));
    await assertFails(setDoc(doc(as("client"), "messages/r3"), message("client", { replyTo: { ...quote, extra: 1 } })));
    await assertFails(setDoc(doc(as("client"), "messages/r4"), message("client", { replyTo: { ...quote, text: "x".repeat(201) } })));
    await assertFails(setDoc(doc(as("client"), "messages/r5"), message("client", { replyTo: "r1" })));
    // Each side reacts to either message, on their own key only.
    await assertSucceeds(updateDoc(doc(as("client"), "messages/r1"), { reactions: { client: "sb_great_work" } }));
    await assertSucceeds(updateDoc(doc(as("coach"), "messages/r1"), { reactions: { client: "sb_great_work", coach: "sb_high_five" } }));
    await assertFails(updateDoc(doc(as("coach"), "messages/r1"), { reactions: { client: "sb_coach_eye", coach: "sb_high_five" } }));
    await assertFails(updateDoc(doc(as("client"), "messages/r1"), { reactions: { client: "sb_great_work", coach: "sb_check" } }));
    await assertSucceeds(updateDoc(doc(as("client"), "messages/r1"), { reactions: { client: "", coach: "sb_high_five" } }));
    // Valid ids only, no other fields, strangers out.
    await assertFails(updateDoc(doc(as("client"), "messages/r1"), { reactions: { client: "<b>", coach: "sb_high_five" } }));
    await assertFails(updateDoc(doc(as("client"), "messages/r1"), { reactions: { client: "x".repeat(41), coach: "sb_high_five" } }));
    await assertFails(updateDoc(doc(as("client"), "messages/r1"), { reactions: { client: "sb_check", coach: "sb_high_five", admin: "x" } }));
    await assertFails(updateDoc(doc(as("client"), "messages/r1"), { reactions: { client: "sb_check", coach: "sb_high_five" }, text: "edited" }));
    await assertFails(updateDoc(doc(as("stranger"), "messages/r1"), { reactions: { client: "sb_check" } }));
});

test("messages: nothing once the link is gone", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), "coachLinks/coach_client")); });
    await assertFails(setDoc(doc(as("client"), "messages/n1"), message("client")));
    await assertFails(setDoc(doc(as("coach"), "messages/n2"), message("coach")));
});

// ---- Client package entitlements ----

const clientPackage = (extra = {}) => ({
    coachUid: "coach", clientUid: "client", packageId: "soccer_1on1_10",
    packageName: "1-on-1 Soccer — 10 Sessions", service: "soccer_1on1",
    billingModel: "session_pack", cadence: "one_time", sessionAllowance: 10,
    status: "active", paymentStatus: "pending", startsAt: "2026-10-01", endsAt: null, coachNote: "",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra
});

test("client packages: linked coach can assign, client can read, identity cannot change", async () => {
    await seedLinkAndBooking();
    const ref = doc(as("coach"), "clientPackages/p1");
    await assertSucceeds(setDoc(ref, clientPackage()));
    await assertSucceeds(getDoc(doc(as("client"), "clientPackages/p1")));
    await assertSucceeds(getDocs(query(collection(as("client"), "clientPackages"), where("clientUid", "==", "client"))));
    // The coach's dashboard lists all their packages at once (Phase 11 step 5);
    // nobody else can list them by the coach.
    await assertSucceeds(getDocs(query(collection(as("coach"), "clientPackages"), where("coachUid", "==", "coach"))));
    await assertFails(getDocs(query(collection(as("stranger"), "clientPackages"), where("coachUid", "==", "coach"))));
    await assertFails(getDocs(query(collection(as("client"), "clientPackages"), where("coachUid", "==", "coach"))));
    await assertSucceeds(updateDoc(ref, { status: "paused", paymentStatus: "paid", coachNote: "Pause until October 15.", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { packageId: "soccer_1on1_5", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { paymentStatus: "refunded", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { clientUid: "stranger", updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref));
    await assertFails(setDoc(doc(as("client"), "clientPackages/p2"), clientPackage()));
    await assertFails(getDoc(doc(as("stranger"), "clientPackages/p1")));
});

test("client packages: Stripe-managed billing cannot be manually overridden", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => {
        await setDoc(doc(ctx.firestore(), "clientPackages/stripe-managed"), clientPackage({
            paymentStatus: "past_due",
            stripeSubscriptionId: "sub_123",
            stripeCustomerId: "cus_123"
        }));
    });

    await assertFails(updateDoc(
        doc(as("coach"), "clientPackages/stripe-managed"),
        { paymentStatus: "paid", updatedAt: serverTimestamp() }
    ));

    await assertSucceeds(updateDoc(
        doc(as("coach"), "clientPackages/stripe-managed"),
        { status: "paused", updatedAt: serverTimestamp() }
    ));
});

test("client packages: only valid catalog shapes are accepted", async () => {
    await seedLinkAndBooking();
    const bad = (id, extra) => setDoc(doc(as("coach"), `clientPackages/${id}`), clientPackage(extra));
    await assertSucceeds(bad("good", {}));
    await assertFails(bad("unknown-package", { packageId: "free_coaching" }));
    await assertFails(bad("bad-status", { status: "expired" }));
    await assertFails(bad("bad-count", { sessionAllowance: 0 }));
    await assertFails(bad("bad-date", { startsAt: "next month" }));
    await assertFails(bad("bad-field", { extra: true }));
    await assertFails(bad("bad-price", { priceCents: 10000 }));
    await assertFails(bad("bad-payment", { paymentStatus: "refunded" }));
});

// ---- Coaching plans: the coach owns the prescription ----

const PLAN = { weeks: [{ week: 1, startDate: "2026-09-28", days: [{ date: "2026-09-28", day: "MON", type: "easy", miles: 5, session: "" }] }] };

function header(extra = {}) {
    return {
        coachUid: "coach", coachName: "Eddie", clientUid: "client", name: "Fall 10K", kind: "race", status: "active",
        version: 1, publishedAt: serverTimestamp(), coachNote: "", changes: [], startDate: "2026-09-28", endDate: "2026-10-04",
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        viewedVersion: 0, viewedAt: null, ackVersion: 0, ackAt: null, ...extra
    };
}
function version(n, extra = {}) {
    return {
        coachUid: "coach", clientUid: "client", planId: "p1", version: n, name: "Fall 10K", kind: "race",
        plan: PLAN, changes: [], coachNote: "", publishedAt: serverTimestamp(), ...extra
    };
}
function firstPublish(db, { head = {}, ver = {} } = {}) {
    const batch = writeBatch(db);
    batch.set(doc(db, "coachingPlans/p1"), header(head));
    batch.set(doc(db, "coachingPlans/p1/versions/1"), version(1, ver));
    return batch.commit();
}
function publishNext(db, n, { head = {}, ver = {} } = {}) {
    const batch = writeBatch(db);
    batch.update(doc(db, "coachingPlans/p1"), { version: n, publishedAt: serverTimestamp(), updatedAt: serverTimestamp(), changes: ["Tue: 5 mi Easy → 6 mi Workout"], ...head });
    batch.set(doc(db, `coachingPlans/p1/versions/${n}`), version(n, ver));
    return batch.commit();
}

test("coaching plans: a linked coach publishes; the client reads it; strangers can't", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(firstPublish(as("coach"), { head: { adoptedFrom: { store: "running", id: "rp1" } } }));
    await assertSucceeds(getDoc(doc(as("client"), "coachingPlans/p1")));
    await assertSucceeds(getDoc(doc(as("client"), "coachingPlans/p1/versions/1")));
    await assertSucceeds(getDocs(query(collection(as("client"), "coachingPlans"), where("clientUid", "==", "client"))));
    await assertSucceeds(getDocs(query(collection(as("coach"), "coachingPlans"), where("coachUid", "==", "coach"), where("clientUid", "==", "client"))));
    await assertFails(getDoc(doc(as("stranger"), "coachingPlans/p1")));
    await assertFails(getDoc(doc(as("stranger"), "coachingPlans/p1/versions/1")));
    // Next version: header and version doc together.
    await assertSucceeds(publishNext(as("coach"), 2));
    await assertSucceeds(getDoc(doc(as("client"), "coachingPlans/p1/versions/2")));
    // Archive, then restore.
    await assertSucceeds(updateDoc(doc(as("coach"), "coachingPlans/p1"), { status: "archived", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "coachingPlans/p1"), { status: "active", updatedAt: serverTimestamp() }));
});

test("coaching plans: publishing can't be faked, skipped, rewound or re-pointed", async () => {
    await seedLinkAndBooking();
    // Not linked to that client.
    await assertFails(firstPublish(as("coach"), { head: { clientUid: "stranger" }, ver: { clientUid: "stranger" } }));
    // A header with no version doc behind it.
    await assertFails(setDoc(doc(as("coach"), "coachingPlans/p1"), header()));
    // Starting at version 5, or pre-acknowledged.
    await assertFails(firstPublish(as("coach"), { head: { version: 5 } }));
    await assertFails(firstPublish(as("coach"), { head: { ackVersion: 1 } }));
    await assertFails(firstPublish(as("coach"), { head: { adoptedFrom: { store: "nutrition", id: "x" } } }));
    await assertFails(firstPublish(as("coach"), { head: { adoptedFrom: { store: "running", id: "x", wipe: true } } }));
    // A client can't publish a plan to themselves.
    await assertFails(firstPublish(as("client"), { head: { coachUid: "client" }, ver: { coachUid: "client" } }));
    await assertSucceeds(firstPublish(as("coach")));
    // Skipping a number, going backwards, or bumping without a version doc.
    await assertFails(publishNext(as("coach"), 3));
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1"), { version: 2, publishedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1"), { version: 0, updatedAt: serverTimestamp() }));
    // A version doc that doesn't match the header.
    await assertFails(setDoc(doc(as("coach"), "coachingPlans/p1/versions/2"), version(2)));
    // Re-pointing to another client, or deleting the record.
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1"), { clientUid: "stranger", updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("coach"), "coachingPlans/p1")));
    // Published versions are permanent.
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1/versions/1"), { name: "Changed history" }));
    await assertFails(deleteDoc(doc(as("coach"), "coachingPlans/p1/versions/1")));
    // The coach can't mark it seen on the client's behalf.
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1"), { ackVersion: 1, ackAt: serverTimestamp() }));
});

test("coaching plans: the client can only say they saw it / got it", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(firstPublish(as("coach")));
    await assertSucceeds(publishNext(as("coach"), 2));
    await assertSucceeds(updateDoc(doc(as("client"), "coachingPlans/p1"), { viewedVersion: 2, viewedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("client"), "coachingPlans/p1"), { ackVersion: 2, ackAt: serverTimestamp() }));
    // Not a version that doesn't exist yet, not backwards, not a made-up time.
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { ackVersion: 3, ackAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { viewedVersion: 3, viewedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { viewedVersion: 1, viewedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { viewedVersion: 2, viewedAt: Timestamp.fromMillis(Date.now() - DAY) }));
    // Never the plan itself.
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { name: "My plan now" }));
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { status: "archived" }));
    await assertFails(setDoc(doc(as("client"), "coachingPlans/p1/versions/3"), version(3, { coachUid: "client" })));
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1/versions/2"), { plan: {} }));
});

// ---- Rolling plans: the client sees this week and next ----

const master = extra => ({ coachUid: "coach", clientUid: "client", plan: PLAN, version: 1, updatedAt: serverTimestamp(), ...extra });

test("rolling plans: the coach's whole plan is coach-only; publishing writes it with the window", async () => {
    await seedLinkAndBooking();
    // As js/coachingPlans.js publishes: header + window version + the whole plan, one batch.
    const coachDb = as("coach");
    const batch = writeBatch(coachDb);
    batch.set(doc(coachDb, "coachingPlans/p1"), header({ noticeVersion: 1, releasedThrough: "2026-10-11", showAll: false }));
    batch.set(doc(coachDb, "coachingPlans/p1/versions/1"), version(1, { releasedThrough: "2026-10-11", auto: false }));
    batch.set(doc(coachDb, "coachingPlanMasters/p1"), master());
    await assertSucceeds(batch.commit());
    await assertSucceeds(getDoc(doc(as("coach"), "coachingPlanMasters/p1")));
    // The client (and anyone else) can never read ahead.
    await assertFails(getDoc(doc(as("client"), "coachingPlanMasters/p1")));
    await assertFails(getDocs(query(collection(as("client"), "coachingPlanMasters"), where("clientUid", "==", "client"))));
    await assertFails(getDoc(doc(as("stranger"), "coachingPlanMasters/p1")));
    await assertSucceeds(getDoc(doc(as("client"), "coachingPlans/p1/versions/1")));
    // Only the linked coach writes it, only known fields, never re-pointed or deleted.
    await assertFails(setDoc(doc(as("client"), "coachingPlanMasters/p2"), master({ coachUid: "client" })));
    await assertFails(setDoc(doc(as("coach"), "coachingPlanMasters/p3"), master({ clientUid: "stranger" })));
    await assertFails(setDoc(doc(as("coach"), "coachingPlanMasters/p1"), master({ clientUid: "stranger" })));
    await assertFails(setDoc(doc(as("coach"), "coachingPlanMasters/p1"), master({ secret: true })));
    await assertFails(setDoc(doc(as("coach"), "coachingPlanMasters/p1"), master({ version: 0 })));
    await assertSucceeds(setDoc(doc(as("coach"), "coachingPlanMasters/p1"), master({ version: 2 })));
    await assertFails(deleteDoc(doc(as("coach"), "coachingPlanMasters/p1")));
});

test("rolling plans: opening the next week keeps the publish date and the notice; the client can't move the window", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(firstPublish(as("coach"), { head: { noticeVersion: 1, releasedThrough: "2026-10-11", showAll: false }, ver: { releasedThrough: "2026-10-11", auto: false } }));
    // The coach's app finds its plans and opens the next week: a new version, same publishedAt.
    await assertSucceeds(getDocs(query(collection(as("coach"), "coachingPlans"), where("coachUid", "==", "coach"))));
    const coachDb = as("coach");
    const release = writeBatch(coachDb);
    release.update(doc(coachDb, "coachingPlans/p1"), { version: 2, releasedThrough: "2026-10-18", updatedAt: serverTimestamp() });
    release.set(doc(coachDb, "coachingPlans/p1/versions/2"), version(2, { releasedThrough: "2026-10-18", auto: true, publishedAt: serverTimestamp() }));
    await assertSucceeds(release.commit());
    // Got it on the newest version is still fine.
    await assertSucceeds(updateDoc(doc(as("client"), "coachingPlans/p1"), { ackVersion: 2, ackAt: serverTimestamp() }));
    // Bad values.
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1"), { noticeVersion: 3, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1"), { releasedThrough: "next week", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), "coachingPlans/p1"), { showAll: "yes", updatedAt: serverTimestamp() }));
    await assertFails(publishNext(as("coach"), 3, { ver: { auto: "yes" } }));
    await assertFails(publishNext(as("coach"), 3, { ver: { releasedThrough: "soon" } }));
    // A publish with a made-up date is still refused.
    await assertFails(publishNext(as("coach"), 3, { head: { publishedAt: Timestamp.fromMillis(Date.now() - DAY) } }));
    await assertSucceeds(updateDoc(doc(as("coach"), "coachingPlans/p1"), { showAll: true, releasedThrough: "2026-10-04", updatedAt: serverTimestamp() }));
    // The client can't open weeks, show the whole plan or silence the notice themselves.
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { releasedThrough: "2026-12-31" }));
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { showAll: false }));
    await assertFails(updateDoc(doc(as("client"), "coachingPlans/p1"), { noticeVersion: 2 }));
});

test("plan drafts: coach only -- the client never sees an unpublished plan", async () => {
    await seedLinkAndBooking();
    const draft = extra => ({ coachUid: "coach", clientUid: "client", name: "Winter base", kind: "training", plan: PLAN, basedOnVersion: 0, adoptedFrom: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra });
    await assertSucceeds(setDoc(doc(as("coach"), "coachingPlanDrafts/d1"), draft()));
    await assertSucceeds(getDoc(doc(as("coach"), "coachingPlanDrafts/d1")));
    await assertSucceeds(setDoc(doc(as("coach"), "coachingPlanDrafts/d1"), draft({ name: "Winter base v2" })));
    await assertFails(getDoc(doc(as("client"), "coachingPlanDrafts/d1")));
    await assertFails(getDocs(query(collection(as("client"), "coachingPlanDrafts"), where("clientUid", "==", "client"))));
    await assertFails(setDoc(doc(as("client"), "coachingPlanDrafts/d2"), draft({ coachUid: "client" })));
    await assertFails(setDoc(doc(as("coach"), "coachingPlanDrafts/d3"), draft({ clientUid: "stranger" })));
    await assertFails(setDoc(doc(as("coach"), "coachingPlanDrafts/d1"), draft({ clientUid: "stranger" })));
    await assertFails(setDoc(doc(as("coach"), "coachingPlanDrafts/d4"), draft({ secret: true })));
    await assertSucceeds(deleteDoc(doc(as("coach"), "coachingPlanDrafts/d1")));
});

// ---- Workout results: the client owns what they did ----

async function seedPublishedPlan() {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "coachingPlans/p1"), { coachUid: "coach", clientUid: "client", name: "Fall 10K", version: 2, status: "active" });
        await setDoc(doc(db, "coachingPlans/pX"), { coachUid: "coach", clientUid: "stranger", name: "Someone else's", version: 1, status: "active" });
    });
}
const result = (extra = {}) => ({
    clientUid: "client", coachUid: "coach", planId: "p1", planVersion: 2, date: "2026-09-29", title: "Workout",
    plannedMiles: 6, status: "completed", distance: 6.2, durationSec: 3050, rpe: 8, pain: false, painNote: "", note: "Last rep was tough.",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), coachComment: "", coachCommentAt: null, ...extra
});

test("workout results: the client logs their own; their coach reads and comments", async () => {
    await seedPublishedPlan();
    const id = "workoutResults/client_p1_2026-09-29";
    await assertSucceeds(setDoc(doc(as("client"), id), result()));
    await assertSucceeds(getDocs(query(collection(as("client"), "workoutResults"), where("clientUid", "==", "client"))));
    await assertSucceeds(getDocs(query(collection(as("coach"), "workoutResults"), where("coachUid", "==", "coach"), where("clientUid", "==", "client"))));
    await assertFails(getDoc(doc(as("stranger"), id)));
    // The client edits what they did.
    await assertSucceeds(updateDoc(doc(as("client"), id), { distance: 6.4, rpe: 7, updatedAt: serverTimestamp() }));
    // The coach comments -- and nothing else.
    await assertSucceeds(updateDoc(doc(as("coach"), id), { coachComment: "Good control on the last rep.", coachCommentAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), id), { rpe: 3 }));
    await assertFails(updateDoc(doc(as("client"), id), { coachComment: "Great job, me.", coachCommentAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { clientUid: "stranger", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { date: "2026-09-30", updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(as("client"), id)));
});

test("workout results: only for a plan the coach published to them, with sane values", async () => {
    await seedPublishedPlan();
    const make = (id, extra) => setDoc(doc(as("client"), `workoutResults/${id}`), result(extra));
    // Wrong id shape, someone else's plan, a made-up coach.
    await assertFails(make("client_p1_2026-09-30"));
    await assertFails(make("client_pX_2026-09-29", { planId: "pX" }));
    await assertFails(make("client_p1_2026-09-29", { coachUid: "stranger" }));
    // Writing as someone else, or pre-filling the coach's comment.
    await assertFails(setDoc(doc(as("stranger"), "workoutResults/client_p1_2026-09-29"), result()));
    await assertFails(make("client_p1_2026-09-29", { coachComment: "Perfect!" }));
    // Out-of-range values.
    await assertFails(make("client_p1_2026-09-29", { rpe: 11 }));
    await assertFails(make("client_p1_2026-09-29", { distance: -1 }));
    await assertFails(make("client_p1_2026-09-29", { status: "crushed-it" }));
    await assertFails(make("client_p1_2026-09-29", { note: "x".repeat(1001) }));
    await assertFails(make("client_p1_2026-09-29", { extra: true }));
    // A skipped workout with nothing filled in is fine.
    await assertSucceeds(make("client_p1_2026-09-29", { status: "skipped", distance: null, durationSec: null, rpe: null }));
});

test("workout results: answers to the coach's questions are up to two short { q, a } pairs", async () => {
    await seedPublishedPlan();
    const id = "workoutResults/client_p1_2026-09-29";
    const ok = [{ q: "How did the hills feel?", a: "Strong until the last climb." }, { q: "How is the calf?", a: "Fine." }];
    await assertSucceeds(setDoc(doc(as("client"), id), result({ answers: ok })));
    // The client can change their own answers later, never the coach.
    await assertSucceeds(updateDoc(doc(as("client"), id), { answers: [ok[0]], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), id), { answers: [] }));
    // Attacks: too many, too long, wrong shape, extra keys.
    await assertFails(updateDoc(doc(as("client"), id), { answers: [...ok, ok[0]], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { answers: [{ q: "Q", a: "x".repeat(501) }], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { answers: [{ q: "x".repeat(121), a: "A" }], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { answers: ["just text"], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { answers: [{ q: "Q", a: "A", extra: 1 }], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { answers: "none", updatedAt: serverTimestamp() }));
    // An older app that sends no answers still saves.
    await assertSucceeds(updateDoc(doc(as("client"), id), { rpe: 5, updatedAt: serverTimestamp() }));
});

test("workout results: air temperature is an optional whole number of degrees F", async () => {
    await seedPublishedPlan();
    const id = "workoutResults/client_p1_2026-09-29";
    await assertSucceeds(setDoc(doc(as("client"), id), result({ tempF: 88 })));
    await assertSucceeds(updateDoc(doc(as("client"), id), { tempF: 91, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("client"), id), { tempF: null, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { tempF: 200, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { tempF: -40, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { tempF: 88.5, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { tempF: "hot", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), id), { tempF: 70 }));
    // Without it, a log still saves (older app).
    await assertSucceeds(updateDoc(doc(as("client"), id), { rpe: 5, updatedAt: serverTimestamp() }));
});

test("workout results: conditions are up to three known weather tags", async () => {
    await seedPublishedPlan();
    const id = "workoutResults/client_p1_2026-09-29";
    await assertSucceeds(setDoc(doc(as("client"), id), result({ conditions: ["hot", "humid"] })));
    await assertSucceeds(updateDoc(doc(as("client"), id), { conditions: [], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { conditions: ["hot", "humid", "windy", "rain"], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { conditions: ["raining lava"], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), id), { conditions: "hot", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), id), { conditions: ["cold"] }));
});

test("strength logs: their own id next to the run's, with the sets lifted", async () => {
    await seedPublishedPlan();
    const lift = extra => result({
        kind: "strength", title: "Lower Strength", plannedMiles: 0, distance: null,
        exercises: [{ name: "Trap Bar Deadlift", sets: [{ weight: 185, reps: 5 }, { weight: 195, reps: 5 }] }],
        ...extra
    });
    const id = "workoutResults/client_p1_2026-09-29_strength";
    // A run and a strength session on the same day don't collide.
    await assertSucceeds(setDoc(doc(as("client"), "workoutResults/client_p1_2026-09-29"), result()));
    await assertSucceeds(setDoc(doc(as("client"), id), lift()));
    await assertSucceeds(getDoc(doc(as("coach"), id)));
    await assertSucceeds(updateDoc(doc(as("client"), id), { exercises: [{ name: "Trap Bar Deadlift", sets: [] }], updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), id), { coachComment: "Nice jump to 195.", coachCommentAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), id), { exercises: [] }));
    await assertFails(updateDoc(doc(as("client"), id), { kind: "run", updatedAt: serverTimestamp() }));
    await deleteDoc(doc(as("client"), id));
    // The id has to match the kind; exercises only on a strength log; a sane size.
    await assertFails(setDoc(doc(as("client"), "workoutResults/client_p1_2026-09-30"), lift({ date: "2026-09-30" })));
    await assertFails(setDoc(doc(as("client"), "workoutResults/client_p1_2026-09-30_strength"), result({ date: "2026-09-30" })));
    await assertFails(setDoc(doc(as("client"), "workoutResults/client_p1_2026-09-30_strength"), result({ date: "2026-09-30", kind: "strength", exercises: "lots" })));
    await assertFails(setDoc(doc(as("client"), "workoutResults/client_p1_2026-09-30"), result({ date: "2026-09-30", exercises: [] })));
    await assertFails(setDoc(doc(as("client"), "workoutResults/client_p1_2026-09-30_strength"), lift({ date: "2026-09-30", kind: "cardio" })));
    await assertFails(setDoc(doc(as("client"), id), lift({ exercises: Array.from({ length: 21 }, (_, i) => ({ name: `Ex ${i}`, sets: [] })) })));
    await assertFails(setDoc(doc(as("stranger"), id), lift()));
});

// ---- Coaching Phase F: the feedback loop ----

test("check-ins: the richer check-in with the week's snapshot; no extra or oversized fields", async () => {
    await seedLinkAndBooking();
    const ref = doc(as("client"), "checkins/client_2026-09-28");
    const payload = {
        clientUid: "client", clientName: "Cam", clientEmail: "client@example.com",
        coachUid: "coach", coachName: "Eddie", weekOf: "2026-09-28",
        rating: 4, notes: "", status: "submitted", reviewedAt: null,
        submittedAt: serverTimestamp(), coachFeedback: "",
        energy: 4, recovery: 2, motivation: null, pain: true, painNote: "left knee",
        wentWell: "Long run", change: "Tuesdays are hard",
        week: { planned: 6, done: 5, miles: 30, milesDone: 26, longRun: "done", avgRpe: 6.8 }
    };
    await assertSucceeds(setDoc(ref, payload, { merge: true }));
    const { coachFeedback, ...resubmit } = payload;
    await assertSucceeds(setDoc(ref, { ...resubmit, recovery: 3 }, { merge: true }));
    // The coach still just replies.
    await assertSucceeds(updateDoc(doc(as("coach"), "checkins/client_2026-09-28"), { status: "reviewed", coachFeedback: "Easy Tuesday this week.", reviewedAt: serverTimestamp() }));
    // Attacks on a new week's check-in.
    const next = doc(as("client"), "checkins/client_2026-10-05");
    const fresh = { ...payload, weekOf: "2026-10-05" };
    await assertFails(setDoc(next, { ...fresh, isVip: true }));
    await assertFails(setDoc(next, { ...fresh, energy: 7 }));
    await assertFails(setDoc(next, { ...fresh, pain: "yes" }));
    await assertFails(setDoc(next, { ...fresh, change: "x".repeat(1001) }));
    await assertFails(setDoc(next, { ...fresh, week: "lots" }));
    await assertFails(setDoc(next, { ...fresh, week: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`k${i}`, i])) }));
    await assertFails(setDoc(next, { ...fresh, coachFeedback: "Great week, me" }));
    await assertSucceeds(setDoc(next, fresh));
});

test("change requests: a linked client asks, the coach answers and resolves", async () => {
    await seedLinkAndBooking();
    const ask = extra => ({
        clientUid: "client", clientName: "Cam", coachUid: "coach", planId: "p1", date: "2026-10-06",
        reason: "work", message: "Can Tuesday move to Wednesday?", status: "open", coachReply: "",
        createdAt: serverTimestamp(), resolvedAt: null, ...extra
    });
    const ref = doc(as("client"), "changeRequests/r1");
    await assertSucceeds(setDoc(ref, ask()));
    await assertSucceeds(getDocs(query(collection(as("client"), "changeRequests"), where("clientUid", "==", "client"))));
    await assertSucceeds(getDocs(query(collection(as("coach"), "changeRequests"), where("coachUid", "==", "coach"))));
    await assertFails(getDoc(doc(as("stranger"), "changeRequests/r1")));
    // The client can't answer their own request or edit it after sending.
    await assertFails(updateDoc(ref, { status: "resolved", resolvedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { message: "never mind" }));
    // The coach answers -- only the answer.
    const coachRef = doc(as("coach"), "changeRequests/r1");
    await assertFails(updateDoc(coachRef, { message: "edited", coachReply: "ok", status: "resolved", resolvedAt: serverTimestamp() }));
    await assertFails(updateDoc(coachRef, { coachReply: "ok", status: "resolved", resolvedAt: null }));
    await assertSucceeds(updateDoc(coachRef, { coachReply: "Moved it to Wednesday.", status: "resolved", resolvedAt: serverTimestamp() }));
    // Answered: the client can no longer delete it.
    await assertFails(deleteDoc(ref));
    // A fresh one can be withdrawn.
    await assertSucceeds(setDoc(doc(as("client"), "changeRequests/r2"), ask({ date: null, planId: null })));
    await assertSucceeds(deleteDoc(doc(as("client"), "changeRequests/r2")));
    // Attacks on create.
    const bad = (id, extra, who = "client") => setDoc(doc(as(who), `changeRequests/${id}`), ask(extra));
    await assertFails(bad("r3", { reason: "because" }));
    await assertFails(bad("r3", { message: "" }));
    await assertFails(bad("r3", { status: "resolved" }));
    await assertFails(bad("r3", { coachReply: "Approved!" }));
    await assertFails(bad("r3", { date: "next tuesday" }));
    await assertFails(bad("r3", { extra: 1 }));
    await assertFails(bad("r3", { clientUid: "stranger" }, "stranger"));
    await assertFails(bad("r3", { coachUid: "coach2" }));
});

test("last seen: a user stamps only their own lastSeenAt, only with the server clock", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(updateDoc(doc(as("client"), "userProfiles/client"), { lastSeenAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "userProfiles/client"), { lastSeenAt: new Date("2030-01-01") }));
    await assertFails(updateDoc(doc(as("client"), "userProfiles/client"), { lastSeenAt: serverTimestamp(), status: "active", services: ["running"] }));
    await assertFails(updateDoc(doc(as("stranger"), "userProfiles/client"), { lastSeenAt: serverTimestamp() }));
});

test("session logs: the coach logs a session of an approved booking; the client reads it; nobody else", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "bookingRequests/b2"), {
            coachUid: "coach", clientUid: "client", status: "approved", coachNote: "", sessionType: "soccer",
            dates: ["2026-09-01", "2026-09-08", "2026-09-22", "2026-10-08", "2026-10-22", "2099-01-15"], startTime: "09:00", endTime: "10:00", slotId: "s1"
        });
        await setDoc(doc(db, "userProfiles/coach2"), { uid: "coach2", role: "coach", isCoachApproved: true, status: "active", services: [] });
        await setDoc(doc(db, "clientPackages/p1"), {
            coachUid: "coach", clientUid: "client",
            packageId: "soccer_1on1_10", packageName: "1-on-1 Soccer — 10 Sessions",
            service: "soccer_1on1", billingModel: "session_pack", cadence: "one_time",
            sessionAllowance: 10, status: "active", paymentStatus: "pending", startsAt: "2026-09-01", endsAt: null,
            coachNote: "", createdAt: Timestamp.now(), updatedAt: Timestamp.now()
        });
        await setDoc(doc(db, "clientPackages/p2"), {
            coachUid: "coach2", clientUid: "client",
            packageId: "soccer_1on1_5", packageName: "1-on-1 Soccer — 5 Sessions",
            service: "soccer_1on1", billingModel: "session_pack", cadence: "one_time",
            sessionAllowance: 5, status: "active", startsAt: "2026-09-01", endsAt: null,
            coachNote: "", createdAt: Timestamp.now(), updatedAt: Timestamp.now()
        });
        await setDoc(doc(db, "clientPackages/p3"), {
            coachUid: "coach", clientUid: "stranger",
            packageId: "soccer_1on1_single", packageName: "1-on-1 Soccer — Single Session",
            service: "soccer_1on1", billingModel: "single", cadence: "one_time",
            sessionAllowance: 1, status: "active", startsAt: "2026-09-01", endsAt: null,
            coachNote: "", createdAt: Timestamp.now(), updatedAt: Timestamp.now()
        });
        await setDoc(doc(db, "clientPackages/p4"), {
            coachUid: "coach", clientUid: "client",
            packageId: "soccer_1on1_5", packageName: "1-on-1 Soccer — 5 Sessions",
            service: "soccer_1on1", billingModel: "session_pack", cadence: "one_time",
            sessionAllowance: 5, status: "paused", paymentStatus: "pending", startsAt: "2026-09-01", endsAt: null,
            coachNote: "", createdAt: Timestamp.now(), updatedAt: Timestamp.now()
        });
        await setDoc(doc(db, "clientPackages/p5"), {
            coachUid: "coach", clientUid: "client",
            packageId: "soccer_1on1_5", packageName: "1-on-1 Soccer — 5 Sessions",
            service: "soccer_1on1", billingModel: "session_pack", cadence: "one_time",
            sessionAllowance: 5, status: "active", paymentStatus: "pending", startsAt: "2026-09-15", endsAt: null,
            coachNote: "", createdAt: Timestamp.now(), updatedAt: Timestamp.now()
        });
        await setDoc(doc(db, "clientPackages/p6"), {
            coachUid: "coach", clientUid: "client",
            packageId: "soccer_1on1_5", packageName: "1-on-1 Soccer — 5 Sessions",
            service: "soccer_1on1", billingModel: "session_pack", cadence: "one_time",
            sessionAllowance: 5, status: "active", paymentStatus: "pending", startsAt: "2026-09-01", endsAt: "2026-09-15",
            coachNote: "", createdAt: Timestamp.now(), updatedAt: Timestamp.now()
        });
    });
    const log = (extra = {}) => ({
        coachUid: "coach", clientUid: "client", bookingId: "b2", date: "2026-09-01", status: "completed",
        workedOn: "First touch and weak-foot passing", nextTime: "Wall passes 10 min a day",
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra
    });
    const ref = doc(as("coach"), "sessionLogs/b2_2026-09-01");
    await assertSucceeds(setDoc(ref, log({ packageAssignmentId: "p1" })));
    // The client can read a linked package-backed session just like any other session log.
    await assertSucceeds(getDoc(doc(as("client"), "sessionLogs/b2_2026-09-01")));
    // New package-backed sessions require an active package inside its date window.
    await assertFails(setDoc(doc(as("coach"), "sessionLogs/b2_2026-09-08"), log({ date: "2026-09-08", packageAssignmentId: "p4" })));
    await assertFails(setDoc(doc(as("coach"), "sessionLogs/b2_2026-09-08"), log({ date: "2026-09-08", packageAssignmentId: "p5" })));
    await assertFails(setDoc(doc(as("coach"), "sessionLogs/b2_2026-09-22"), log({ date: "2026-09-22", packageAssignmentId: "p6" })));

    // A package link is valid only for the same coach/client and a completed soccer session.
    await assertFails(setDoc(doc(as("coach"), "sessionLogs/b2_2026-09-08"), log({
        date: "2026-09-08", packageAssignmentId: "p2"
    })));
    await assertFails(setDoc(doc(as("coach"), "sessionLogs/b2_2026-09-22"), log({
        date: "2026-09-22", packageAssignmentId: "p3"
    })));
    await assertFails(updateDoc(ref, {
        status: "no-show", workedOn: "", nextTime: "", packageAssignmentId: "p1", updatedAt: serverTimestamp()
    }));
    // Both of them can read it and list their own.
    await assertSucceeds(getDoc(doc(as("client"), "sessionLogs/b2_2026-09-01")));
    await assertSucceeds(getDocs(query(collection(as("client"), "sessionLogs"), where("clientUid", "==", "client"))));
    await assertSucceeds(getDocs(query(collection(as("coach"), "sessionLogs"), where("coachUid", "==", "coach"))));
    // Historical package-backed logs remain editable after the package is later paused.
    await assertSucceeds(updateDoc(doc(as("coach"), "clientPackages/p1"), { status: "paused", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { workedOn: "Updated after package was paused.", updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(as("stranger"), "sessionLogs/b2_2026-09-01")));
    await assertFails(getDocs(query(collection(as("stranger"), "sessionLogs"), where("clientUid", "==", "client"))));
    // The coach changes it (no-show), keeping who / which / when.
    await assertSucceeds(updateDoc(ref, { status: "no-show", workedOn: "", nextTime: "", packageAssignmentId: null, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { date: "2026-10-08", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { status: "great", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    // A future date of the series can be cancelled in advance.
    await assertSucceeds(setDoc(doc(as("coach"), "sessionLogs/b2_2026-10-08"), log({ date: "2026-10-08", status: "cancelled", workedOn: "", nextTime: "" })));
    // But a future outcome cannot be forged before the occurrence happens.
    await assertFails(setDoc(doc(as("coach"), "sessionLogs/b2_2099-01-15"), log({ date: "2099-01-15" })));
    await assertFails(setDoc(doc(as("coach"), "sessionLogs/b2_2099-01-15"), log({ date: "2099-01-15", status: "no-show", workedOn: "", nextTime: "" })));
    await assertSucceeds(setDoc(doc(as("coach"), "sessionLogs/b2_2099-01-15"), log({ date: "2099-01-15", status: "late-cancel", workedOn: "", nextTime: "" })));
    // The client can't write or change a log; another coach can't either.
    await assertFails(setDoc(doc(as("client"), "sessionLogs/b2_2026-09-01"), log({ coachUid: "client" })));
    await assertFails(updateDoc(doc(as("client"), "sessionLogs/b2_2026-09-01"), { status: "completed", updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("client"), "sessionLogs/b2_2026-09-01")));
    await assertFails(setDoc(doc(as("coach2"), "sessionLogs/b2_2026-10-15"), log({ coachUid: "coach2", date: "2026-10-15" })));
    // Attacks on create: a date not in the booking, a request not yet approved, a wrong id,
    // a different client, unknown fields, oversized words, a forged time.
    const bad = (id, extra) => setDoc(doc(as("coach"), `sessionLogs/${id}`), log(extra));
    await assertFails(bad("b2_2026-10-15", { date: "2026-10-15" }));
    await assertFails(bad("b1_2026-10-01", { bookingId: "b1" }));
    await assertFails(bad("x_2026-10-08", { date: "2026-10-08" }));
    await assertFails(bad("b2_2026-10-22", { date: "2026-10-22", clientUid: "stranger" }));
    await assertFails(bad("b2_2026-10-22", { date: "2026-10-22", rating: 5 }));
    await assertFails(bad("b2_2026-10-22", { date: "2026-10-22", workedOn: "x".repeat(1001) }));
    await assertFails(bad("b2_2026-10-22", { date: "2026-10-22", createdAt: new Date("2020-01-01") }));
    // A future outcome (a fixed far-future date, so this never expires as the calendar moves).
    await assertFails(bad("b2_2099-01-15", { date: "2099-01-15" }));
    // Undo: the coach deletes it.
    await assertSucceeds(deleteDoc(ref));
});

test("planning cycles: the coach's own record of each planned week; the client never sees it", async () => {
    await seedLinkAndBooking();
    const cycle = (athlete, weekOf, extra = {}) => ({
        coachUid: "coach", athleteUid: athlete, weekOf, weekTo: "2026-10-18", version: 1, status: "open",
        contextHash: "1a2b3c4d", context: JSON.stringify({ sections: [] }), proposals: "[]", review: "[]", approved: "", outcome: "",
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra
    });
    // A linked client's week, and the coach's own (athlete = the coach).
    await assertSucceeds(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-12"), cycle("client", "2026-10-12")));
    await assertSucceeds(setDoc(doc(as("coach"), "planningCycles/coach_coach_2026-10-12"), cycle("coach", "2026-10-12")));
    // Later saves merge in the answer, the review and the approval.
    await assertSucceeds(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-12"),
        { proposals: JSON.stringify([{ id: "a1", days: [] }]), review: "[]", approved: JSON.stringify({ days: [] }), status: "approved", updatedAt: serverTimestamp() }, { merge: true }));
    await assertSucceeds(getDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-12")));
    const mine = await getDocs(query(collection(as("coach"), "planningCycles"), where("coachUid", "==", "coach"), where("athleteUid", "==", "client")));
    assert.equal(mine.size, 1);
    // No client clause: the client can't read or list it, or write one.
    await assertFails(getDoc(doc(as("client"), "planningCycles/coach_client_2026-10-12")));
    await assertFails(getDocs(query(collection(as("client"), "planningCycles"), where("athleteUid", "==", "client"))));
    await assertFails(setDoc(doc(as("client"), "planningCycles/client_client_2026-10-12"), { ...cycle("client", "2026-10-12"), coachUid: "client" }));
    // Another coach: no link to the client, can't read the first coach's.
    await assertFails(setDoc(doc(as("coach2"), "planningCycles/coach2_client_2026-10-12"), { ...cycle("client", "2026-10-12"), coachUid: "coach2" }));
    await assertFails(getDoc(doc(as("coach2"), "planningCycles/coach_client_2026-10-12")));
    // An unapproved account can't keep cycles, even for itself.
    await assertFails(setDoc(doc(as("stranger"), "planningCycles/stranger_stranger_2026-10-12"), { ...cycle("stranger", "2026-10-12"), coachUid: "stranger" }));
    // Not linked, a wrong id, a forged coach, an unknown status or field, too big, a made-up time.
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_other_2026-10-12"), cycle("other", "2026-10-12")));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-19"), cycle("client", "2026-10-12")));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach2_client_2026-10-12"), { ...cycle("client", "2026-10-12"), coachUid: "coach2" }));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-05"), cycle("client", "2026-10-05", { status: "published!" })));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-05"), cycle("client", "2026-10-05", { secret: "x" })));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-05"), cycle("client", "2026-10-05", { context: "x".repeat(60001) })));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-05"), cycle("client", "2026-10-05", { proposals: [{ id: 1 }] })));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-05"), cycle("client", "2026-10-05", { weekOf: "next week" })));
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-05"), cycle("client", "2026-10-05", { updatedAt: Timestamp.fromMillis(Date.now() - DAY) })));
    // The athlete and week can't be moved on an existing record.
    await assertFails(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-12"), { athleteUid: "coach", updatedAt: serverTimestamp() }, { merge: true }));
    // The full sizes fit.
    await assertSucceeds(setDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-19"), cycle("client", "2026-10-19", {
        context: "c".repeat(60000), proposals: "p".repeat(80000), review: "r".repeat(20000), approved: "a".repeat(20000), outcome: "o".repeat(40000)
    })));
    // The coach can delete their own.
    await assertSucceeds(deleteDoc(doc(as("coach"), "planningCycles/coach_client_2026-10-19")));
    await assertFails(deleteDoc(doc(as("client"), "planningCycles/coach_client_2026-10-12")));
});

// ---- Soccer homework ----
const hw = (coachUid, clientUid, extra = {}) => ({
    coachUid, clientUid, title: "Wall passes, left foot", skill: "Weak foot", note: "Count the clean ones.",
    videoId: "dQw4w9WgXcQ", startSec: 70, endSec: 220, cadence: "weekly", timesPerWeek: 3, minutes: 10, goal: null,
    dueDate: "2026-10-24", askClip: false, status: "active", logs: [], coachReply: "", reviewedAt: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra
});
const practice = (n = 38) => ({ date: "2026-10-14", count: n, feel: "okay", note: "", at: 1760000000000 });

test("homework: the linked coach assigns, the client reads and can only add a practice", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(setDoc(doc(as("coach"), "homework/h1"), hw("coach", "client")));
    await assertSucceeds(getDocs(query(collection(as("client"), "homework"), where("clientUid", "==", "client"))));
    await assertFails(getDoc(doc(as("stranger"), "homework/h1")));
    // The client adds one practice...
    await assertSucceeds(updateDoc(doc(as("client"), "homework/h1"), { logs: arrayUnion(practice()), updatedAt: serverTimestamp() }));
    // ...but can't add two at once, rewrite the assignment, or delete it.
    await assertFails(updateDoc(doc(as("client"), "homework/h1"), { logs: arrayUnion(practice(1), practice(2)), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "homework/h1"), { title: "Nothing to do", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "homework/h1"), { dueDate: "2027-01-01", logs: arrayUnion(practice()), updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("client"), "homework/h1")));
    // A stranger can't add practices to someone else's homework.
    await assertFails(updateDoc(doc(as("stranger"), "homework/h1"), { logs: arrayUnion(practice()), updatedAt: serverTimestamp() }));
});

test("homework: only a linked coach creates it, well-formed, with no practices yet", async () => {
    await seedLinkAndBooking();
    await assertFails(setDoc(doc(as("client"), "homework/h2"), hw("client", "client")));
    await assertFails(setDoc(doc(as("stranger"), "homework/h3"), hw("stranger", "stranger")));
    await assertFails(setDoc(doc(as("coach"), "homework/h4"), hw("coach", "stranger")));
    await assertFails(setDoc(doc(as("coach"), "homework/h5"), hw("coach", "client", { title: "" })));
    await assertFails(setDoc(doc(as("coach"), "homework/h6"), hw("coach", "client", { videoId: "not a video!" })));
    await assertFails(setDoc(doc(as("coach"), "homework/h7"), hw("coach", "client", { cadence: "hourly" })));
    await assertFails(setDoc(doc(as("coach"), "homework/h8"), hw("coach", "client", { logs: [practice()] })));
    await assertFails(setDoc(doc(as("coach"), "homework/h9"), hw("coach", "client", { privateNote: "x" })));
    await assertSucceeds(setDoc(doc(as("coach"), "homework/h10"), hw("coach", "client", { videoId: "", startSec: null, endSec: null })));
});

test("homework: the coach edits and reviews but can't touch the practices or re-point it", async () => {
    await seedLinkAndBooking();
    await assertSucceeds(setDoc(doc(as("coach"), "homework/h1"), hw("coach", "client")));
    await assertSucceeds(updateDoc(doc(as("client"), "homework/h1"), { logs: arrayUnion(practice()), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "homework/h1"), { coachReply: "Nice work", reviewedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "homework/h1"), { status: "archived", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), "homework/h1"), { logs: [], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("coach"), "homework/h1"), { clientUid: "stranger", updatedAt: serverTimestamp() }));
    // An archived assignment takes no more practices.
    await assertFails(updateDoc(doc(as("client"), "homework/h1"), { logs: arrayUnion(practice(5)), updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(as("coach"), "homework/h1")));
});

test("homework: a full assignment (200 practices, longest text) still saves", async () => {
    await seedLinkAndBooking();
    const logs = Array.from({ length: 199 }, (_, i) => ({ date: "2026-10-14", count: i, feel: "okay", note: "n".repeat(300), at: i }));
    await env.withSecurityRulesDisabled(async ctx => {
        await setDoc(doc(ctx.firestore(), "homework/hfull"), hw("coach", "client", { logs, createdAt: new Date(), updatedAt: new Date() }));
    });
    await assertSucceeds(updateDoc(doc(as("client"), "homework/hfull"), { logs: arrayUnion(practice(200)), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "homework/hfull"), { title: "x".repeat(100), note: "y".repeat(1000), coachReply: "z".repeat(300), updatedAt: serverTimestamp() }));
});

test("session reports: a log can carry a headline, drills and skill levels, within limits", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => {
        await setDoc(doc(ctx.firestore(), "bookingRequests/b2"), {
            coachUid: "coach", clientUid: "client", status: "approved", coachNote: "", sessionType: "soccer",
            dates: ["2026-09-01", "2026-09-08", "2026-09-22"], startTime: "09:00", endTime: "10:00", slotId: "s1"
        });
    });
    const log = (date, extra = {}) => ({
        coachUid: "coach", clientUid: "client", bookingId: "b2", date, status: "completed",
        workedOn: "First touch", nextTime: "Wall passes", createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra
    });
    const at = d => doc(as("coach"), `sessionLogs/b2_${d}`);
    await assertSucceeds(setDoc(at("2026-09-01"), log("2026-09-01", {
        focus: "Finishing under pressure",
        drills: [{ name: "Rondo 4v1", result: "12 min" }],
        skills: [{ skill: "Weak foot", level: 3 }]
    })));
    // The fullest report still saves (12 drills, 8 skills, longest headline).
    await assertSucceeds(setDoc(at("2026-09-08"), log("2026-09-08", {
        focus: "x".repeat(100),
        drills: Array.from({ length: 12 }, (_, i) => ({ name: `Drill ${i}`.padEnd(60, "d"), result: "r".repeat(20) })),
        skills: Array.from({ length: 8 }, (_, i) => ({ skill: `Skill ${i}`, level: 5 }))
    })));
    await assertFails(setDoc(at("2026-09-22"), log("2026-09-22", { focus: "x".repeat(101) })));
    await assertFails(setDoc(at("2026-09-22"), log("2026-09-22", { drills: Array.from({ length: 13 }, () => ({ name: "d", result: "" })) })));
    await assertFails(setDoc(at("2026-09-22"), log("2026-09-22", { skills: Array.from({ length: 9 }, () => ({ skill: "s", level: 1 })) })));
    await assertFails(setDoc(at("2026-09-22"), log("2026-09-22", { focus: 5 })));
    await assertFails(setDoc(at("2026-09-22"), log("2026-09-22", { notes: "private" })));
    // Old logs with no report fields still save.
    await assertSucceeds(setDoc(at("2026-09-22"), log("2026-09-22")));
    // The client reads the report, and can't write one.
    await assertSucceeds(getDoc(doc(as("client"), "sessionLogs/b2_2026-09-01")));
    await assertFails(updateDoc(doc(as("client"), "sessionLogs/b2_2026-09-01"), { focus: "I coach myself", updatedAt: serverTimestamp() }));
});

test("Southbound Playbook sync doc: only its owner can read or write it", async () => {
    const ref = db => doc(db, "users/client/sync/playbook");
    const mine = env.authenticatedContext("client").firestore();
    await assertSucceeds(setDoc(ref(mine), { keys: { "sb-playbook-roster": { v: "{}", at: 1 } }, updatedAt: 1 }, { merge: true }));
    await assertSucceeds(getDoc(ref(mine)));
    for (const other of ["stranger", "coach"]) {
        const db = env.authenticatedContext(other).firestore();
        await assertFails(getDoc(ref(db)));
        await assertFails(setDoc(ref(db), { keys: {}, updatedAt: 2 }, { merge: true }));
    }
    await assertFails(getDoc(ref(env.unauthenticatedContext().firestore())));
});

test("homework: a Playbook diagram saves, stays link-safe and small, and only the coach changes it", async () => {
    await seedLinkAndBooking();
    const tok = "z" + "A".repeat(600);
    await assertSucceeds(setDoc(doc(as("coach"), "homework/d1"), hw("coach", "client", { diagram: tok })));
    await assertSucceeds(setDoc(doc(as("coach"), "homework/d2"), hw("coach", "client", { diagram: "A".repeat(4000) })));
    await assertFails(setDoc(doc(as("coach"), "homework/d3"), hw("coach", "client", { diagram: "A".repeat(4001) })));
    await assertFails(setDoc(doc(as("coach"), "homework/d4"), hw("coach", "client", { diagram: "<script>alert(1)</script>" })));
    await assertFails(setDoc(doc(as("coach"), "homework/d5"), hw("coach", "client", { diagram: 5 })));
    await assertSucceeds(updateDoc(doc(as("client"), "homework/d1"), { logs: arrayUnion(practice()), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("client"), "homework/d1"), { diagram: "z", logs: arrayUnion(practice(2)), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as("coach"), "homework/d1"), { diagram: "zB", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("stranger"), "homework/d1"), { diagram: "zC", updatedAt: serverTimestamp() }));
    // Old homework without the field keeps working.
    await assertSucceeds(setDoc(doc(as("coach"), "homework/d6"), hw("coach", "client")));
    await assertSucceeds(updateDoc(doc(as("coach"), "homework/d6"), { coachReply: "ok", updatedAt: serverTimestamp() }));
});

// ---- Session plans ----
const sp = (coachUid, over = {}) => ({
    coachUid, key: "s1", date: "2026-10-22", startTime: "18:00", title: "U12 passing", mode: "plan", focus: "Passing under pressure",
    lines: ["6:00 PM|Warm-up|8 min", "6:08 PM|Rondo 4v1|12 min"], bring: "Ball, water", clientUids: ["client", "other"],
    updatedAt: serverTimestamp(), ...over
});
test("session plans: the coach writes their own, booked clients read, strangers don't", async () => {
    await assertSucceeds(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach")));
    await assertSucceeds(getDoc(doc(as("client"), "sessionPlans/coach_s1_2026-10-22")));
    await assertSucceeds(getDocs(query(collection(as("client"), "sessionPlans"), where("clientUids", "array-contains", "client"))));
    await assertFails(getDoc(doc(as("stranger"), "sessionPlans/coach_s1_2026-10-22")));
    await assertSucceeds(getDocs(query(collection(as("coach"), "sessionPlans"), where("coachUid", "==", "coach"))));
    // Clients and strangers can't write, change or delete.
    await assertFails(setDoc(doc(as("client"), "sessionPlans/client_s1_2026-10-22"), sp("client")));
    await assertFails(updateDoc(doc(as("client"), "sessionPlans/coach_s1_2026-10-22"), { title: "Hacked", updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("client"), "sessionPlans/coach_s1_2026-10-22")));
    await assertFails(deleteDoc(doc(as("stranger"), "sessionPlans/coach_s1_2026-10-22")));
    // Updating (a new client booked) and deleting work for the coach.
    await assertSucceeds(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach", { clientUids: ["client", "other", "third"] })));
    await assertSucceeds(deleteDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22")));
});
test("session plans: well-formed only, the id must be the coach's, a coach can't take over another's plan", async () => {
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/other_s1_2026-10-22"), sp("coach")));
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/coach_s2_2026-10-22"), sp("coach")));
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach", { title: "" })));
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach", { mode: "secret" })));
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach", { lines: Array(13).fill("a|b|1 min") })));
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach", { lines: ["x".repeat(111)] })));
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach", { privateNote: "x" })));
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-22"), sp("coach", { clientUids: Array(41).fill("u") })));
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "sessionPlans/other_s1_2026-10-22"), sp("other")); });
    await assertFails(setDoc(doc(as("coach"), "sessionPlans/other_s1_2026-10-22"), sp("other")));
    // The fullest plan still saves (12 lines, longest text, 40 clients).
    const full = sp("coach", { title: "t".repeat(80), focus: "f".repeat(200), bring: "b".repeat(200), lines: Array(12).fill("6:00 PM|" + "n".repeat(60) + "|120 min"), clientUids: Array.from({ length: 40 }, (_, i) => "u".repeat(28) + String(i).padStart(2, "0")) });
    await assertSucceeds(setDoc(doc(as("coach"), "sessionPlans/coach_s1_2026-10-23".replace("10-23", "10-22")), full));
});

// ---- Coach roles (2026-11-14): admin / online / soccer ----

async function seedScopedCoaches() {
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "userProfiles/soccerCoach"), { uid: "soccerCoach", role: "coach", isCoachApproved: true, coachScope: "soccer", status: "active", services: [], displayName: "Soccer Coach", email: "s@example.com" });
        await setDoc(doc(db, "userProfiles/onlineCoach"), { uid: "onlineCoach", role: "coach", isCoachApproved: true, coachScope: "online", status: "active", services: [], displayName: "Online Coach", email: "o@example.com" });
        await setDoc(doc(db, "userProfiles/kid"), { uid: "kid", role: "client", isCoachApproved: false, status: "pending", services: [], displayName: "Kid", email: "k@example.com" });
        await setDoc(doc(db, "coachLinks/soccerCoach_kid"), { coachUid: "soccerCoach", clientUid: "kid" });
        await setDoc(doc(db, "coachLinks/onlineCoach_kid"), { coachUid: "onlineCoach", clientUid: "kid" });
    });
}

test("roles: the admin can turn an existing client into a soccer or online coach", async () => {
    await seedScopedCoaches();
    await assertSucceeds(updateDoc(doc(as("coach"), "userProfiles/client"), { role: "coach", isCoachApproved: true, coachScope: "soccer" }));
    await assertSucceeds(updateDoc(doc(as("coach"), "userProfiles/client"), { coachScope: "online" }));
    await assertFails(updateDoc(doc(as("coach"), "userProfiles/client"), { coachScope: "owner" }));
});

test("roles: a scoped coach cannot promote anyone or change a role", async () => {
    await seedScopedCoaches();
    for (const who of ["soccerCoach", "onlineCoach"]) {
        const db = as(who);
        await assertFails(updateDoc(doc(db, "userProfiles/kid"), { role: "coach", isCoachApproved: true, coachScope: "admin" }));
        await assertFails(updateDoc(doc(db, "userProfiles/kid"), { isCoachApproved: true }));
        await assertFails(updateDoc(doc(db, "userProfiles/kid"), { coachScope: "soccer" }));
        await assertFails(updateDoc(doc(db, who === "soccerCoach" ? "userProfiles/soccerCoach" : "userProfiles/onlineCoach"), { coachScope: "admin" }));
    }
});

test("roles: only the admin approves; a scoped coach changes only their own player's services, inside their side", async () => {
    await seedScopedCoaches();
    const kid = who => doc(as(who), "userProfiles/kid");
    await assertFails(updateDoc(kid("soccerCoach"), { status: "active", services: ["soccer_group"] }));
    await assertSucceeds(updateDoc(kid("coach"), { status: "active", services: ["running", "soccer_1on1"] }));
    // Adding or dropping a soccer service leaves Running alone.
    await assertSucceeds(updateDoc(kid("soccerCoach"), { services: ["running", "soccer_1on1", "soccer_group"] }));
    await assertSucceeds(updateDoc(kid("soccerCoach"), { services: ["soccer_group", "running"] }));
    await assertFails(updateDoc(kid("soccerCoach"), { services: ["soccer_group"] }));
    await assertFails(updateDoc(kid("soccerCoach"), { services: ["running", "strength", "soccer_group"] }));
    await assertFails(updateDoc(kid("soccerCoach"), { services: ["running", "soccer_group", "made_up"] }));
    await assertFails(updateDoc(kid("soccerCoach"), { status: "archived" }));
    await assertFails(updateDoc(kid("soccerCoach"), { displayName: "Renamed" }));
    await assertSucceeds(updateDoc(kid("onlineCoach"), { services: ["soccer_group", "running", "strength"] }));
    await assertFails(updateDoc(kid("onlineCoach"), { services: ["running"] }));
});

test("roles: a scoped coach cannot touch or look up anyone who isn't their player", async () => {
    await seedScopedCoaches();
    const db = as("soccerCoach");
    // "client" is Eddie's active client; "stranger" is still pending. Neither is linked to this coach.
    for (const change of [{ status: "archived" }, { services: [] }, { services: ["online_coaching", "soccer_group"] }, { displayName: "Renamed" }]) {
        await assertFails(updateDoc(doc(db, "userProfiles/client"), change));
    }
    await assertFails(updateDoc(doc(db, "userProfiles/coach"), { status: "archived" }));
    await assertFails(getDoc(doc(db, "userProfiles/stranger")));
    await assertFails(getDoc(doc(db, "clientDirectory/client")));
    await assertFails(getDocs(query(collection(db, "clientDirectory"), where("status", "==", "active"))));
    await assertFails(getDocs(query(collection(db, "clientDirectory"), where("status", "==", "pending"))));
    await assertFails(getDocs(collection(db, "applications")));
    await assertFails(deleteDoc(doc(db, "clientDirectory/client")));
    await assertSucceeds(getDocs(query(collection(as("coach"), "clientDirectory"), where("status", "==", "pending"))));
});

const linkData = (coachUid, extra = {}) => ({ coachUid, coachName: "Coach", coachEmail: "x@example.com", clientUid: "client", clientName: "Cam Client", clientEmail: "client@example.com", inviteCode: "", linkedAt: serverTimestamp(), ...extra });

test("assigning: the admin gives a player to a coach and takes them back; a coach can't add their own", async () => {
    await seedScopedCoaches();
    const at = (who, coach) => doc(as(who), `coachLinks/${coach}_client`);
    await assertFails(setDoc(at("soccerCoach", "soccerCoach"), linkData("soccerCoach")));
    await assertFails(setDoc(at("soccerCoach", "onlineCoach"), linkData("onlineCoach")));
    await assertFails(setDoc(at("coach", "stranger"), linkData("stranger")));
    await assertFails(setDoc(at("coach", "soccerCoach"), linkData("soccerCoach", { clientName: "Wrong" })));
    await assertFails(getDoc(doc(as("soccerCoach"), "clientRecords/client")));
    await assertSucceeds(setDoc(at("coach", "soccerCoach"), linkData("soccerCoach")));
    await assertSucceeds(getDoc(doc(as("soccerCoach"), "clientRecords/client")));
    await assertSucceeds(getDoc(doc(as("soccerCoach"), "userProfiles/client")));
    await assertFails(deleteDoc(at("onlineCoach", "soccerCoach")));
    await assertSucceeds(deleteDoc(at("coach", "soccerCoach")));
    await assertFails(getDoc(doc(as("soccerCoach"), "clientRecords/client")));
    // The family's own code still works, and can't be dressed up as a camp.
    await env.withSecurityRulesDisabled(async ctx => { await updateDoc(doc(ctx.firestore(), "userProfiles/soccerCoach"), { displayName: "Coach One" }); });
    await assertSucceeds(redeem(as("soccerCoach"), "soccerCoach", "client", "GOOD01"));
});

test("camps: only the admin writes one, its own coaches read it, and the shape is checked", async () => {
    await seedScopedCoaches();
    const camp = (extra = {}) => ({ name: "Summer camp", startDate: "2027-07-27", endDate: "2027-07-29", coachUids: ["soccerCoach"], playerUids: ["client", "kid"], updatedAt: serverTimestamp(), ...extra });
    const at = who => doc(as(who), "camps/c1");
    await assertFails(setDoc(at("soccerCoach"), camp()));
    await assertSucceeds(setDoc(at("coach"), camp()));
    await assertSucceeds(setDoc(at("coach"), camp({ playerUids: Array.from({ length: 100 }, (_, i) => `p${i}`) })));
    await assertFails(setDoc(at("coach"), camp({ playerUids: Array.from({ length: 101 }, (_, i) => `p${i}`) })));
    await assertFails(setDoc(at("coach"), camp({ name: "" })));
    await assertFails(setDoc(at("coach"), camp({ startDate: "July" })));
    await assertFails(setDoc(at("coach"), camp({ extra: 1 })));
    await assertSucceeds(getDocs(query(collection(as("soccerCoach"), "camps"), where("coachUids", "array-contains", "soccerCoach"))));
    await assertFails(getDocs(collection(as("soccerCoach"), "camps")));
    await assertFails(getDoc(at("onlineCoach")));
    await assertFails(getDoc(at("client")));
    await assertFails(updateDoc(at("soccerCoach"), { coachUids: ["soccerCoach", "onlineCoach"], updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(at("soccerCoach")));
    await assertSucceeds(deleteDoc(at("coach")));
});

test("campInfo: a camp's players and coaches read its details, nobody else does, only the admin writes", async () => {
    await seedScopedCoaches();
    const info = (extra = {}) => ({ name: "Summer camp", startDate: "2027-07-27", endDate: "2027-07-29", time: "9 to 12", place: "Park", days: ["a", "b"], bring: ["Cleats"], note: "", updatedAt: serverTimestamp(), ...extra });
    const at = who => doc(as(who), "campInfo/c1");
    // Details without a camp behind them are unreadable to a player.
    await assertSucceeds(setDoc(at("coach"), info()));
    await assertFails(getDoc(at("kid")));
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "camps/c1"), { name: "Summer camp", startDate: "2027-07-27", endDate: "2027-07-29", coachUids: ["soccerCoach"], playerUids: ["kid"] }); });
    await assertSucceeds(getDoc(at("kid")));            // a player in the camp
    await assertSucceeds(getDoc(at("soccerCoach")));     // a coach of the camp
    await assertSucceeds(getDoc(at("coach")));           // the admin
    await assertFails(getDoc(at("client")));             // a player not in it
    await assertFails(getDoc(at("onlineCoach")));        // a coach not on it
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "campInfo/c1")));
    await assertFails(getDocs(collection(as("kid"), "campInfo")));
    await assertFails(getDocs(collection(as("soccerCoach"), "campInfo")));
    await assertSucceeds(getDocs(collection(as("coach"), "campInfo")));
    // Nobody but the admin writes or deletes.
    await assertFails(setDoc(at("kid"), info()));
    await assertFails(setDoc(at("soccerCoach"), info()));
    await assertFails(updateDoc(at("soccerCoach"), { time: "noon", updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(at("kid")));
    // The shape and limits.
    await assertFails(setDoc(at("coach"), info({ name: "" })));
    await assertFails(setDoc(at("coach"), info({ startDate: "July" })));
    await assertFails(setDoc(at("coach"), info({ extra: 1 })));
    await assertFails(setDoc(at("coach"), info({ playerUids: ["kid"] })));
    await assertFails(setDoc(at("coach"), info({ time: "x".repeat(81) })));
    await assertFails(setDoc(at("coach"), info({ place: "x".repeat(161) })));
    await assertFails(setDoc(at("coach"), info({ note: "x".repeat(401) })));
    await assertFails(setDoc(at("coach"), info({ days: Array(11).fill("a") })));
    await assertFails(setDoc(at("coach"), info({ bring: Array(21).fill("a") })));
    await assertFails(setDoc(at("coach"), info({ updatedAt: new Date() })));
    // The fullest possible document saves.
    await assertSucceeds(setDoc(at("coach"), info({ time: "x".repeat(80), place: "x".repeat(160), note: "x".repeat(400), days: Array(10).fill("x".repeat(120)), bring: Array(20).fill("x".repeat(60)) })));
    // A player taken out of the camp stops reading it.
    await env.withSecurityRulesDisabled(async ctx => { await updateDoc(doc(ctx.firestore(), "camps/c1"), { playerUids: [] }); });
    await assertFails(getDoc(at("kid")));
    await assertSucceeds(deleteDoc(at("coach")));
});

test("camps: a camp player is seen by the camp's coach, but their services and the link stay the admin's", async () => {
    await seedScopedCoaches();
    const at = who => doc(as(who), "coachLinks/soccerCoach_client");
    await assertFails(setDoc(at("coach"), linkData("soccerCoach", { campIds: [] })));
    await assertFails(setDoc(at("coach"), linkData("soccerCoach", { campIds: "c1" })));
    await assertSucceeds(setDoc(at("coach"), linkData("soccerCoach", { campIds: ["c1"] })));
    await assertSucceeds(getDoc(doc(as("soccerCoach"), "userProfiles/client")));
    await assertFails(updateDoc(doc(as("soccerCoach"), "userProfiles/client"), { services: ["online_coaching", "soccer_group"] }));
    await assertFails(updateDoc(at("soccerCoach"), { campIds: ["c1", "c2"] }));
    await assertFails(updateDoc(at("coach"), { clientUid: "kid" }));
    await assertSucceeds(updateDoc(at("coach"), { campIds: ["c1", "c2"] }));
    // Dropping campIds makes them the coach's own player.
    await assertSucceeds(updateDoc(at("coach"), { campIds: deleteField() }));
    await assertSucceeds(updateDoc(doc(as("soccerCoach"), "userProfiles/client"), { services: ["online_coaching", "soccer_group"] }));
    await assertSucceeds(getDocs(query(collection(as("coach"), "coachLinks"), where("campIds", "array-contains", "c1"))));
});

test("roles: only the admin reads the website inbox, and nobody can self-grant a scope", async () => {
    await seedScopedCoaches();
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "inquiries/q9"), { note: "hi" }); });
    await assertSucceeds(getDoc(doc(as("coach"), "inquiries/q9")));
    await assertFails(getDoc(doc(as("soccerCoach"), "inquiries/q9")));
    await assertFails(getDoc(doc(as("onlineCoach"), "inquiries/q9")));
    await assertFails(updateDoc(doc(as("client"), "userProfiles/client"), { coachScope: "admin", isCoachApproved: true }));
    await assertFails(setDoc(doc(as("new9"), "userProfiles/new9"), { uid: "new9", role: "client", isCoachApproved: false, coachScope: "admin", status: "pending", services: [], displayName: "N", email: "n@example.com" }));
});

test("roles: the admin reads every coach's links, bookings and homework; a scoped coach does not read another coach's", async () => {
    await seedScopedCoaches();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "bookingRequests/sb1"), { coachUid: "soccerCoach", clientUid: "kid", status: "requested", dates: ["2026-11-20"], startTime: "09:00" });
        await setDoc(doc(db, "homework/hw1"), { coachUid: "soccerCoach", clientUid: "kid", title: "Wall passes", status: "active", logs: [] });
    });
    const admin = as("coach");
    await assertSucceeds(getDocs(query(collection(admin, "coachLinks"), where("coachUid", "==", "soccerCoach"))));
    await assertSucceeds(getDocs(query(collection(admin, "bookingRequests"), where("coachUid", "==", "soccerCoach"))));
    await assertSucceeds(getDocs(query(collection(admin, "homework"), where("coachUid", "==", "soccerCoach"))));
    const other = as("onlineCoach");
    await assertFails(getDocs(query(collection(other, "bookingRequests"), where("coachUid", "==", "soccerCoach"))));
    await assertFails(getDocs(query(collection(other, "homework"), where("coachUid", "==", "soccerCoach"))));
    await assertFails(getDocs(query(collection(other, "coachLinks"), where("coachUid", "==", "soccerCoach"))));
    await assertFails(getDoc(doc(other, "homework/hw1")));
});

test("parent links: one exact address reads it with no sign-in, nobody lists, only the linked coach writes", async () => {
    await seedScopedCoaches();
    const token = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6";
    const body = (extra = {}) => ({ coachUid: "soccerCoach", clientUid: "kid", firstName: "Ava", coachFirst: "Coach", last: { date: "2026-11-14", focus: "Weak foot", workedOn: "Passing", nextTime: "Head up" }, homework: "Wall passes|2 of 3", updatedAt: serverTimestamp(), ...extra });
    const coach = as("soccerCoach");
    await assertSucceeds(setDoc(doc(coach, `parentLinks/${token}`), body()));
    // Someone with the exact address, signed out, reads that one document.
    const anon = env.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anon, `parentLinks/${token}`)));
    // Nobody lists them, and a short or guessable address is refused.
    await assertFails(getDocs(collection(anon, "parentLinks")));
    await assertFails(getDocs(collection(as("onlineCoach"), "parentLinks")));
    await assertFails(getDoc(doc(anon, "parentLinks/short")));
    await assertSucceeds(getDocs(query(collection(coach, "parentLinks"), where("coachUid", "==", "soccerCoach"))));
    // Only the linked coach creates; a coach not linked to the player cannot, nor can the player or anyone else.
    await assertFails(setDoc(doc(as("coach"), "parentLinks/b1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"), body({ coachUid: "coach" })));
    await assertFails(setDoc(doc(as("coach"), "parentLinks/c1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"), body({ coachUid: "soccerCoach" })));
    await assertFails(setDoc(doc(as("kid"), "parentLinks/d1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"), body()));
    // The wrong fields or too much text are refused (no email, no notes).
    await assertFails(setDoc(doc(coach, "parentLinks/e1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"), body({ email: "p@example.com" })));
    await assertFails(setDoc(doc(coach, "parentLinks/f1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"), body({ homework: "x".repeat(901) })));
    // Refresh by the owner works, by another coach does not, and deleting ends the link.
    await assertSucceeds(updateDoc(doc(coach, `parentLinks/${token}`), { homework: "Wall passes|3 of 3", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as("onlineCoach"), `parentLinks/${token}`), { homework: "hacked", updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("onlineCoach"), `parentLinks/${token}`)));
    await assertFails(deleteDoc(doc(anon, `parentLinks/${token}`)));
    await assertSucceeds(deleteDoc(doc(coach, `parentLinks/${token}`)));
    assert.equal((await getDoc(doc(anon, `parentLinks/${token}`))).exists(), false, "the link is gone once deleted");
});

test("roles: only the admin can link another coach as their client", async () => {
    await seedScopedCoaches();
    const data = (coachUid, email) => ({ coachUid, coachName: "X", coachEmail: email, clientUid: "soccerCoach", clientName: "Soccer Coach", clientEmail: "s@example.com", inviteCode: "", linkedAt: serverTimestamp() });
    await assertFails(setDoc(doc(as("onlineCoach"), "coachLinks/onlineCoach_soccerCoach"), data("onlineCoach", "o@example.com")));
    await assertSucceeds(setDoc(doc(as("coach"), "coachLinks/coach_soccerCoach"), data("coach", "coach@example.com")));
    // Then the admin's Client Hub opens for them (a linked coach can read the client's record boundary).
    await assertSucceeds(getDoc(doc(as("coach"), "userProfiles/soccerCoach")));
});

test("roles: a soccer coach does not read another coach's homework", async () => {
    await seedScopedCoaches();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "userProfiles/soccerCoach2"), { uid: "soccerCoach2", role: "coach", isCoachApproved: true, coachScope: "soccer", status: "active", services: [], displayName: "Second Soccer", email: "s2@example.com" });
        await setDoc(doc(db, "homework/hw1"), { coachUid: "soccerCoach", clientUid: "kid", title: "Wall passes", status: "active", logs: [] });
        await setDoc(doc(db, "bookingRequests/sb1"), { coachUid: "soccerCoach", clientUid: "kid", status: "requested", dates: ["2026-11-20"], startTime: "09:00" });
    });
    const second = as("soccerCoach2");
    await assertFails(getDocs(collection(second, "homework")));
    await assertFails(getDoc(doc(second, "homework/hw1")));
    await assertSucceeds(getDocs(query(collection(second, "homework"), where("coachUid", "==", "soccerCoach2"))));
    await assertFails(updateDoc(doc(second, "homework/hw1"), { title: "Mine now" }));
    await assertFails(deleteDoc(doc(second, "homework/hw1")));
    await assertFails(getDoc(doc(second, "bookingRequests/sb1")));
    await assertFails(getDocs(collection(as("onlineCoach"), "homework")));
    await assertFails(getDocs(collection(as("client"), "homework")));
});

test("roles: the admin lists and reads coach profiles; nobody else can list profiles", async () => {
    await seedScopedCoaches();
    await assertSucceeds(getDocs(query(collection(as("coach"), "userProfiles"), where("isCoachApproved", "==", true))));
    await assertSucceeds(getDoc(doc(as("coach"), "userProfiles/soccerCoach")));
    await assertFails(getDocs(query(collection(as("coach"), "userProfiles"))));
    await assertFails(getDocs(query(collection(as("soccerCoach"), "userProfiles"), where("isCoachApproved", "==", true))));
    await assertFails(getDocs(query(collection(as("client"), "userProfiles"), where("isCoachApproved", "==", true))));
    await assertFails(getDoc(doc(as("onlineCoach"), "userProfiles/soccerCoach")));
});

test("session plan notes: only the coach who owns the plan reads or writes them", async () => {
    await seedScopedCoaches();
    const mine = doc(as("coach"), "sessionPlanNotes/coach_s1_2026-11-17");
    const good = { coachUid: "coach", key: "s1", date: "2026-11-17", notes: ["Two touch max.", "", "x".repeat(300)], updatedAt: serverTimestamp() };
    assert.equal((await getDoc(mine)).exists(), false);
    await assertSucceeds(setDoc(mine, good));
    await assertSucceeds(getDoc(mine));
    await assertSucceeds(setDoc(mine, { ...good, notes: Array(12).fill("y".repeat(300)) }));
    await assertFails(setDoc(mine, { ...good, notes: Array(13).fill("a") }));
    await assertFails(setDoc(mine, { ...good, notes: Array(12).fill("y".repeat(301)) }));
    await assertFails(setDoc(mine, { ...good, extra: 1 }));
    await assertFails(setDoc(doc(as("coach"), "sessionPlanNotes/coach_s2_2026-11-17"), good));
    await assertFails(getDoc(doc(as("client"), "sessionPlanNotes/coach_s1_2026-11-17")));
    await assertFails(getDoc(doc(as("soccerCoach"), "sessionPlanNotes/coach_s1_2026-11-17")));
    await assertFails(setDoc(doc(as("soccerCoach"), "sessionPlanNotes/coach_s1_2026-11-17"), { ...good, coachUid: "soccerCoach" }));
    await assertFails(setDoc(doc(as("client"), "sessionPlanNotes/client_s1_2026-11-17"), { ...good, coachUid: "client" }));
    await assertSucceeds(deleteDoc(mine));
});

test("session wraps: coach only, shape checked, and sending a log still needs the real booking", async () => {
    await seedScopedCoaches();
    const mine = doc(as("coach"), "sessionWraps/coach_s1_2026-11-17");
    const good = { coachUid: "coach", key: "s1", date: "2026-11-17", missed: ["kid"], parts: [{ name: "Rondo", status: "done", how: "Sharp" }], summary: "Great energy.", lines: { kid: "Opens up on the right." }, updatedAt: serverTimestamp() };
    assert.equal((await getDoc(mine)).exists(), false);
    await assertSucceeds(setDoc(mine, good));
    await assertSucceeds(setDoc(mine, { ...good, sentAt: serverTimestamp() }));
    await assertSucceeds(getDoc(mine));
    await assertFails(setDoc(mine, { ...good, summary: "x".repeat(701) }));
    await assertFails(setDoc(mine, { ...good, parts: Array(13).fill({ name: "a" }) }));
    await assertFails(setDoc(mine, { ...good, lines: "text" }));
    await assertFails(setDoc(mine, { ...good, extra: 1 }));
    await assertFails(setDoc(doc(as("coach"), "sessionWraps/coach_s2_2026-11-17"), good));
    await assertFails(getDoc(doc(as("client"), "sessionWraps/coach_s1_2026-11-17")));
    await assertFails(getDoc(doc(as("soccerCoach"), "sessionWraps/coach_s1_2026-11-17")));
    await assertFails(setDoc(doc(as("client"), "sessionWraps/client_s1_2026-11-17"), { ...good, coachUid: "client" }));
    await assertSucceeds(deleteDoc(mine));
});

test("who's here: the first tap creates the wrap up, later taps change only the missed list", async () => {
    await seedScopedCoaches();
    // The same writes as saveAttendance in js/sessionPlans.js.
    const ref = doc(as("soccerCoach"), "sessionWraps/soccerCoach_s1_2026-11-17");
    const tap = { coachUid: "soccerCoach", key: "s1", date: "2026-11-17", updatedAt: serverTimestamp() };
    await assertSucceeds(setDoc(ref, { ...tap, missed: ["kid"], parts: [], summary: "", lines: {}, carry: [] }, { merge: true }));
    await assertSucceeds(setDoc(ref, { ...tap, missed: [], parts: [{ name: "Rondo", status: "done", how: "Sharp" }], summary: "Great energy.", lines: { kid: "Heads up." }, carry: ["kid"] }));
    await assertSucceeds(setDoc(ref, { ...tap, missed: ["kid"] }, { merge: true }));
    const after = (await getDoc(ref)).data();
    assert.deepEqual([after.missed, after.summary, after.parts.length, after.lines.kid, after.carry], [["kid"], "Great energy.", 1, "Heads up.", ["kid"]]);
    await assertFails(setDoc(doc(as("client"), "sessionWraps/soccerCoach_s1_2026-11-17"), { missed: [] }, { merge: true }));
    await assertFails(setDoc(doc(as("onlineCoach"), "sessionWraps/soccerCoach_s1_2026-11-17"), { missed: [] }, { merge: true }));
});

test("session wraps carry list and session templates: coach only, lists by coachUid", async () => {
    await seedScopedCoaches();
    const wrap = doc(as("coach"), "sessionWraps/coach_s1_2026-11-17");
    const base = { coachUid: "coach", key: "s1", date: "2026-11-17", missed: [], parts: [], summary: "x", lines: { kid: "y" }, carry: ["kid"], updatedAt: serverTimestamp() };
    await assertSucceeds(setDoc(wrap, base));
    await assertFails(setDoc(wrap, { ...base, carry: Array(41).fill("a") }));
    await assertFails(setDoc(wrap, { ...base, carry: "kid" }));
    await assertSucceeds(getDocs(query(collection(as("coach"), "sessionWraps"), where("coachUid", "==", "coach"))));
    await assertFails(getDocs(query(collection(as("coach"), "sessionWraps"), where("coachUid", "==", "soccerCoach"))));
    await assertFails(getDocs(query(collection(as("soccerCoach"), "sessionWraps"), where("coachUid", "==", "coach"))));
    const t = doc(as("coach"), "sessionTemplates/coach_t1");
    const tpl = { coachUid: "coach", name: "First touch night", focus: "First touch", bring: "Ball", parts: [{ kind: "Warm-up", name: "Rondo", mins: 10, note: "private" }], updatedAt: serverTimestamp() };
    assert.equal((await getDoc(t)).exists(), false);
    await assertSucceeds(setDoc(t, tpl));
    await assertSucceeds(getDoc(t));
    await assertSucceeds(getDocs(query(collection(as("coach"), "sessionTemplates"), where("coachUid", "==", "coach"))));
    await assertFails(setDoc(t, { ...tpl, name: "" }));
    await assertFails(setDoc(t, { ...tpl, parts: Array(13).fill({}) }));
    await assertFails(setDoc(t, { ...tpl, extra: 1 }));
    await assertFails(setDoc(doc(as("coach"), "sessionTemplates/other_t1"), tpl));
    await assertFails(getDoc(doc(as("client"), "sessionTemplates/coach_t1")));
    await assertFails(getDoc(doc(as("soccerCoach"), "sessionTemplates/coach_t1")));
    await assertFails(getDocs(query(collection(as("soccerCoach"), "sessionTemplates"), where("coachUid", "==", "coach"))));
    await assertFails(setDoc(doc(as("client"), "sessionTemplates/client_t1"), { ...tpl, coachUid: "client" }));
    await assertSucceeds(deleteDoc(t));
});

test("roles: a soccer coach the admin also trains keeps the client's side: check-in, messages, updates, plans, last seen", async () => {
    await seedLinkAndBooking();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await updateDoc(doc(db, "userProfiles/client"), { role: "coach", isCoachApproved: true, coachScope: "soccer", status: "active", services: ["running"] });
        await setDoc(doc(db, "clientUpdates/both1"), { coachUid: "coach", clientUid: "client", text: "Nice week", createdAt: new Date(), readAt: null });
    });
    const me = as("client");
    const mine = name => getDocs(query(collection(me, name), where("clientUid", "==", "client")));
    await assertSucceeds(setDoc(doc(me, "checkins/client_2026-09-28"), {
        clientUid: "client", clientName: "Cam", clientEmail: "client@example.com", coachUid: "coach", coachName: "Eddie", weekOf: "2026-09-28",
        rating: 4, notes: "Legs heavy", status: "submitted", reviewedAt: null, submittedAt: serverTimestamp(), coachFeedback: ""
    }, { merge: true }));
    await assertSucceeds(setDoc(doc(me, "messages/both1"), message("client")));
    await assertSucceeds(updateDoc(doc(me, "clientUpdates/both1"), { readAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(me, "userProfiles/client"), { lastSeenAt: serverTimestamp() }));
    for (const name of ["checkins", "messages", "clientUpdates", "coachingPlans", "coachLinks", "bookingRequests"]) await assertSucceeds(mine(name));
    // Being a coach gives them nothing over their own coach's side.
    await assertFails(setDoc(doc(me, "messages/both2"), message("coach")));
    await assertFails(updateDoc(doc(me, "checkins/client_2026-09-21"), { coachFeedback: "Great", status: "reviewed" }));
});

test("a coach's invite: the new account notes who sent it, that opens nothing, and the admin gives them over", async () => {
    await env.withSecurityRulesDisabled(async ctx => {
        await setDoc(doc(ctx.firestore(), "userProfiles/coach2"), { uid: "coach2", role: "coach", isCoachApproved: true, coachScope: "soccer", status: "active", services: [], displayName: "Coach Two", email: "coach2@example.com" });
    });
    const mine = { uid: "brandnew", role: "client", isCoachApproved: false, status: "pending", services: [], displayName: "New Kid", email: "new@example.com", createdAt: serverTimestamp(), invitedBy: "coach2" };
    await assertSucceeds(setDoc(doc(as("brandnew"), "userProfiles/brandnew"), mine));
    await assertFails(getDoc(doc(as("coach2"), "userProfiles/brandnew")));
    await assertSucceeds(getDoc(doc(as("coach"), "userProfiles/brandnew")));
    const link = { coachUid: "coach2", coachName: "Coach Two", coachEmail: "coach2@example.com", clientUid: "brandnew", clientName: "New Kid", clientEmail: "new@example.com", inviteCode: "", linkedAt: serverTimestamp() };
    await assertFails(setDoc(doc(as("coach2"), "coachLinks/coach2_brandnew"), link));
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "userProfiles/brandnew"), { status: "active" }));
    await assertFails(setDoc(doc(as("coach2"), "coachLinks/coach2_brandnew"), link));
    await assertSucceeds(setDoc(doc(as("coach"), "coachLinks/coach2_brandnew"), link));
});

test("where a coach's alerts go: only the coach sets it, only their own clients read it", async () => {
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "coachLinks/coach2_client"), { coachUid: "coach2", clientUid: "client" }));
    const at = who => doc(as(who), "coachAvailability/coach2");
    await assertSucceeds(setDoc(at("coach2"), { alertEmail: "coach2@example.com" }, { merge: true }));
    await assertSucceeds(getDoc(at("client")));
    await assertFails(getDoc(at("stranger")));
    await assertFails(setDoc(at("client"), { alertEmail: "me@example.com" }, { merge: true }));
});

test("session logs: the admin reads another coach's for the pay count, and changes nothing", async () => {
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, "userProfiles/coach2"), { uid: "coach2", role: "coach", isCoachApproved: true, coachScope: "soccer", status: "active", services: [] });
        await setDoc(doc(db, "userProfiles/coach3"), { uid: "coach3", role: "coach", isCoachApproved: true, coachScope: "soccer", status: "active", services: [] });
        await setDoc(doc(db, "sessionLogs/b9_2026-12-01"), { coachUid: "coach2", clientUid: "client", bookingId: "b9", date: "2026-12-01", status: "completed" });
    });
    const theirs = who => getDocs(query(collection(as(who), "sessionLogs"), where("coachUid", "==", "coach2")));
    await assertSucceeds(theirs("coach"));
    await assertSucceeds(theirs("coach2"));
    await assertFails(theirs("coach3"));
    await assertFails(theirs("stranger"));
    await assertFails(deleteDoc(doc(as("coach"), "sessionLogs/b9_2026-12-01")));
});
