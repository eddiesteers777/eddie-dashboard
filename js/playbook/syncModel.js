// Southbound Playbook: the pure rules for cloud sync (no browser, no Firebase here).
// The cloud copy is one document: { keys: { "<storage key>": { v: "<text>" | null, at: <ms> } } }.
// Per key, whichever side changed since the last sync wins; a key changed on both
// sides is joined item by item (mergeModel.js), and only the same item changed twice goes to the
// newer side. The first time an account meets a device that already holds
// work, the two sets can be combined (mergeStates) so nothing is lost.
import { KEYS } from "./store.js";
import * as L from "./boardLibrary.js";
import * as DR from "./drillModel.js";
import * as PM from "./practiceModel.js";
import * as RO from "./rosterModel.js";
import * as TM from "./teamModel.js";
import * as FM from "./fitnessModel.js";
import * as GL from "./gameLogModel.js";
import * as SK from "./skillModel.js";
import * as CM from "./conditioningModel.js";
import { mergeText, clashingIds, renameIds } from "./mergeModel.js";
import { isSample, SAMPLE } from "./sampleModel.js";
import { parseBoard, serialize } from "./boardModel.js";

export const SYNC_KEYS = Object.freeze([KEYS.board, KEYS.boardId, KEYS.library, KEYS.drills, KEYS.practice, KEYS.practiceId, KEYS.practices, KEYS.roster, KEYS.team, KEYS.baseline, KEYS.conditioning, KEYS.goals, KEYS.games, KEYS.skills, KEYS.effort]);
export const MAX_VALUE_BYTES = 200 * 1024; // one key; the whole document stays well under Firestore's 1 MB
export const MAX_DOC_BYTES = 900 * 1024;

const norm = v => (typeof v === "string" ? v : null);
const bytes = s => (s == null ? 0 : new TextEncoder().encode(s).length);

export const hasWork = state => SYNC_KEYS.some(k => norm(state?.[k]) != null);

// What to do for each key. local/snapshot: { key: text|null }. remote: { key: { v, at } } or {}.
// Returns { push: { key: text|null }, apply: { key: text|null }, tooBig: [keys], ids: Map }. `ids` are
// ids that changed on this device because the other side had used them too (mergeModel.clashingIds).
export function planSync({ local, snapshot = {}, remote = {}, localTimes = {} }) {
    const push = {}, apply = {}, tooBig = [];
    const ids = clashingIds({ local, base: snapshot, remote: Object.fromEntries(SYNC_KEYS.map(k => [k, remote[k] ? norm(remote[k].v) : null])) });
    for (const k of SYNC_KEYS) {
        const mine = norm(local[k]);
        const l = renameIds(mine, ids);
        const s = norm(snapshot[k]);
        const r = remote[k] ? norm(remote[k].v) : undefined; // undefined = the cloud has never heard of this key
        const localChanged = l !== s;
        const remoteChanged = r !== undefined && r !== s;
        if (localChanged && remoteChanged && l !== r) {
            const lt = Number(localTimes[k]) || 0, rt = Number(remote[k].at) || 0;
            const both = mergeText(k, s, l, r, lt >= rt) ?? (lt >= rt ? l : r);
            if (both !== r) push[k] = both;
            if (both !== mine) apply[k] = both;
        } else if (localChanged) {
            if (l !== r) push[k] = l;
            if (l !== mine) apply[k] = l;
        } else if (remoteChanged && r !== l) {
            apply[k] = r;
        }
        if (k in push && bytes(push[k]) > MAX_VALUE_BYTES) { tooBig.push(k); delete push[k]; delete apply[k]; }
    }
    return { push, apply, tooBig, ids };
}

