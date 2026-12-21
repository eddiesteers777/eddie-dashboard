// Southbound Playbook: cloud sync for signed-in people. Guests never touch Firebase here.
import { cachedRole } from "../role.js";
// The work follows the account to other devices through users/{uid}/sync/playbook, the
// owner-only sync area the app already uses (firestore.rules: match /users/{uid}/sync/{docId}).
// Rules are in js/playbook/syncModel.js; this file is the browser side (storage, Firestore, status).
import { KEYS } from "./store.js";
import { SYNC_KEYS, planSync, mergeStates, hasWork, docBytes, MAX_DOC_BYTES, linkRoom, syncRoom } from "./syncModel.js";

const OWNER = "sb-playbook-owner";    // the account this device's work is linked to
const SNAP = "sb-playbook-synced";    // what the cloud held after the last sync
const TIMES = "sb-playbook-times";    // when this device first changed a key since then
const STASH = "sb-playbook-unsent";   // unsent changes kept when a session ended (js/auth.js writes it)
const SIGNEDOUT = "sb-playbook-signedout"; // set by js/auth.js when a session ended, read for the notice
const STASH_DAYS = 30;
const FS = "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
// True when it was written. A full browser refuses a write, and sync must never carry on as if it hadn't.
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch { return false; } };
// Is there space for this many more characters? Tried for real, then removed.
const PROBE = "sb-playbook-room";
const hasRoom = n => { const ok = put(PROBE, "x".repeat(Math.max(0, n))); put(PROBE, null); return ok; };
class StorageFull extends Error {}
const readJson = k => { try { return JSON.parse(get(k) || "{}") || {}; } catch { return {}; } };
const readLocal = () => Object.fromEntries(SYNC_KEYS.map(k => [k, get(k)]));

let uid = null, fs = null, ref = null, busy = null, pageStarted = false, paused = false;
let lastRead = null, lastRemote = {}; // for the opt-in check (?pbcheck): how the last account read went
let state = "checking"; // checking | guest | syncing | synced | offline | toobig | paused | full | signedout
const LABELS = { checking: "", guest: "This device only · Sign in", syncing: "Syncing…", synced: "Saved", offline: "Offline — will sync", toobig: "Too big to sync", paused: "Sync paused", full: "Browser storage full", signedout: "Signed out · Sign in" };
const TITLES = { guest: "Your Playbook is kept on this device only. Sign in with Google to keep it on every device.", synced: "Saved to your account", offline: "Changes stay on this device and sync when you're back online", full: "This browser has no space left, so nothing was sent or changed", signedout: "Your session ended. Sign in to keep syncing." };

function show() {
    const guestLike = state === "guest" || state === "signedout";
    document.querySelectorAll("[data-pb-sync]").forEach(el => {
        el.textContent = LABELS[state];
        el.dataset.state = state;
        el.title = TITLES[state] || "";
        el.setAttribute("aria-label", TITLES[state] ? LABELS[state] + ". " + TITLES[state] : LABELS[state]);
    });
    document.querySelectorAll("[data-pb-signin]").forEach(el => { el.hidden = !guestLike; });
    document.querySelectorAll("[data-pb-sync]").forEach(el => { el.hidden = state === "checking"; });
    document.querySelectorAll("[data-pb-signedin]").forEach(el => { el.hidden = guestLike; });
}
const setState = s => { state = s; show(); };

// Pages read the device copy once when they open. When newer work lands (from the account or from
// another tab), the page opens again by itself, unless that would lose something on screen: typing,
// an open dialog, or a live clock or practice. Then it asks with a Refresh banner instead.
const LIVE_PAGES = /playbook-(live|run)\.html$/;
function safeToReopen() {
    const a = document.activeElement;
    if (a && a.matches && a.matches("input,textarea,select,[contenteditable='true']")) return false;
    if (document.querySelector("dialog[open]")) return false;
    if (LIVE_PAGES.test(location.pathname)) return false;
    try {
        const last = Number(sessionStorage.getItem("sb-pb-reopen") || 0);
        if (Date.now() - last < 15000) return false; // never loop
        sessionStorage.setItem("sb-pb-reopen", String(Date.now()));
    } catch { return false; }
    return true;
}
function newerWork() {
    if (document.hidden) { reopenWhenShown = true; return; }
    if (safeToReopen()) location.reload();
    else banner();
}
let reopenWhenShown = false;

