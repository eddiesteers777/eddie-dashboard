/* Pure helpers for js/publicMotion.js (tests/publicMotion.test.mjs). */
export const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);

/* How far the trigger line is between two keys, 0..1. */
export function progressAt(a, b, line) {
    if (!(b > a)) return line >= a ? 1 : 0;
    return clamp01((line - a) / (b - a));
}

/* Index of the last key the line has reached, or -1. Keys are ascending. */
export function reachedAt(keys, line) {
    let idx = -1;
    for (let i = 0; i < keys.length; i++) if (line >= keys[i]) idx = i;
    return idx;
}

/* Items side by side share one y. Spread them over the box so a scrub still has a beginning and an end. */
export function virtualKeys(top, height, count) {
    if (count < 2) return [top];
    const span = height * 0.55;
    return Array.from({ length: count }, (_, i) => top + (span * i) / (count - 1) + height * 0.1);
}

/* The item whose centre is nearest the line; keep the current one unless another is closer by more than `stick` px. */
export function nearestIndex(mids, line, current, stick) {
    let best = 0;
    for (let i = 1; i < mids.length; i++) if (Math.abs(mids[i] - line) < Math.abs(mids[best] - line)) best = i;
    if (current >= 0 && current < mids.length && best !== current &&
        Math.abs(mids[current] - line) - Math.abs(mids[best] - line) <= stick) return current;
    return best;
}
