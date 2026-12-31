/* Soccer page (soccer.html): the One-on-one / Small group / Camp switch shows one panel at a time. Plain buttons, no data. */
const buttons = [...document.querySelectorAll(".sp-seg-btn")];
const show = (name) => {
    buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.panel === name)));
    document.querySelectorAll(".sp-panel").forEach(p => { p.hidden = p.id !== "sp-" + name; });
};
buttons.forEach(b => b.addEventListener("click", () => show(b.dataset.panel)));
// ?service=soccer_group or soccer_camp (from Home and Packages) opens that panel.
const panel = { soccer_group: "group", soccer_camp: "camp" }[new URLSearchParams(location.search).get("service")];
if (panel) show(panel);
