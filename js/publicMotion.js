/* Calm scroll motion for soccer, coaching, packages and about.
   One small language: a heading that rises out of a mask, a photo that opens, a card that wipes in,
   a check list that fills in order. Plus one scrubbed moment per page: a line that fills as you scroll
   (Sam's week, the soccer steps, the weekly loop) and a quiet emphasis on the package nearest the middle.
   Rules: only transform, opacity and clip-path move; the scroll handler reads cached numbers, never the layout;
   everything is visible with no script, with Reduce Motion, and after a fast flick (state follows scrollY). */
import { progressAt, reachedAt, virtualKeys, nearestIndex } from "./publicMotionMath.js";

const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const saver = navigator.connection && navigator.connection.saveData;
const on = !reduce && !saver && root.classList.contains("pm-on");

function boot() {
    window.__pmReady = true;
    if (!on) { root.classList.remove("pm-on"); return; }
    const page = (location.pathname.split("/").pop() || "").replace(/\.html$/, "");
    reveals(page);
    root.classList.add("pm-booted");
    tracks(page);
    if (page === "packages") middleCard();
}

/* ---------- one-shot reveals (run once, never replay) ---------- */
function reveals(page) {
    const jobs = [];
    const add = (el, cls, delay) => { if (el && !el.dataset.pm) { el.dataset.pm = cls; if (delay) el.style.setProperty("--pm-d", delay + "ms"); jobs.push(el); } };

    document.querySelectorAll("main h2:not(.sr-only)").forEach((h) => {
        if (h.closest(".pub-cta-band, .sp-pb-card, .pub-package, [data-pm-cards] .pub-card")) return; // its card already opens: one move, not two
        const inner = document.createElement("span");
        inner.className = "pm-h-in";
        while (h.firstChild) inner.appendChild(h.firstChild);
        h.appendChild(inner);
        h.classList.add("pm-h");
        add(h, "h");
    });
    document.querySelectorAll(".sp-photo, .ab-photo img, .pub-band img").forEach((el) => add(el, "photo"));
    if (page === "about") add(document.querySelector(".ab-words"), "wipe", 160);
    if (page === "coaching") document.querySelectorAll("[data-pm-cards] .pub-card").forEach((el) => add(el, "wipe"));
    if (page === "packages") document.querySelectorAll(".pub-package").forEach((el) => add(el, "wipe"));
    document.querySelectorAll(".pub-cta-band, .sp-pb-card").forEach((el) => add(el, "wipe"));
    if (page === "packages") document.querySelectorAll(".pub-package .pub-feature-list").forEach((el) => add(el, "list"));

    const show = (el, instant) => {
        const k = el.dataset.pm;
        el.classList.add("pm-" + k);
        if (instant) el.classList.add("pm-now");
        // next frame so the hidden state is painted first, then the transition runs
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("pm-in")));
        if (k === "wipe" || k === "photo") setTimeout(() => el.classList.remove("pm-wipe", "pm-photo", "pm-in", "pm-now"), instant ? 60 : 1100);
    };
    // Hidden states are set up front (under html.pm-on) by the CSS class on the element.
    jobs.forEach((el) => el.classList.add("pm-" + el.dataset.pm));
    const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
            const el = e.target;
            const above = !e.isIntersecting && e.boundingClientRect.bottom <= 0; // flicked past
            if (!e.isIntersecting && !above) return;
            io.unobserve(el);
            if (above) { el.classList.remove("pm-h", "pm-wipe", "pm-photo", "pm-list"); el.classList.add("pm-in", "pm-now"); return; }
            show(el, false);
        });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0 });
    jobs.forEach((el) => io.observe(el));
    // A fast flick can skip an element between two checks and the observer never reports it.
    // When scrolling settles, anything left above the screen is simply shown (no layout reads while moving).
    let settle = 0;
    addEventListener("scroll", () => {
        clearTimeout(settle);
        settle = setTimeout(() => jobs.forEach((el) => {
            if (el.classList.contains("pm-in") || !el.isConnected) return;
            if (el.getBoundingClientRect().bottom <= 0) { io.unobserve(el); el.classList.remove("pm-h", "pm-wipe", "pm-photo", "pm-list"); el.classList.add("pm-in", "pm-now"); }
        }), 140);
    }, { passive: true });

    const all = () => { jobs.forEach((el) => { el.classList.remove("pm-wipe", "pm-photo"); el.classList.add("pm-in", "pm-now"); }); };
    addEventListener("beforeprint", all);
    addEventListener("hashchange", () => {
        const t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (t) jobs.filter((el) => t.contains(el) || el.contains(t)).forEach((el) => { io.unobserve(el); show(el, true); });
    });
    addEventListener("focusin", (ev) => {
        jobs.filter((el) => el.contains(ev.target)).forEach((el) => { io.unobserve(el); show(el, true); });
    });
}

