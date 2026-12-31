/* ==========================================
   Southbound — Clients

   Two roles live on one page since any account can be both a coach
   and a client: "Coach a Client" (this account managing someone
   else's coaching data) and "My Coaches" (this account seeing and
   removing its coach relationships). See js/coachAccess.js for
   the Firestore access this drives, and firestore.rules for what
   actually enforces the boundary.
========================================== */

import { listenForAuth } from "./auth.js";
import { sbConfirm, sbAlert, sbChoose, toast, loadingHtml, friendlyError } from "./ui.js";
import { cachedRole, alsoClient } from "./role.js";
import {
    createInviteCode, redeemInviteCode,
    listMyCoaches, removeLink, listAssignableClients, assignClient
} from "./coachAccess.js";
import { loadClientDirectory } from "./clientDirectory.js";
import { summarizeClient, serviceLabels, isoDate, shortDate, clientStatusLines } from "./clientSummary.js";
import {
    SERVICES, isApprovedCoach, listPendingProfiles, getProfile,
    approveClient, denyProfile, makePendingCoach
} from "./userProfile.js";
import { listApplications, matchApplicationTo, setApplicationHandled } from "./applications.js";
import { matchApplication, unmatchedApplications, applicationLines, recordFromApplication } from "./applicationForm.js";
import { getClientRecord, saveClientRecord } from "./clientRecords.js";
import { filterAssignableClients, displayNameForAssignment, normalizeClientSearch } from "./clientAssignmentModel.js";
import { hasSoccerService, isAdminScope, serviceLabel } from "./services.js";
import { getNavAccess } from "./navAccess.js";
import { waitedText } from "./coachToday.js";

const signedOutEl = document.getElementById("clientsSignedOut");
const signedInEl = document.getElementById("clientsSignedIn");

// ---- Tabs ----
// selectTab is also called on load if the page was opened with
// ?tab=pending etc. (see bottom of file) -- js/coach.html links here
// directly to a specific tab instead of duplicating this page's UI.
function selectTab(tabName) {
    const tab = document.querySelector(`.clients-tab[data-tab="${tabName}"]`);
    if (!tab || tab.hidden) return;
    document.querySelectorAll(".clients-tab").forEach(t => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".clients-panel").forEach(panel => {
        panel.hidden = panel.dataset.panel !== tabName;
    });
}

document.querySelectorAll(".clients-tab").forEach(tab => {
    tab.addEventListener("click", () => selectTab(tab.dataset.tab));
});

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---- Coach panel: redeem + client list ----

const redeemForm = document.getElementById("redeemForm");
const redeemInput = document.getElementById("redeemInput");
const redeemBtn = document.getElementById("redeemBtn");
const redeemMsg = document.getElementById("redeemMsg");
const clientsList = document.getElementById("clientsList");
const clientsEmptyMsg = document.getElementById("clientsEmptyMsg");

const assignSearchForm = document.getElementById("assignSearchForm");
const assignSearchInput = document.getElementById("assignSearchInput");
const assignSearchBtn = document.getElementById("assignSearchBtn");
const assignSearchResults = document.getElementById("assignSearchResults");
const assignSearchMsg = document.getElementById("assignSearchMsg");

let assignableClients = null;
let assignableClientsPromise = null;

function assignMessage(text, isError = false) {
    assignSearchMsg.textContent = text;
    assignSearchMsg.classList.toggle("clients-msg-error", isError);
    assignSearchMsg.hidden = false;
}

function clearAssignMessage() {
    assignSearchMsg.hidden = true;
    assignSearchMsg.textContent = "";
    assignSearchMsg.classList.remove("clients-msg-error");
}

async function getAssignableClients() {
    // Refresh the directory on each search so newly approved/self-synced clients
    // cannot remain hidden behind a stale page-session cache. Concurrent searches
    // still share one in-flight request.
    if (!assignableClientsPromise) {
        assignableClientsPromise = (async () => {
            // The UI can remember "coach" locally, but Firestore only recognizes
            // an account as a coach when its own profile says isCoachApproved=true.
            // Check that authoritative state before running the directory query so
            // a local role mismatch cannot look like a broken search.
            if (!(await isApprovedCoach())) throw new Error("not-approved-coach");
            const rows = await listAssignableClients();
            assignableClients = rows;
            return rows;
        })().finally(() => {
            assignableClientsPromise = null;
        });
    }
    return assignableClientsPromise;
}

