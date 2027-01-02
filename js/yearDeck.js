/* ==========================================
   Southbound — the recap card deck of "Year in sports" (DOM)

   A full-screen, swipeable row of cards drawn over the globe (#ys-dk in
   year-sports.html). Two cards about the runs: "Race your past self" and
   "When you run". The maths is pure and lives in js/yearRecap.js.

   PRIVACY: start points are only read, in memory, to work out the local
   clock time of a run. Nothing here stores a location, syncs, or shares.
========================================== */
import { pastSelf, raceFinish, clockStats, dialRun, isRunSport, monthName, fmtPace } from "./yearRecap.js";

const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
const $ = id => document.getElementById("ys-" + id);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/**
 * Which cards this data can make. `view` = the activities on screen (for the race), `every` = every year on the phone
 * (for the dial, which needs last year too), `year` = a number or "all". Returns { race, clock } (each or null).
 */
export function recapFor(view, every, year) {
    const all = year === "all";
    const race = pastSelf(view);
    const withTs = (every || []).filter(a => isRunSport(a.sport) && a.ts && a.km);
    const years = [...new Set(withTs.map(a => a.date.slice(0, 4)))].sort();
    const cur = all ? years[years.length - 1] : String(year), prev = String(+cur - 1);
    const mins = y => withTs.filter(a => a.date.startsWith(y)).map(dialRun);
    const Q = cur ? mins(cur) : [], P = years.includes(prev) ? mins(prev) : [];
    const clock = Q.length >= 3 ? { stats: clockStats(P, Q, prev, cur), prev, cur, hasPrev: P.length > 0 } : null;
    return { race: race && { r: race, all }, clock };
}
export const hasRecap = rc => !!(rc && (rc.race || rc.clock));

let cards = [], at = -1, opener = null, rc = null;

function raceCard(r, all) {
    const A = monthName(r.p.ym, all), B = monthName(r.q.ym, all), fin = raceFinish(r);
    const T = rx => `M200 ${150 - rx * .55 - 8} H290 A${rx * .55 + 8} ${rx * .55 + 8} 0 0 1 290 ${150 + rx * .55 + 8} H110 A${rx * .55 + 8} ${rx * .55 + 8} 0 0 1 110 ${150 - rx * .55 - 8} H200`;
    const html = `<div class="ys-dkk">Race your past self</div><h3>${esc(A)} you vs ${esc(B)} you</h3>
<svg id="ys-trk" viewBox="0 0 400 300" role="img" aria-label="Two dots race one mile around a track"><path class="ys-trkBed" d="${T(150)}"/><path id="ys-tA" class="ys-trkA" d="${T(126)}"/><path id="ys-tB" class="ys-trkB" d="${T(174)}"/><path class="ys-trkFin" d="M200 24 V82"/><path id="ys-wA" class="ys-trkWA"/><path id="ys-wB" class="ys-trkWB"/><circle id="ys-cA" class="ys-dotA" r="11"/><circle id="ys-cB" class="ys-dotB" r="11"/><text class="ys-trkL" x="200" y="146" text-anchor="middle">ONE MILE</text><text id="ys-tC" class="ys-trkC" x="200" y="180" text-anchor="middle">0:00</text></svg>
<div class="ys-who"><div><b>${fmtPace(r.p.pace)}</b><span>${esc(A)}<br>${Math.round(r.p.hr)} bpm</span></div><div><b>${fmtPace(r.q.pace)}</b><span>${esc(B)}<br>${Math.round(r.q.hr)} bpm</span></div></div>
<p id="ys-trkMsg" aria-live="polite"></p><button type="button" class="ys-dkBtn" id="ys-trkGo">Run it</button>
<p class="ys-dkfine">Average pace of your outdoor runs over 3 miles at 138 to 152 bpm: ${r.p.n} in ${esc(A)}, ${r.q.n} in ${esc(B)}. Cooler weather helps too.</p>`;
    let raf = 0;
    return { html, init(el) {
        const q = s => el.querySelector(s);
        const put = (p, c, w, k) => { const L = p.getTotalLength(), pt = p.getPointAtLength(L * k); c.setAttribute("cx", pt.x); c.setAttribute("cy", pt.y); w.setAttribute("d", p.getAttribute("d")); w.setAttribute("stroke-dasharray", `${k <= 0 ? 0 : L * k} ${L * 2}`); w.style.opacity = k > .005 ? 1 : 0; };
        const draw = s => { put(q("#ys-tA"), q("#ys-cA"), q("#ys-wA"), Math.min(1, s / r.p.pace)); put(q("#ys-tB"), q("#ys-cB"), q("#ys-wB"), Math.min(1, s / r.q.pace)); q("#ys-tC").textContent = fmtPace(s); };
        const end = () => { q("#ys-trkMsg").textContent = `${B} you finishes ${fin.yards} yards ahead${fin.field ? ", more than the length of a soccer field" : ""}, with your heart beating ${fin.fewer > 0 ? fin.fewer + " fewer times a minute" : "at the same rate"}.`; q("#ys-trkGo").textContent = "Run it again"; };
        el._reset = () => { cancelAnimationFrame(raf); draw(0); q("#ys-trkMsg").textContent = ""; q("#ys-trkGo").textContent = "Run it"; };
        draw(0);
        q("#ys-trkGo").onclick = () => { cancelAnimationFrame(raf); q("#ys-trkMsg").textContent = "";
            if (reduce) { draw(r.q.pace); end(); return; }
            const t0 = performance.now(), ms = 6500;
            const step = n => { const k = Math.min(1, (n - t0) / ms); draw(r.q.pace * k); if (k < 1) raf = requestAnimationFrame(step); else end(); };
            raf = requestAnimationFrame(step); };
    }, leave(el) { el._reset && el._reset(); } };
}

