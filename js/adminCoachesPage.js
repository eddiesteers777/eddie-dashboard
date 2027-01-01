/* ==========================================
   Southbound — My Coaches (admin-coaches.html page logic)

   List: one card per coach with the numbers. Tap one (?coach=uid) for
   their next session, requests, homework to review, coming up and players.
   Their own running plan opens in the Client Hub, because they are also
   your clients. The admin also assigns players to a coach here and sets up
   camps (js/camps.js, js/peoplePicker.js). Pure logic: js/soccerCoachModel.js,
   js/campModel.js.
========================================== */

import { listenForAuth } from "./auth.js";
import { listMyCoachAccounts, loadCoachData } from "./adminCoaches.js";
import { upcomingSessions, waitingRequests, homeworkToReview, soccerCounts } from "./soccerCoachModel.js";
import { scopeLabel } from "./services.js";
import { esc } from "./homeworkView.js";
import { friendlyError, toast, sbChoose, sbConfirm } from "./ui.js";
import { listMyClients, linkCoachAsClient } from "./coachAccess.js";
import { listCamps, listActiveClients, saveCamp, endCamp, setCoachPlayers, campUnfinished } from "./camps.js";
import { getCampInfo } from "./campInfo.js";
import { infoError } from "./campInfoModel.js";
import { campDates, campError, isOwnLink, offeredFor } from "./campModel.js";
import { pickPlayers, campForm } from "./peoplePicker.js";
import { hasSoccerService } from "./services.js";

