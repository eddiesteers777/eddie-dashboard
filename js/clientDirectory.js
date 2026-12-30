/* ==========================================
   Southbound — Client directory (coach side)

   Loads everything the coach can already read about their linked
   clients, using the existing data modules -- nothing new is stored:
     coachLinks  (js/coachAccess.js listMyClients)
     userProfiles (js/userProfile.js getProfile)
     sharedPlans (js/coachAccess.js readSharedPlanDoc)
     checkins    (js/checkins.js listCheckinsForMyClients)
     bookingRequests (js/scheduling.js listRequestsForMyClients)
     coachingPlans / drafts / masters (js/coachingPlans.js) -- plans the
               coach publishes; `plan` is the whole plan, not the client's
               two-week window
     clientRecords (js/clientRecords.js getClientRecord) -- the profile;
               `record` is null when not filled in, undefined when it
               couldn't be read (e.g. rules not published yet)
   js/clientSummary.js turns the result into what the pages show.
========================================== */

import { listMyClients, readSharedPlanDoc, readWearableShare } from "./coachAccess.js";
import { getProfile } from "./userProfile.js";
import { listCheckinsForMyClients } from "./checkins.js";
import { listRequestsForMyClients, syncSlotBookings } from "./scheduling.js";
import { getClientRecord } from "./clientRecords.js";
import { listPrivateNotes, listUpdatesForClient } from "./clientNotes.js";
import { listPlansForClient, listDraftsForClient, getVersion, getMaster, listVersions } from "./coachingPlans.js";
import { isRolling } from "./planWindow.js";
import { listResultsForClient } from "./workoutResults.js";
import { listPackagesForClient, listPackagesForCoach } from "./clientPackages.js";
import { listChangeRequestsForCoach } from "./changeRequests.js";
import { healthReviewed } from "./healthReviewed.js";

// [] if results can't be read (rules not published yet, offline...).
const resultsFor = uid => listResultsForClient(uid).catch(error => {
    console.warn("Southbound: workout results unavailable.", error?.code || error);
    return [];
});

// Published plans for one client, each active one with the WHOLE plan
// attached (the coach's master, weeks the client can't see yet included;
// so the hub is right even before the client's app has pulled it).
// Plans from before masters existed use their newest version, which is
// whole. A plan opened week by week never falls back to a version (that
// holds only two weeks: editing it would drop the rest). [] if they
// can't be read (rules not published).
async function publishedPlans(clientUid) {
    try {
        const headers = await listPlansForClient(clientUid);
        return Promise.all(headers.map(async h => {
            // Archived plans load too, so a coach can still open and edit one (publishing it again puts it back).
            const master = await getMaster(h.id).catch(() => null);
            if (master?.plan) return { ...h, plan: master.plan };
            if (isRolling(h)) return { ...h, plan: null };
            const v = await getVersion(h.id, h.version).catch(() => null);
            return { ...h, plan: v?.plan || null };
        }));
    } catch (error) {
        console.warn("Southbound: coaching plans unavailable.", error?.code || error);
        return [];
    }
}

// undefined = couldn't read (rules not published yet, offline...).
const orUndefined = promise => promise.catch(error => {
    console.warn("Southbound: client notes unavailable.", error);
    return undefined;
});

// null = no profile yet; undefined = couldn't read it.
const readRecord = uid => getClientRecord(uid).catch(error => {
    console.warn("Southbound: client profile unavailable.", error);
    return undefined;
});

const quiet = promise => promise.catch(error => {
    console.warn("Southbound: client data partly unavailable.", error);
    return null;
});

function groupByClient(items) {
    const map = new Map();
    for (const item of items || []) {
        if (!map.has(item.clientUid)) map.set(item.clientUid, []);
        map.get(item.clientUid).push(item);
    }
    return map;
}

// Every linked client, each as { link, profile, shared, checkins, requests }.
// Change requests need the Phase F rules; before they're published this
// quietly returns nothing.
const changesFor = (clientUid = null) => listChangeRequestsForCoach(clientUid).catch(error => {
    if (error?.code !== "permission-denied") console.warn("Southbound: change requests unavailable.", error);
    return [];
});

