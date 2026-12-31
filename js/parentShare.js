/* ==========================================
   Southbound — parent link: the coach's side (glue)

   Players row "Share with parent" (soccer-coach.html) and the refresh when a
   session summary is sent (soccer-session.html). The private snapshot rules
   are in js/parentLink.js and firestore.rules (parentLinks).
========================================== */

import { listMyParentLinks, saveParentLink, deleteParentLink, newToken, snapshotForPlayer, parentUrl, shareMessage } from "./parentLink.js";
import { sbChoose, sbPrompt, toast, friendlyError } from "./ui.js";

const today = () => new Date().toLocaleDateString("en-CA");
const baseUrl = () => new URL("./", location.href).href;

// Rebuild the snapshot of every player in `uids` that already has a link (quietly; never blocks a send).
export async function refreshParentLinks({ coachUid, coachName, uids, names = new Map(), requests, homework }) {
    try {
        const links = (await listMyParentLinks(coachUid)).filter(l => uids.includes(l.clientUid));
        await Promise.all(links.map(l => saveParentLink(l.token, snapshotForPlayer({
            clientUid: l.clientUid, coachUid, playerName: names.get(l.clientUid) || l.firstName, coachName, requests, homework, today: today()
        }))));
    } catch (error) { console.warn("Southbound: parent links not refreshed.", error?.code || error); }
}

async function copy(url) {
    try { await navigator.clipboard.writeText(url); toast("Link copied"); }
    catch { await sbPrompt("Copy this link", { title: "Parent link", defaultValue: url, confirmLabel: "Done" }).catch(() => {}); }
}

async function send(snapshot, url) {
    const text = shareMessage(snapshot, url);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e?.name === "AbortError") return; } }
    location.href = `mailto:?subject=${encodeURIComponent(`${snapshot.firstName}'s soccer update`)}&body=${encodeURIComponent(text)}`;
}

/* "Let the families know": one row per player, each with one Text button.
   A link that is already on opens the share sheet straight away (Safari only allows that
   right after the tap, so the links are read first). Without one, the tap explains what the
   link shows, makes it, then shares it. players: [{ uid, name, note }] */
export function mountFamilies(root, players) {
    const escape = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const state = new Map(); // uid -> "shared" | "ready"
    let links = new Map(), user = null, data = null;
    const nameOf = p => String(p.name || "Player").split(/\s+/)[0];
    const draw = () => {
        root.innerHTML = players.map(p => `<div class="hs-fam"><span class="hs-av" aria-hidden="true">${escape(nameOf(p)[0].toUpperCase())}</span>
            <span class="hs-main"><b>${escape(nameOf(p))}'s family</b><small>${escape(state.get(p.uid) === "ready" ? "Link made. Tap to send it." : p.note || (links.has(p.uid) ? "Link is on" : "No link yet"))}</small></span>
            <button type="button" class="sb-btn ${state.get(p.uid) === "shared" ? "sb-btn-tertiary" : "sb-btn-secondary"}" data-fam="${escape(p.uid)}">${state.get(p.uid) === "shared" ? "Send again" : "Text link"}</button></div>`).join("");
    };
    draw();
    const ready = (async () => {
        const { waitForUser } = await import("./auth.js");
        user = await waitForUser();
        links = new Map((await listMyParentLinks(user.uid)).map(l => [l.clientUid, l]));
        draw();
    })().catch(error => console.warn("Southbound: parent links unavailable.", error?.code || error));
    const share = async (p, link) => {
        const url = parentUrl(link.token, baseUrl());
        if (!navigator.share) { await copy(url); state.set(p.uid, "shared"); return draw(); }
        try { await navigator.share({ text: shareMessage(link, url) }); state.set(p.uid, "shared"); }
        catch (error) { if (error?.name !== "AbortError") state.set(p.uid, "ready"); }
        draw();
    };
    root.addEventListener("click", async event => {
        const button = event.target.closest("[data-fam]");
        const p = button && players.find(x => x.uid === button.dataset.fam);
        if (!p) return;
        if (links.has(p.uid)) return share(p, links.get(p.uid));
        button.disabled = true;
        try {
            await ready;
            if (!user) throw new Error("not-signed-in");
            if (links.has(p.uid)) return await share(p, links.get(p.uid));
            if (!await askToMake(nameOf(p))) return;
            if (!data) {
                const [{ listRequestsForMyClients }, { listHomeworkIAssigned }] = await Promise.all([import("./scheduling.js"), import("./homework.js")]);
                const [requests, homework] = await Promise.all([listRequestsForMyClients(), listHomeworkIAssigned()]);
                data = { requests, homework };
            }
            const token = newToken();
            const snap = snapshotForPlayer({ clientUid: p.uid, coachUid: user.uid, playerName: p.name, coachName: user.displayName || "", ...data, today: today() });
            await saveParentLink(token, snap);
            links.set(p.uid, { token, ...snap });
            await share(p, links.get(p.uid));
        } catch (error) {
            console.error(error);
            toast(friendlyError(error, "make that link"), { type: "error" });
        } finally { button.disabled = false; }
    });
    return { redraw: draw };
}

const askToMake = async first => await sbChoose(`Anyone with the link can read ${first}'s first name, the last session summary and open homework. Nothing else. You can turn it off any time.`, {
    title: "Share with parent",
    choices: [{ value: "make", label: "Create the link", primary: true }]
}) === "make";

// ctx: { coachUid, coachName, uid, name, requests, homework }
export async function shareWithParent(ctx) {
    const build = () => snapshotForPlayer({ clientUid: ctx.uid, coachUid: ctx.coachUid, playerName: ctx.name, coachName: ctx.coachName, requests: ctx.requests, homework: ctx.homework, today: today() });
    try {
        const first = ctx.name.split(" ")[0];
        const existing = (await listMyParentLinks(ctx.coachUid)).find(l => l.clientUid === ctx.uid);
        if (!existing) {
            if (!await askToMake(first)) return null;
            const token = newToken();
            const snap = build();
            await saveParentLink(token, snap);
            const url = parentUrl(token, baseUrl());
            await copy(url);
            return { token, created: true };
        }
        const url = parentUrl(existing.token, baseUrl());
        const pick = await sbChoose(`The parent link for ${first} is on. Anyone with it can read ${first}'s update.`, {
            title: "Parent link",
            choices: [
                { value: "copy", label: "Copy link", primary: true },
                { value: "send", label: "Send to parent" },
                { value: "refresh", label: "Update it now" },
                { value: "new", label: "New link (the old one stops)" },
                { value: "off", label: "Turn it off" }
            ]
        });
        if (pick === "copy") await copy(url);
        else if (pick === "send") await send(existing, url);
        else if (pick === "refresh") { await saveParentLink(existing.token, build()); toast("Updated"); }
        else if (pick === "new") { const token = newToken(); await saveParentLink(token, build()); await deleteParentLink(existing.token); await copy(parentUrl(token, baseUrl())); }
        else if (pick === "off") { await deleteParentLink(existing.token); toast("Parent link turned off"); }
        return { token: existing.token };
    } catch (error) {
        console.error(error);
        toast(friendlyError(error, "update the parent link"), { type: "error" });
        return null;
    }
}