// Clients this coach already has, matched by the same search. Find a Client
// lists only people not yet linked, so without these a search for an
// existing client found "nobody" (2026-10-03).
function linkedMatches(query) {
    const q = normalizeClientSearch(query);
    return q ? clientRows.filter(c => c.searchText.includes(q)) : [];
}

function renderAssignmentResults(rows, query = assignSearchInput.value) {
    const linked = linkedMatches(query);
    if (!rows.length && !linked.length) {
        const message = "No one matched that name or email. A client shows up here once their account is approved and they've opened the Southbound app since the last update. If they haven't, ask them to open it once, or to send you a code (More → Connect with Coach) and enter it under “Use a client invite code instead”.";
        assignSearchResults.innerHTML = `<p class="clients-card-note">${escapeHtml(message)}</p>`;
        assignSearchResults.hidden = false;
        return;
    }

    assignSearchResults.innerHTML = rows.map(client => {
        const services = serviceLabels(client.services || []);
        return `
            <div class="clients-row clients-assign-row" data-assign-uid="${escapeHtml(client.uid)}">
                <div class="clients-row-avatar">${escapeHtml(displayNameForAssignment(client).slice(0, 1).toUpperCase())}</div>
                <div class="clients-row-info">
                    <strong>${escapeHtml(displayNameForAssignment(client))}</strong>
                    <span>${escapeHtml(client.email || "No email on account")}</span>
                    ${services.length ? `<span>${escapeHtml(services.join(" · "))}</span>` : ""}
                </div>
                <button type="button" class="clients-btn-primary" data-action="assign">Assign</button>
            </div>
        `;
    }).join("") + linked.map(c => `
            <div class="clients-row clients-client-row clients-assign-linked">
                <a class="clients-client-link" href="client.html?uid=${encodeURIComponent(c.uid)}">
                    <div class="clients-row-avatar">${escapeHtml((c.name || "?").slice(0, 1).toUpperCase())}</div>
                    <div class="clients-row-info">
                        <strong>${escapeHtml(c.name)}</strong>
                        <span>${escapeHtml(c.email || serviceLabels(c.services).join(" · "))}</span>
                        <span class="clients-client-meta">Already your client · Open</span>
                    </div>
                    <span class="clients-client-chevron" data-icon="chevronRight"></span>
                </a>
            </div>
        `).join("");
    assignSearchResults.hidden = false;
    if (linked.length) import("./icons.js").then(m => m.hydrate());
}

assignSearchForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const query = (assignSearchInput.value || "").trim();
    clearAssignMessage();
    assignSearchResults.hidden = true;

    if (query.length < 2) {
        assignSearchResults.innerHTML = '<p class="clients-card-note">Type at least 2 characters to search.</p>';
        assignSearchResults.hidden = false;
        return;
    }

    assignSearchBtn.disabled = true;
    assignSearchBtn.textContent = "Searching…";

    try {
        const rows = filterAssignableClients(await getAssignableClients(), query);
        renderAssignmentResults(rows);
    } catch (error) {
        console.error("Client search failed:", error);
        const denied = error?.code === "permission-denied" || /permission-denied|missing or insufficient permissions/i.test(error?.message || "");
        const notApproved = error?.message === "not-approved-coach";
        assignMessage(
            notApproved
                ? "This account is not marked as an approved coach in Firestore. The local coach label alone does not grant client-search access."
                : denied
                    ? "Couldn't search client accounts because Firestore denied the coach directory request. Check that the deployed rules match the current main branch."
                    : "Couldn't search client accounts right now. Check the browser console for the underlying Firestore error.",
            true
        );
    } finally {
        assignSearchBtn.disabled = false;
        assignSearchBtn.textContent = "Search";
    }
});

