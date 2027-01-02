/* ==========================================
   Southbound — the simple run graphic (every Share button for a run)

   One black 4:5 picture with no logo (Eddie, 2027-01-02): the workout, the
   target, each rep as a dot against the target band with its minus / plus,
   and a strip with WU / CD / REST / TOTAL.

   Which picture (never a guessed target):
     reps    the watch's laps fit the planned workout. Minus / plus is from
             the MIDDLE of the target (minus = faster). Reps under a mile are
             compared by their time, the rest by pace per mile.
     laps    no planned reps, or the laps don't fit the plan (any doubt counts): the watch's own
             miles or laps with their pace, no band and no minus / plus
     plain   no laps: distance, time and pace

   runGraphicModel({ run, entry, workout, name, date, fromWatch })   pure
   graphicHeight(model)                                              pure
   drawRunGraphic(canvas, model)                                     1080 wide
   The share dialog is js/executionShare.js openCardDialog (it draws any model
   with kind "graphic" here). Unit-tested in tests/runGraphic.test.mjs.
========================================== */

import { reconstructWorkout, clockText } from "./workoutExecution.js";

const MILE = 1609.344;
const W = 1080, PAD = 96, MIN_H = 1350, MAX_ROWS = 30;
const C = { bg: "#0F1114", ink: "#F4F3EF", mute: "#9A9DA3", band: "#252A31", rule: "#343A43", accent: "#E9B654" };