function banner() {
    if (document.getElementById("pbRefresh")) return;
    const b = document.createElement("div");
    b.id = "pbRefresh"; b.className = "pb-refresh"; b.setAttribute("role", "status");
    b.innerHTML = '<span>Newer Playbook work arrived from your account.</span><button type="button" class="pb-tab">Refresh</button>';
    b.querySelector("button").addEventListener("click", () => location.reload());
    document.body.appendChild(b);
}

function applyKeys(map) {
    let n = 0;
    for (const [k, v] of Object.entries(map)) { if (!put(k, v)) throw new StorageFull(k); n++; }
    if (n && pageStarted) newerWork();
}

// Unsent changes kept from a session that ended (js/auth.js). Only for the same account, and only
// for a while. They go back on the device marked with the time they were made, so the usual rule
// decides between them and anything newer in the account.
function readStash() {
    const st = readJson(STASH);
    if (!st.uid || !st.keys) return null;
    if (Date.now() - (st.at || 0) > STASH_DAYS * 864e5) { put(STASH, null); return null; }
    return st;
}
function restoreStash() {
    const st = readStash();
    if (!st || st.uid !== uid) return false;
    const times = readJson(TIMES);
    let all = true;
    for (const [k, v] of Object.entries(st.keys)) if (SYNC_KEYS.includes(k)) { if (put(k, v)) times[k] = st.at; else all = false; }
    all = put(TIMES, JSON.stringify(times)) && all;
    if (all) put(STASH, null); // anything that didn't fit stays kept for the next try
    return true;
}

// The notice after a session ended (or a sign-out): the account's work is safe, nothing here mixes in.
function signedOutNotice(fallback = null) {
    const mark = readJson(SIGNEDOUT).at ? readJson(SIGNEDOUT) : (fallback || {});
    if (!mark.at || document.getElementById("pbSignedOut")) return;
    const st = readStash();
    const n = st ? Object.keys(st.keys).length : 0;
    const b = document.createElement("div");
    b.id = "pbSignedOut"; b.className = "pb-signedout"; b.setAttribute("role", "status");
    const head = mark.intentional ? "You signed out." : "You've been signed out.";
    const kept = n ? ` ${n === 1 ? "One change" : n + " changes"} made here before that ${n === 1 ? "wasn't" : "weren't"} sent yet. ${n === 1 ? "It's" : "They're"} kept and will sync when you sign in.` : "";
    b.innerHTML = `<p><strong>${head}</strong> Your Playbook is still saved in your account.${kept} Anything you do now stays on this device only.</p><div class="pb-signedout-acts"><button type="button" class="sb-btn sb-btn-primary" data-act="in">Sign in</button><button type="button" class="pb-tab" data-act="x">Not now</button></div>`;
    b.querySelector('[data-act="x"]').addEventListener("click", () => { b.remove(); if (!n) put(SIGNEDOUT, null); });
    b.querySelector('[data-act="in"]').addEventListener("click", () => document.querySelector("[data-pb-signin],button[data-pb-sync]")?.click());
    const main = document.getElementById("main") || document.body;
    main.insertBefore(b, main.firstChild);
}

// A read or save that never answers (no signal, a blocked connection) counts as offline, so the
// label says so and the next try can run. A save that timed out stays marked unsent and goes again.
const LIMIT_MS = 12000;
const limit = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("timed out"), { code: "timeout" })), LIMIT_MS))]);

async function readRemote() {
    const t0 = Date.now();
    try {
        const snap = await limit(fs.getDoc(ref));
        lastRemote = snap.exists() ? snap.data().keys || {} : {};
        lastRead = { ok: true, ms: Date.now() - t0, hadDoc: snap.exists() };
        return lastRemote;
    } catch (e) {
        lastRead = { ok: false, error: (e && (e.code || e.message)) || "unknown", ms: Date.now() - t0 };
        if (e && e.code === "permission-denied") return {}; // your own not-yet-created doc reads as denied
        throw e;
    }
}