assignSearchResults?.addEventListener("click", async event => {
    const button = event.target.closest('[data-action="assign"]');
    const row = event.target.closest("[data-assign-uid]");
    if (!button || !row) return;

    button.disabled = true;
    button.textContent = "Adding…";
    clearAssignMessage();

    try {
        const result = await assignClient(row.dataset.assignUid);
        assignableClients = (assignableClients || []).filter(client => client.uid !== result.clientUid);
        await refreshClients();
        renderAssignmentResults(filterAssignableClients(assignableClients, assignSearchInput.value));
        assignMessage(`${result.clientName} is now your client.`);
    } catch (error) {
        console.error("Direct client assignment failed:", error);
        const message = {
            "already-linked": "That client is already in your list.",
            "client-not-found": "That client account no longer exists.",
            "client-not-assignable": "That account is not an active client account.",
            "cannot-link-self": "You can't add yourself as a client.",
            "not-signed-in": "Please sign in again."
        }[error.message] || ((error?.code === "permission-denied" || /permission-denied|missing or insufficient permissions/i.test(error?.message || ""))
            ? "Couldn't add that client. The latest Firestore rules may not be published yet."
            : "Couldn't add that client. Try again.");
        assignMessage(message, true);
        button.disabled = false;
        button.textContent = "Assign";
    }
});



function showMsg(el, text, isError = false) {
    el.textContent = text;
    el.classList.toggle("clients-msg-error", isError);
    el.hidden = false;
}

// Each linked client as one row: who they are, their plan week, next
// session, check-in status and anything that needs attention. The row
// opens their Client Hub (client.html). Data comes from
// js/clientDirectory.js, summaries from js/clientSummary.js.
let clientRows = [];
let clientFilter = "all";
let addClientOpened = false;
// "Add client" opens the form below the list and scrolls to it.
document.getElementById("addClientLink").addEventListener("click", event => {
    event.preventDefault();
    const box = document.getElementById("addClient");
    box.open = true;
    box.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("assignSearchInput").focus({ preventScroll: true });
});
const clientSearch = document.getElementById("clientSearch");
const clientFilters = document.getElementById("clientFilters");

const FILTERS = {
    all: () => true,
    attention: c => c.attention.length > 0,
    running: c => c.services.includes("running"),
    strength: c => c.services.includes("strength"),
    soccer: c => hasSoccerService(c.services),
    online: c => c.services.includes("online_coaching")
};

function renderClientRows() {
    const q = (clientSearch.value || "").trim().toLowerCase();
    const shown = clientRows
        .filter(FILTERS[clientFilter] || FILTERS.all)
        .filter(c => !q || c.searchText.includes(q));

    clientsEmptyMsg.hidden = clientRows.length > 0;
    document.querySelector(".clients-thead").hidden = !shown.length;
    if (!clientRows.length && !addClientOpened) { addClientOpened = true; document.getElementById("addClient").open = true; }
    clientsList.innerHTML = shown.length || !clientRows.length ? "" :
        `<p class="clients-card-note">No clients match.</p>`;

    const day = isoDate(new Date());
    for (const c of shown) {
        const row = document.createElement("div");
        row.className = "clients-row clients-client-row";
        const plan = c.plans?.primary;
        const trains = (c.services || []).some(v => v !== "soccer_1on1" && v !== "soccer_group");
        const planHtml = !plan ? (trains ? `<span class="clients-tag is-warn">No plan yet</span>` : `<span class="clients-cell-quiet">Sessions only</span>`)
            : plan.state === "upcoming" ? `${escapeHtml(plan.name)}<span class="clients-cell-sub">starts ${escapeHtml(shortDate(plan.startDate))}</span>`
            : plan.state === "finished" ? `${escapeHtml(plan.name)}<span class="clients-cell-sub">finished</span>`
            : `${escapeHtml(plan.name)}<span class="clients-cell-sub">Week ${plan.weekNumber} of ${plan.totalWeeks}</span>`;
        const latest = c.checkins?.latest;
        const checkinHtml = !latest ? `<span class="clients-cell-quiet">None yet</span>`
            : latest.status === "submitted" ? `<span class="clients-tag is-bad">Needs reply</span>`
            : `<span class="clients-cell-quiet">Replied · ${escapeHtml(shortDate(latest.weekOf))}</span>`;
        const next = c.sessions?.upcoming?.[0];
        const nextHtml = next ? escapeHtml(shortDate(next.date)) : `<span class="clients-cell-quiet">—</span>`;
        const quietDays = c.lastSeen ? Math.floor((Date.now() - c.lastSeen) / 86400000) : null;
        const seenHtml = !c.lastSeen ? `<span class="clients-cell-quiet">—</span>`
            : quietDays >= 7 ? `<span class="clients-tag is-warn">${escapeHtml(waitedText(c.lastSeen))}</span>`
            : escapeHtml(quietDays < 1 ? "Today" : waitedText(c.lastSeen));
        row.innerHTML = `
            <a class="clients-client-link" href="client.html?uid=${encodeURIComponent(c.uid)}">
                <div class="clients-row-avatar">${escapeHtml((c.name || "?").slice(0, 1).toUpperCase())}</div>
                <div class="clients-row-info clients-cell-who">
                    <strong>${escapeHtml(c.name)}${c.athlete ? ` <span class="clients-client-athlete">for ${escapeHtml(c.athlete)}</span>` : c.goesBy ? ` <span class="clients-client-athlete">(${escapeHtml(c.goesBy)})</span>` : ""}${c.attention.length ? ` <span class="clients-attn-badge" title="Needs attention">${c.attention.length}</span>` : ""}</strong>
                    <span>${escapeHtml(serviceLabels(c.services).join(" · ") || c.email)}</span>
                </div>
                <div class="clients-cell" data-label="Plan">${planHtml}</div>
                <div class="clients-cell" data-label="Check-in">${checkinHtml}</div>
                <div class="clients-cell" data-label="Next session">${nextHtml}</div>
                <div class="clients-cell" data-label="Last seen">${seenHtml}</div>
                <span class="clients-client-chevron" data-icon="chevronRight"></span>
            </a>
            <button type="button" class="clients-btn-icon" data-action="remove" aria-label="Remove ${escapeHtml(c.name)}">
                <span data-icon="trash"></span>
            </button>
        `;
        row.querySelector('[data-action="remove"]').addEventListener("click", async () => {
            if (!(await sbConfirm("You'll lose access to their plans, check-ins and sessions until you are assigned again.", { title: `Remove ${c.name}?`, confirmLabel: "Remove", danger: true }))) return;
            await removeLink(c.linkId);
            refreshClients();
        });
        clientsList.appendChild(row);
    }

    clientFilters.querySelectorAll("[data-filter]").forEach(btn => {
        const count = clientRows.filter(FILTERS[btn.dataset.filter]).length;
        btn.querySelector(".clients-filter-count").textContent = count;
        btn.classList.toggle("active", btn.dataset.filter === clientFilter);
    });

    import("./icons.js").then(m => m.hydrate());
}