const mid = r => (r.lo + r.hi) / 2;
const span = r => (Math.round(r.lo) === Math.round(r.hi) ? clockText(r.lo) : `${clockText(r.lo)}–${clockText(r.hi)}`);
const miles = m => `${(m / MILE).toFixed(1)} mi`;
const dateWords = iso => {
    const d = new Date(`${iso}T12:00:00`);
    return `${d.toLocaleDateString("en-US", { weekday: "short" })} · ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
};
/** -10.6 -> "−11 s"; 75 -> "+1:15" */
export function deltaWords(sec) {
    const r = Math.sign(sec) * Math.round(Math.abs(sec)); // halves round the same way, faster or slower
    if (!r) return "0 s";
    const a = Math.abs(r);
    return `${r < 0 ? "−" : "+"}${a < 60 ? `${a} s` : clockText(a)}`;
}

// The word that says what the reps were, only when the plan's own words have it.
const KIND_WORD = /\b(threshold|tempo|hills?|intervals|surges|strides)\b/i;

// One rep: what it's judged on (its time when it's shorter than a mile, else pace per mile).
function repRow(s) {
    const short = s.distanceM && s.distanceM < 1600;
    const perMile = s.target || (s.repTime && s.distanceM ? { lo: s.repTime.lo * MILE / s.distanceM, hi: s.repTime.hi * MILE / s.distanceM } : null);
    const target = !perMile ? null : short ? (s.repTime || { lo: perMile.lo * s.distanceM / MILE, hi: perMile.hi * s.distanceM / MILE }) : perMile;
    const row = { label: `Rep ${s.n}`, target, unit: short ? `per ${s.amount}` : "/mi", value: "—", delta: "", at: null };
    if (!s.actual) return { ...row, delta: "missed" };
    const got = short && s.status === "done" ? s.actual.seconds * s.distanceM / s.actual.meters : s.actual.paceSec;
    if (s.status !== "done") return { ...row, value: short ? "—" : clockText(got), delta: "short" };
    return { ...row, value: clockText(got), delta: target ? deltaWords(got - mid(target)) : "", at: got };
}

function repsModel(x, name) {
    const work = x.steps.filter(s => s.kind === "work");
    const rows = work.map((s, i) => repRow({ ...s, n: i + 1 }));
    const same = rows.every(r => r.unit === rows[0].unit && r.target?.lo === rows[0].target?.lo && r.target?.hi === rows[0].target?.hi);
    const label = x.sets.map(s => s.label).join(" + ");
    const word = x.sets.length === 1 ? (String(name).match(KIND_WORD)?.[0] || "").toLowerCase() : "";
    const strip = [];
    const easy = (kind, k) => {
        const s = x.steps.find(p => p.kind === kind && p.actual);
        if (s) strip.push({ k, v: clockText(s.actual.seconds), s: miles(s.actual.meters) });
    };
    easy("warmup", "WU"); easy("cooldown", "CD");
    const rests = x.steps.filter(s => s.kind === "recovery" && s.actual);
    if (rests.length && rests.every(r => r.amount === rests[0].amount)) {
        strip.push({ k: "REST", v: rests[0].durationSec ? clockText(rests[0].durationSec) : rests[0].amount, s: `× ${rests.length}` });
    }
    return { mode: "reps", title: [label, word].filter(Boolean).join(" ") || name || "Workout", rows, target: same && rows[0].target ? { text: span(rows[0].target), unit: rows[0].unit, ...rows[0].target } : null, unit: same ? rows[0].unit : "", strip };
}

// The watch's own miles or laps, when there are no planned reps to hold them against.
function lapsModel(entry) {
    const laps = (entry?.laps || []).filter(l => l.m >= 80 && l.s > 0);
    if (laps.length < 2 || laps.length > MAX_ROWS) return null;
    const body = laps.slice(0, -1);
    const every = len => body.every(l => Math.abs(l.m - len) / len < 0.04);
    const unit = every(MILE) ? "Mile" : every(1000) ? "Km" : "Lap";
    const full = { Mile: MILE, Km: 1000 }[unit];
    return {
        mode: "laps", unit: "/mi", target: null, strip: [],
        rows: laps.map((l, i) => ({
            label: full && Math.abs(l.m - full) / full >= 0.04 ? `${(l.m / MILE).toFixed(2)} mi` : `${unit} ${i + 1}`,
            value: clockText(l.s / (l.m / MILE)), delta: "", target: null, at: l.s / (l.m / MILE)
        }))
    };
}

/**
 * run: { distance (m), duration (s) }; entry: saved laps ({ laps, kind }) or null;
 * workout: the planned one (js/runWorkout.js shape) or null; fromWatch: that plan
 * is the one COROS itself ran, so a missed or cut-short rep still counts as a fit.
 */
export function runGraphicModel({ run, entry = null, workout = null, name = "", date = "", fromWatch = false }) {
    let m = null;
    if (workout?.sets?.length && entry?.laps?.length) {
        const x = reconstructWorkout(workout, entry);
        const work = x.steps.filter(s => s.kind === "work");
        // The watch makes one lap per step: a rep made of two laps (cut short + its rest) would show a false time.
        const fits = x.source.kind === "laps" && work.every(s => s.lapIndexes.length <= 1) && (x.matchConfidence === "exact" || (fromWatch && x.matchConfidence === "approximate" && x.completion.done * 2 >= x.completion.planned));
        if (fits && work.length && work.length <= MAX_ROWS) m = repsModel(x, name);
    }
    m ||= lapsModel(entry) || { mode: "plain", rows: [], target: null, unit: "", strip: [] };
    const dist = Number(run?.distance) || 0, sec = Number(run?.duration) || 0;
    const pace = dist && sec ? clockText(sec / (dist / MILE)) : "";
    if (m.mode === "reps") m.strip.push({ k: "TOTAL", v: clockText(sec), s: miles(dist) });
    else {
        if (m.mode === "laps" && dist) m.strip.push({ k: "DISTANCE", v: (dist / MILE).toFixed(1), s: "mi" });
        if (sec) m.strip.push({ k: "TIME", v: clockText(sec), s: "" });
        if (pace) m.strip.push({ k: "PACE", v: pace, s: "/mi" });
    }
    return {
        ...m, kind: "graphic", title: m.title || name || "Run", date: date ? dateWords(date) : "", distance: dist ? (dist / MILE).toFixed(1) : "",
        // What the share dialog reads (js/executionShare.js).
        stats: m.strip.map(s => ({ label: s.k, value: [s.v, s.s].filter(Boolean).join(" ") })), sets: [], easy: [], name: "", summary: ""
    };
}

/** Plain words to paste under the picture. */
export function graphicCaption(model) {
    const unit = model.unit ? ` ${model.unit}` : "";
    return [
        model.title,
        model.target ? `Target ${model.target.text}${unit}` : "",
        ...model.rows.map(r => `${r.label}: ${r.value}${r.value !== "—" ? unit : ""}${r.delta ? ` (${r.delta})` : ""}`),
        [model.mode === "plain" && model.distance ? `${model.distance} mi` : "", ...model.stats.map(s => `${s.label} ${s.value}`)].filter(Boolean).join(" · ")
    ].filter(Boolean).join("\n");
}

const TOP = 440, FOOT = 290;
const rowStep = n => Math.max(58, Math.min(180, Math.floor(560 / Math.max(1, n))));
export const graphicHeight = (model, titleLines = 1) => Math.max(MIN_H, TOP + (titleLines - 1) * 84 + model.rows.length * rowStep(model.rows.length) + 60 + FOOT);

/** Where a value sits on the line: 0 (fastest) to 1. Rows are placed by how far they are from their own target's middle. */
export function graphicScale(rows) {
    const seen = rows.filter(r => r.at != null);
    const avg = seen.length ? seen.reduce((t, r) => t + r.at, 0) / seen.length : 0;
    const off = r => r.at - (r.target ? mid(r.target) : avg);
    const halves = rows.filter(r => r.target).map(r => Math.max(1, (r.target.hi - r.target.lo) / 2));
    const all = [...seen.map(off), ...halves, ...halves.map(h => -h)];
    let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
    const grow = Math.max(0, 14 - (hi - lo)) / 2 + (hi - lo) * 0.12;
    lo -= grow; hi += grow;
    return { of: r => (off(r) - lo) / (hi - lo), at: v => (v - lo) / (hi - lo) };
}

function titleLines(ctx, text, max) {
    const lines = [""];
    for (const w of text.split(/\s+/)) {
        const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
        if (ctx.measureText(next).width > max && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = next;
    }
    if (lines.length > 2) { lines.length = 2; lines[1] += "…"; }
    while (lines.at(-1).length > 2 && ctx.measureText(lines.at(-1)).width > max) lines[lines.length - 1] = `${lines.at(-1).replace(/…$/, "").slice(0, -1)}…`;
    return lines;
}

export async function drawRunGraphic(canvas, model) {
    const mono = (w, px) => `${w} ${px}px "IBM Plex Mono", monospace`;
    const display = px => `800 ${px}px "Big Shoulders Display", sans-serif`;
    if (document.fonts?.load) await Promise.all([mono(500, 30), mono(600, 44), display(84)].map(f => document.fonts.load(f).catch(() => null)));
    const ctx = canvas.getContext("2d");
    ctx.font = display(84);
    const inner = W - PAD * 2, title = titleLines(ctx, model.title.toUpperCase(), inner);
    const H = graphicHeight(model, title.length);
    canvas.width = W; canvas.height = H;
    const text = (t, x, y, font, color, align = "left") => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(t, x, y); };
    const line = (x1, x2, y) => { ctx.fillStyle = C.rule; ctx.fillRect(x1, y - 1, x2 - x1, 2); };
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

    text(model.date.toUpperCase(), PAD, 139, mono(600, 28), C.mute);
    title.forEach((t, i) => text(t, PAD, 242 + i * 84, display(84), C.ink));
    let y = 242 + (title.length - 1) * 84 + 60;
    if (model.target) {
        text("Target ", PAD, y, mono(500, 34), C.mute);
        let x = PAD + ctx.measureText("Target ").width;
        text(model.target.text, x, y, mono(600, 34), C.ink);
        x += ctx.measureText(model.target.text).width;
        text(` ${model.target.unit}`, x, y, mono(500, 34), C.mute);
    } else if (model.rows.length && model.unit) text(model.unit === "/mi" ? "Pace per mile" : model.unit, PAD, y, mono(500, 34), C.mute);

    const n = model.rows.length, step = rowStep(n), top = TOP + (title.length - 1) * 84;
    if (n) {
        const big = step >= 90, x0 = PAD + 160, x1 = 690, px = f => x0 + f * (x1 - x0), scale = graphicScale(model.rows);
        // The target band runs behind every rep that shares it.
        model.rows.forEach((r, i) => {
            if (!r.target) return;
            const half = Math.max(1, (r.target.hi - r.target.lo) / 2), a = px(scale.at(-half)), b = px(scale.at(half));
            ctx.fillStyle = C.band; ctx.fillRect(a, top + i * step, b - a, step);
            if (i || !model.target) return;
            if (b - a >= 96) { text(clockText(model.target.lo), a, top - 18, mono(500, 26), C.mute, "center"); text(clockText(model.target.hi), b, top - 18, mono(500, 26), C.mute, "center"); }
            else text("target", (a + b) / 2, top - 18, mono(500, 26), C.mute, "center");
        });
        model.rows.forEach((r, i) => {
            const cy = top + i * step + step / 2;
            text(r.label, PAD, cy + 10, mono(500, big ? 30 : 26), C.mute);
            line(x0, x1, cy);
            if (r.at != null) { ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(px(scale.of(r)), cy, big ? 15 : 11, 0, Math.PI * 2); ctx.fill(); }
            const right = model.mode === "reps" ? 850 : W - PAD;
            text(r.value, right, cy + (big ? 15 : 12), mono(600, big ? 44 : 34), C.ink, "right");
            if (r.delta) text(r.delta, W - PAD, cy + 11, mono(600, big ? 32 : 26), /^[−+0]/.test(r.delta) ? C.accent : C.mute, "right");
        });
    } else if (model.distance) {
        text(model.distance, PAD, 760, display(360), C.ink);
        const w = ctx.measureText(model.distance).width;
        text("mi", PAD + w + 24, 760, mono(500, 60), C.mute);
    }

    const fy = H - 252;
    if (model.strip.length) line(PAD, W - PAD, fy);
    model.strip.forEach((s, i) => {
        const x = PAD + i * (inner / Math.max(3, model.strip.length));
        text(s.k, x, fy + 50, mono(600, 22), C.mute);
        text(s.v, x, fy + 105, mono(600, 38), C.ink);
        if (s.s) text(s.s, x, fy + 145, mono(500, 24), C.mute);
    });
    ctx.textAlign = "left";
    return canvas;
}