async function pushKeys(changes, remote) {
    const now = Date.now();
    const keys = {};
    for (const [k, v] of Object.entries(changes)) keys[k] = { v, at: now };
    const after = { ...remote, ...keys };
    if (docBytes(after) > MAX_DOC_BYTES) return false;
    await limit(fs.setDoc(ref, { keys, updatedAt: now }, { merge: true }));
    return true;
}

async function firstLink(local, remote) {
    const remoteVals = Object.fromEntries(SYNC_KEYS.map(k => [k, remote[k] ? remote[k].v : null]));
    // Checked before asking: a choice that can't be saved would only be asked again on every page.
    if (!hasRoom(linkRoom(local, remoteVals))) throw new StorageFull("link");
    const both = hasWork(local) && hasWork(remoteVals);
    let result;
    if (!both) result = hasWork(remoteVals) ? remoteVals : local;
    else if (SYNC_KEYS.every(k => (local[k] ?? null) === (remoteVals[k] ?? null))) result = local;
    else {
        const { sbChoose } = await import("../ui.js");
        const pick = await sbChoose("This device already has Playbook work, and so does your account. What should happen?", {
            title: "Combine your Playbook work?",
            choices: [
                { label: "Combine both", value: "merge", primary: true },
                { label: "Use my account's copy", value: "account" },
                { label: "Use this device's copy", value: "device" }
            ],
            cancelLabel: "Decide later"
        });
        if (!pick) { paused = true; setState("paused"); return false; }
        // Answered in another tab while this one was still asking: that answer stands.
        if (get(OWNER) === uid && get(SNAP)) { location.reload(); return false; }
        result = pick === "merge" ? mergeStates(local, remoteVals) : pick === "account" ? remoteVals : local;
    }
    const changes = {}, apply = {};
    for (const k of SYNC_KEYS) {
        const want = result[k] ?? null;
        if (want !== (local[k] ?? null)) apply[k] = want;
        if (want !== (remoteVals[k] ?? null)) changes[k] = want;
    }
    // Everything is written on the device first, and undone if any of it doesn't fit, so the account
    // is only ever changed by a device that really holds the chosen copy.
    const before = Object.fromEntries(Object.keys(apply).map(k => [k, get(k)]));
    const written = Object.entries(apply).every(([k, v]) => put(k, v))
        && put(SNAP, JSON.stringify(readLocal())) && put(TIMES, "{}");
    const undo = () => {
        put(SNAP, null); put(TIMES, null);
        for (const k of Object.keys(before)) put(k, null);
        for (const [k, v] of Object.entries(before)) put(k, v);
    };
    if (!written) { undo(); throw new StorageFull("link"); }
    let sent = true;
    try { if (Object.keys(changes).length) sent = await pushKeys(changes, remote); } catch (e) { undo(); throw e; }
    if (!sent) { undo(); setState("toobig"); return false; }
    if (!put(OWNER, uid)) { undo(); throw new StorageFull("link"); }
    if (Object.keys(apply).length && pageStarted) newerWork();
    return true;
}