async function refreshClients() {
    clientsList.innerHTML = loadingHtml("Loading clients", { lines: 4 });
    const today = isoDate(new Date());
    const records = await loadClientDirectory().catch(error => {
        console.error("Loading clients failed:", error);
        return [];
    });
    clientRows = records
        .map(r => ({ ...summarizeClient(r, today), linkId: r.link.id, lastSeen: r.profile?.lastSeenAt?.toMillis?.() || 0 }))
        .sort((a, b) => (b.attention.length > 0) - (a.attention.length > 0) || a.name.localeCompare(b.name));
    renderClientRows();
}

clientSearch.addEventListener("input", renderClientRows);
clientFilters.addEventListener("click", event => {
    const btn = event.target.closest("[data-filter]");
    if (!btn) return;
    clientFilter = btn.dataset.filter;
    renderClientRows();
});

redeemForm.addEventListener("submit", async event => {
    event.preventDefault();
    redeemBtn.disabled = true;
    redeemMsg.hidden = true;

    try {
        const result = await redeemInviteCode(redeemInput.value);
        showMsg(redeemMsg, `Added ${result.clientName} as a client.`);
        redeemInput.value = "";
        refreshClients();
    } catch (error) {
        const message = {
            "invalid-code": "That code doesn't exist or has already been used.",
            "expired-code": "That code has expired. Ask your client for a new one.",
            "not-approved-coach": "Only approved coach accounts can add clients.",
            "empty-code": "Enter a code first.",
            "cannot-link-self": "You can't add yourself as a client."
        }[error.message] || "Couldn't add that client. Try again.";
        showMsg(redeemMsg, message, true);
    } finally {
        redeemBtn.disabled = false;
    }
});

// ---- Share panel: generate code + coach list ----