/* ---------- scrubbed tracks: a line that fills as you scroll ---------- */
function tracks(page) {
    const defs = [];
    if (page === "soccer") document.querySelectorAll(".sp-steps").forEach((ol) => defs.push({ box: ol, items: [...ol.children], at: 18, kind: "steps" }));
    if (page === "coaching") {
        const wk = document.querySelector(".ex-days");
        if (wk) defs.push({ box: wk, items: [...wk.children], at: "mid", kind: "week" });
        const lp = document.querySelector("[data-pm-loop]");
        if (lp) defs.push({ box: lp, items: [...lp.children], at: 26, kind: "loop" });
    }
    if (!defs.length) return;
    defs.forEach((d) => {
        d.box.classList.add("pm-track", "pm-" + d.kind);
        d.items.forEach((li, i) => {
            li.classList.add("pm-node");
            const seg = document.createElement("i");
            seg.className = "pm-seg"; seg.setAttribute("aria-hidden", "true");
            seg.innerHTML = "<i></i>";
            li.appendChild(seg);
            li._seg = seg;
        });
        if (d.kind === "loop") { const b = document.createElement("i"); b.className = "pm-return"; b.setAttribute("aria-hidden", "true"); d.box.appendChild(b); d.ret = b; }
    });

    let y = 0, vh = innerHeight, queued = false;
    const measure = () => {
        vh = innerHeight; const sy = scrollY;
        defs.forEach((d) => {
            const br = d.box.getBoundingClientRect();
            d.top = br.top + sy; d.h = br.height;
            if (!d.h) { d.keys = null; return; }
            const tops = d.items.map((li) => { const r = li.getBoundingClientRect(); return { t: r.top + sy, h: r.height }; });
            const row = tops.every((t) => Math.abs(t.t - tops[0].t) < 4) && tops.length > 1;
            d.row = row;
            d.box.classList.toggle("pm-row", row);
            d.keys = row ? virtualKeys(d.top, d.h, tops.length) : tops.map((t) => t.t + (d.at === "mid" ? t.h / 2 : d.at));
            d.segLen = d.keys.map((k, i) => (i < d.keys.length - 1 ? [k, d.keys[i + 1]] : null));
            if (d.kind === "loop") { const lr = d.items[d.items.length - 1].getBoundingClientRect(); d.box.style.setProperty("--pm-tail", Math.max(0, (row ? lr.width : lr.height) - 26).toFixed(0) + "px"); }
        });
        draw();
    };
    const draw = () => {
        queued = false; y = scrollY;
        const line = y + vh * (matchMedia("(min-width: 860px)").matches ? 0.62 : 0.68);
        defs.forEach((d) => {
            if (!d.keys) return;
            if (d.top > y + vh + 200 || d.top + d.h < y - 200) { // far away: still correct, just cheap
                if (d.far === (line > d.top ? 1 : 0)) return;
                d.far = line > d.top ? 1 : 0;
            } else d.far = null;
            const idx = reachedAt(d.keys, line);
            d.items.forEach((li, i) => {
                const r = i <= idx;
                if (li._r !== r) { li._r = r; li.classList.toggle("pm-reached", r); }
                if (li._seg && d.segLen[i]) li._seg.style.setProperty("--pm-s", progressAt(d.segLen[i][0], d.segLen[i][1], line).toFixed(3));
            });
            if (d.ret) { const done = idx >= d.items.length - 1 && line > d.keys[d.keys.length - 1] + 40; if (d.ret._r !== done) { d.ret._r = done; d.ret.classList.toggle("pm-reached", done); } }
        });
    };
    const req = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", () => requestAnimationFrame(measure));
    // A panel switch, the drill card opening, images loading: anything that moves the lists re-measures.
    if ("ResizeObserver" in window) { const ro = new ResizeObserver(() => requestAnimationFrame(measure)); ro.observe(document.querySelector("main")); defs.forEach((d) => ro.observe(d.box)); }
    document.fonts && document.fonts.ready.then(measure);
    addEventListener("load", measure);
    measure();
}

/* ---------- packages: the card nearest the middle gets a quiet gold edge; nothing is dimmed ---------- */
function middleCard() {
    const grid = document.querySelector(".pub-package-grid");
    const cards = grid ? [...grid.querySelectorAll(".pub-package")] : [];
    if (cards.length < 2) return;
    let mids = [], stacked = false, cur = -1, queued = false;
    const measure = () => {
        const sy = scrollY;
        const rs = cards.map((c) => c.getBoundingClientRect());
        stacked = rs[1].top > rs[0].top + 20;
        mids = rs.map((r) => r.top + sy + r.height / 2);
        grid.classList.toggle("pm-stacked", stacked);
        pick();
    };
    const pick = () => {
        queued = false;
        if (!stacked) { if (cur !== -1) { cards[cur]?.classList.remove("pm-mid"); cur = -1; } return; }
        const n = nearestIndex(mids, scrollY + innerHeight * 0.5, cur, 48);
        if (n !== cur) { cards[cur]?.classList.remove("pm-mid"); cards[n].classList.add("pm-mid"); cur = n; }
    };
    addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(pick); } }, { passive: true });
    addEventListener("resize", () => requestAnimationFrame(measure));
    if ("ResizeObserver" in window) new ResizeObserver(() => requestAnimationFrame(measure)).observe(grid);
    addEventListener("load", measure);
    measure();
}

boot();