async function runSync() {
    if (!uid || !fs || paused) return;
    if (navigator.onLine === false) { setState("offline"); return; }
    setState("syncing");
    try {
        const remote = await readRemote();
        const local = readLocal();
        // No record of the last sync means no way to tell what changed here, so it counts as a first link.
        if (get(OWNER) !== uid || !get(SNAP)) {
            if (!(await firstLink(local, remote))) return;
            put(SIGNEDOUT, null);
            if (!restoreStash()) { setState("synced"); return; }
            Object.assign(local, readLocal());
        }
        const snapshot = readJson(SNAP), times = readJson(TIMES);
        const now = Date.now();
        for (const k of SYNC_KEYS) if ((local[k] ?? null) !== (snapshot[k] ?? null) && !times[k]) times[k] = now;
        const plan = planSync({ local, snapshot, remote, localTimes: times });
        if (!hasRoom(syncRoom({ local, apply: plan.apply, oldSnap: get(SNAP) }))) throw new StorageFull("sync");
        applyKeys(plan.apply);
        let ok = !plan.tooBig.length;
        if (Object.keys(plan.push).length) ok = (await pushKeys(plan.push, remote)) && ok;
        const next = readLocal();
        for (const k of plan.tooBig) next[k] = snapshot[k] ?? null; // retry, and keep saying so
        const stillBig = plan.tooBig.length || !ok;
        // Keys the cloud now agrees with are in sync; anything unsent stays marked as changed.
        put(SNAP, JSON.stringify(next));
        put(TIMES, JSON.stringify(Object.fromEntries(Object.entries(times).filter(([k]) => (next[k] ?? null) !== (readLocal()[k] ?? null)))));
        setState(stillBig ? "toobig" : "synced");
    } catch (e) {
        if (e instanceof StorageFull) {
            setState("full");
            notice("This browser's storage is full, so the Playbook can't sync here. Your account's copy hasn't been changed. Use another browser or device for now.");
            return;
        }
        console.warn("Southbound Playbook: sync did not finish.", e);
        setState("offline");
    }
}

// One run at a time; a request that arrives mid-run runs once more afterwards.
export function syncNow() {
    if (busy) return busy.then(() => runSync());
    busy = runSync().finally(() => { busy = null; });
    return busy;
}

// Clear everything on this device. Signed in, the account's copy is cleared too (the missing
// keys sync up as removals).
export async function afterClear() {
    if (uid && get(OWNER) === uid) await syncNow();
}

export const isSignedIn = () => Boolean(uid);

// For the opt-in check page only: what this device, the last sync and the account each hold.
export function syncInfo() {
    const owner = get(OWNER);
    const snap = readJson(SNAP), times = readJson(TIMES);
    return {
        signedIn: Boolean(uid), linked: !owner ? "no" : owner === uid ? "yes" : "other",
        state: LABELS[state] || state,
        local: get(KEYS.roster), snapshot: snap[KEYS.roster] ?? null, remote: lastRemote[KEYS.roster], read: lastRead,
        changed: Object.keys(times)
    };
}
// Check page button, only after the person taps it: put the account's roster on this device.
// Local then equals the account, so the next sync sends nothing and the snapshot catches up.
export async function loadAccountRoster() {
    const v = lastRemote[KEYS.roster] && lastRemote[KEYS.roster].v;
    if (!v) return false;
    put(KEYS.roster, v);
    await syncNow();
    return get(KEYS.roster) === v;
}
// Read the account again (the check page's "Check again").
export const recheck = () => syncNow();
// Coach-only tools (send to a client, assign homework). Clients and guests never see them; the
// rules are the real gate, this only keeps buttons that would fail out of their way.
export const isCoachUser = () => Boolean(uid) && cachedRole() === "coach";

// Loading cover for a device that has nothing of this account's yet (a new phone, or right after
// signing in): the page waits for the account's copy instead of drawing empty lists first.
function cover(on, text) {
    const root = document.documentElement;
    let c = document.getElementById("pbLoading");
    if (!on) { root.classList.remove("pb-wait"); c?.remove(); return; }
    root.classList.add("pb-wait");
    if (!c) {
        c = document.createElement("div");
        c.id = "pbLoading"; c.className = "pb-loading"; c.setAttribute("role", "status");
        (document.getElementById("main") || document.body).prepend(c);
    }
    c.innerHTML = `<span class="pb-loading-dot" aria-hidden="true"></span><span>${text}</span>`;
}