export async function loadClientDirectory() {
    const [links, checkins, requests, changes, packages, messages] = await Promise.all([
        listMyClients(),
        quiet(listCheckinsForMyClients()),
        // Only a real answer updates what's taken (a cancelled session frees its spot).
        quiet(listRequestsForMyClients().then(list => { syncSlotBookings(list).catch(e => console.warn("Southbound: couldn't update booked dates.", e)); return list; })),
        changesFor(),
        // [] until the packages rules are published (or offline).
        listPackagesForCoach().catch(() => []),
        // Every message with every client at once; [] until the messages rules are published.
        import("./messages.js").then(m => m.listCoachInbox()).catch(() => [])
    ]);
    const packagesBy = groupByClient(packages);
    const checkinsBy = groupByClient(checkins);
    const reviewed = healthReviewed();
    const requestsBy = groupByClient(requests);
    const changesBy = groupByClient(changes);
    const messagesBy = groupByClient(messages);

    return Promise.all(links.map(async link => {
        const [profile, shared, record, coachingPlans, results] = await Promise.all([
            quiet(getProfile(link.clientUid)),
            quiet(readSharedPlanDoc(link.clientUid)),
            readRecord(link.clientUid),
            publishedPlans(link.clientUid),
            resultsFor(link.clientUid)
        ]);
        return {
            link,
            profile,
            shared,
            record,
            coachingPlans,
            results,
            healthReviewedAt: reviewed[link.clientUid] || 0,
            checkins: checkinsBy.get(link.clientUid) || [],
            requests: requestsBy.get(link.clientUid) || [],
            changes: changesBy.get(link.clientUid) || [],
            packages: packagesBy.get(link.clientUid) || [],
            messages: messagesBy.get(link.clientUid) || []
        };
    }));
}

// One client by uid, or null if this coach isn't linked to them.
export async function loadClientRecord(clientUid) {
    const links = await listMyClients();
    const link = links.find(l => l.clientUid === clientUid);
    if (!link) return null;
    // Named, not positional: a part added to a positional list without its
    // name shifted every later value by one and broke the hub for every
    // client (2026-09-30, "packages is not defined").
    const parts = await allNamed({
        profile: quiet(getProfile(clientUid)),
        shared: quiet(readSharedPlanDoc(clientUid)),
        checkins: quiet(listCheckinsForMyClients()),
        requests: quiet(listRequestsForMyClients()),
        record: readRecord(clientUid),
        privateNotes: orUndefined(listPrivateNotes(clientUid)),
        updates: orUndefined(listUpdatesForClient(clientUid)),
        coachingPlans: publishedPlans(clientUid),
        planDrafts: listDraftsForClient(clientUid).catch(() => []),
        results: resultsFor(clientUid),
        packages: listPackagesForClient(clientUid).catch(error => {
            console.warn("Southbound: client packages unavailable.", error);
            return [];
        }),
        changes: changesFor(clientUid),
        // The message thread; [] until the messages rules are published.
        messages: import("./messages.js").then(m => m.listThread("coach", clientUid)).catch(() => []),
        wearableShare: readWearableShare(link.coachUid, clientUid).catch(() => null),
        sharedWearableActivity: import("./coachAccess.js").then(m => m.readSharedWearableActivity(link.coachUid, clientUid)).catch(() => null),
        sharedWearablePerformance: import("./coachAccess.js").then(m => m.readSharedWearablePerformance(link.coachUid, clientUid)).catch(() => null),
        sharedWearableRecovery: import("./coachAccess.js").then(m => m.readSharedWearableRecovery(link.coachUid, clientUid)).catch(() => null),
        // Athlete model (step 7): refused, so null, unless the client shares it.
        sharedAthleteModel: import("./coachAccess.js").then(m => m.readSharedAthleteModel(link.coachUid, clientUid)).catch(() => null)
    });
    return {
        link,
        ...parts,
        checkins: (parts.checkins || []).filter(c => c.clientUid === clientUid),
        requests: (parts.requests || []).filter(r => r.clientUid === clientUid)
    };
}

// Promise.all over an object: { name: promise } -> { name: value }.
export async function allNamed(promises) {
    const names = Object.keys(promises);
    const values = await Promise.all(names.map(name => promises[name]));
    return Object.fromEntries(names.map((name, i) => [name, values[i]]));
}

// For the hub's History (loaded after the page draws, so it never slows
// it down): the application this client sent (applications, matched by
// account or email) and every published version of each plan (week
// openings included; the timeline leaves those out). Either is empty
// when it can't be read.
export async function loadHistoryExtras(record) {
    const profile = { uid: record.link.clientUid, email: record.profile?.email || record.link?.clientEmail || "" };
    const [application, versions] = await Promise.all([
        import("./applications.js")
            .then(m => m.listApplications())
            .then(apps => import("./applicationForm.js").then(f => f.matchApplication(profile, apps)))
            .catch(() => null),
        Promise.all((record.coachingPlans || []).map(h =>
            listVersions(h.id).then(v => [h.id, v]).catch(() => [h.id, null])))
    ]);
    return { application, planVersions: Object.fromEntries(versions.filter(([, v]) => v)) };
}