const generateCodeBtn = document.getElementById("generateCodeBtn");
const codeDisplay = document.getElementById("codeDisplay");
const codeValue = document.getElementById("codeValue");
const generateCodeMsg = document.getElementById("generateCodeMsg");
const copyCodeBtn = document.getElementById("copyCodeBtn");
const copyCodeLabel = document.getElementById("copyCodeLabel");
const coachesList = document.getElementById("coachesList");
const coachesEmptyMsg = document.getElementById("coachesEmptyMsg");

generateCodeBtn.addEventListener("click", async () => {
    generateCodeBtn.disabled = true;
    generateCodeBtn.textContent = "Generating…";
    generateCodeMsg.hidden = true;
    try {
        const code = await createInviteCode();
        codeValue.textContent = code;
        codeDisplay.hidden = false;
    } catch (error) {
        console.error("Invite code generation failed:", error);
        const denied = error.code === "permission-denied" || /permission/i.test(error.message || "");
        showMsg(
            generateCodeMsg,
            denied
                ? "Couldn't generate a code — Firestore security rules for this feature may not be deployed yet."
                : "Couldn't generate a code. Try again.",
            true
        );
    } finally {
        generateCodeBtn.disabled = false;
        generateCodeBtn.textContent = codeDisplay.hidden ? "Get My Code" : "Get a New Code";
    }
});

copyCodeBtn.addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText(codeValue.textContent);
    } catch {}
    copyCodeLabel.textContent = "Copied";
    setTimeout(() => { copyCodeLabel.textContent = "Copy"; }, 1800);
});

async function refreshCoaches() {
    const coaches = await listMyCoaches();
    coachesList.innerHTML = "";
    coachesEmptyMsg.hidden = coaches.length > 0;

    for (const coach of coaches) {
        const row = document.createElement("div");
        row.className = "clients-row";
        row.innerHTML = `
            <div class="clients-row-avatar">${escapeHtml((coach.coachName || "?").slice(0, 1).toUpperCase())}</div>
            <div class="clients-row-info">
                <strong>${escapeHtml(coach.coachName || "Coach")}</strong>
                <span>${escapeHtml(coach.coachEmail || "")}</span>
            </div>
            <button type="button" class="clients-btn-icon" data-action="revoke" aria-label="Revoke access">
                <span data-icon="trash"></span>
            </button>
        `;
        row.querySelector('[data-action="revoke"]').addEventListener("click", async () => {
            if (!(await sbConfirm("They won't see your plans, check-ins or sessions any more.", { title: `Remove ${coach.coachName || "this coach"}'s access?`, confirmLabel: "Remove", danger: true }))) return;
            await removeLink(coach.id);
            refreshCoaches();
        });
        coachesList.appendChild(row);
    }

    await import("./icons.js").then(m => m.hydrate());
}

// ---- Pending accounts (coach-only) ----
// The tab itself stays hidden for everyone except an approved coach
// -- but that's just so a regular client isn't confused by a tab
// that will always be empty for them. The actual security boundary
// is the Firestore write rule (only an already-approved coach can
// change status/services/isCoachApproved), same as everywhere else
// in this app: UI hiding is never the real gate.

const pendingTabBtn = document.getElementById("pendingTabBtn");
const pendingCount = document.getElementById("pendingCount");
const pendingList = document.getElementById("pendingList");
const pendingEmptyMsg = document.getElementById("pendingEmptyMsg");

// Applications (apply.html, no account needed) are tied to a pending
// account by email, or by the coach picking one when the emails differ.
let applications = [];

const appDate = ts => {
    const d = ts?.toDate ? ts.toDate() : null;
    return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
};

