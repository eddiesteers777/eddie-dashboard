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
if (clear) clear.addEventListener("click", async () => {
    if (clear.dataset.arm !== "1") {
        clear.dataset.arm = "1"; clear.textContent = "Tap again to erase everything";
        setTimeout(() => { clear.dataset.arm = ""; clear.textContent = clearText(); }, 3500);
        return;
    }
    clearAll();
    clear.dataset.arm = ""; clear.textContent = "Clearing…";
    await afterClear();
    clear.textContent = "Cleared";
    setTimeout(() => { clear.textContent = clearText(); }, 2000);
});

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