export async function startSync({ waitMs = 20000, quickMs = 2500 } = {}) {
    show();
    let auth;
    try { auth = await import("../auth.js"); } catch { setState("guest"); cover(false); return; }
    document.querySelectorAll("[data-pb-signin],button[data-pb-sync]").forEach(el => el.addEventListener("click", async () => {
        if (state !== "guest" && state !== "signedout") return;
        el.disabled = true;
        const ok = await auth.login();
        el.disabled = false;
        if (ok) location.reload();
    }));
    let user = null;
    try { user = await auth.waitForUser(); } catch { user = null; }
    if (!user) { cover(false); setState(get(SIGNEDOUT) ? "signedout" : "guest"); if (get(SIGNEDOUT)) signedOutNotice(); else guestNote(); return; }
    uid = user.uid;
    if (get(OWNER) && get(OWNER) !== uid) { for (const k of [...SYNC_KEYS, OWNER, SNAP, TIMES]) put(k, null); }
    // Nothing of this account's on the device yet: wait for it behind a loading cover.
    const mustWait = get(OWNER) !== uid || !hasWork(readLocal());
    if (mustWait) cover(true, "Loading your Playbook…");
    try {
        const [{ db }, mod] = await Promise.all([import("../firebase.js"), import(FS)]);
        fs = mod; ref = mod.doc(db, "users", uid, "sync", "playbook");
        watchSession(auth);
    } catch { cover(false); setState("offline"); return; }
    const first = syncNow();
    const slow = setTimeout(() => { if (mustWait) cover(true, "Still loading your Playbook. Your connection is slow…"); }, 6000);
    await Promise.race([first, new Promise(r => setTimeout(r, mustWait ? waitMs : quickMs))]);
    clearTimeout(slow);
    cover(false);
    if (mustWait && state === "syncing") notice("Your account is slow to answer. This page fills in when it arrives.");
    if (state === "offline" && mustWait) notice("Can't reach your account right now. Showing what's on this device. It syncs when you're back online.");
    pageStarted = true;
    setInterval(() => { if (!document.hidden) syncNow(); }, 20000);
    // A change made on this page goes up within a few seconds, and the label stays honest meanwhile.
    setInterval(() => {
        if (!uid || paused || busy || state === "offline" || state === "toobig" || state === "full") return;
        if (SYNC_KEYS.some(k => (get(k) ?? null) !== (readJson(SNAP)[k] ?? null))) syncNow();
    }, 2000);
    document.addEventListener("visibilitychange", () => {
        syncNow();
        if (!document.hidden && reopenWhenShown) { reopenWhenShown = false; newerWork(); }
    });
    window.addEventListener("pagehide", () => { syncNow(); });
    window.addEventListener("online", () => syncNow());
    // Another tab changed the Playbook: this page's lists are out of date.
    window.addEventListener("storage", e => { if (e.key && SYNC_KEYS.includes(e.key)) newerWork(); });
}

// A guest's work is on this device only, and the page says so once, near the top.
function guestNote() {
    if (document.getElementById("pbGuest") || !document.getElementById("main")) return;
    const n = document.createElement("p");
    n.id = "pbGuest"; n.className = "pb-guestnote";
    n.innerHTML = 'Saved on this device only. <button type="button">Sign in</button> to keep your Playbook on every device.';
    n.querySelector("button").addEventListener("click", () => document.querySelector("[data-pb-signin],button[data-pb-sync]")?.click());
    const head = document.querySelector("#main .pb-head, #main .pub-hero");
    head ? head.after(n) : document.getElementById("main").prepend(n);
}

function notice(text) {
    let n = document.getElementById("pbNotice");
    if (!n) {
        n = document.createElement("p");
        n.id = "pbNotice"; n.className = "pb-hint pb-notice"; n.setAttribute("role", "status");
        (document.getElementById("main") || document.body).prepend(n);
    }
    n.textContent = text;
    const done = () => { if (state === "synced") n.remove(); else setTimeout(done, 1000); };
    setTimeout(done, 1000);
}

// The session ended while this page is open (signed out in another tab, or the account's session
// was revoked): stop syncing and say so at once, instead of a page that still says Saved.
function watchSession(auth) {
    auth.listenForAuth(u => {
        if (u || !uid) return;
        uid = null; paused = true;
        setState("signedout");
        signedOutNotice({ at: Date.now() }); // js/auth.js has already kept any unsent work
    });
}
