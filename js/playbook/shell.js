// Southbound Playbook: shared page bits (theme switch, sync, clear button).
// Each tool page imports this first, so signed-in work is pulled before the tool reads it.
import { migrateOldKeys, applyTheme, toggleTheme, clearAll, themeChoice, THEME_LABELS } from "./store.js";
import { startSync, afterClear, isSignedIn } from "./cloud.js";
import { buildNav } from "./nav.js";

migrateOldKeys();
applyTheme();
const label = () => {
    const c = themeChoice();
    const say = { auto: "Colors: Auto, follows your phone. Tap for Day.", day: "Colors: Day. Tap for Night.", night: "Colors: Night. Tap for Auto." }[c];
    document.querySelectorAll("[data-pb-theme]").forEach(b => { b.textContent = THEME_LABELS[c]; b.setAttribute("aria-label", say); b.title = say; });
};
label();
document.querySelectorAll("[data-pb-theme]").forEach(b => b.addEventListener("click", () => { toggleTheme(); label(); }));
document.addEventListener("pb-theme", label);

// Sync status in the tab row: a plain label when signed in, a Sign in button for guests.
const tabs = document.querySelector(".pb-tabs");
if (tabs && !tabs.querySelector("[data-pb-sync]")) {
    const s = document.createElement("button");
    s.type = "button"; s.className = "pb-tab pb-syncstat"; s.dataset.pbSync = "";
    s.setAttribute("aria-live", "polite");
    tabs.insertBefore(s, tabs.querySelector("[data-pb-theme]"));
}

// The tool links become a group switch and one short row (no wrapping, no sideways scroll).
try { buildNav(tabs); } catch (e) { console.warn("Southbound: Playbook nav fallback.", e); }

const clear = document.getElementById("pbClear");
const clearText = () => (isSignedIn() ? "Clear everything (device and account)" : "Clear everything on this device");
// Typing the word is the only way through (2026-12-28: a double tap used to erase the season).
let asking = false;
if (clear) clear.addEventListener("click", async () => {
    if (asking) return;
    asking = true;
    try { await eraseAll(); } finally { asking = false; }
});
async function eraseAll() {
    const { sbPrompt } = await import("../ui.js");
    const where = isSignedIn() ? "on this device and in your account, so on every device you sign in on" : "on this device";
    const word = await sbPrompt(`This erases the roster, attendance, fitness results, games, practices and boards ${where}. It can't be undone. Type CLEAR to go ahead.`, { title: "Erase everything?", placeholder: "CLEAR", confirmLabel: "Erase everything", cancelLabel: "Keep it", maxLength: 10 });
    if (word === null) return;
    if (word.trim().toUpperCase() !== "CLEAR") { clear.textContent = "Nothing was erased"; setTimeout(() => { clear.textContent = clearText(); }, 2500); return; }
    clearAll();
    clear.textContent = "Clearing…";
    await afterClear();
    location.reload(); // the lists on screen are gone now too
}

// A page left open overnight (2026-12-28): when the phone comes back on another day, open the page
// again so it is on today. Not while a clock runs, a dialog is open or something is being typed.
const dayNow = () => new Date().toDateString();
const openedOn = dayNow();
function newDay() {
    if (document.hidden || dayNow() === openedOn) return;
    if (document.documentElement.dataset.pbLive === "clock" || /playbook-(live|run)(\.html)?$/.test(location.pathname)) return;
    if (document.querySelector("dialog[open]") || document.activeElement?.matches?.("input,textarea,select,[contenteditable='true']")) return;
    location.reload();
}
document.addEventListener("visibilitychange", newDay);
window.addEventListener("pageshow", newDay);
setInterval(newDay, 30000);

await startSync();
if (clear) clear.textContent = clearText();
// Opt-in sync check: only with ?pbcheck in the address, never on its own.
if (/[?&]pbcheck\b/.test(location.search)) import("./syncCheck.js").catch(e => console.warn("Southbound: sync check did not load.", e));

// Drop-down menus (quick tools, More): a tap outside, or on a button inside, closes them.
document.addEventListener("click", e => {
    document.querySelectorAll("details.pb-menu2[open]").forEach(d => {
        if (!d.contains(e.target) || e.target.closest(".pb-menu2-list button, .pb-menu2-list a")) d.open = false;
    });
});
document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    document.querySelectorAll("details.pb-menu2[open]").forEach(d => { d.open = false; d.querySelector("summary")?.focus(); });
});
