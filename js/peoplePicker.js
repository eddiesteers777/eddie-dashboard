/* ==========================================
   Southbound — tick people in a dialog (admin)

   "Assign players" (one coach's own players) and the camp form (name, dates,
   coaches, players) on My Coaches. The dialog stays open until the save has
   worked, so nothing ticked is lost.
========================================== */

import { esc } from "./homeworkView.js";
import { serviceLabel } from "./services.js";
import { friendlyError } from "./ui.js";
import { toText } from "./campInfoModel.js";

const servicesText = p => p.note || (p.services || []).map(serviceLabel).join(" · ") || "No services yet";

// A searchable tick list. people: [{ uid, name, services | note }].
function tickList(root, people, picked, { label, search = true, onChange = () => {} }) {
    root.innerHTML = `<div class="pp-head"><b>${esc(label)}</b><span class="pp-count" aria-live="polite"></span></div>
        ${search ? `<input type="search" class="sb-dialog-input" placeholder="Search by name" aria-label="Search ${esc(label.toLowerCase())}" autocomplete="off">` : ""}
        <div class="pp-list" role="group" aria-label="${esc(label)}"></div>`;
    const box = root.querySelector(".pp-list"), count = root.querySelector(".pp-count"), input = root.querySelector("input[type=search]");
    const tally = () => { count.textContent = `${picked.size} picked`; };
    const draw = () => {
        const q = (input?.value || "").trim().toLowerCase();
        const shown = people.filter(p => !q || p.name.toLowerCase().includes(q));
        box.innerHTML = shown.length ? shown.map(p => `<label class="pp-row"><input type="checkbox" value="${esc(p.uid)}"${picked.has(p.uid) ? " checked" : ""}><span class="pp-tick" aria-hidden="true"></span><span class="pp-who"><b>${esc(p.name)}</b><small>${esc(servicesText(p))}</small></span></label>`).join("")
            : `<p class="pp-none">${people.length ? "Nobody matches." : "Nobody to pick yet. Approve a client with a soccer service first."}</p>`;
    };
    input?.addEventListener("input", draw);
    // Enter in the search box must not save the form.
    input?.addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); });
    box.addEventListener("change", e => { e.target.checked ? picked.add(e.target.value) : picked.delete(e.target.value); tally(); onChange(); });
    draw(); tally();
}

function openForm({ title, message = "", body = "", saveLabel = "Save", extra = "" }, setup) {
    return new Promise(resolve => {
        const d = document.createElement("dialog");
        d.className = "sb-dialog pp-dialog";
        d.setAttribute("aria-labelledby", "ppTitle");
        d.innerHTML = `<form class="sb-dialog-form" novalidate>
            <h2 class="sb-dialog-title" id="ppTitle" tabindex="-1" autofocus>${esc(title)}</h2>
            ${message ? `<p class="sb-dialog-message">${esc(message)}</p>` : ""}${body}
            <div class="sb-dialog-actions pp-actions"><p class="pp-error" role="alert" hidden></p>${extra}<button type="button" class="sb-btn sb-btn-secondary" data-cancel>Cancel</button><button type="submit" class="sb-btn sb-btn-primary">${esc(saveLabel)}</button></div></form>`;
        document.body.appendChild(d);
        let result = null;
        const busy = on => d.querySelectorAll("button, input").forEach(el => { el.disabled = on; });
        const fail = text => { const e = d.querySelector(".pp-error"); e.textContent = text; e.hidden = !text; };
        const run = async (action, doing) => {
            fail(""); busy(true);
            try { result = await action(); d.close(); }
            catch (error) { console.warn("Southbound: not saved.", error); busy(false); fail(error?.plain || friendlyError(error, doing)); }
        };
        d.addEventListener("close", () => { d.remove(); resolve(result); });
        d.querySelector("[data-cancel]").onclick = () => d.close();
        d.addEventListener("input", () => fail(""));
        setup({ d, run, fail });
        d.showModal();
    });
}