function clockCard(c) {
    const { stats: s, prev, cur, hasPrev } = c;
    const ticks = Array.from({ length: 48 }, (_, i) => `<line data-i="${i}" transform="rotate(${i * 7.5 + 3.75} 200 200)" x1="200" y1="112" x2="200" y2="112"/>`).join("");
    const html = `<div class="ys-dkk">When you run</div><h3>${esc(s.lead)}</h3><p>${esc(s.text)}</p>
<svg id="ys-clk" viewBox="0 0 400 400" role="img" aria-label="${esc(s.text)}"><circle class="ys-clkRing" cx="200" cy="200" r="82"/>${ticks}<g class="ys-clkT" text-anchor="middle"><text x="200" y="142">12 AM</text><text x="200" y="270">12 PM</text><text x="249" y="205">6 AM</text><text x="151" y="205">6 PM</text></g></svg>
${hasPrev ? `<div class="ys-seg" role="group" aria-label="Year"><button type="button" data-y="${prev}">${prev}</button><button type="button" data-y="${cur}">${cur}</button></div>` : ""}`;
    const B = { [prev]: s.bins.prev, [cur]: s.bins.cur };
    return { html, init(el) {
        const L = [...el.querySelectorAll("line")], now = Array(48).fill(0); let raf = 0;
        const to = (y, ms) => { cancelAnimationFrame(raf);
            el.querySelectorAll(".ys-seg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.y === y)));
            const mx = Math.max(...s.bins.prev, ...s.bins.cur, 1), from = now.slice(), t0 = performance.now();
            const f = t => { const k = reduce ? 1 : Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
                L.forEach((l, i) => { now[i] = from[i] + (B[y][i] - from[i]) * e; l.setAttribute("y2", 112 - now[i] / mx * 104); l.style.opacity = now[i] < .05 ? 0 : 1; l.classList.toggle("ys-now", y === cur); });
                if (k < 1) raf = requestAnimationFrame(f); };
            raf = requestAnimationFrame(f); };
        el._to = to; el._tm = 0;
        el.querySelectorAll(".ys-seg button").forEach(b => { b.onclick = () => { clearTimeout(el._tm); to(b.dataset.y, 900); }; });
    }, enter(el) { if (hasPrev && !reduce) { el._to(prev, 700); el._tm = setTimeout(() => el._to(cur, 1500), 1700); } else el._to(cur, 1000); },
       leave(el) { clearTimeout(el._tm); } };
}

function show(n) {
    if (n === at) return; const ks = $("dkRow").children;
    if (cards[at] && cards[at].leave) cards[at].leave(ks[at]);
    at = n; [...$("dkBars").children].forEach((b, i) => b.classList.toggle("ys-on", i <= n));
    $("dkPrev").disabled = n <= 0; $("dkNext").disabled = n >= cards.length - 1;
    if (ks[n]) { $("dkStatus").textContent = `Card ${n + 1} of ${cards.length}`; if (cards[n].enter) cards[n].enter(ks[n]); }
}
const go = d => { const row = $("dkRow"); row.scrollBy({ left: d * row.clientWidth, behavior: reduce ? "auto" : "smooth" }); };

export function closeDeck() {
    const dk = $("dk"); if (!dk || dk.hidden) return;
    cards.forEach((c, i) => c.leave && c.leave($("dkRow").children[i]));
    dk.hidden = true; at = -1;
    if (opener && opener.focus) opener.focus({ preventScroll: true });
}
export const deckOpen = () => { const dk = $("dk"); return !!dk && !dk.hidden; };

/** Opens the deck for the recap `rcp` (from recapFor). `from` = the element to give focus back to. */
export function openDeck(rcp, from) {
    if (!hasRecap(rcp)) return;
    rc = rcp; opener = from || document.activeElement;
    cards = [rc.clock && clockCard(rc.clock), rc.race && raceCard(rc.race.r, rc.race.all)].filter(Boolean);
    const row = $("dkRow"); row.innerHTML = cards.map(c => `<section class="ys-dkc" tabindex="-1"><div>${c.html}</div></section>`).join("");
    $("dkBars").innerHTML = cards.map(() => "<i></i>").join("");
    cards.forEach((c, i) => c.init(row.children[i]));
    const dk = $("dk"); dk.hidden = false; row.scrollLeft = 0; at = -1; show(0);
    $("dkX").focus({ preventScroll: true });
}

let wired = false;
export function wireDeck() {
    if (wired || !$("dk")) return; wired = true;
    $("dkX").onclick = closeDeck; $("dkPrev").onclick = () => go(-1); $("dkNext").onclick = () => go(1);
    let t = 0;
    $("dkRow").addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() => { const r = $("dkRow"); show(Math.round(r.scrollLeft / r.clientWidth)); }, 60); }, { passive: true });
    addEventListener("keydown", e => {
        if (!deckOpen()) return;
        if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closeDeck(); return; }
        if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); go(e.key === "ArrowRight" ? 1 : -1); return; }
        if (e.key === "Tab") {   // keep focus inside the deck
            const f = [...$("dk").querySelectorAll("button:not(:disabled)")].filter(b => b.offsetParent !== null); if (!f.length) return;
            const first = f[0], last = f[f.length - 1];
            if (e.shiftKey && (document.activeElement === first || !$("dk").contains(document.activeElement))) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && (document.activeElement === last || !$("dk").contains(document.activeElement))) { e.preventDefault(); first.focus(); }
        }
    }, true);
}
