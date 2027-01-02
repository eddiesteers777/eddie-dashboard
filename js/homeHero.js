/* ==========================================
   Southbound — home page week story

   The hero is a still photo (the old soccer clip is still in videos/hero).
   The story steps sit stacked in the page; with
   motion allowed they become one full-width sticky panel whose example
   week fills in as the visitor scrolls (js/homeStoryModel.js).
========================================== */

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const saveData = navigator.connection?.saveData === true;
// Visitors who skip the scroll experience see the photo straight away, with no black opening.
if (saveData) document.querySelectorAll(".sbh-leader, .sbh-film").forEach((el) => el.remove());

// The hero and the sticky story sit under the public top bar, which loads after this script.
let barH = 0;
const measureBar = () => {
    const h = document.querySelector(".pub-navbar")?.offsetHeight || 0;
    if (h && h !== barH) { barH = h; document.documentElement.style.setProperty("--sbh-bar", h + "px"); }
};
measureBar();
document.addEventListener("DOMContentLoaded", measureBar);
window.addEventListener("load", measureBar);
window.addEventListener("resize", measureBar);
if ("MutationObserver" in window) {
    const host = document.getElementById("publicHeader");
    if (host) new MutationObserver(measureBar).observe(host, { childList: true });
}

// ---- "How booking works" ----
// The pinned story is driven by js/homeSky.js (one scene: booking, then after the session). Without it (reduced motion, saved data) the steps simply stack.