const $ = id => document.getElementById(id);
const today = new Date().toLocaleDateString("en-CA");
const dateShort = d => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const time = t => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; };
const empty = text => `<div class="sc-empty">${esc(text)}</div>`;
const playerLine = players => players.length > 4 ? `${players.slice(0, 4).map(p => esc(p.name)).join(", ")} +${players.length - 4}` : players.map(p => esc(p.name)).join(", ");
const initials = name => String(name || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();

const counts4 = (c, players) => [[players, "Players"], [c.thisWeek, "Sessions, 7 days"], [c.requests, "Requests"], [c.toReview, "To review"]]
    .map(([n, label]) => `<div><b>${n}</b><span>${esc(label)}</span></div>`).join("");

function renderList(coaches, datas) {
    $("acLead").textContent = coaches.length ? `${coaches.length} ${coaches.length === 1 ? "coach" : "coaches"}` : "No coaches yet.";
    $("acList").innerHTML = coaches.length ? coaches.map((c, i) => {
        const d = datas[i];
        const k = soccerCounts({ requests: d.requests, homework: d.homework, today });
        return `<a class="ac-card" href="admin-coaches.html?coach=${encodeURIComponent(c.uid)}">
            <div class="ac-head"><span class="ac-av">${esc(initials(c.name))}</span><div><b>${esc(c.name)}</b><small>${esc(c.noRole ? "Coach, no role set yet" : scopeLabel(c.scope))}</small></div><span class="sc-pill">Open</span></div>
            <div class="sc-counts ac-counts">${counts4(k, d.links.length)}</div></a>`;
    }).join("") : `<div class="clients-empty"><p>Nobody is a coach yet. Open a client in the Client Hub and use the coach role button.</p></div>`;
}

let myLinks = [];
let camps = [], campsFailed = false;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const byUid = people => new Map(people.map(p => [p.uid, p]));
// Some links didn't save: say so plainly, and that saving again finishes them.
const saved = (failed, text) => failed
    ? toast(`Saved, but ${plural(failed, "player", "players")} didn't go through. Open it and save again.`, { type: "error", duration: 6000 })
    : toast(text);

// ---- Assigning a coach's own players ----
async function assignPlayers(coach, links) {
    try {
        const clients = (await listActiveClients()).filter(c => c.uid !== coach.uid);
        const own = links.filter(isOwnLink).map(l => l.clientUid);
        // Someone the directory doesn't list (another coach they train) stays theirs, unticked by nobody.
        const known = new Set(clients.map(c => c.uid));
        const unlisted = own.filter(u => !known.has(u));
        const failed = await pickPlayers({
            title: `${coach.name}'s players`, message: "Tick the players they coach. They see these players and nobody else, plus any camp they work.",
            people: offeredFor(coach.scope, clients, own), picked: own.filter(u => known.has(u)),
            save: uids => setCoachPlayers(coach, [...uids, ...unlisted], camps, byUid(clients))
        });
        if (failed === null) return;
        saved(failed, "Players saved.");
        renderDetail(coach, await loadCoachData(coach.uid));
    } catch (error) { toast(friendlyError(error, "open their players"), { type: "error" }); }
}

// ---- Camps ----
function renderCamps(coaches, me) {
    const names = new Map([[me.uid, "You"], ...coaches.map(c => [c.uid, c.name])]);
    $("acCampsWrap").hidden = false;
    $("acCamps").innerHTML = campsFailed ? empty("Couldn't load camps. If this keeps happening, make sure the latest Firestore rules are published.")
        : camps.length ? camps.map(c => `<button type="button" class="sc-row ac-camp" data-camp="${esc(c.id)}"><div><b>${esc(c.name)}</b><small>${esc(campDates(c))} · ${plural(c.playerUids.length, "player", "players")} · ${c.coachUids.length ? c.coachUids.map(u => esc(names.get(u) || "Former coach")).join(", ") : "no coaches yet"}</small><small class="ac-unfinished" data-unfinished="${esc(c.id)}" hidden></small></div><span class="sc-pill">Edit</span></button>`).join("")
        : empty("No camps yet. A camp lets its coaches see every player in it, even ones who aren't theirs.");
    $("acNewCamp").onclick = () => editCamp(null, coaches, me);
    $("acCamps").onclick = e => { const b = e.target.closest("[data-camp]"); if (b) editCamp(camps.find(c => c.id === b.dataset.camp), coaches, me); };
    for (const c of camps) campUnfinished(c).then(n => {
        const el = document.querySelector(`[data-unfinished="${CSS.escape(c.id)}"]`);
        if (n && el) { el.textContent = `${plural(n, "link", "links")} not finished. Open and save again.`; el.hidden = false; }
    }).catch(() => {});
}

async function editCamp(camp, coaches, me) {
    try {
        const [clients, info] = await Promise.all([listActiveClients(), camp?.id ? getCampInfo(camp.id).catch(() => null) : null]);
        const everyCoach = [{ uid: me.uid, name: "You", email: me.email || "", note: "Admin" }, ...coaches.map(c => ({ uid: c.uid, name: c.name, email: c.email, note: c.noRole ? "No role set yet" : scopeLabel(c.scope) }))];
        const keep = new Set(camp?.playerUids || []);
        const result = await campForm({
            camp, info, coaches: everyCoach, players: clients.filter(c => keep.has(c.uid) || hasSoccerService(c.services)), check: v => campError(v) || infoError(v),
            save: values => {
                // The link shows the family the coach's real name, never "You".
                const people = byUid(everyCoach.map(c => c.uid === me.uid ? { ...c, name: me.displayName || "Coach" } : c));
                // Accounts that no longer exist drop off when the camp is saved.
                const live = byUid(clients);
                return saveCamp(camp?.id || null, { ...values, coachUids: values.coachUids.filter(u => people.has(u)), playerUids: values.playerUids.filter(u => live.has(u)) }, people, live);
            },
            end: async run => {
                if (await sbConfirm("Its coaches stop seeing players who aren't their own. Homework they already sent stays with the players.", { title: `End ${camp.name}?`, confirmLabel: "End camp", danger: true })) run(async () => { await endCamp(camp); return { ended: true }; });
            }
        });
        if (!result) return;
        if (result.ended) toast("Camp ended."); else saved(result.failed, "Camp saved.");
        camps = await listCamps();
        renderCamps(coaches, me);
    } catch (error) { toast(friendlyError(error, "open the camp"), { type: "error" }); }
}

async function setRole(coach) {
    const choice = await sbChoose(`${coach.name} keeps their account. Soccer coaches see soccer clients, the Soccer page and the Playbook. Online coaches see running, strength and online clients. Admins see everything.`, {
        title: "Set their role",
        choices: [
            { value: "soccer", label: "Soccer coach", primary: coach.scope === "soccer" },
            { value: "online", label: "Online coach", primary: coach.scope === "online" },
            { value: "admin", label: "Admin" },
            { value: "none", label: "Remove coach access" }
        ]
    });
    if (!choice) return;
    if (choice === "none" && !(await sbConfirm("They stop seeing their players and come off any camp. Their own account and training stay.", { title: "Remove coach access?", confirmLabel: "Remove", danger: true }))) return;
    if (choice === "admin" && !(await sbConfirm("An admin can see everything, change roles and read your website inbox. Make them an admin?", { title: "Make an admin?", confirmLabel: "Make admin", danger: true }))) return;
    try {
        const { setCoachScope } = await import("./userProfile.js");
        await setCoachScope(coach.uid, choice);
        toast(choice === "none" ? "Coach access removed." : "Saved.");
        location.reload();
    } catch (error) { toast(friendlyError(error, "change their role"), { type: "error" }); }
}

async function addAsClient(coach) {
    try {
        await linkCoachAsClient(coach.uid);
        toast("Added. You can open their plan now.");
        location.reload();
    } catch (error) { toast(friendlyError(error, "add them as your client"), { type: "error" }); }
}

function renderDetail(coach, d) {
    const isMine = myLinks.some(l => l.clientUid === coach.uid);
    $("acEyebrow").textContent = coach.noRole ? "Coach, no role set" : scopeLabel(coach.scope);
    $("acTitle").textContent = coach.name;
    const k = soccerCounts({ requests: d.requests, homework: d.homework, today });
    $("acLead").textContent = k.requests || k.toReview ? [k.requests && `${k.requests} waiting`, k.toReview && `${k.toReview} to review`].filter(Boolean).join(" · ") : "Nothing waiting.";
    $("acCounts").innerHTML = counts4(k, d.links.length);
    $("acActions").innerHTML = `<button type="button" class="clients-btn-primary" data-role>${coach.noRole ? "Set their role" : "Change role"}</button>
        <button type="button" class="clients-btn-secondary" data-count>Session count</button>
        ${isMine ? `<a class="clients-btn-secondary" href="client.html?uid=${encodeURIComponent(coach.uid)}&tab=plan">Edit their running plan</a>
        <a class="clients-btn-secondary" href="client.html?uid=${encodeURIComponent(coach.uid)}">Open in Client Hub</a>` : `<button type="button" class="clients-btn-secondary" data-addclient>Add as my client (to edit their plan)</button>`}`;
    $("acActions").querySelector("[data-role]").onclick = () => setRole(coach);
    $("acActions").querySelector("[data-count]").onclick = () => import("./sessionCountSheet.js").then(m => m.openSessionCount({ name: coach.name, requests: d.requests, logs: d.logs }));
    const add = $("acActions").querySelector("[data-addclient]");
    if (add) add.onclick = () => addAsClient(coach);

    const names = new Map(d.links.map(l => [l.clientUid, l.clientName]));
    const sessions = upcomingSessions(d.requests, today);
    const next = sessions[0];
    $("acNext").innerHTML = next
        ? `<div class="sb-next-top"><span class="sb-kick tan">Next session · ${esc(next.date === today ? "Today" : dateShort(next.date))}</span><span class="sb-chip">${next.players.length} booked</span></div>
           <div class="sb-next-when"><b>${esc(time(next.startTime))}</b><span>${esc(next.label || "Soccer")}${next.endTime ? ` · until ${esc(time(next.endTime))}` : ""}</span></div>
           <p class="sc-players">${playerLine(next.players)}</p>`
        : `<div class="sb-next-top"><span class="sb-kick tan">Next session</span></div><div class="sc-empty">No sessions booked.</div>`;

    const waiting = waitingRequests(d.requests);
    $("acRequests").innerHTML = waiting.length ? waiting.slice(0, 8).map(r => `<div class="sc-row"><div><b>${esc(r.clientName || names.get(r.clientUid) || "Player")}</b><small>${esc(r.label || "Soccer")} · ${esc(dateShort((r.dates || [])[0] || today))} · ${esc(time(r.startTime))}</small></div><span class="sc-pill">Waiting</span></div>`).join("") : empty("No requests waiting.");

    const review = homeworkToReview(d.homework);
    $("acHomework").innerHTML = review.length ? review.slice(0, 8).map(({ hw, fresh }) => `<div class="sc-row"><div><b>${esc(names.get(hw.clientUid) || "Player")}</b><small>${esc(hw.title)}</small></div><span class="sc-pill ice">${fresh} new</span></div>`).join("") : empty("No new practices to look at.");

    $("acUpcoming").innerHTML = sessions.length ? sessions.map(s => `<div class="sc-row"><div><b>${esc(dateShort(s.date))} · ${esc(time(s.startTime))}</b><small>${esc(s.label || "Soccer")} · ${playerLine(s.players)}</small></div><span class="sc-pill">${s.players.length}</span></div>`).join("") : empty("Nothing coming up.");

    $("acPlayers").innerHTML = d.links.length ? d.links.map(l => {
        const from = isOwnLink(l) ? "Their player" : `From ${l.campIds.map(id => camps.find(c => c.id === id)?.name || "a camp").join(", ")}`;
        // The Client Hub opens only for your own clients.
        return myLinks.some(m => m.clientUid === l.clientUid)
            ? `<a class="sc-row" href="client.html?uid=${encodeURIComponent(l.clientUid)}"><div><b>${esc(l.clientName || "Player")}</b><small>${esc(from)}</small></div><span class="sc-pill">Open</span></a>`
            : `<div class="sc-row"><div><b>${esc(l.clientName || "Player")}</b><small>${esc(from)}</small></div></div>`;
    }).join("") : empty("No players yet. Tap Assign players to pick them.");
    $("acAssign").onclick = () => assignPlayers(coach, d.links);
}

listenForAuth(async user => {
    if (!user) return;
    // Admin only: PAGE_REQUIRES in js/navAccess.js.
    try {
        const coaches = await listMyCoachAccounts();
        myLinks = await listMyClients().catch(() => []);
        camps = await listCamps().catch(error => { console.warn("Southbound: camps unavailable.", error?.code || error); campsFailed = true; return []; });
        const pick = new URLSearchParams(location.search).get("coach");
        const chosen = coaches.find(c => c.uid === pick);
        if (chosen) {
            renderDetail(chosen, await loadCoachData(chosen.uid));
            $("acDetail").hidden = false;
        } else {
            const datas = await Promise.all(coaches.map(c => loadCoachData(c.uid)));
            renderList(coaches, datas);
            $("acList").hidden = false;
            renderCamps(coaches, user);
        }
        $("acLoading").hidden = true;
    } catch (error) {
        console.warn("Southbound: couldn't load My Coaches.", error);
        $("acLoading").hidden = true;
        $("acError").hidden = false;
        $("acError").innerHTML = `<p>${esc(friendlyError(error, "open My Coaches"))}</p><button type="button" class="clients-btn-primary" onclick="location.reload()">Try again</button>`;
    }
});
