/* ==========================================
   Southbound — camp details for the players (data)

   campInfo/{campId}: the admin writes it when saving a camp (js/camps.js);
   a player reads the camps they are in. A player finds their camps through
   their own coachLinks (campIds), because only coaches can read camps/{id}.
   Pure logic: js/campInfoModel.js. Rules: firestore.rules campInfo.
========================================== */

import { db } from "./firebase.js";
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { waitForUser } from "./auth.js";
import { cleanInfo } from "./campInfoModel.js";

export async function getCampInfo(campId) {
    const snap = await getDoc(doc(db, "campInfo", campId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// Admin: writes what a camp's players see (the name and dates repeat the camp's).
export async function saveCampInfo(campId, values) {
    await setDoc(doc(db, "campInfo", campId), { ...cleanInfo(values), updatedAt: serverTimestamp() });
}

export const deleteCampInfo = campId => deleteDoc(doc(db, "campInfo", campId));

// A player: the camps they are in. A camp that can't be read is skipped.
export async function listMyCampInfo() {
    const user = await waitForUser();
    if (!user) return [];
    const links = await getDocs(query(collection(db, "coachLinks"), where("clientUid", "==", user.uid)));
    const ids = [...new Set(links.docs.flatMap(d => d.data().campIds || []))];
    const found = await Promise.allSettled(ids.map(getCampInfo));
    return found.flatMap(r => (r.status === "fulfilled" && r.value ? [r.value] : []));
}
