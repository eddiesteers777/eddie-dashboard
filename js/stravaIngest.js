/* ==========================================
   Southbound — one Strava download in, everything it feeds updated

   Used by the Import from Strava card (Analytics) and by Year in sports:
     - the activities go to "strava-history" and the person's account
       (js/stravaStore.js); importing again updates, never doubles
     - where each one started goes to the device-only places list
       (js/yearCoords.js): never to the account, never to a coach
========================================== */

import { readArchive } from "./stravaArchive.js";
import { mergeActivities } from "./stravaHistory.js";
import { loadStrava, saveStrava, syncStrava } from "./stravaStore.js";
import { rememberStravaPlaces } from "./yearCoords.js";

export const FULL_MESSAGE = "This device is out of space for Southbound, so nothing was added. Free some space or try it on a computer.";
const isFull = e => /quota/i.test(`${e?.name} ${e?.message}`);

/**
 * files: the .zip, the unzipped folder's files, or a mix.
 * -> { activities, stats, store, added, updated, placesSaved, accountSave }
 * Saved on this device when it resolves; `accountSave` is the promise for the
 * account copy (true = there, false = later). Nothing is saved when the files
 * hold no activity. The account's copy is brought in first (up to 8 s), so a
 * download never replaces activities imported on another device. The history
 * is written before the places: a full device keeps what it had.
 */
export async function ingestStrava(files, { onProgress } = {}) {
    const inFirst = Promise.race([syncStrava(), new Promise(r => setTimeout(r, 8000))]);
    const { activities, stats, places, noPlace } = await readArchive([...files], onProgress ? { onProgress } : {});
    if (!activities.length) return { activities, stats, added: 0, updated: 0, placesSaved: false };
    await inFirst;
    const { store, added, updated } = mergeActivities(loadStrava(), activities);
    let accountSave;
    try { accountSave = saveStrava(store); }
    catch (e) { throw isFull(e) ? new Error(FULL_MESSAGE) : e; }
    return { activities, stats, store, added, updated, placesSaved: rememberStravaPlaces(places, noPlace), accountSave };
}