function applicationHtml(app, profile, taken) {
    if (app) {
        const manual = app.matchedUid === profile.uid && app.uid !== profile.uid;
        return `
            <div class="clients-app">
                <div class="clients-app-head">Applied ${escapeHtml(appDate(app.createdAt))}${app.email && app.email.toLowerCase() !== String(profile.email || "").toLowerCase() ? ` as ${escapeHtml(app.email)}` : ""}</div>
                <ul class="clients-app-lines">${applicationLines(app).map(line => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
                ${manual ? `<button type="button" class="clients-app-link" data-action="unmatch">Not their application? Unmatch</button>` : ""}
            </div>`;
    }
    const open = unmatchedApplications(applications).filter(a => !taken.has(a.id));
    if (!open.length) return `<div class="clients-service-note">No application found for ${escapeHtml(profile.email || "this email")}.</div>`;
    return `
        <label class="clients-app-match">
            <span>No application under ${escapeHtml(profile.email || "this email")}. Applied with another email?</span>
            <select data-action="match">
                <option value="">Match to an application…</option>
                ${open.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml([a.name, a.email || a.phone, appDate(a.createdAt)].filter(Boolean).join(" · "))}</option>`).join("")}
            </select>
        </label>`;
}

function pendingCardHtml(profile, app, taken, inviter) {
    // What they asked for: on their account (they applied signed in, the
    // old way) or on the application they sent without an account.
    const requested = new Set(profile.requestedServices?.length ? profile.requestedServices : (app?.services || []));
    const services = SERVICES.map(s => `
        <label class="clients-service-check">
            <input type="checkbox" value="${escapeHtml(s.value)}" ${requested.has(s.value) ? "checked" : ""}>
            <span>${escapeHtml(s.label)}</span>
        </label>
    `).join("");

    // requestedServices/applicationMessage only exist on accounts that
    // applied while signed in; the application itself says more.
    const requestedNote = !app && profile.requestedServices?.length
        ? `<div class="clients-service-note">Requested: ${profile.requestedServices.map(v => escapeHtml(serviceLabel(v))).join(", ")}</div>`
        : "";
    const messageNote = !app && profile.applicationMessage
        ? `<div class="clients-service-note">"${escapeHtml(profile.applicationMessage)}"</div>`
        : "";

    return `
        <div class="clients-row clients-pending-row" data-uid="${escapeHtml(profile.uid)}">
            <div class="clients-row-avatar">${escapeHtml((profile.displayName || "?").slice(0, 1).toUpperCase())}</div>
            <div class="clients-row-info">
                <strong>${escapeHtml(profile.displayName || "Unnamed")}</strong>
                <span>${escapeHtml(profile.email || "")} &middot; wants: ${escapeHtml(profile.role || "client")}</span>
                ${requestedNote}
                ${messageNote}
                ${applicationHtml(app, profile, taken)}
                <div class="clients-service-list">${services}</div>
                ${inviter ? `<div class="clients-service-note">Invited by ${escapeHtml(inviter.name)}.</div>
                <label class="clients-service-check"><input type="checkbox" data-give checked><span>Add them to ${escapeHtml(firstWord(inviter.name))}'s list</span></label>` : ""}
            </div>
            <div class="clients-pending-actions">
                <button type="button" class="clients-btn-primary" data-action="approve">Approve</button>
                <button type="button" class="clients-btn-secondary" data-action="deny">Deny</button>
                <button type="button" class="clients-btn-secondary" data-action="promote">Make Coach</button>
            </div>
        </div>
    `;
}

// After approving: tie the application to them, mark it handled and,
// once linked, start their profile from it so they aren't asked again.
async function settleApplication(app, uid, linked) {
    if (!app) return;
    try {
        if (app.uid !== uid && app.matchedUid !== uid) await matchApplicationTo(app.id, uid);
        await setApplicationHandled(app.id, true);
    } catch (error) {
        console.warn("Couldn't mark the application handled:", error);
    }
    if (!linked) return;
    try {
        const existing = await getClientRecord(uid);
        if (!existing) await saveClientRecord(uid, recordFromApplication(app));
    } catch (error) {
        console.warn("Couldn't start their profile from the application:", error);
    }
}

const firstWord = name => String(name || "").trim().split(/\s+/)[0] || "the coach";

// Which coach's invite link each pending account came through. The id is on their own profile and
// anyone could write one there, so it only counts when it's a real coach, and Eddie still decides.
async function invitersOf(pending) {
    const found = new Map();
    if (!pending.length) return found;
    try {
        const profiles = await Promise.all(pending.map(p => getProfile(p.uid).catch(() => null)));
        if (!profiles.some(p => p?.invitedBy)) return found;
        const { listMyCoachAccounts } = await import("./adminCoaches.js");
        const coaches = new Map((await listMyCoachAccounts()).map(c => [c.uid, c]));
        for (const p of profiles) if (p?.invitedBy && coaches.has(p.invitedBy)) found.set(p.uid, coaches.get(p.invitedBy));
    } catch (error) { console.warn("Couldn't check who invited them:", error); }
    return found;
}
async function giveTo(coach, profile) {
    try {
        const { givePlayerTo } = await import("./camps.js");
        // The rules want the name and email exactly as on their profile.
        await givePlayerTo(coach, { uid: profile.uid, displayName: String(profile.displayName || ""), email: String(profile.email || "") });
        import("./emailNotify.js").then(m => m.sendNewPlayerEmail({ scope: coach.scope, coachName: coach.name, coachEmail: coach.email, clientName: profile.displayName })).catch(() => {});
        return "given";
    } catch (error) {
        console.warn("Couldn't add them to the coach's players:", error);
        return "failed";
    }
}

async function refreshPending() {
    const [pending, apps] = await Promise.all([
        listPendingProfiles(),
        listApplications().catch(error => { console.warn("Couldn't load applications:", error); return []; })
    ]);
    applications = apps;
    pendingCount.hidden = pending.length === 0;
    pendingCount.textContent = pending.length || "";
    pendingList.innerHTML = "";
    pendingEmptyMsg.hidden = pending.length > 0;

    // Each application goes to one account at most.
    const matched = new Map();
    const taken = new Set();
    for (const profile of pending) {
        const app = matchApplication(profile, applications.filter(a => !taken.has(a.id)));
        if (app) { matched.set(profile.uid, app); taken.add(app.id); }
    }

    const inviters = await invitersOf(pending);
    pendingList.innerHTML = "";
    for (const profile of pending) {
        const inviter = inviters.get(profile.uid) || null;
        const app = matched.get(profile.uid) || null;
        const wrap = document.createElement("div");
        wrap.innerHTML = pendingCardHtml(profile, app, taken, inviter);
        const row = wrap.firstElementChild;

        row.querySelector('[data-action="match"]')?.addEventListener("change", async event => {
            const id = event.target.value;
            if (!id) return;
            event.target.disabled = true;
            try {
                await matchApplicationTo(id, profile.uid);
                toast("Matched. Their answers are on the card now.");
            } catch (error) {
                toast("Couldn't match that application.", { type: "error" });
            }
            refreshPending();
        });
        row.querySelector('[data-action="unmatch"]')?.addEventListener("click", async () => {
            try {
                await matchApplicationTo(app.id, null);
            } catch (error) {
                toast("Couldn't unmatch it.", { type: "error" });
            }
            refreshPending();
        });

        row.querySelector('[data-action="approve"]').addEventListener("click", async () => {
            const services = [...row.querySelectorAll(".clients-service-check input:checked")].map(el => el.value);
            // Their menu follows these, so approving with none leaves them with only the basics.
            if (!services.length && !(await sbConfirm("With no services ticked they'll only see the basics: no Plan, Train or Health pages. You can change it later in their Client Hub.", { title: "Approve with no services?", confirmLabel: "Approve anyway", cancelLabel: "Choose services" }))) return;
            const approveBtn = row.querySelector('[data-action="approve"]');
            approveBtn.disabled = true;
            try {
                await approveClient(profile.uid, services, { displayName: profile.displayName, email: profile.email });
            } catch (error) {
                console.error("Approving failed:", error);
                toast(friendlyError(error, "approve them"), { type: "error" });
                approveBtn.disabled = false;
                return;
            }
            // Approval makes the account active, so the approving coach can
            // directly create the same coachLinks relationship used by Find a Client.
            // This removes the old requirement that a newly approved client generate
            // an invite code first. The legacy code path remains available for older
            // clients/coaches through the secondary invite-code UI.
            let linked = false;
            try {
                await assignClient(profile.uid);
                linked = true;
            } catch (error) {
                console.info("Approved without auto-link:", error.message);
            }
            await settleApplication(app, profile.uid, linked);
            const given = inviter && row.querySelector("[data-give]")?.checked ? await giveTo(inviter, profile) : "";
            import("./emailNotify.js").then(m => m.sendApprovedEmail({ clientEmail: profile.email, clientName: profile.displayName, canBook: linked && hasSoccerService(services) })).catch(() => {});
            if (given === "failed") {
                await sbAlert(`${profile.displayName || "They"} ${profile.displayName ? "is" : "are"} approved, but adding them to ${firstWord(inviter.name)}'s list didn't work. Open My Coaches, ${inviter.name}, Assign players and tick them there.`, { title: "Approved, one step left" });
            } else if (given) {
                toast(`${profile.displayName || "They"} ${profile.displayName ? "is" : "are"} approved and on ${firstWord(inviter.name)}'s list now.`);
            } else if (linked) {
                toast(`${profile.displayName || "They"} ${profile.displayName ? "is" : "are"} approved and in Clients now.`);
            } else {
                await sbAlert("They are approved but aren't linked to you yet. Use Find a Client above and click Assign when their active account appears.", { title: `${profile.displayName || "They"} ${profile.displayName ? "is" : "are"} approved` });
            }
            refreshPending();
            refreshClients();
        });
        row.querySelector('[data-action="deny"]').addEventListener("click", async () => {
            if (!(await sbConfirm("They'll stay signed up but won't get access to the app.", { title: `Deny ${profile.displayName || "this account"}'s request?`, confirmLabel: "Deny", danger: true }))) return;
            try { await denyProfile(profile.uid); }
            catch (error) { console.error("Denying failed:", error); toast(friendlyError(error, "deny the request"), { type: "error" }); }
            refreshPending();
        });
        row.querySelector('[data-action="promote"]').addEventListener("click", async () => {
            const scope = await sbChoose("Soccer coaches see the soccer players you give them. Online coaches see the running, strength and online clients you give them. An admin sees everyone and everything.", {
                title: `Make ${profile.displayName || "this account"} a coach?`,
                choices: [{ value: "soccer", label: "Soccer coach", primary: true }, { value: "online", label: "Online coach" }, { value: "admin", label: "Admin" }]
            });
            if (!scope) return;
            if (scope === "admin" && !(await sbConfirm("An admin can see everything, change roles and read your website inbox. Make them an admin?", { title: "Make an admin?", confirmLabel: "Make admin", danger: true }))) return;
            try {
                await makePendingCoach(profile.uid, scope);
                toast(`${profile.displayName || "They"} ${profile.displayName ? "is" : "are"} a coach now. Give them players in My Coaches.`);
            } catch (error) { console.error("Making a coach failed:", error); toast(friendlyError(error, "make them a coach"), { type: "error" }); }
            refreshPending();
        });

        pendingList.appendChild(row);
    }
}

