/* ==========================================
   Southbound — home page scrolling backdrop (pure logic)

   The page background follows the visitor down the page: the hero's
   sunset, dusk, night behind the "How a week gets made" story, then a
   sage dawn before the cream close. Everything is derived from the
   scroll position and where a few sections sit (all in page pixels),
   so the colour change always lines up with the content.
   Returns opacities 0..1 for the dusk, night and dawn layers, how far
   the sun has set (0..1) and how far through the hero the visitor is.
========================================== */

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ramp = (v, a, b) => (b > a ? clamp((v - a) / (b - a)) : v >= b ? 1 : 0);
const num = (v) => (Number.isFinite(v) ? v : 0);

export function skyState({ scrollY, vh, heroH, storyTop, storyBottom, closeTop }) {
    const y = num(scrollY), v = Math.max(1, num(vh));
    const hero = Math.max(1, num(heroH));
    const sTop = num(storyTop), sBot = Math.max(sTop, num(storyBottom));
    const cTop = Math.max(sBot, num(closeTop));
    const mid = y + v * 0.5; // the line across the middle of the screen

    const dusk = ramp(y, hero * 0.15, hero * 0.9);
    const night = ramp(mid, sTop - v * 0.2, sTop + v * 0.6);
    const dawn = ramp(mid, sBot - v * 0.2, Math.max(sBot + 1, cTop - v * 0.4));
    return {
        dusk,
        night: night * (1 - dawn),
        dawn,
        set: ramp(y, 0, sTop + v * 0.3),
        rise: dawn,
        hero: clamp(y / hero),
    };
}

/* ---- "The Run": the page is a 13.1 mile run ---- */

export const CHAPTERS = [
    "Kick-off", "Warm-up",
    "01 · Pick a time", "02 · Send it", "03 · I confirm it", "04 · Need to move it?",
    "After the session", "Coach a team?", "Goal",
];

/* ---- The pitch behind the page: a ball is passed from player to player as the visitor scrolls ---- */

/* Positions on the pitch as [u, v]: u runs from our goal (0) to theirs (1), v across the width. A 4-3-3. */
export const PLAYERS = {
    GK: [0.04, 0.5], LB: [0.2, 0.12], LC: [0.2, 0.38], RC: [0.2, 0.62], RB: [0.2, 0.88],
    DM: [0.38, 0.5], LM: [0.52, 0.25], RM: [0.52, 0.75], LW: [0.72, 0.1], ST: [0.82, 0.5], RW: [0.72, 0.9],
};
export const GOAL = [1, 0.5];
/* The move, in order. The last entry is the goal. */
export const PASS_SEQ = ["GK", "LC", "LB", "DM", "RC", "RM", "RW", "ST", "LM", "LW", "ST", "GOAL"];
export const PASS_COUNT = PASS_SEQ.length - 1;

/* Where the ball is for a point in the page, 0..1: which pass (index), how far along it (t, 0..1), and the two ends. */
export function passAt(progress) {
    const f = clamp(num(progress)) * PASS_COUNT, i = Math.min(PASS_COUNT - 1, Math.floor(f));
    return { index: i, t: clamp(f - i), from: PASS_SEQ[i], to: PASS_SEQ[i + 1] };
}
export const playerPos = (k) => (k === "GOAL" ? GOAL : PLAYERS[k]);

/* How far down the run the visitor is, 0..1: from the middle of the hero to the cream close. */
export function runProgress({ scrollY, vh, heroH, closeTop }) {
    const start = num(heroH) * 0.6;
    return clamp((num(scrollY) + Math.max(1, num(vh)) * 0.6 - start) / Math.max(1, num(closeTop) - start));
}

/* Which chapter label to show. step is the story's step, 1..4. */
export function chapterIndex({ scrollY, vh, heroH, storyTop, storyBottom, featBottom, closeTop, step }) {
    const y = num(scrollY), v = Math.max(1, num(vh)), mid = y + v * 0.5;
    if (y < num(heroH) * 0.6) return 0;
    if (mid < num(storyTop)) return 1;
    if (mid < num(storyBottom)) return 1 + Math.min(4, Math.max(1, Math.round(num(step)) || 1));
    if (mid < num(featBottom)) return 6;
    if (mid < num(closeTop) - v * 0.2) return 7;
    return 8;
}

