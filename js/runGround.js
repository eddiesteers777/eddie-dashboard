/* ==========================================
   Southbound — the made-up mountain for the run-complete screen (pure)

   One designed piece of ground: a mountain with a switchback trail to the summit, worked out here once, the same
   every time. It is NOT a place and NOT the route that was run: there is no map, elevation or location data in it,
   and nothing is fetched. (Eddie, 2027-01-02: "do the animation without the elevation data".)

   buildGround() makes, from fixed numbers and a fixed noise seed:
     H  height, slope x, slope z, fine grain     (NS x NS x 4 floats, a texture for the graphics chip)
     T  shadow, hollow shading, distance to the trail, how far along it is   (NL x NL x 4 floats)
     h(x,z)  height at a point          TR  the trail, N evenly spaced points     OUT  the wavy edge of the piece
   Units: x runs -1..1 across the piece (140 units wide), z runs 0..1 front to back (178 units deep).
   Pure (no DOM), so tests/runScene.test.mjs runs it in Node.
========================================== */

export const N = 420;                                  // points along the trail
export const Dz = 178, Hp = 138, THK = 18, M = 480, RG = 120;
export const NS = 768, NL = 256, X0 = -1.04, XW = 2.08, Z0 = -.04, ZW = 1.08;
export const LIGHT = (v => v.map(x => x / Math.hypot(...v)))([-.74, .50, -.36]);
export const MID = [.28, .6];                           // summit, in x / z

export const height = (x, z) => {
    const cone = (cx, cz, sx, sz, a, n, ph) => {
        const dx = (x - cx) / sx, dz = (z - cz) / sz, th = Math.atan2(dz, dx);
        const d = Math.sqrt(dx * dx + dz * dz + .012) * (1 + .13 * Math.cos(n * th + ph) * Math.min(1, Math.hypot(dx, dz) * 1.6));
        return a * Math.exp(-1.2 * d);
    };
    return .03 + cone(.28, .6, .5, .34, 1.1, 5, .8) + cone(-.52, .66, .3, .22, .42, 4, 2) + cone(.78, .78, .25, .2, .2, 3, 1) + .012 * Math.sin(9 * x + 4 * z);
};

// The wavy outline: straight stretches joined by soft bends (quadratic curves), sampled evenly along its length.
function outline() {
    const R0 = [[26, 98, 10], [9, 98, 14], [3, 84, 12], [5, 64, 10], [3, 44, 10], [5, 24, 12], [10, 8, 16], [28, 3, 14], [48, 7, 12], [68, 3, 12], [93, 6, 16], [98, 20, 14], [95, 32, 12], [98, 46, 12], [95, 60, 12], [98, 74, 10], [95, 91, 16], [78, 98, 12], [60, 94, 10], [44, 99, 10]].map(p => [p[0] * 10, p[1] * 10, p[2] * 3.3]);
    const n = R0.length, cut = (a, b, d) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.min(d, l * .48) / l; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const P = [];
    R0.forEach((p, i) => {
        const a = cut(p, R0[(i + n - 1) % n], p[2]), b = cut(p, R0[(i + 1) % n], p[2]);
        P.push(a);                                     // the straight stretch arrives here...
        for (let k = 1; k <= 24; k++) { const t = k / 24, u = 1 - t; P.push([u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]]); }
    });
    P.push(P[0]);
    const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    return Array.from({ length: M }, (_, i) => {
        const s = L[L.length - 1] * i / M; let k = 1; while (k < P.length - 1 && L[k] < s) k++;
        const u = (s - L[k - 1]) / ((L[k] - L[k - 1]) || 1), x = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * u, y = P[k - 1][1] + (P[k][1] - P[k - 1][1]) * u;
        return [-1 + 2 * x / 1000, 1 - y / 1000];
    });
}