// ---- Coach vs client view ----
// A coach manages clients here (Coach a Client + Pending). A client
// sees their connected coaches and may still use the legacy invite
// fallback if an older coach asks for one. Guessed from the role
// remembered on this device
// (js/role.js) so there's no flash, then confirmed from the profile.

const titleEl = document.getElementById("clientsTitle");
const introEl = document.getElementById("clientsIntro");
const coachTitle = titleEl.textContent;
const coachIntro = introEl.textContent;

function setClientsView(isCoach) {
    document.getElementById("clientsTabs").hidden = !isCoach;
    document.getElementById("shareTabBtn").hidden = isCoach && !alsoClient();
    titleEl.textContent = isCoach ? coachTitle : "Connect with Your Coach";
    document.title = isCoach ? document.title : "Connect with Your Coach | Southbound Coaching";
    introEl.textContent = isCoach
        ? coachIntro
        : "Your coach can find your account and assign you directly. No code needed.";
    if (!isCoach) selectTab("share");
    else if (document.querySelector('.clients-tab.active')?.dataset.tab === "share") selectTab("coach");
}
setClientsView(cachedRole() === "coach");

// ---- Auth gate ----

listenForAuth(user => {
    signedOutEl.hidden = Boolean(user);
    signedInEl.hidden = !user;
    if (user) {
        refreshClients();
        refreshCoaches();
        Promise.all([isApprovedCoach(), getNavAccess().catch(() => null)]).then(([approved, access]) => {
            setClientsView(approved);
            // Approving accounts and finding clients is the admin's (firestore.rules).
            const admin = approved && isAdminScope(access?.coachScope);
            pendingTabBtn.hidden = !admin;
            if (approved && !admin) clientsEmptyMsg.textContent = "No clients yet. They show up here once they're assigned to you.";
            if (admin) refreshPending();

            // js/coach.html deep-links here with ?tab=pending etc.
            // instead of duplicating this page's UI -- only applied
            // once we know whether the requested tab is actually
            // visible for this account (e.g. "pending" needs approved).
            const requestedTab = new URLSearchParams(window.location.search).get("tab");
            if (requestedTab && (approved || requestedTab === "share")) selectTab(requestedTab);
        });
    }
});