/* A pinned sideways track: top is the wrapper's distance from the pin line, travel how far the cards slide. */
export function sidewaysProgress(top, travel) {
    return travel > 0 ? clamp(-num(top) / travel) : 0;
}

/* ---- The phone that rides beside the story: real recordings of the app ---- */

/* The recordings on the phone (videos/tour/<id>.mp4), with the tab, title and sentence for each: booking a session, then everything
   that comes after it (Eddie, 2026-12-30). Made from the real screens with example data: scripts/record-booking.mjs. */
export const CLIPS = {
    book: ["Pick a time", "Pick a time", "The next group session is at the top, then open one-on-one times."],
    send: ["Send it", "Send it", "Pick your player and ask for the time."],
    booked: ["Booked", "Booked", "When it is, where to go and what to bring, on one card."],
    change: ["Change it", "Need to move it?", "Pick a new time in the app and send it. I get told right away."],
    report: ["Report", "Session report", "What we worked on, how each skill looked, and what's next."],
    homework: ["Homework", "Homework", "Drills picked for your player, with the steps and how often."],
    practice: ["Practice", "Practice at home", "They log each one and watch the week fill up. I see it too."],
    family: ["Family", "A page for the family", "One private link with the last session and the homework. No sign-in."],
};
export const STORY_CLIPS = ["book", "send", "booked", "change"]; // "How booking works", one per step
export const FEATURE_CLIPS = ["report", "homework", "practice", "family"]; // "After the session"
export const CLIP_ORDER = [...STORY_CLIPS, ...FEATURE_CLIPS];
/* The tabs under the phone: one row, for the part of the page the visitor is in. */
export const chipsFor = (id) => (FEATURE_CLIPS.includes(id) ? FEATURE_CLIPS : STORY_CLIPS);

/* Which recording the phone shows, and how far through it (0..1), for a point in the story.
   progress is 0..1 through the pinned story (four equal steps), one recording per step. */
export function storyClipAt(progress) {
    const p = clamp(num(progress)) * 4, step = Math.min(3, Math.floor(p)), local = clamp(p - step);
    return { id: STORY_CLIPS[step], frac: local };
}

/* The "After the session" part: each recording plays start to end while its share of the section scrolls past. */
export function featureStep(progress) {
    return Math.min(FEATURE_CLIPS.length - 1, Math.floor(clamp(num(progress)) * FEATURE_CLIPS.length));
}
export function featureClipAt(progress) {
    const p = clamp(num(progress)) * FEATURE_CLIPS.length, step = featureStep(progress);
    return { id: FEATURE_CLIPS[step], frac: clamp(p - step) };
}

/* A tapped chip: the chosen recording follows the scroll for a screen or so from where the visitor was,
   then the page takes over again. dy is how far the page has scrolled since the tap. */
export const MANUAL_SPAN = 1.2; // screens of scrolling to play a tapped recording start to end
export function manualFrac(dy, vh) { return clamp(num(dy) / (Math.max(1, num(vh)) * MANUAL_SPAN)); }
export function manualActive(dy, vh) {
    const v = Math.max(1, num(vh)), d = num(dy);
    return d > -v * 0.4 && d < v * MANUAL_SPAN;
}

/* How visible the phone is: arrives just before the story, leaves as "After the session" ends (featTop + featH). */
export function phoneFade({ scrollY, vh, storyTop, featTop, featH }) {
    const y = num(scrollY), v = Math.max(1, num(vh));
    const end = num(featTop) + num(featH) - v;
    return {
        inn: ramp(y, num(storyTop) - v * 0.55, num(storyTop) - v * 0.1),
        out: ramp(y, end - v * 0.1, end + v * 0.18), // gone before the next section's photo reaches it
    };
}

