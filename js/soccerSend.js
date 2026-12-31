/* ==========================================
   Southbound — a soccer coach's players and sending them homework

   Shared by the coach's Today (soccer-coach.html) and Players
   (soccer-players.html): who the coach may send to (their own and their
   camps'; every soccer client for the admin) and the one send sheet
   (js/homeworkSend.js). Rows: playerRows in js/soccerCoachModel.js.
========================================== */

import { listMyClients, assignClient } from "./coachAccess.js";
import { listCamps, listMyCamps } from "./camps.js";
import { campGroups } from "./campModel.js";
import { getNavAccess } from "./navAccess.js";
import { isAdminScope } from "./services.js";
import { loadSoccerRoster, listAllSoccerHomework } from "./soccerRoster.js";
import { todayGroups, playerRows } from "./soccerCoachModel.js";
import { getProfile } from "./userProfile.js";
import { standing } from "./homeworkModel.js";
import { openSend } from "./homeworkSend.js";
import { library } from "./homeworkOverview.js";

const todayIso = () => new Date().toLocaleDateString("en-CA");
const rowsOf = pl => playerRows({ links: pl.links, profiles: pl.profiles, homework: pl.homework, standingOf: h => standing(h, todayIso()) });

export async function loadCoachPlayers({ user, requests, links: ownLinks, homework: ownHomework }) {
    const pl = { user, requests, admin: true, camps: [], mine: new Set(), rows: [] };
    let links = ownLinks, profiles = new Map(), homework = ownHomework;
    pl.mine = new Set(ownLinks.map(l => l.clientUid));
    pl.admin = isAdminScope((await getNavAccess().catch(() => null))?.coachScope);
    const camps = await (pl.admin ? listCamps() : listMyCamps()).catch(() => []);
    if (pl.admin) try {
        // The admin sees every soccer player and every coach's homework; their own if that can't be read.
        const roster = await loadSoccerRoster(ownLinks);
        links = roster.links.map(l => ({ ...l, clientEmail: ownLinks.find(o => o.clientUid === l.clientUid)?.clientEmail || "" })); profiles = roster.profiles;
        homework = await listAllSoccerHomework().catch(() => ownHomework);
    } catch (error) {
        console.warn("Southbound: all-players roster unavailable, showing your own.", error?.code || error);
    }
    // Everyone else: the players linked to them, their own and their camps'.
    if (!profiles.size) await Promise.all(ownLinks.map(async l => { try { const p = await getProfile(l.clientUid); if (p) profiles.set(l.clientUid, p); } catch { /* left out */ } }));
    Object.assign(pl, { links, profiles, homework: [...homework], ownHomework: [...ownHomework] });
    pl.rows = rowsOf(pl);
    pl.camps = campGroups(camps, pl.rows);
    return pl;
}

// Opens the send sheet for `uids`. `extra` = people who should be offered even without a soccer service
// (someone booked today). Returns the uids it reached, or null when closed.
export async function sendHomework(pl, uids, extra = []) {
    const emails = new Map(pl.links.map(l => [l.clientUid, l.clientEmail]));
    const players = pl.rows.map(r => ({ uid: r.uid, name: r.name, group: r.group, one: r.one, email: emails.get(r.uid) || "" }));
    for (const p of extra) if (!players.some(x => x.uid === p.uid)) players.push({ uid: p.uid, name: p.name, group: true, one: false, email: emails.get(p.uid) || "" });
    const result = await openSend({
        players, to: uids, presets: [...todayGroups(pl.requests, todayIso()), ...pl.camps], sent: library(pl.ownHomework),
        // A player who isn't this coach's yet is added to their players first (homework needs the link).
        beforeSend: async chosen => {
            const fresh = chosen.filter(u => !pl.mine.has(u));
            if (!fresh.length) return [];
            await Promise.allSettled(fresh.map(u => assignClient(u).then(() => pl.mine.add(u))));
            const links = await listMyClients().catch(() => []);
            for (const p of players) if (!p.email) p.email = links.find(l => l.clientUid === p.uid)?.clientEmail || "";
            return fresh.filter(u => !pl.mine.has(u));
        }
    });
    if (!result?.sent) return null;
    for (const { hw } of result.sent) { pl.homework.push(hw); pl.ownHomework.push(hw); }
    pl.rows = rowsOf(pl);
    return result.sent.map(x => x.uid);
}