// The switchback trail from the foot of the mountain to the summit, in N evenly spaced points.
function trail() {
    const W = [[-.66, .08], [-.66, .08], [.05, .1], [.6, .17], [.56, .235], [0, .245], [-.2, .3], [.12, .35], [.52, .365], [.5, .42], [.14, .43], [.1, .485], [.38, .5], [.28, .6], [.28, .6]];
    const c = (a, b, d, e, u) => .5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u * u * u), P = [];
    for (let k = 0; k < W.length - 3; k++) for (let i = 0; i < 40; i++) P.push([0, 1].map(j => c(W[k][j], W[k + 1][j], W[k + 2][j], W[k + 3][j], i / 40)));
    P.push([.28, .6]);
    const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot((P[i][0] - P[i - 1][0]) * 140, (P[i][1] - P[i - 1][1]) * 178));
    return Array.from({ length: N }, (_, i) => {
        const s = L[L.length - 1] * i / (N - 1); let k = 1; while (k < P.length - 1 && L[k] < s) k++;
        const u = (s - L[k - 1]) / (L[k] - L[k - 1]);
        return [0, 1].map(j => P[k - 1][j] + (P[k][j] - P[k - 1][j]) * u);
    });
}

// Worked out once: grain, slope, long soft shadows and the hollows, and how far each spot is from the trail.
function bake(TR, OUT) {
    const pm = new Uint8Array(512); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 256; i++) pm[i] = i;
    for (let i = 255; i > 0; i--) { const j = rnd() * (i + 1) | 0; [pm[i], pm[j]] = [pm[j], pm[i]]; }
    pm.copyWithin(256, 0, 256);
    const gx = [], gy = []; for (let i = 0; i < 256; i++) { gx.push(Math.cos(i * 2.399)); gy.push(Math.sin(i * 2.399)); }
    const no = (x, y) => {
        const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = i & 255, b = j & 255, g = (h, p, q) => gx[h] * p + gy[h] * q, f = u * u * u * (u * (u * 6 - 15) + 10), w = v * v * v * (v * (v * 6 - 15) + 10);
        const A = g(pm[pm[a] + b], u, v), B = g(pm[pm[a + 1] + b], u - 1, v), C = g(pm[pm[a] + b + 1], u, v - 1), D = g(pm[pm[a + 1] + b + 1], u - 1, v - 1);
        return (A + (B - A) * f + (C - A) * w + (A - B - C + D) * f * w) * 1.5;
    };
    const T = new Float32Array(NL * NL * 4);
    for (let j = 0; j < NL; j++) for (let i = 0; i < NL; i++) {
        const x = X0 + XW * i / (NL - 1), z = Z0 + ZW * j / (NL - 1); let b = 1e9, w = 0;
        for (let k = 0; k < N; k += 3) { const a = (x - TR[k][0]) * 140, c = (z - TR[k][1]) * 178, d = a * a + c * c; if (d < b) { b = d; w = k; } }
        const o = (j * NL + i) * 4; T[o + 2] = Math.min(60, Math.sqrt(b)); T[o + 3] = w / (N - 1);
    }
    const bl = (A, n, c, s, x, z) => {
        const u = Math.max(0, Math.min(n - 1.001, (x - X0) / XW * (n - 1))), v = Math.max(0, Math.min(n - 1.001, (z - Z0) / ZW * (n - 1))), i = u | 0, j = v | 0, f = u - i, g = v - j, a = (j * n + i) * s + c;
        return (A[a] * (1 - f) + A[a + s] * f) * (1 - g) + (A[a + n * s] * (1 - f) + A[a + n * s + s] * f) * g;
    };
    const ED = new Float32Array(NL * NL);
    for (let j = 0; j < NL; j++) for (let i = 0; i < NL; i++) {
        const x = X0 + XW * i / (NL - 1), z = Z0 + ZW * j / (NL - 1); let b = 1e9;
        for (let k = 0; k < M; k += 6) { const a = (x - OUT[k][0]) * 140, c = (z - OUT[k][1]) * 178; b = Math.min(b, a * a + c * c); }
        ED[j * NL + i] = Math.sqrt(b);
    }
    const H = new Float32Array(NS * NS * 4), DT = .25;
    for (let j = 0; j < NS; j++) for (let i = 0; i < NS; i++) {
        const x = X0 + XW * i / (NS - 1), z = Z0 + ZW * j / (NS - 1), h = height(x, z), d = bl(T, NL, 2, 4, x, z), X = x * 140 / 46, Z = z * 178 / 46, wx = X + .35 * no(X * 1.3 + 9, Z * 1.3), wz = Z + .35 * no(X * 1.3, Z * 1.3 + 5);
        let r = 0, a = .5, f = 1, pr = 1;
        for (let k = 0; k < 5; k++) { let n = 1 - Math.abs(no(wx * f + k * 17, wz * f + k * 31)); n *= n; r += a * n * pr; pr = Math.min(1, n * 1.25); a *= .5; f *= 2.07; }
        const bench = Math.min(1, Math.max(0, (d - 3) / 16)), eg = Math.min(1, bl(ED, NL, 0, 1, x, z) / 30), m = Math.min(1, Math.max(0, (h - .05) * 2.1)) * (.1 + .9 * eg * eg * (3 - 2 * eg));
        const o = (j * NS + i) * 4; H[o] = h + (r - .52) * DT * m * (.12 + .88 * bench * bench * (3 - 2 * bench)); H[o + 3] = no(x * 33, z * 42) * .5 + no(x * 71, z * 90) * .35;
    }
    const ex = XW / (NS - 1), ez = ZW / (NS - 1);
    for (let j = 0; j < NS; j++) for (let i = 0; i < NS; i++) {
        const l = Math.max(0, i - 1), r = Math.min(NS - 1, i + 1), u = Math.max(0, j - 1), d = Math.min(NS - 1, j + 1), o = (j * NS + i) * 4;
        H[o + 1] = (H[(j * NS + r) * 4] - H[(j * NS + l) * 4]) / ((r - l) * ex); H[o + 2] = (H[(d * NS + i) * 4] - H[(u * NS + i) * 4]) / ((d - u) * ez);
    }
    const h = (x, z) => bl(H, NS, 0, 4, x, z);
    const DIR = [...Array(8)].map((_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
    for (let j = 0; j < NL; j++) for (let i = 0; i < NL; i++) {
        const x = X0 + XW * i / (NL - 1), z = Z0 + ZW * j / (NL - 1), y = h(x, z) * Hp, o = (j * NL + i) * 4; let s = 1;
        for (let k = 1; k < 22; k++) { const q = k * 5, a = h(x + LIGHT[0] * q / 140, z + LIGHT[2] * q / 178) * Hp; s = Math.min(s, 1 - Math.max(0, (a - y - LIGHT[1] * q * .92)) / (2 + q * .1)); }
        T[o] = Math.max(0, s);
        let c = 0; for (const [u, v] of DIR) { let m = 0; for (const q of [4, 10, 22]) m = Math.max(m, (h(x + u * q / 140, z + v * q / 178) * Hp - y) / q); c += m / Math.sqrt(1 + m * m); }
        T[o + 1] = 1 - c / 8;
    }
    return { H, T, h };
}

let cached = null;
export function buildGround() {
    if (cached) return cached;
    const TR = trail(), OUT = outline(), B = bake(TR, OUT);
    cached = { H: B.H, T: B.T, h: B.h, TR, OUT, HT: TR.map(q => B.h(q[0], q[1])), HO: OUT.map(q => B.h(q[0], q[1])) };
    return cached;
}

// The triangles for the graphics chip: rings from the middle out to the wavy edge, then a wall down to a flat base.
// Six numbers a vertex: x, z, height, part (0 ground, 1 wall top, 2 wall foot), then either the broad height (ground)
// or the wall's outward direction. Built in the worker next to the ground, so the phone's main thread never does it.
export function buildMesh(g) {
    const { OUT, h } = g, [mx, mz] = MID, V = [], I = [];
    for (let j = 0; j <= RG; j++) for (let i = 0; i <= M; i++) {
        const q = OUT[i % M], u = j / RG, x = mx * (1 - u) + q[0] * u, z = mz * (1 - u) + q[1] * u;
        V.push(x, z, h(x, z), 0, height(x, z), 0);
        if (j && i) { const a = j * (M + 1) + i; I.push(a, a - 1, a - M - 1, a - 1, a - M - 2, a - M - 1); }
    }
    const o = V.length / 6;
    for (let i = 0; i <= M; i++) {
        const q = OUT[i % M], a = OUT[(i + M - 1) % M], b = OUT[(i + 1) % M], nx = -(b[1] - a[1]) * 178, nz = (b[0] - a[0]) * 140, s = (nx * q[0] * 140 + nz * (q[1] - .5) * 178) < 0 ? -1 : 1;
        [1, 2].forEach(w => V.push(q[0], q[1], h(q[0], q[1]), w, nx * s, nz * s));
        if (i) { const k = o + i * 2; I.push(k - 2, k - 1, k, k, k - 1, k + 1); }
    }
    return { V: new Float32Array(V), I: new Uint32Array(I) };
}
