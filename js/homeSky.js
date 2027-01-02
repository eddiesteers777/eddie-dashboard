/* ==========================================
   Southbound — home page scrolling backdrop (browser side)

   Adds a fixed backdrop behind the page and moves it with the scroll
   (js/homeSkyModel.js). Skipped for reduced motion, reduced data and
   very old browsers: the page stays the plain forest green. Only
   opacity and transform change per frame, nothing repaints.
========================================== */

import { skyState, sidewaysProgress, CLIPS, FEATURE_CLIPS, CLIP_ORDER, chipsFor, CHAT, bubbleOn, PLAYERS, playerPos, sceneAt, stepOffset, clipTime, clipPoster, CLIP_START, phoneSceneFade, ballStage } from "./homeSkyModel.js";

const mq = (q) => window.matchMedia(q).matches;
if (!mq("(prefers-reduced-motion: reduce)") && navigator.connection?.saveData !== true) {
    const root = document.documentElement;
    const hero = document.querySelector(".sbh-hero");
    const story = document.getElementById("sbhStory");
    const close = document.querySelector(".sbh-close");
    const video = document.getElementById("sbhPhoto");
    const headline = document.getElementById("sbhHeadline");
    const rises = [...document.querySelectorAll("[data-rise]")];
    const svc = document.querySelector(".sbh-svc");
    const cards = svc?.querySelector(".sbh-cards");
    const stick = story?.querySelector(".sbh-stick");

    if (hero && story && close) {
        const sky = document.createElement("div");
        sky.className = "sbh-sky";
        sky.setAttribute("aria-hidden", "true");
        sky.innerHTML = '<i class="sbh-sky-dusk"></i><i class="sbh-sky-night"></i><i class="sbh-sky-dawn"></i><div class="sbh-sun"></div>';
        document.body.prepend(sky);
        const [dusk, night, dawn] = sky.querySelectorAll("i");
        const sun = sky.querySelector(".sbh-sun");
        root.classList.add("sbh-sky-on");

        // The opening: the hero stays pinned for about one more screen while the picture comes up from black,
        // like the start of an old film (flicker, scratches, grain), then the headline arrives.
        const leader = hero.querySelector(".sbh-leader"), film = hero.querySelector(".sbh-film"), heroInner = hero.querySelector(".sbh-hero-inner");
        let open = null, scratches = [], cue = null;
        if (leader && film && heroInner) {
            open = document.createElement("div");
            open.className = "sbh-open";
            hero.before(open); open.append(hero);
            scratches = [...film.querySelectorAll("i")];
            cue = film.querySelector(".sbh-cue");
            root.classList.add("sbh-open-live");
        }

        // The pitch: fixed behind the page, with a ball passed from player to player as the visitor scrolls.
        // Lines and mown stripes only; the ball and the passes already made are the only things that move.
        const NS = "http://www.w3.org/2000/svg";
        const pitch = document.createElementNS(NS, "svg");
        pitch.setAttribute("class", "sbh-pitch");
        pitch.setAttribute("aria-hidden", "true");
        pitch.setAttribute("preserveAspectRatio", "none");
        sky.append(pitch);
        // The ball: rests, makes one pass when the scene turns, runs into the goal as the cream close arrives. Not tied to the scroll.
        let ballS = 0, ballTo = -1, ballRaf = 0;
        const placeBall = (sv) => {
            if (!passXY || !ballEl) return;
            const i = Math.min(1, Math.floor(sv)), t = sv - i, q = passXY[i], a = 1 - t;
            const bx = a * a * q[0] + 2 * a * t * q[2] + t * t * q[4], by = a * a * q[1] + 2 * a * t * q[3] + t * t * q[5];
            ballEl.setAttribute("cx", bx.toFixed(1)); ballEl.setAttribute("cy", by.toFixed(1));
            haloEl.setAttribute("cx", bx.toFixed(1)); haloEl.setAttribute("cy", by.toFixed(1));
            passEls.forEach((el, k) => { el.style.strokeDashoffset = (1 - Math.min(1, Math.max(0, sv - k))).toFixed(3); });
            golEl?.classList.toggle("is-on", sv >= 1.97);
        };
        const sendBall = (target) => {
            const first = ballTo < 0;
            ballTo = target; cancelAnimationFrame(ballRaf);
            const from = ballS, t0 = performance.now(), dur = first ? 0 : Math.max(350, 1000 * Math.abs(target - from));
            const step = (now) => {
                const k = dur ? Math.min(1, (now - t0) / dur) : 1, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
                ballS = from + (target - from) * e; placeBall(ballS);
                if (k < 1) ballRaf = requestAnimationFrame(step);
            };
            ballRaf = requestAnimationFrame(step);
        };
        let pLayout = "", passEls = [], dotEls = {}, ballEl = null, haloEl = null, golEl = null, passXY = null, lastPass = -1;
        const layoutPitch = () => {
            const W = sky.clientWidth || window.innerWidth, H = sky.clientHeight || window.innerHeight, portrait = H > W;
            if (pLayout === (portrait ? "p" : "l") + W) return;
            pLayout = (portrait ? "p" : "l") + W;
            const m = portrait ? 14 : 26, L = (portrait ? H : W) - 2 * m, Wd = (portrait ? W : H) - 2 * m;
            const P = ([u, v]) => (portrait ? [m + v * Wd, m + u * L] : [m + u * L, m + v * Wd]);
            const f = (n) => n.toFixed(1);
            const pt = (uv) => P(uv).map(f).join(" ");
            const rect = (u0, v0, u1, v1) => `M${pt([u0, v0])}L${pt([u1, v0])}L${pt([u1, v1])}L${pt([u0, v1])}Z`;
            const pbU = 16.5 / 105, pbV = 40.3 / 68, gbU = 5.5 / 105, gbV = 18.3 / 68, r = (9.15 / 105) * L;
            const [cx, cy] = P([0.5, 0.5]);
            const lines = rect(0, 0, 1, 1) + `M${pt([0.5, 0])}L${pt([0.5, 1])}` + `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`
                + rect(0, 0.5 - pbV / 2, pbU, 0.5 + pbV / 2) + rect(1 - pbU, 0.5 - pbV / 2, 1, 0.5 + pbV / 2)
                + rect(0, 0.5 - gbV / 2, gbU, 0.5 + gbV / 2) + rect(1 - gbU, 0.5 - gbV / 2, 1, 0.5 + gbV / 2);
            let stripes = "";
            for (let i = 0; i < 10; i += 2) stripes += rect(i / 10, 0, (i + 1) / 10, 1);
            const xy = (k) => P(playerPos(k));
            // The ball moves twice: one pass (left back to the right wing, behind the phone) and the run into the goal.
            passXY = [];
            const legs = ["LB", "RW", "GOAL"];
            for (let i = 0; i < 2; i++) {
                const [x0, y0] = xy(legs[i]), [x1, y1] = xy(legs[i + 1]), dx = x1 - x0, dy = y1 - y0;
                passXY.push([x0, y0, (x0 + x1) / 2 - dy * 0.12, (y0 + y1) / 2 + dx * 0.12, x1, y1]);
            }
            pitch.setAttribute("viewBox", `0 0 ${f(W)} ${f(H)}`);
            pitch.innerHTML = `<path class="sbh-pitch-stripes" d="${stripes}"/><path class="sbh-pitch-lines" d="${lines}"/>`
                + passXY.map((q) => `<path class="sbh-pass" pathLength="1" d="M${f(q[0])} ${f(q[1])}Q${f(q[2])} ${f(q[3])} ${f(q[4])} ${f(q[5])}"/>`).join("")
                + Object.keys(PLAYERS).map((k) => { const [x, y] = xy(k); return `<circle class="sbh-player" data-k="${k}" cx="${f(x)}" cy="${f(y)}" r="${portrait ? 5 : 6}"/>`; }).join("")
                + (() => { const [gx, gy] = P([portrait ? 0.985 : 0.93, 0.5]); return `<text class="sbh-gol" x="${f(gx)}" y="${f(gy + (portrait ? 0 : 52))}" text-anchor="${portrait ? "middle" : "end"}" aria-hidden="true">¡Gooooool!</text>`; })()
                + `<circle class="sbh-ball-halo" r="16"/><circle class="sbh-ball" r="6"/>`;
            passEls = [...pitch.querySelectorAll(".sbh-pass")];
            ballEl = pitch.querySelector(".sbh-ball"); haloEl = pitch.querySelector(".sbh-ball-halo"); golEl = pitch.querySelector(".sbh-gol");
            dotEls = {}; pitch.querySelectorAll(".sbh-player").forEach((c) => { dotEls[c.dataset.k] = c; });
            lastRun = -1; placeBall(ballS);
        };
        const layoutRoute = layoutPitch;

        // The headline arrives a letter at a time; the intro words light up as you reach them.
        const splitLetters = (el) => {
            const label = el.textContent.replace(/\s+/g, " ").trim();
            let i = 0;
            const walk = (node) => [...node.childNodes].forEach((n) => {
                if (n.nodeType === 3) {
                    const f = document.createDocumentFragment();
                    for (const c of n.textContent) {
                        if (c === " ") { f.append(" "); continue; }
                        const sp = document.createElement("span");
                        sp.className = "sbh-ch"; sp.setAttribute("aria-hidden", "true");
                        sp.style.setProperty("--i", i++); sp.textContent = c; f.append(sp);
                    }
                    n.replaceWith(f);
                } else if (n.nodeType === 1 && n.tagName !== "BR") walk(n);
            });
            el.setAttribute("aria-label", label); walk(el);
        };
        if (headline) splitLetters(headline);
        const bigEl = document.querySelector(".sbh-big");
        const words = [];
        if (bigEl) {
            bigEl.setAttribute("role", "group"); bigEl.setAttribute("aria-label", bigEl.textContent.replace(/\s+/g, " ").trim());
            const walk = (node) => [...node.childNodes].forEach((n) => {
                if (n.nodeType === 3) {
                    const f = document.createDocumentFragment();
                    n.textContent.split(/(\s+)/).forEach((t) => {
                        if (!t) return;
                        if (/^\s+$/.test(t)) { f.append(" "); return; }
                        const sp = document.createElement("span");
                        sp.className = "sbh-w"; sp.setAttribute("aria-hidden", "true"); sp.textContent = t; f.append(sp); words.push(sp);
                    });
                    n.replaceWith(f);
                } else if (n.nodeType === 1) walk(n);
            });
            walk(bigEl);
        }

        // The three services slide sideways while the section stays pinned.
        let hz = null, hzMax = 0;
        if (svc && cards) {
            hz = document.createElement("div");
            hz.className = "sbh-hzw";
            svc.before(hz); hz.append(svc);
            svc.classList.add("is-hz");
            cards.addEventListener("focusin", (e) => {
                const card = e.target.closest(".sbh-card");
                if (!card || !hzMax) return;
                const want = Math.min(hzMax, Math.max(0, card.offsetLeft - (window.innerWidth - card.offsetWidth) / 2));
                window.scrollTo({ top: hz.getBoundingClientRect().top + window.scrollY - barH() + want, behavior: "instant" });
            });
        }
        const barH = () => document.querySelector(".pub-navbar")?.offsetHeight || 64;

        // One continuous scene (2027-01-02): the phone arrives once, stays through all eight steps (four for booking, four for after
        // the session) and leaves once. The pinned story carries every caption; the scroll drives the recording (forwards and backwards
        // at the visitor's pace, it never plays on its own). Between step 4 and step 5 the phone makes one turn.
        const feat = document.getElementById("sbhFeat"); // stays hidden: its words are built into the story's captions below
        story.classList.add("is-live", "is-scene");
        const capList = story.querySelector(".sbh-steps"), bar = story.querySelector(".sbh-bar"), storyLab = document.getElementById("sbhStoryTitle");
        const steps = [...capList.querySelectorAll(".sbh-step")];
        FEATURE_CLIPS.forEach((id) => {
            const li = document.createElement("li"), h = document.createElement("h3"), pp = document.createElement("p");
            li.className = "sbh-step"; h.textContent = CLIPS[id][1]; pp.textContent = CLIPS[id][2];
            li.append(h, pp); capList.append(li); steps.push(li);
        });
        steps.forEach((li) => { // each title sits in a mask, so a change is a crisp line moving through it
            const h = li.querySelector("h3"), t = h.textContent, ln = document.createElement("span"), inner = document.createElement("span");
            ln.className = "sbh-ln"; inner.textContent = t; ln.append(inner); h.textContent = ""; h.append(ln);
        });
        const segs = [];
        if (bar) {
            for (let i = 5; i <= 8; i++) { const d = document.createElement("div"); d.innerHTML = `<i></i><span>0${i}</span>`; bar.append(d); }
            segs.push(...[...bar.children].map((d) => d.firstElementChild));
        }
        if (storyLab) {
            const a = document.createElement("span"), b = document.createElement("span");
            a.className = "sbh-lab sbh-lab-a"; a.append(...storyLab.childNodes);
            a.querySelectorAll("br").forEach((br) => { const sp = document.createElement("span"); sp.className = "sbh-lbr"; sp.textContent = " "; br.replaceWith(sp); });
            b.className = "sbh-lab sbh-lab-b"; b.setAttribute("aria-hidden", "true"); b.textContent = "After the session";
            storyLab.append(a, b);
        }
        const ride = document.createElement("div");
        ride.className = "sbh-ride";
        ride.innerHTML = '<div class="sbh-dev"><i class="sbh-key sbh-key-1"></i><i class="sbh-key sbh-key-2"></i><i class="sbh-key sbh-key-3"></i><div class="sbh-phone"><video class="sbh-pv" muted playsinline preload="auto" aria-hidden="true" tabindex="-1" poster="videos/tour/book.webp" src="videos/tour/scrub/book.mp4"></video><div class="sbh-push" aria-hidden="true"><b>E</b><span><strong>Coach Eddie <em>now</em></strong>You\'re booked. Wednesday at 5:00 PM.</span></div><i class="sbh-glare"></i></div><div class="sbh-chat" aria-hidden="true"></div></div><span class="sbh-pex" aria-hidden="true">Example screens and data</span><div class="sbh-chips" role="group" aria-label="Pick a feature of the app"></div>';
        document.body.append(ride);
        ride.style.visibility = "hidden";
        const phone = ride.firstElementChild, pv = phone.querySelector("video"), glare = phone.querySelector(".sbh-glare"), chipsEl = ride.querySelector(".sbh-chips"), push = phone.querySelector(".sbh-push"), chat = ride.querySelector(".sbh-chat");
        pv.defaultMuted = true; pv.muted = true; pv.playsInline = true; pv.pause();
        root.classList.add("sbh-ride-on");
        let shown = "book", want = 0, at = 0, scrubRaf = 0, snapNext = true;
        // Walk the video's time toward the wanted time; one seek at a time so it keeps up on a phone.
        const scrub = () => {
            scrubRaf = 0;
            const d = pv.duration;
            if (!(d > 0) || !Number.isFinite(d)) return;
            // Land on the recording's own frames (15 a second) so a seek is always a cheap jump to a key frame.
            const target = Math.min(d - 0.001, Math.round(clipTime(shown, want, d) * 15) / 15);
            at = snapNext ? target : at + (target - at) * 0.4;
            if (Math.abs(target - at) < 0.04) at = target;
            snapNext = false;
            const q = Math.round(at * 15) / 15;
            if (!pv.seeking && Math.abs(pv.currentTime - q) > 0.03) { try { pv.currentTime = q; } catch (e) { /* not ready yet */ } }
            if (Math.abs(target - at) > 0.01 || pv.seeking) scrubRaf = requestAnimationFrame(scrub);
        };
        const kick = () => { if (!scrubRaf) scrubRaf = requestAnimationFrame(scrub); };
        pv.addEventListener("loadedmetadata", () => { snapNext = true; kick(); });
        pv.addEventListener("seeked", kick);
        const showClip = (id) => {
            if (id === shown) return;
            shown = id; snapNext = true; layChips(id);
            chipsEl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
            pv.classList.remove("is-swap"); void pv.offsetWidth; pv.classList.add("is-swap");
            pv.poster = clipPoster(id); pv.src = `videos/tour/scrub/${id}.mp4${CLIP_START[id] ? "#t=" + CLIP_START[id] : ""}`; pv.load();
        };
        let chipSet = null;
        const layChips = (id) => {
            const set = chipsFor(id);
            if (set === chipSet) return;
            const held = chipsEl.contains(document.activeElement); // the row changes under a keyboard visitor: keep their place in it
            chipSet = set;
            chipsEl.replaceChildren(...set.map((c) => {
                const b = document.createElement("button");
                b.type = "button"; b.dataset.id = c; b.textContent = CLIPS[c][0];
                b.setAttribute("aria-pressed", String(c === shown));
                // A tab takes the visitor to that step of the scene; the scene does the rest.
                b.addEventListener("click", () => window.scrollTo({ top: Math.round(sc.y0 + stepOffset(CLIP_ORDER.indexOf(c), sc.S, sc.T) + sc.S * 0.06), behavior: "smooth" }));
                return b;
            }));
            if (held) chipsEl.firstElementChild.focus({ preventScroll: true });
        };
        layChips(shown);
        let calm = null;
        let lastWordsT = -1, lastRun = -1;

        // Where the scene sits: y0 is where the story pins, y1 where it lets go (page pixels), S one step's scroll, T the turn's.
        let sc = { y0: 0, y1: 0, S: 1, T: 1, turnY: 0, vs: 600, bar: 64 };
        let curStep = -1, barKey = "";
        const sizeScene = () => { // the story's height: the pinned panel plus the scroll for eight steps and the turn
            const bp = barH(), panel = stick.offsetHeight, vs = panel + bp, small = window.innerWidth <= 760;
            const S = Math.round(vs * (small ? 0.34 : 0.4)), T = Math.round(vs * 0.36);
            const h = panel + 8 * S + T;
            if (story._h !== h) { story._h = h; story.style.height = h + "px"; }
            sc.S = S; sc.T = T; sc.vs = vs; sc.bar = bp;
        };
        const fitRide = () => { // the phone as large as the screen allows
            const { vs, bar: bp } = sc, vw = window.innerWidth, small = vw <= 760;
            let pw, ptop = 0, cb = 0;
            if (small) {
                const avail = vs - bp - 112;
                pw = Math.max(150, Math.min(vw * 0.62, 250, (avail * 1.06 * 440) / 928));
                const ph = (pw * 928) / 440;
                ptop = 112 + Math.max(0, (avail - 74 - ph) * 0.5);
                cb = Math.max(ph * 0.04, ph - (vs - bp - ptop) + 74);
            } else pw = Math.max(150, Math.min(320, ((vs - bp - 24 - 14 - 44 - 34) * 440) / 928));
            phone.style.setProperty("--pw", pw.toFixed(1) + "px");
            phone.style.setProperty("--ptop", ptop.toFixed(0) + "px");
            phone.style.setProperty("--cb", cb.toFixed(0) + "px");
        };
        const setStep = (n) => {
            curStep = n; stick.dataset.s = String(n + 1); stick.dataset.b = n >= 4 ? "feat" : "story";
            steps.forEach((li, i) => {
                const was = li.classList.contains("is-on");
                li.classList.toggle("is-on", i === n);
                clearTimeout(li._t);
                if (i === n) li.classList.remove("is-out");
                else if (was) { li.classList.add("is-out"); li._t = setTimeout(() => li.classList.remove("is-out"), 700); }
            });
        };
        setStep(0);

        let riseTops = [], bigTop = 0, bigH = 0;
        let tops = { storyTop: 0, storyBottom: 0, closeTop: 0, heroH: 1, openH: 0, heroOnly: 1 };
        const measure = () => {
            sizeScene();
            const y = window.scrollY;
            tops = {
                heroH: open ? open.offsetHeight : hero.offsetHeight,
                openH: open ? open.offsetHeight - hero.offsetHeight : 0,
                heroOnly: hero.offsetHeight,
                hzTop: hz ? hz.getBoundingClientRect().top + y : 0,
                storyTop: story.getBoundingClientRect().top + y,
                storyBottom: story.getBoundingClientRect().bottom + y,
                closeTop: close.getBoundingClientRect().top + y,
            };
            sc.y0 = tops.storyTop - sc.bar; sc.y1 = sc.y0 + 8 * sc.S + sc.T; sc.turnY = sc.y0 + 4 * sc.S + sc.T / 2;
            fitRide();
            // Positions of the reveal elements, read once here so the scroll loop never touches layout.
            riseTops = rises.map((el) => el.getBoundingClientRect().top + y);
            if (bigEl) { const r = bigEl.getBoundingClientRect(); bigTop = r.top + y; bigH = r.height; }
            if (hz && cards) {
                const hh = Math.max(320, window.innerHeight - barH());
                hzMax = Math.max(0, cards.scrollWidth + 2 * parseFloat(getComputedStyle(cards).paddingLeft || 0) - window.innerWidth);
                const want = hh + hzMax + "px";
                if (hz.style.height !== want) hz.style.height = want;
                svc.style.height = hh + "px";
            }
        };

        let navBar = null; // the header partial arrives after this script, so it is looked up on first use
        let lastY = window.scrollY, navAway = false, navPast = false, openWas = 0, shownAt = 0;
        let queued = false;
        const update = () => {
            queued = false;
            const vh = window.innerHeight, y = window.scrollY;
            const s = skyState({ scrollY: y, vh, ...tops });
            dusk.style.opacity = s.dusk;
            night.style.opacity = s.night;
            dawn.style.opacity = s.dawn;
            const sunY = (0.22 + s.set * 1.0 - s.rise * 0.75) * vh;
            sun.style.transform = `translate3d(${(vh * 0.12 * (1 - s.set)).toFixed(1)}px,${sunY.toFixed(1)}px,0)`;
            sun.style.opacity = (1 - s.set * 0.9 + s.rise * 0.8).toFixed(3);
            {
                // The opening (p, 0..1 over the pinned screen), then the hero scrolls away (hp, 0..1).
                const ez = (t) => t * t * (3 - 2 * t), cl01 = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
                const p = tops.openH > 0 ? cl01(y, 0, tops.openH) : 1;
                const hp = cl01(y - tops.openH, 0, tops.heroOnly);
                if (open && (p < 1 || openWas < 1)) {
                    openWas = p;
                    const flick = p < 0.6 ? 0.1 * Math.abs(Math.sin(p * 95)) : 0;
                    leader.style.opacity = Math.min(1, Math.max(0, 0.34 * (1 - ez(cl01(p, 0, 0.5))) + flick)).toFixed(3);
                    film.style.opacity = (0.2 - 0.1 * ez(p)).toFixed(3);
                    if (cue) cue.style.opacity = (1 - cl01(p, 0, 0.12)).toFixed(2);
                    const W = window.innerWidth, fade = 1 - cl01(p, 0.3, 0.7);
                    scratches.forEach((el, k) => {
                        el.style.transform = `translate3d(${(((Math.sin(p * 40 + k * 7.1) + 1) / 2) * W).toFixed(0)}px,0,0)`;
                        el.style.opacity = (fade * (k % 2 ? 0.45 : 0.85)).toFixed(2);
                    });
                    const a = 1; // the headline and the events banner show from the first moment (2026-12-30)
                    heroInner.style.opacity = a.toFixed(3);
                    heroInner.style.transform = `translate3d(0,${((1 - a) * 24).toFixed(1)}px,0)`;
                }
                if (video && y < tops.openH + tops.heroOnly * 1.2) video.style.transform = `scale(${(1 + (p < 1 ? 0.08 * (1 - ez(p)) : hp * 0.12)).toFixed(4)})`;
                if (headline && y < tops.openH + tops.heroOnly * 1.2) headline.style.transform = `translate3d(0,${(hp * -60).toFixed(1)}px,0)`;
            }
            {
                // The scene: where we are in it (offset from the pin), which step, how far through its recording.
                const sa = sceneAt({ offset: y - sc.y0, stepPx: sc.S, turnPx: sc.T });
                const fade = phoneSceneFade({ scrollY: y, vh, y0: sc.y0, y1: sc.y1 });
                const vis = fade.inn * (1 - fade.out);
                ride.style.opacity = vis.toFixed(3);
                ride.style.visibility = vis > 0.01 ? "visible" : "hidden";
                ride.style.transform = `translate3d(0,${((1 - fade.inn) * 90 - fade.lift).toFixed(1)}px,0)`;
                // The one deliberate move: the phone turns while the story hands over to "After the session".
                const tu = sa.turn > 0 && sa.turn < 1 ? Math.sin(Math.PI * sa.turn) : 0;
                if (phone._tu !== tu) {
                    phone._tu = tu;
                    phone.style.transform = tu ? `perspective(1400px) rotateY(${(-28 * tu).toFixed(2)}deg) scale(${(1 - 0.05 * tu).toFixed(3)})` : "";
                    glare.style.opacity = (0.5 + tu * 0.5).toFixed(2);
                }
                if (sa.step !== curStep) setStep(sa.step);
                if (segs.length) {
                    const key = sa.step + ":" + Math.round(sa.frac * 40);
                    if (key !== barKey) {
                        barKey = key;
                        segs.forEach((sg, i) => { sg.style.width = (i < sa.step ? 100 : i === sa.step ? Math.max(6, sa.frac * 100) : 0).toFixed(0) + "%"; sg.parentNode.className = i < sa.step ? "is-done" : i === sa.step ? "is-cur" : ""; });
                    }
                }
                // The coach's note slides onto the screen as "I confirm it" opens.
                const pushOn = sa.id === "booked" && sa.frac < 0.55;
                if (push._on !== pushOn) { push._on = pushOn; push.classList.toggle("is-on", pushOn); }
                showClip(sa.id); want = sa.frac;
                if (chat._id !== sa.id) {
                    chat._id = sa.id;
                    chat.innerHTML = CHAT[sa.id].map(([who, name, text]) => `<div class="sbh-msg ${who}"><small>${name}</small>${text}</div>`).join("");
                    void chat.offsetWidth;
                }
                [0, 1].forEach((i) => {
                    const el = chat.children[i], on = vis > 0.5 && bubbleOn(i, sa.frac, sa.id);
                    if (!el || el._on === on) return;
                    el._on = on; el.classList.toggle("in", on);
                });
                kick();
            }
            if (hz && cards) cards.style.transform = `translate3d(${(-sidewaysProgress(tops.hzTop - y - barH(), hzMax) * hzMax).toFixed(1)}px,0,0)`;
            if (words.length && bigEl) {
                const t = Math.min(1, Math.max(0, (vh * 0.82 - (bigTop - y)) / (vh * 0.5 + bigH)));
                if (t > 0 && t < 1 || t !== lastWordsT) {
                    lastWordsT = t;
                    words.forEach((w, i) => { w.style.opacity = (0.2 + 0.8 * Math.min(1, Math.max(0, t * (words.length + 3) - i))).toFixed(2); });
                }
            }
            // The toolbar slides away on the way down and comes back on the way up. It stays while the menu is open or focused.
            navBar = navBar || document.querySelector(".pub-navbar");
            if (navBar) {
                const dy = y - lastY; lastY = y;
                const keep = navBar.classList.contains("pub-nav-open") || navBar.matches(":focus-within");
                // It goes only after about 600px of steady scrolling down, and comes back on any scroll up.
                if (y < 80 || dy < -4 || keep) { shownAt = y; if (navAway) { navAway = false; navBar.classList.remove("is-away"); } }
                else if (dy > 0 && !navAway && y - shownAt > 600) { navAway = true; navBar.classList.add("is-away"); }
                const past = y > tops.heroH * 0.9;
                if (past !== navPast) { navPast = past; navBar.classList.toggle("is-past", past); }
            }
            { const st = ballStage({ scrollY: y, vh, turnY: sc.turnY, closeTop: tops.closeTop }); if (st !== ballTo) sendBall(st); }
            rises.forEach((el, i) => {
                const t = Math.min(1, Math.max(0, (vh - (riseTops[i] - y)) / (vh * 0.55)));
                const e = (t * t * (3 - 2 * t)).toFixed(2);
                if (el._t !== e) { el._t = e; el.style.setProperty("--t", e); }
            });
        };
        const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
        const remeasure = () => { measure(); layoutRoute(); queue(); };

        // "Coach a team?" and the cream close each get one entrance, the first time they come into view (never replayed).
        {
            const coachBlock = document.querySelector(".sbt-wide"), h2 = close.querySelector("h2");
            if (h2) {
                const lines = [...h2.childNodes].map((n) => (n.nodeType === 3 ? n.textContent.trim() : n.textContent.trim())).filter(Boolean);
                h2.setAttribute("aria-label", lines.join(" "));
                h2.replaceChildren(...lines.map((t, i) => {
                    const ln = document.createElement("em"), inner = document.createElement("em");
                    ln.className = "sbh-ln"; ln.setAttribute("aria-hidden", "true"); inner.textContent = t; ln.append(inner); return ln;
                }));
            }
            if ("IntersectionObserver" in window) {
                const io = new IntersectionObserver((es) => es.forEach((e) => {
                    if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.classList.add("is-in"); io.unobserve(e.target); }
                }), { rootMargin: "0px 0px 22% 0px" });
                [coachBlock, close].filter(Boolean).forEach((t) => io.observe(t));
                root.classList.add("sbh-ent");
            }
        }

        measure(); layoutRoute(); update();
        addEventListener("scroll", queue, { passive: true });
        addEventListener("resize", remeasure);
        addEventListener("load", remeasure);
        document.fonts?.ready.then(remeasure);
        if ("ResizeObserver" in window) new ResizeObserver(remeasure).observe(document.body);
    }
}
