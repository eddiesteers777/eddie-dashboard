/* ==========================================
   Southbound — top of the home page: hero, "Your coach", "Three ways to train".
   One calm move per section. Only transform, opacity and clip-path change.
   Nothing here hides anything unless html.tp-live is on, and it is not added for
   Reduce Motion, Save-Data or a browser without IntersectionObserver.
========================================== */
import { heroFrame, lineNumbers, revealSteps, deckCovered, clamp01 } from "./homeTopModel.js";

const mq = (q) => window.matchMedia(q).matches;
const hero = document.querySelector(".sbh-hero");
if (hero && !mq("(prefers-reduced-motion: reduce)") && navigator.connection?.saveData !== true && "IntersectionObserver" in window) {
    const root = document.documentElement;
    const photo = document.getElementById("sbhPhoto");
    const headline = document.getElementById("sbhHeadline");
    const coach = document.querySelector(".sbh-coach");
    const deck = document.querySelector(".sbt-cards");
    const cards = deck ? [...deck.querySelectorAll(".sbh-card")] : [];
    root.classList.add("tp-live");
    const barH = () => document.querySelector(".pub-navbar")?.offsetHeight || 64;

    /* ---- Hero: the photo settles into a frame while the headline leaves a touch faster ---- */
    let heroH = hero.offsetHeight;
    const frame = (y) => {
        const f = heroFrame(clamp01(y / Math.max(1, heroH)), heroH);
        if (photo) {
            photo.style.transform = `translate3d(0,${f.photoY.toFixed(1)}px,0) scale(${f.scale.toFixed(4)})`;
            const i = f.inset;
            photo.style.clipPath = i.side > 0.05 ? `inset(${i.top.toFixed(1)}px ${i.side.toFixed(1)}px ${i.bottom.toFixed(1)}px ${i.side.toFixed(1)}px round ${i.radius.toFixed(1)}px)` : "";
        }
        if (headline) headline.style.transform = `translate3d(0,${f.headY.toFixed(1)}px,0)`;
    };

    /* ---- Coach: portrait opens with a mask, the sentence arrives line by line, gold line last, then the facts ---- */
    let words = [];
    if (coach) {
        words = [...coach.querySelectorAll(".sbh-big .sbh-w")];
        const lay = () => {
            if (coach.classList.contains("tp-in") || !words.length) return;
            const steps = revealSteps(lineNumbers(words.map((w) => w.offsetTop)), words.map((w) => !!w.closest("b")));
            words.forEach((w, i) => w.style.setProperty("--tl", steps[i]));
            const last = Math.max(...steps, 0);
            coach.style.setProperty("--tl-end", last);
        };
        lay();
        document.fonts?.ready.then(lay);
        const show = () => { lay(); coach.classList.add("tp-in"); io.disconnect(); };
        const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting || e.boundingClientRect.top < 0) show(); }), { threshold: 0.3 });
        io.observe(coach.querySelector(".sbh-intro-grid"));
        coach.addEventListener("focusin", show, { once: true });
        addEventListener("hashchange", show);
    }

    /* ---- Three ways: a phone stacks the cards like a deck; a computer reveals them once, staggered ---- */
    const small = window.matchMedia("(max-width: 760px)");
    let dims = [], natTop = [], cardH = 0, stuckAt = [];
    if (deck && cards.length) {
        dims = cards.map((c) => { const d = document.createElement("i"); d.className = "tp-dim"; d.setAttribute("aria-hidden", "true"); c.append(d); return d; });
        cards.forEach((c, i) => c.style.setProperty("--tp-i", i));
        const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting || e.boundingClientRect.top < 0) { deck.classList.add("tp-in"); io.disconnect(); } }), { threshold: 0.12 });
        io.observe(deck);
        deck.addEventListener("focusin", () => deck.classList.add("tp-in"), { once: true });
    }
    const reset = () => cards.forEach((c, i) => { c.style.transform = ""; c.style.top = ""; dims[i].style.opacity = ""; });
    const measure = () => {
        heroH = hero.offsetHeight;
        if (!deck || !small.matches) { if (cards.length) reset(); cardH = 0; return; }
        const y = scrollY, bar = barH(), gap = parseFloat(getComputedStyle(deck).rowGap) || 14;
        cardH = cards[0].offsetHeight;
        const docTop = deck.getBoundingClientRect().top + y;
        natTop = cards.map((_, i) => docTop + i * (cardH + gap));
        stuckAt = cards.map((_, i) => natTop[i] - (bar + 10 + i * 14));
        cards.forEach((c, i) => { c.style.top = `${bar + 10 + i * 14}px`; });
    };

    let queued = false;
    const update = () => {
        queued = false;
        const y = scrollY;
        if (y < heroH * 1.3) frame(y);
        if (cardH) {
            for (let i = 0; i < cards.length - 1; i++) {
                const p = deckCovered(y, stuckAt[i + 1], cardH);
                if (cards[i]._p === p) continue;
                cards[i]._p = p;
                cards[i].style.transform = p > 0 ? `scale(${(1 - 0.06 * p).toFixed(4)})` : "";
                dims[i].style.opacity = (p * 0.45).toFixed(3);
            }
        }
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    const remeasure = () => { measure(); cards.forEach((c) => { c._p = -1; }); queue(); };
    measure(); update();
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", remeasure);
    addEventListener("load", remeasure);
    small.addEventListener?.("change", remeasure);
    document.fonts?.ready.then(remeasure);
    if ("ResizeObserver" in window) new ResizeObserver(remeasure).observe(document.body);
}
