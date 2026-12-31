/* ==========================================
   Southbound — send homework to one or more players

   One place for every screen that sends it: a copy per player, an email to
   the account it goes to (the parent's, for a kid), and any parent link that
   is already on is refreshed. Emails and links never hold up the send.
========================================== */

import { assignHomework, listHomeworkIAssigned } from "./homework.js";
import { sendHomeworkEmail } from "./emailNotify.js";
import { homeworkLine } from "./homeworkPicks.js";

const first = n => String(n || "").split(/\s+/)[0];

/**
 * players: [{ uid, name, email }]. Resolves (never throws) to
 * { sent: [{ uid, hw }], failed: [player], queued, error, emailed }. emailed
 * resolves later to the uids whose email really went out.
 */
export async function deliverHomework(players, input, { email = true, links = true } = {}) {
    const results = await Promise.allSettled(players.map(p => assignHomework(p.uid, input)));
    const sent = [], failed = [];
    let error = null;
    results.forEach((r, i) => { if (r.status === "fulfilled") sent.push({ uid: players[i].uid, hw: r.value }); else { failed.push(players[i]); error = r.reason; } });
    if (error) console.error("Southbound: homework not sent.", error);
    const ok = players.filter(p => sent.some(s => s.uid === p.uid));
    const emailed = ok.length && (email || links) ? afterSend(ok, input, email, links) : Promise.resolve([]);
    return { sent, failed, queued: sent.some(s => s.hw.queued), error, emailed };
}

async function afterSend(players, input, email, links) {
    let mails = [];
    try {
        const { getMyProfile } = await import("./userProfile.js");
        const me = await getMyProfile().catch(() => null);
        if (email) mails = players.filter(p => p.email).map(p => sendHomeworkEmail({ clientEmail: p.email, clientName: first(p.name), coachName: me?.displayName || "", text: homeworkLine(input) }).then(ok => ok && p.uid));
        if (links) refreshLinks(players, me?.displayName || "").catch(error => console.warn("Southbound: parent links not refreshed.", error));
    } catch (error) { console.warn("Southbound: homework sent, but the follow-up didn't finish.", error); }
    return (await Promise.allSettled(mails)).map(r => r.value).filter(Boolean);
}

export async function refreshLinks(players, coachName) {
    const [{ refreshParentLinks }, { listRequestsForMyClients }, { waitForUser }] = await Promise.all([import("./parentShare.js"), import("./scheduling.js"), import("./auth.js")]);
    const [requests, homework, user] = await Promise.all([listRequestsForMyClients(), listHomeworkIAssigned(), waitForUser()]);
    if (user) await refreshParentLinks({ coachUid: user.uid, coachName: user.displayName || coachName, uids: players.map(p => p.uid), names: new Map(players.map(p => [p.uid, p.name])), requests, homework });
}

export const deliveredText = (result, names) => {
    const n = result.sent.length, who = n === 1 ? first(names[0]) || "1 player" : `${n} players`;
    return result.queued ? `Saved on this device. It goes to ${who} when you're back online.` : `Sent to ${who}`;
};
