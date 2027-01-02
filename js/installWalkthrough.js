/* ==========================================
   Southbound — what the Get the App video shows, and when

   Pure data and lookups (tests/installWalkthrough.test.mjs). When iOS
   moves a button, change it here and in the drawing
   (js/installPhone.js), and keep the written guide in install.html
   the same.

   A scene starts with a tap at `t` seconds; its caption says what to
   do next while that screen is up. `step` is the lit-up step.
========================================== */

function iphoneWalk(version) {
    const v27 = version === 27;
    return {
        title: `iPhone on iOS ${version}`,
        steps: [
            [v27 ? "Tap ☰, then Share" : "Tap •••, then Share",
                v27 ? "The three lines are inside Safari's address bar, at the bottom. Gone? Tap the address."
                    : "The three dots are beside Safari's address bar, at the bottom. Already see a Share button? Tap that."],
            ["Tap View More, then Add to Home Screen",
                "Already see Add to Home Screen? Tap it and skip View More. Not in the list? Tap Edit Actions at the bottom."],
            ["Tap Add", "Leave Open as Web App on. Then open Southbound from your Home Screen and sign in."]
        ],
        scenes: [
            { t: 0, screen: "page", step: 0, caption: v27 ? "At the bottom, tap the three lines in the address bar." : "At the bottom, tap the three dots beside the address." },
            { t: 2.8, tap: "start", screen: "menu", step: 0, caption: "Tap Share." },
            { t: 5.4, tap: "mshare", screen: "share", step: 1, caption: "Tap View More, the round down arrow." },
            { t: 8.4, tap: "viewmore", screen: "share more", step: 1, caption: "Tap Add to Home Screen." },
            { t: 11.4, tap: "a2hs", screen: "add", step: 2, caption: "Leave Open as Web App on. Tap Add." },
            { t: 14.8, tap: "addbtn", screen: "home", step: 2, caption: "Southbound is on your Home Screen. Tap it." },
            { t: 18, tap: "homeic", screen: "launch", step: 2, caption: "Sign in the first time you open it." }
        ],
        end: 20.5
    };
}

export const WALKS = {
    ios27: iphoneWalk(27),
    ios26: iphoneWalk(26),
    android: {
        title: "Android, in Chrome",
        steps: [
            ["Tap the ⋮ menu", "Three dots, top-right corner of Chrome. Samsung Internet: tap ≡ at the bottom, then \"Add page to\"."],
            ["Tap Install app", "Some phones call it Add to Home screen."],
            ["Tap Install", "Then open Southbound from your home screen or your apps and sign in."]
        ],
        scenes: [
            { t: 0, screen: "page", step: 0, caption: "Tap the three dots, top right." },
            { t: 2.8, tap: "kebab", screen: "menu", step: 1, caption: "Tap Install app." },
            { t: 5.8, tap: "inst", screen: "dialog", step: 2, caption: "Tap Install." },
            { t: 8.8, tap: "instbtn", screen: "home", step: 2, caption: "Southbound is on your home screen. Tap it." },
            { t: 12, tap: "homeic", screen: "launch", step: 2, caption: "Sign in the first time you open it." }
        ],
        end: 14.5
    }
};

const TAP = .35;
const starts = scene => scene.t + (scene.tap ? TAP : 0);

/** The scene on screen at `time`. */
export function sceneAt(scenes, time) {
    let index = 0;
    scenes.forEach((scene, i) => { if (time >= starts(scene)) index = i; });
    return index;
}

/** When a step's first screen is up. */
export function stepStart(scenes, step) {
    const scene = scenes.find(s => s.step === step);
    return scene ? starts(scene) + .01 : 0;
}

/**
 * Which iPhone walk to open with, or null to keep the written steps.
 * iOS 26+ reports an old system version on purpose; Safari's own
 * "Version/27" stays true. Another browser or an older Safari has
 * different buttons, so the video would mislead.
 */
export function iphoneWalkFor(userAgent = "") {
    if (!/iPhone|iPad|iPod/.test(userAgent)) return "ios27";
    if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent)) return null;
    const version = Number(userAgent.match(/Version\/(\d+)/)?.[1] || 27);
    if (version < 26) return null;
    return version === 26 ? "ios26" : "ios27";
}
