/* Pure helpers for the top of the home page (js/homeTop.js). No DOM here, so they can be tested. */

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const ease = (t) => { const c = clamp01(t); return c * c * (3 - 2 * c); };

/* How far the aerial photo has settled: hp is 0 at the top and 1 when the hero has scrolled out.
   The photo is framed (inset, rounded), drifts down a little slower than the page, and the
   headline leaves a little faster. The scale always covers the drift so no gap shows. */
export function heroFrame(hp, heroH) {
    const e = ease(hp), h = Math.max(0, heroH);
    return {
        scale: 1.12 - 0.04 * clamp01(hp),
        photoY: 0.04 * h * clamp01(hp),
        headY: -0.16 * h * e * 0.4,
        inset: { top: 8 * e, side: 14 * e, bottom: 10 * e, radius: 22 * e },
    };
}

/* Group words into lines by their top offsets. Returns a line number for each word (0, 1, 2 ...). */
export function lineNumbers(tops) {
    const out = [];
    let line = -1, last = null;
    for (const t of tops) {
        if (last === null || Math.abs(t - last) > 4) { line++; last = t; }
        out.push(line);
    }
    return out;
}

/* Reveal order for the coach sentence: plain words by line, the gold (bold) words after all of them,
   also line by line. Returns a step number for each word. */
export function revealSteps(lines, gold) {
    const plainMax = lines.reduce((m, l, i) => (gold[i] ? m : Math.max(m, l)), -1);
    const firstGold = lines.reduce((m, l, i) => (gold[i] ? Math.min(m, l) : m), Infinity);
    return lines.map((l, i) => (gold[i] ? plainMax + 1 + (l - firstGold) : l));
}

/* Deck: how far card i has been covered by card i+1, 0..1.
   y = scroll, stuckAtNext = the scroll at which the next card sits in its stuck place, h = card height. */
export function deckCovered(y, stuckAtNext, h) {
    return clamp01((y - (stuckAtNext - h)) / Math.max(1, h));
}