// Changes kept from a session that ended (sb-playbook-unsent), put back onto the account's copy.
// stash: { at, keys: { key: text|null }, base?: { key: text|null } } where base is what the account
// held when they were made. Returns the account's values with the changes in, { key: text|null }.
export function withStash(remote, stash) {
    const acct = Object.fromEntries(SYNC_KEYS.map(k => [k, remote[k] ? norm(remote[k].v) : null]));
    if (!stash) return acct;
    const local = { ...acct }, snapshot = { ...acct }, localTimes = {};
    for (const k of SYNC_KEYS) if (k in stash.keys) { local[k] = norm(stash.keys[k]); snapshot[k] = stash.base && k in stash.base ? norm(stash.base[k]) : null; localTimes[k] = stash.at; }
    const p = planSync({ local, snapshot, remote, localTimes });
    return Object.fromEntries(SYNC_KEYS.map(k => [k, k in p.push ? p.push[k] : acct[k]]));
}

export function docBytes(keys) {
    let n = 0;
    for (const e of Object.values(keys || {})) n += bytes(e?.v) + 40;
    return n;
}

// ---- combining two sets of work (first sync of a device that already has work) ----
function freshId(prefix, taken) {
    let n = 1 + Math.max(0, ...[...taken].map(i => Number(String(i).slice(1)) || 0));
    while (taken.has(prefix + n)) n++;
    return prefix + n;
}