/* The chat bubbles beside the phone: two short messages per recording (Eddie and the athlete). */
export const CHAT = {
    book: [["me", "You", "Is Wednesday open?"], ["coach", "Eddie", "5:00 is. Tap it and it comes to me."]],
    send: [["me", "You", "Sent. It's for Riley."], ["coach", "Eddie", "Got it. I'll take a look."]],
    booked: [["coach", "Eddie", "See you Wednesday at 5:00."], ["me", "You", "We'll be there."]],
    change: [["me", "You", "Can we move Wednesday?"], ["coach", "Eddie", "Saturday at 10 is open."]],
    report: [["coach", "Eddie", "First touch moved up today."], ["me", "You", "We read it on the drive home."]],
    homework: [["coach", "Eddie", "Cone weaves, twice this week."], ["me", "You", "Cones are out."]],
    practice: [["me", "You", "Last one this week."], ["coach", "Eddie", "I saw. Good week, Riley."]],
    family: [["me", "You", "Can Grandpa see it too?"], ["coach", "Eddie", "Yes. Send him this link."]],
};
/* Is bubble 0 or 1 showing at this point (0 to 1) of its recording? Each grows in, then pops near the end. */
export function bubbleOn(index, frac, id) {
    const f = clamp(num(frac));
    if (id === "practice") return index === 0 ? f > 0.06 && f < 0.42 : f > 0.86 && f < 0.98; // keep clear of "Week complete"
    return index === 0 ? f > 0.08 && f < 0.9 : f > 0.4 && f < 0.92;
}

/* ==========================================
   One continuous scene (2027-01-02): the phone arrives once, stays through all eight steps
   (four for booking, four for after the session) and leaves once. Pure helpers below.
========================================== */

/* Where a recording starts: the family page opens on a near-black frame, so it begins at the first frame with content. */
export const CLIP_START = { family: 3 };
/* The still shown while a recording loads: the family page's own poster is its dark first frame, so it uses a frame from where it starts. */
export const clipPoster = (id) => (id === "family" ? "videos/tour/family-start.webp" : `videos/tour/${id}.webp`);
export function clipTime(id, frac, duration) {
    const d = num(duration), s = Math.min(CLIP_START[id] || 0, d * 0.5);
    return s + clamp(frac) * (d - s);
}

/* The pinned scene, by how far the visitor has scrolled into it (offset, px):
   four booking steps (stepPx each), one turn of the phone (turnPx), four "after the session" steps.
   The caption and recording change halfway through the turn. */
export const SCENE_IDS = CLIP_ORDER;
export function sceneAt({ offset, stepPx, turnPx }) {
    const S = Math.max(1, num(stepPx)), T = Math.max(1, num(turnPx)), o = Math.max(0, num(offset));
    const story = S * 4;
    if (o < story) { const s = Math.floor(o / S); return { step: s, id: SCENE_IDS[s], frac: clamp((o - s * S) / S), turn: 0, block: "story" }; }
    if (o < story + T) {
        const t = (o - story) / T;
        return t < 0.5 ? { step: 3, id: "change", frac: 1, turn: t, block: "story" } : { step: 4, id: "report", frac: 0, turn: t, block: "feat" };
    }
    const f = o - story - T, s = Math.min(3, Math.floor(f / S));
    return { step: 4 + s, id: SCENE_IDS[4 + s], frac: clamp((f - s * S) / S), turn: 1, block: "feat" };
}
/* The length of the scene's scroll, for the two parts. */
export const sceneLength = (stepPx, turnPx) => 8 * num(stepPx) + num(turnPx);
/* Scroll offset (from the scene's start) where a step begins, so a tapped tab can take the visitor there. */
export function stepOffset(step, stepPx, turnPx) {
    const s = Math.min(7, Math.max(0, Math.round(num(step))));
    return s < 4 ? s * num(stepPx) : 4 * num(stepPx) + num(turnPx) + (s - 4) * num(stepPx);
}

/* The phone arrives before the scene pins (y0) and leaves as it lets go (y1), moving with the page: in 0..1, out 0..1. */
export function phoneSceneFade({ scrollY, vh, y0, y1 }) {
    const y = num(scrollY), v = Math.max(1, num(vh));
    return { inn: ramp(y, num(y0) - v * 0.95, num(y0) - v * 0.7), out: ramp(y, num(y1) + v * 0.6, num(y1) + v * 0.95), lift: y < num(y0) ? y - num(y0) : Math.max(0, y - num(y1)) };
}

/* The ball moves only at two moments: one pass when the scene turns (stage 1), and into the goal as the cream close arrives (stage 2). */
export function ballStage({ scrollY, vh, turnY, closeTop }) {
    const y = num(scrollY), v = Math.max(1, num(vh));
    if (y + v * 0.5 < num(turnY)) return 0;
    return num(closeTop) - y < v * 1.25 && num(closeTop) > 0 ? 2 : 1;
}