// Resolves to the save's answer, or null when cancelled. save(uids) does the writing.
export function pickPlayers({ title, message, people, picked = [], save }) {
    const chosen = new Set(picked);
    return openForm({ title, message, body: `<div data-people></div>` }, ({ d, run }) => {
        tickList(d.querySelector("[data-people]"), people, chosen, { label: "Players" });
        d.querySelector("form").onsubmit = e => { e.preventDefault(); run(() => save([...chosen]), "save their players"); };
    });
}

// The camp form. camp null = a new one. check(values) returns a problem in words, or "".
export function campForm({ camp = null, info = null, coaches, players, check, save, end }) {
    const pickedCoaches = new Set(camp?.coachUids || []), pickedPlayers = new Set(camp?.playerUids || []);
    const body = `<label class="pp-field"><span>Camp name</span><input class="sb-dialog-input" name="name" maxlength="80" autocomplete="off" value="${esc(camp?.name || "")}" placeholder="e.g. Summer camp"></label>
        <div class="pp-dates"><label class="pp-field"><span>First day</span><input class="sb-dialog-input" type="date" name="startDate" value="${esc(camp?.startDate || "")}"></label><label class="pp-field"><span>Last day</span><input class="sb-dialog-input" type="date" name="endDate" value="${esc(camp?.endDate || "")}"></label></div>
        <fieldset class="pp-info"><legend>What players see</legend>
        <p class="pp-hint">Players in this camp read this on their Today. Leave a box empty and it is left out.</p>
        <label class="pp-field"><span>Time</span><input class="sb-dialog-input" name="time" maxlength="80" autocomplete="off" value="${esc(info?.time || "")}" placeholder="e.g. 9:00 to 12:00 each day"></label>
        <label class="pp-field"><span>Field</span><input class="sb-dialog-input" name="place" maxlength="160" autocomplete="off" value="${esc(info?.place || "")}" placeholder="Name and town"></label>
        <label class="pp-field"><span>Each day's focus (one line per day)</span><textarea class="sb-dialog-input" name="days" rows="3" placeholder="Day 1 line, then Day 2 line...">${esc(toText(info?.days))}</textarea></label>
        <label class="pp-field"><span>What to bring (one per line)</span><textarea class="sb-dialog-input" name="bring" rows="4" placeholder="One item per line">${esc(toText(info?.bring))}</textarea></label>
        <label class="pp-field"><span>Note for players</span><textarea class="sb-dialog-input" name="note" rows="2" maxlength="400">${esc(info?.note || "")}</textarea></label></fieldset>
        <div data-coaches></div><div data-people></div>`;
    return openForm({
        title: camp ? "Edit camp" : "New camp", message: "Each coach you tick sees every player you tick, until you end the camp.",
        body, saveLabel: camp ? "Save" : "Create camp", extra: camp ? `<button type="button" class="sb-btn sb-btn-danger" data-end>End camp</button>` : ""
    }, ({ d, run, fail }) => {
        tickList(d.querySelector("[data-coaches]"), coaches, pickedCoaches, { label: "Coaches", search: false });
        tickList(d.querySelector("[data-people]"), players, pickedPlayers, { label: "Players" });
        d.querySelector("form").onsubmit = e => {
            e.preventDefault();
            const f = new FormData(e.target);
            const values = { name: String(f.get("name") || ""), startDate: String(f.get("startDate") || ""), endDate: String(f.get("endDate") || ""), coachUids: [...pickedCoaches], playerUids: [...pickedPlayers],
                time: String(f.get("time") || ""), place: String(f.get("place") || ""), days: String(f.get("days") || ""), bring: String(f.get("bring") || ""), note: String(f.get("note") || "") };
            const problem = check(values);
            if (problem) { fail(problem); return; }
            run(() => save(values), "save the camp");
        };
        const endBtn = d.querySelector("[data-end]");
        if (endBtn) endBtn.onclick = () => end(action => run(action, "end the camp"));
    });
}