export function mergeStates(local, remote) {
    const out = {};
    // Roster: same first name = same player. A sample player is never a real one, or "Remove sample team"
    // would delete the real player (2026-12-28 audit).
    const lr = RO.parseRoster(norm(local[KEYS.roster]) || "") || [];
    const rr = RO.parseRoster(norm(remote[KEYS.roster]) || "") || [];
    const players = [...lr];
    // Ids of deleted players still in saved work on either side; the account's own players are re-pointed below.
    const used = [...RO.usedIds(SYNC_KEYS.map(k => norm(local[k]))), ...RO.usedIds(SYNC_KEYS.map(k => norm(remote[k]))).filter(id => !rr.some(p => p.id === id))];
    const rosterMap = new Map();
    for (const p of rr) {
        const same = players.find(x => x.name.toLowerCase() === p.name.toLowerCase() && isSample(x) === isSample(p));
        if (same) { rosterMap.set(p.id, same.id); continue; }
        const id = players.some(x => x.id === p.id) ? RO.nextId(players, used) : p.id;
        rosterMap.set(p.id, id);
        players.push({ ...p, id });
    }
    if (players.length) out[KEYS.roster] = RO.serializeRoster(players);

    const remapBoard = b => ({ ...b, home: b.home.map(p => (p.rid ? { ...p, rid: rosterMap.get(p.rid) || "" } : p)) });

    // Saved boards: same name and time = same board.
    const ll = L.loadLibrary(norm(local[KEYS.library]));
    const rl = L.loadLibrary(norm(remote[KEYS.library]));
    const boards = [...ll.boards];
    const boardMap = new Map();
    for (const b of rl.boards) {
        const same = boards.find(x => x.name === b.name && x.updatedAt === b.updatedAt);
        if (same) { boardMap.set(b.id, same.id); continue; }
        const id = boards.some(x => x.id === b.id) ? freshId("b", new Set(boards.map(x => x.id))) : b.id;
        boardMap.set(b.id, id);
        boards.push({ ...b, id, board: remapBoard(b.board) });
    }
    if (boards.length) out[KEYS.library] = L.serializeLibrary({ boards: boards.slice(0, L.MAX_BOARDS) });

    // Drills: same name = same drill (the starter drills match this way).
    const ld = DR.parseDrills(norm(local[KEYS.drills]) || "") || [];
    const rd = DR.parseDrills(norm(remote[KEYS.drills]) || "") || [];
    const drills = [...ld];
    const drillMap = new Map();
    for (const d of rd) {
        const same = drills.find(x => x.name.toLowerCase() === d.name.toLowerCase());
        if (same) { drillMap.set(d.id, same.id); continue; }
        const id = drills.some(x => x.id === d.id) ? freshId("d", new Set(drills.map(x => x.id))) : d.id;
        drillMap.set(d.id, id);
        drills.push({ ...d, id, boardId: d.boardId ? boardMap.get(d.boardId) || "" : "" });
    }
    if (drills.length) out[KEYS.drills] = DR.serializeDrills(drills);

    // Saved practices.
    const remapPractice = p => ({ ...p, items: p.items.map(i => ({ ...i, drillId: drillMap.get(i.drillId) || i.drillId })) });
    const lp = PM.parsePracticeList(norm(local[KEYS.practices]) || "");
    const rp = PM.parsePracticeList(norm(remote[KEYS.practices]) || "");
    const practices = [...lp];
    const practiceMap = new Map();
    for (const e of rp) {
        const same = practices.find(x => x.name === e.name && x.updatedAt === e.updatedAt);
        if (same) { practiceMap.set(e.id, same.id); continue; }
        const id = practices.some(x => x.id === e.id) ? freshId("p", new Set(practices.map(x => x.id))) : e.id;
        practiceMap.set(e.id, id);
        practices.push({ ...e, id, practice: remapPractice(e.practice) });
    }
    if (practices.length) out[KEYS.practices] = PM.serializePracticeList(practices.slice(0, 100));

    // Team days (attendance, runs, duty): the same day and kind is the same day; this device's marks win.
    if (norm(local[KEYS.team]) || norm(remote[KEYS.team])) {
        const rt = TM.loadTeam(norm(remote[KEYS.team]));
        let team = norm(local[KEYS.team]) ? TM.loadTeam(local[KEYS.team]) : { ...rt, jobs: [], sessions: [], runs: [] };
        // A sample day here gives way to the account's real day of the same date and kind.
        for (const s of rt.sessions) {
            const same = team.sessions.find(x => TM.sameSlot(x, s));
            if (same && same.label === SAMPLE && s.label !== SAMPLE) team = TM.deleteSession(team, same.id);
        }
        const localSessionIds = new Set(team.sessions.map(x => x.id));
        const jobMap = new Map(), sessionMap = new Map(), took = new Set();
        const rid = r => rosterMap.get(r) || r;
        for (const j of rt.jobs) {
            const same = team.jobs.find(x => x.name.toLowerCase() === j.name.toLowerCase());
            if (same) { jobMap.set(j.id, same.id); continue; }
            const id = team.jobs.some(x => x.id === j.id) ? freshId("j", new Set(team.jobs.map(x => x.id))) : j.id;
            jobMap.set(j.id, id);
            team = { ...team, jobs: [...team.jobs, { ...j, id }] };
        }
        for (const s of rt.sessions) {
            const same = team.sessions.find(x => TM.sameSlot(x, s));
            if (same) {
                sessionMap.set(s.id, same.id);
                if (s.label === SAMPLE && same.label !== SAMPLE) continue; // a made-up day adds nothing to a real one
                // The account's marks and details fill in what this device doesn't have for that day.
                const marks = {}, duty = {};
                for (const [p, m] of Object.entries(s.marks)) if (!same.marks[rid(p)]) { marks[rid(p)] = m; took.add(same.id + "|" + rid(p)); }
                for (const [jid, rids] of Object.entries(s.duty)) duty[jobMap.get(jid) || jid] = rids.map(rid);
                const { id: _i, marks: _m, duty: _d, captain, label, ...rest } = s;
                team = { ...team, sessions: team.sessions.map(x => (x.id === same.id ? { ...rest, ...x, label: x.label || label, captain: x.captain || (captain ? rid(captain) : ""), marks: { ...x.marks, ...marks }, duty: { ...duty, ...x.duty } } : x)) };
                continue;
            }
            const id = team.sessions.some(x => x.id === s.id) ? freshId("s", new Set(team.sessions.map(x => x.id))) : s.id;
            sessionMap.set(s.id, id);
            const marks = {}, duty = {};
            for (const [p, m] of Object.entries(s.marks)) marks[rid(p)] = m;
            for (const [jid, rids] of Object.entries(s.duty)) duty[jobMap.get(jid) || jid] = rids.map(rid);
            team = { ...team, sessions: [...team.sessions, { ...s, id, marks, duty, captain: s.captain ? rid(s.captain) : "" }] };
        }
        // Runs come along only for days, or marks, that came from the other side.
        for (const r of rt.runs) {
            const sid = sessionMap.get(r.sid);
            if (!sid || (localSessionIds.has(sid) && !took.has(sid + "|" + rid(r.rid)))) continue;
            team = { ...team, runs: [...team.runs, { ...r, id: freshId("x", new Set(team.runs.map(x => x.id))), sid, rid: rid(r.rid) }] };
        }
        out[KEYS.team] = TM.serializeTeam(team);
    }

    // Fitness results: one row per player and day from both sides; this device's tests win a clash.
    if (norm(local[KEYS.baseline]) || norm(remote[KEYS.baseline])) {
        out[KEYS.baseline] = FM.serialize(FM.mergeResults(FM.parse(norm(local[KEYS.baseline]) || ""), FM.parse(norm(remote[KEYS.baseline]) || "")));
    }
    // Saved games and skill tests (2026-12-20): both sides joined, the account's players pointed at the merged roster.
    const toLocal = r => rosterMap.get(r) || r;
    if (norm(local[KEYS.games]) || norm(remote[KEYS.games])) {
        out[KEYS.games] = GL.serializeLog(GL.mergeLogs(GL.parseLog(norm(local[KEYS.games]) || ""), GL.remapLog(GL.parseLog(norm(remote[KEYS.games]) || ""), toLocal)));
    }
    if (norm(local[KEYS.skills]) || norm(remote[KEYS.skills])) {
        const ls = norm(local[KEYS.skills]) ? SK.parseSkills(local[KEYS.skills]) : { skills: [], entries: [] };
        const rs = norm(remote[KEYS.skills]) ? SK.parseSkills(remote[KEYS.skills]) : { skills: [], entries: [] };
        out[KEYS.skills] = SK.serializeSkills(SK.mergeSkills(ls, SK.remapSkills(rs, toLocal)));
    }
    // Team effort log (2026-12-21): every day from both sides; the later save wins a clash.
    if (norm(local[KEYS.effort]) || norm(remote[KEYS.effort])) {
        out[KEYS.effort] = CM.serializeEffort(CM.mergeEffort(CM.parseEffort(norm(local[KEYS.effort]) || ""), CM.parseEffort(norm(remote[KEYS.effort]) || "")));
    }
    // Conditioning blocks: this device's if it has one, else the account's.
    if (norm(local[KEYS.conditioning])) out[KEYS.conditioning] = local[KEYS.conditioning];
    else if (norm(remote[KEYS.conditioning])) out[KEYS.conditioning] = remote[KEYS.conditioning];
    if (norm(local[KEYS.goals])) out[KEYS.goals] = local[KEYS.goals];
    else if (norm(remote[KEYS.goals])) out[KEYS.goals] = remote[KEYS.goals];

    // What was open: this device's wins; otherwise the account's, pointed at the merged ids.
    if (norm(local[KEYS.board])) { out[KEYS.board] = local[KEYS.board]; if (norm(local[KEYS.boardId])) out[KEYS.boardId] = local[KEYS.boardId]; }
    else if (norm(remote[KEYS.board])) {
        const b = parseBoard(remote[KEYS.board]);
        if (b) out[KEYS.board] = serialize(remapBoard(b));
        const id = boardMap.get(norm(remote[KEYS.boardId]));
        if (id) out[KEYS.boardId] = id;
    }
    if (norm(local[KEYS.practice])) { out[KEYS.practice] = local[KEYS.practice]; if (norm(local[KEYS.practiceId])) out[KEYS.practiceId] = local[KEYS.practiceId]; }
    else if (norm(remote[KEYS.practice])) {
        try {
            const p = PM.parsePractice(JSON.parse(remote[KEYS.practice]));
            if (p) out[KEYS.practice] = JSON.stringify(remapPractice(p));
        } catch { /* skip an unreadable draft */ }
        const id = practiceMap.get(norm(remote[KEYS.practiceId]));
        if (id) out[KEYS.practiceId] = id;
    }
    return out;
}
