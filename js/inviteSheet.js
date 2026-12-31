/* ==========================================
   Southbound — a soccer coach invites a player

   A first name makes a link to start.html with the coach's own name on it
   (js/startFlow.js). Nothing is saved. The family answers a few taps and
   signs in; Eddie sees who invited them when he approves (js/clients.js),
   and one tick puts them on this coach's list.
========================================== */

import { cleanInviteName, inviteLink, inviteMessage } from "./startFlow.js";
import { toast } from "./ui.js";
import { icon } from "./icons.js";

export function openInvite({ coach, sport = "soccer" }) {
    const dialog = document.createElement("dialog");
    dialog.className = "sb-dialog hs-dialog";
    dialog.setAttribute("aria-labelledby", "invTitle");
    const canShare = Boolean(navigator.share);
    dialog.innerHTML = `<form class="hs-sheet" novalidate>
        <div class="hs-head"><h2 id="invTitle" tabindex="-1">Invite a player</h2><button type="button" class="hs-x" data-close aria-label="Close">${icon("close")}</button></div>
        <div class="hs-body"><p class="hs-lead">Send the family a link with your name on it. They answer a few taps and sign in. Eddie approves them, then they show up in your players.</p>
            <label class="hs-field">Player's first name<input type="text" class="sb-dialog-input" name="who" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="done"></label>
            <p class="hs-lead hs-inv" aria-live="polite"></p></div>
        <div class="hs-foot"><p class="hs-err" role="alert" hidden></p><button type="submit" class="sb-btn sb-btn-primary hs-go">${canShare ? "Send the link" : "Copy the message"}</button>
            <button type="button" class="sb-btn sb-btn-tertiary" data-copy>Copy just the link</button></div></form>`;
    const $ = s => dialog.querySelector(s);
    const name = () => cleanInviteName($("input").value);
    const text = () => inviteMessage(name(), sport, undefined, coach);
    const draw = () => { $(".hs-inv").textContent = name() ? `“${text().split(" https://")[0]}”` : ""; $(".hs-err").hidden = true; };
    const ready = () => {
        if (name()) return true;
        $(".hs-err").textContent = "Add their first name.";
        $(".hs-err").hidden = false;
        $("input").focus();
        return false;
    };
    const copy = async (value, done) => {
        try { await navigator.clipboard.writeText(value); dialog.close(); toast(done); }
        catch { $(".hs-err").textContent = `Couldn't copy. The link is ${inviteLink(name(), sport, undefined, coach)}`; $(".hs-err").hidden = false; }
    };
    $("input").addEventListener("input", draw);
    $("form").addEventListener("submit", async event => {
        event.preventDefault();
        if (!ready()) return;
        if (!canShare) return copy(text(), "Message copied. Paste it in a text.");
        try { await navigator.share({ text: text() }); dialog.close(); }
        catch (error) { if (error?.name !== "AbortError") copy(text(), "Message copied. Paste it in a text."); }
    });
    dialog.addEventListener("click", event => {
        if (event.target === dialog || event.target.closest("[data-close]")) dialog.close();
        else if (event.target.closest("[data-copy]") && ready()) copy(inviteLink(name(), sport, undefined, coach), "Link copied.");
    });
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    $("h2").focus();
}
