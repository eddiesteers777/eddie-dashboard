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
import { loadStrava, saveStrava } from "./stravaStore.js";
import { rememberStravaPlaces } from "./yearCoords.js";

/**
 * files: the .zip, the unzipped folder's files, or a mix.
 * -> { activities, stats, store, added, updated, placesSaved, accountSave }
 * Saved on this device when it resolves; `accountSave` is the promise for the
 * account copy (true = there, false = later). Nothing is saved when the files
 * hold no activity. Places are written first: the page redraws on the save.
 */
export async function ingestStrava(files, { onProgress } = {}) {
    const { activities, stats, places } = await readArchive([...files], onProgress ? { onProgress } : {});
    if (!activities.length) return { activities, stats, added: 0, updated: 0, placesSaved: false };
    const { store, added, updated } = mergeActivities(loadStrava(), activities);
    const placesSaved = rememberStravaPlaces(places, store.updatedAt);
    return { activities, stats, store, added, updated, placesSaved, accountSave: saveStrava(store) };
}
