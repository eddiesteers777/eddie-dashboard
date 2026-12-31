/* ==========================================
   Southbound — camps: who gets linked to whom (pure)

   A coach sees a player through one coachLinks doc (firestore.rules
   `linked`). A link without `campIds` is the coach's OWN player; one with
   `campIds` is there only because of those camps. These functions say which
   links to make, change or remove; js/camps.js does the writing.
   Tests: tests/campModel.test.mjs.
========================================== */

import { hasSoccerService, hasTrainingService, isAdminScope } from "./services.js";

export const linkIdOf = (coachUid, clientUid) => `${coachUid}_${clientUid}`;
export const isOwnLink = link => !(link?.campIds?.length);

const add = (campIds, id) => [...new Set([...(campIds || []), id])];

// What has to change so every coach in the camp sees every player in it, and
// nobody else does. links = every link of the camp's coaches plus every link
// that names the camp. camp null = the camp is ending.
// change[].campIds null = drop the field (never used here: own links are left alone).
export function campChanges(campId, camp, links = []) {
    const want = new Set();
    for (const coachUid of camp?.coachUids || []) for (const clientUid of camp?.playerUids || []) {
        if (coachUid !== clientUid) want.add(linkIdOf(coachUid, clientUid));
    }
    const byId = new Map(links.map(l => [l.id, l]));
    const out = { create: [], change: [], remove: [] };
    for (const coachUid of camp?.coachUids || []) for (const clientUid of camp?.playerUids || []) {
        const id = linkIdOf(coachUid, clientUid);
        if (!want.has(id)) continue;
        const link = byId.get(id);
        if (!link) out.create.push({ coachUid, clientUid, campIds: [campId] });
        // Already the coach's own player: they see them anyway, and keep them after camp.
        else if (!isOwnLink(link) && !link.campIds.includes(campId)) out.change.push({ id, campIds: add(link.campIds, campId) });
    }
    for (const link of byId.values()) {
        if (isOwnLink(link) || !link.campIds.includes(campId) || want.has(link.id)) continue;
        const rest = link.campIds.filter(c => c !== campId);
        if (rest.length) out.change.push({ id: link.id, campIds: rest });
        else out.remove.push(link.id);
    }
    return out;
}

export const changeCount = c => c.create.length + c.change.length + c.remove.length;

// Setting which players are a coach's own. camps = the camps they work.
// Taking someone away who is also in one of their camps keeps the camp link.
export function assignChanges(coachUid, ownUids = [], links = [], camps = []) {
    const want = new Set(ownUids);
    const byClient = new Map(links.map(l => [l.clientUid, l]));
    const out = { create: [], change: [], remove: [] };
    for (const clientUid of want) {
        const link = byClient.get(clientUid);
        if (!link) out.create.push({ coachUid, clientUid });
        else if (!isOwnLink(link)) out.change.push({ id: link.id, campIds: null });
    }
    for (const link of links) {
        if (!isOwnLink(link) || want.has(link.clientUid)) continue;
        const inCamps = camps.filter(c => (c.coachUids || []).includes(coachUid) && (c.playerUids || []).includes(link.clientUid)).map(c => c.id);
        if (inCamps.length) out.change.push({ id: link.id, campIds: inCamps });
        else out.remove.push(link.id);
    }
    return out;
}

// Which clients to offer for this coach: soccer players for a soccer coach,
// runners and lifters for an online coach, everyone for an admin. Anyone they
// already have stays in the list, so they can be taken off again.
export function offeredFor(scope, clients = [], keep = []) {
    const kept = new Set(keep);
    const fits = c => isAdminScope(scope) || (scope === "soccer" ? hasSoccerService(c.services) : hasTrainingService(c.services));
    return clients.filter(c => kept.has(c.uid) || fits(c));
}

export function campError({ name, startDate, endDate, coachUids = [], playerUids = [] }) {
    if (!String(name || "").trim()) return "Give the camp a name.";
    if (startDate && endDate && endDate < startDate) return "The last day is before the first day.";
    if (coachUids.length > 12) return "A camp can have up to 12 coaches.";
    if (playerUids.length > 100) return "A camp can have up to 100 players.";
    return "";
}

export function campDates({ startDate, endDate }) {
    const f = d => new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    if (!startDate && !endDate) return "No dates yet";
    if (!startDate || !endDate || startDate === endDate) return f(startDate || endDate);
    return `${f(startDate)} – ${f(endDate)}`;
}

// Camp groups for the homework sheet and the Players filter: only players this coach can see.
export function campGroups(camps = [], rows = []) {
    const have = new Set(rows.map(r => r.uid));
    return camps.map(c => ({ id: c.id, label: c.name, uids: (c.playerUids || []).filter(u => have.has(u)) })).filter(g => g.uids.length);
}
