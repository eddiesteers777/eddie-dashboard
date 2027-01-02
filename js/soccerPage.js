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

/* "Tap a focus": four example sessions on the One-on-one panel (js/soccerFocus.js). */
import { FOCUSES, pieceAt } from "./soccerFocus.js";
const fbox = document.getElementById("spFocus");
if (fbox) {
    const NS = "http://www.w3.org/2000/svg", btns = fbox.querySelector(".sp-focus-btns"), card = document.getElementById("spFocusCard"), svg = document.getElementById("spFocusPitch");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let run = 0;
    const el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); return e; };
    const open = (f, b) => {
        [...btns.children].forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        card.hidden = false;
        document.getElementById("spFocusTitle").textContent = f.title;
        document.getElementById("spFocusNote").textContent = f.note;
        document.getElementById("spFocusHw").textContent = f.homework;
        document.getElementById("spFocusBook").textContent = "Book one-on-one: " + f.label.toLowerCase();
        svg.setAttribute("aria-label", "Example drill: " + f.title);
        svg.innerHTML = "";
        for (let i = 0; i < 8; i += 2) el("rect", { x: 0, y: i * 23.75, width: 320, height: 23.75, fill: "#ffffff0a" });
        f.marks.forEach((m) => m.kind === "wall" ? el("rect", { x: m.x, y: m.y, width: m.w, height: m.h, fill: "#C7D6E4" }) : el("path", { d: `M${m.x - 8} ${m.y + 20}L${m.x} ${m.y + 4}L${m.x + 8} ${m.y + 20}Z`, fill: "#D2AD62" }));
        f.lines.forEach(([a, z]) => el("path", { d: `M${a}L${z}`, stroke: "#ffffffbb", "stroke-width": 2, "stroke-dasharray": "5 5", fill: "none" }));
        const dots = f.pieces.map((p) => el("circle", { r: p.r, fill: p.fill, cx: p.at[0], cy: p.at[1] }));
        const draw = (t) => f.pieces.forEach((p, i) => { const [x, y] = pieceAt(p, t); dots[i].setAttribute("cx", x); dots[i].setAttribute("cy", y); });
        const my = ++run, st = performance.now();
        if (reduce) return draw(1);
        const step = (now) => { if (my !== run) return; const t = Math.min(1, (now - st) / 2600); draw(t); if (t < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
    };
    FOCUSES.forEach((f) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "sp-focus-btn"; b.textContent = f.label; b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => open(f, b));
        btns.append(b);
    });
}
