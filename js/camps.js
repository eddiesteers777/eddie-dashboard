/* ==========================================
   Southbound — camps and assigning players (data)

   camps/{id}: name, dates, coachUids, playerUids. The admin writes them;
   a camp's coaches may read theirs. Saving a camp also makes the coachLinks
   that let its coaches see its players (js/campModel.js says which), and
   ending it takes those away again. Rules: firestore.rules camps, coachLinks.
========================================== */

import { db } from "./firebase.js";
import { collection, deleteDoc, deleteField, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { waitForUser } from "./auth.js";
import { assignChanges, campChanges, linkIdOf } from "./campModel.js";
import { saveCampInfo, deleteCampInfo } from "./campInfo.js";

const list = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
const linksOf = async (field, op, value) => list(await getDocs(query(collection(db, "coachLinks"), where(field, op, value))));

// Admin: every camp.
export async function listCamps() {
    return list(await getDocs(collection(db, "camps"))).sort((a, b) => (b.startDate || "").localeCompare(a.startDate || "") || a.name.localeCompare(b.name));
}

// The camps this coach works.
export async function listMyCamps() {
    const user = await waitForUser();
    if (!user) return [];
    return list(await getDocs(query(collection(db, "camps"), where("coachUids", "array-contains", user.uid))));
}

// Admin: every active client, for the pickers.
export async function listActiveClients() {
    return list(await getDocs(query(collection(db, "clientDirectory"), where("status", "==", "active"))))
        .map(c => ({ uid: c.id, name: String(c.displayName || c.email || "Player"), displayName: String(c.displayName || ""), email: String(c.email || ""), services: Array.isArray(c.services) ? c.services : [] }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

// Writes the changes; returns how many didn't go through (each one stands alone,
// so saving again finishes the rest). people: uid -> { name, email } of each coach,
// clients: uid -> directory row.
async function applyLinks({ create, change, remove }, coaches, clients) {
    const jobs = [
        ...remove.map(id => () => deleteDoc(doc(db, "coachLinks", id))),
        ...change.map(c => () => updateDoc(doc(db, "coachLinks", c.id), { campIds: c.campIds || deleteField() })),
        ...create.map(c => async () => {
            const coach = coaches.get(c.coachUid), client = clients.get(c.clientUid);
            if (!coach || !client) throw new Error("person-missing");
            await setDoc(doc(db, "coachLinks", linkIdOf(c.coachUid, c.clientUid)), {
                coachUid: c.coachUid, coachName: String(coach.name || "Coach").slice(0, 120), coachEmail: String(coach.email || ""),
                clientUid: c.clientUid, clientName: client.displayName, clientEmail: client.email,
                inviteCode: "", linkedAt: serverTimestamp(), ...(c.campIds ? { campIds: c.campIds } : {})
            });
        })
    ];
    let failed = 0;
    for (let i = 0; i < jobs.length; i += 10) {
        const done = await Promise.allSettled(jobs.slice(i, i + 10).map(job => job()));
        for (const r of done) if (r.status === "rejected") { failed++; console.warn("Southbound: a player link wasn't saved.", r.reason?.code || r.reason); }
    }
    return failed;
}

const campLinks = async (campId, coachUids) => {
    const found = await Promise.all([linksOf("campIds", "array-contains", campId), ...coachUids.map(uid => linksOf("coachUid", "==", uid))]);
    return [...new Map(found.flat().map(l => [l.id, l])).values()];
};

// Saves the camp, then its links. Returns { id, failed }.
export async function saveCamp(campId, values, coaches, clients) {
    const ref = campId ? doc(db, "camps", campId) : doc(collection(db, "camps"));
    const camp = {
        name: values.name.trim(), startDate: values.startDate || "", endDate: values.endDate || "",
        coachUids: [...values.coachUids], playerUids: [...values.playerUids]
    };
    await setDoc(ref, { ...camp, updatedAt: serverTimestamp() });
    await saveCampInfo(ref.id, values);
    const failed = await applyLinks(campChanges(ref.id, camp, await campLinks(ref.id, camp.coachUids)), coaches, clients);
    return { id: ref.id, failed };
}

// What still has to be linked for a saved camp (0 when everyone sees everyone).
export async function campUnfinished(camp) {
    const c = campChanges(camp.id, camp, await campLinks(camp.id, camp.coachUids || []));
    return c.create.length + c.change.length + c.remove.length;
}

// The links go first: if one fails, the camp stays so it can be ended again.
export async function endCamp(camp) {
    const failed = await applyLinks(campChanges(camp.id, null, await linksOf("campIds", "array-contains", camp.id)), new Map(), new Map());
    if (failed) throw new Error("camp-links-left");
    await deleteDoc(doc(db, "camps", camp.id));
    await deleteCampInfo(camp.id).catch(() => {});
}

// Sets a coach's own players. Returns how many didn't go through.
export async function setCoachPlayers(coach, ownUids, camps, clients) {
    const links = await linksOf("coachUid", "==", coach.uid);
    return applyLinks(assignChanges(coach.uid, ownUids, links, camps), new Map([[coach.uid, coach]]), clients);
}

// Gives one newly approved client to the coach who invited them (js/clients.js).
export async function givePlayerTo(coach, client) {
    if (await applyLinks({ create: [{ coachUid: coach.uid, clientUid: client.uid }], change: [], remove: [] }, new Map([[coach.uid, coach]]), new Map([[client.uid, client]]))) throw new Error("player-not-given");
}

// Coach access is ending: take them out of every camp and drop their links, so
// nothing they could see as a coach stays open. Throws if anything is left.
export async function removeCoachAccess(coachUid) {
    for (const camp of (await listCamps()).filter(c => (c.coachUids || []).includes(coachUid))) {
        await updateDoc(doc(db, "camps", camp.id), { coachUids: camp.coachUids.filter(u => u !== coachUid), updatedAt: serverTimestamp() });
    }
    const links = await linksOf("coachUid", "==", coachUid);
    if (await applyLinks({ create: [], change: [], remove: links.map(l => l.id) }, new Map(), new Map())) throw new Error("coach-links-left");
}
