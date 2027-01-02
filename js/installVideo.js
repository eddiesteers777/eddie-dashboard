/* ==========================================
   Southbound — Get the App: the video beside the steps

   Replaces the written guide in a tab with a phone that plays every
   tap and the steps lighting up with it. If this script or the
   drawing fails, the written guide (js/install.js) stays.

   Plays by itself, silent, when it's in view; pauses out of view.
   With reduced motion it waits for Play or a tap on a step.
========================================== */

import { createPhone } from "./installPhone.js";
import { WALKS, iphoneWalkFor, sceneAt, stepStart } from "./installWalkthrough.js";

const ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
    replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V1.5L6.5 6 12 10.5V7a5.5 5.5 0 1 1-5.5 5.5h-2A7.5 7.5 0 1 0 12 5z"/></svg>'
};
const still = window.matchMedia("(prefers-reduced-motion: reduce)");

function setup(panel, first) {
    const ios = panel.dataset.platformPanel === "ios";
    const box = document.createElement("div");
    box.className = "install-video";
    box.innerHTML = `
        ${ios ? `<div class="iv-versions" role="group" aria-label="Which button do you see in Safari?">
            <button type="button" data-walk="ios27"><b>I see ☰</b><span>iOS 27</span></button>
            <button type="button" data-walk="ios26"><b>I see •••</b><span>iOS 26</span></button>
        </div>` : ""}
        <div class="iv-stage">
            <div class="iv-player">
                <div class="iv-phone" role="img"></div>
                <p class="iv-caption" aria-hidden="true"></p>
                <div class="iv-controls">
                    <button type="button" class="iv-play"></button>
                    <input type="range" min="0" max="1000" value="0" aria-label="Video position">
                </div>
            </div>
            <div class="iv-side">
                <h2></h2>
                <ol></ol>
                <p class="iv-note">Example screens. Yours may look a little different.</p>
            </div>
        </div>`;

    const $ = selector => box.querySelector(selector);
    const host = $(".iv-phone");
    const caption = $(".iv-caption");
    const play = $(".iv-play");
    const range = $("input");
    const list = $("ol");
    const phone = createPhone(host);

    let walk, time = 0, index = -1, playing = false, frame = 0, last = 0;
    let inView = false, wants = !still.matches; // wants: play whenever it's in view

    function icon() {
        const done = time >= walk.end;
        play.innerHTML = playing ? ICONS.pause : done ? ICONS.replay : ICONS.play;
        play.setAttribute("aria-label", playing ? "Pause" : done ? "Play again" : "Play");
    }
    function draw() {
        const now = sceneAt(walk.scenes, time);
        if (now !== index) {
            index = now;
            const scene = walk.scenes[index];
            caption.textContent = scene.caption;
            [...list.children].forEach((item, i) => {
                item.classList.toggle("is-on", i === scene.step);
                if (i === scene.step) item.firstElementChild.setAttribute("aria-current", "step");
                else item.firstElementChild.removeAttribute("aria-current");
            });
        }
        phone.render(walk.scenes, index, time);
        range.value = Math.round(time / walk.end * 1000);
        range.setAttribute("aria-valuetext", `${Math.round(time)} of ${Math.round(walk.end)} seconds`);
    }
    function stop() {
        playing = false;
        cancelAnimationFrame(frame);
        icon();
    }
    function tick(now) {
        if (!playing) return;
        time = Math.min(walk.end, time + Math.min(.25, (now - last) / 1000));
        last = now;
        draw();
        if (time >= walk.end) { wants = false; stop(); }
        else frame = requestAnimationFrame(tick);
    }
    function start() {
        if (playing || !inView) return;
        if (time >= walk.end) time = 0;
        playing = true;
        last = performance.now();
        frame = requestAnimationFrame(tick);
        icon();
    }
    // With reduced motion a jump shows that step's screen and stays there.
    function jump(to, andPlay) {
        stop();
        time = to;
        draw();
        icon();
        wants = andPlay && !still.matches;
        if (wants) start();
    }
    function open(name) {
        if (walk) stop();
        walk = WALKS[name];
        time = 0;
        index = -1;
        phone.load(name);
        host.setAttribute("aria-label", `Video without sound: installing Southbound, ${walk.title}. The steps are written out next to it.`);
        $("h2").textContent = walk.title;
        list.replaceChildren(...walk.steps.map(([title, text], i) => {
            const item = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            const number = Object.assign(document.createElement("span"), { className: "iv-num", textContent: i + 1 });
            const words = document.createElement("span");
            words.append(Object.assign(document.createElement("b"), { textContent: title }), Object.assign(document.createElement("span"), { textContent: text }));
            button.append(number, words);
            button.addEventListener("click", () => jump(stepStart(walk.scenes, i), true));
            item.append(button);
            return item;
        }));
        box.querySelectorAll("[data-walk]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.walk === name)));
        draw();
        icon();
    }

    play.addEventListener("click", () => {
        wants = !playing;
        if (playing) stop();
        else start();
    });
    range.addEventListener("input", () => jump(range.value / 1000 * walk.end, false));
    box.querySelectorAll("[data-walk]").forEach(button => button.addEventListener("click", () => {
        open(button.dataset.walk);
        wants = !still.matches;
        if (wants) start();
    }));

    open(first);
    const guide = panel.querySelector("[data-guide]");
    guide.before(box);
    guide.hidden = true;
    const lead = panel.querySelector(".install-readfirst");
    if (ios) lead.textContent = "Watch it once first: Safari's menu covers this page.";
    panel.classList.add("has-video");
    document.body.classList.add("install-has-video");

    // As big as fits, leaving room for the caption and controls on a phone.
    const fit = () => {
        const width = $(".iv-player").clientWidth;
        if (!width) return;
        phone.size(Math.min(1, width / 316, Math.max(.72, (window.innerHeight - 190) / 666)));
        draw();
    };
    new ResizeObserver(fit).observe($(".iv-player"));
    new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        if (!inView) stop();
        else if (wants) start();
    }, { threshold: .5 }).observe(host);
}

const iphone = iphoneWalkFor(navigator.userAgent);
if ("attachShadow" in Element.prototype && "IntersectionObserver" in window && "ResizeObserver" in window) {
    document.querySelectorAll("[data-platform-panel]").forEach(panel => {
        const first = { ios: iphone, android: "android" }[panel.dataset.platformPanel];
        if (first) setup(panel, first);
    });
}
