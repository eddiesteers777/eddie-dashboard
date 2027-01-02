/* ==========================================
   Southbound — the run-complete scene (2027-01-02)

   createRunScene({ layer, slot, miles, palette, still, onBeat, onFail }) draws, behind the words of the finish screen:
     1. a globe turns toward a fixed spot and zooms in (js/runGlobe.js),
     2. a flat contour map lifts out of it (the wavy-edged piece, a little glow on its rim),
     3. the map tips back slowly to eye level while a made-up mountain rises out of it,
     4. a gold line climbs the switchback trail to a flag, a marker popping at each mile, a wave of light rolling down.
   The ground is designed, not real: no elevation, map or location data, nothing fetched (js/runGround.js, made in a
   worker). It is the same mountain every time and never claims to be where the run was.
   The graphics chip (WebGL2) draws it. Pure parts (palette, timeline, markers, ground) are tested in
   tests/runScene.test.mjs; the page is checked by scripts/run-scene-check.mjs.
========================================== */

import { N, Dz, Hp, THK, M, RG, LIGHT } from "./runGround.js";
import { makeGlobe } from "./runGlobe.js";

const NS = "http://www.w3.org/2000/svg";
export const clamp = x => Math.max(0, Math.min(1, x));
const outCubic = x => 1 - Math.pow(1 - x, 3);
const inOut = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
const soft5 = x => x * x * x * (x * (x * 6 - 15) + 10);
const rise = x => { const s = soft5(Math.min(1, x * 1.12)); return s + .035 * Math.sin(Math.PI * clamp((x - .72) / .28)) * (x > .72); };
const spring = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(10 * x);

// When things happen, in ms. With the globe the whole move takes about 7.5 s; without it about 4.8 s. Pure.
export function timeline(withGlobe = true) {
    const OF = withGlobe ? 2700 : 0, TIP = [760 + OF, 1650], TR2 = [1950 + OF, 1650], TOP = TR2[0] + TR2[1];
    return { OF, GATE: withGlobe ? 2500 : 300, TIP, TR2, TOP, END: TOP + 1150 };
}

// How far along the trail at time t (0..1): a little linear, a little eased. Pure.
export function trailProgress(t, tl) {
    const x = clamp((t - tl.TR2[0]) / tl.TR2[1]);
    return .55 * x + .45 * inOut(x);
}

// One marker per mile, thinned past nine so they never crowd: [{ mile, idx }] with idx the trail point. Pure.
export function markersFor(miles) {
    const mi = Number(miles);
    if (!(mi >= 2)) return [];
    const step = mi > 9 ? Math.ceil(mi / 8) : 1, out = [];
    for (let m = step; m < mi - step * .25; m += step) out.push({ mile: m, idx: Math.round(m / mi * (N - 1)) });
    return out;
}

const hex = s => { const m = /^#?([0-9a-f]{6})$/i.exec(String(s ?? "").trim()); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; };
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

// Ground colours from the app's own colour tokens (so a colourway changes them too). read(name) -> "#rrggbb" or "". Pure.
export function paletteFrom(read) {
    const g = (n, d) => hex(read(n)) || d;
    const cb = g("--sb-card-bottom", [26, 43, 59]), ct = g("--sb-card-top", [34, 54, 74]), ac = g("--sb-accent", [199, 214, 228]);
    const go = g("--sb-gold", [210, 173, 98]), oc = g("--sb-on-card", [238, 243, 247]);
    return { lo: mix(cb, ac, .06), mi: mix(ct, ac, .34), hi: mix(go, oc, .32), rk: mix(ct, [120, 105, 85], .6) };
}

let groundPromise = null;
// The made-up mountain, worked out in a worker (or here, a moment after, if workers are unavailable). Cached.
export function loadGround() {
    if (groundPromise) return groundPromise;
    groundPromise = new Promise((resolve, reject) => {
        const inline = () => import("./runGround.js").then(m => { const g = m.buildGround(), s = m.buildMesh(g); resolve({ H: g.H, T: g.T, V: s.V, I: s.I, TR: g.TR, OUT: g.OUT, HT: g.HT, HO: g.HO }); }, reject);
        try {
            const w = new Worker(new URL("./runGroundWorker.js", import.meta.url), { type: "module" });
            w.onmessage = e => { w.terminate(); e.data.ok ? resolve(e.data) : inline(); };
            w.onerror = () => { w.terminate(); setTimeout(inline, 0); };
            w.postMessage(1);
        } catch { setTimeout(inline, 0); }
    }).catch(e => { groundPromise = null; throw e; });
    return groundPromise;
}

export function webglOk() {
    try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

// ---- the mountain, drawn by the graphics chip
function makeTerrain(canvas) {
    const gl = canvas.getContext("webgl2", { antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl) return null;
    const prog = (v, f) => {
        const p = gl.createProgram();
        [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([k, s]) => {
            const o = gl.createShader(k); gl.shaderSource(o, "#version 300 es\nprecision highp float;\n" + s); gl.compileShader(o);
            if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error("terrain shader");
            gl.attachShader(p, o);
        });
        gl.linkProgram(p); return p;
    };
    let land, rib;
    try {
        land = prog(`in vec4 a;in vec2 g;uniform vec4 cam;uniform vec4 view;uniform vec2 yaw;uniform float cx;out float h;out vec3 n;out float wy;out float wall;out vec2 tc;out vec2 ob;out float mac;
 void main(){mac=g.x;tc=vec2((a.x+1.04)/2.08,(a.y+.04)/1.08);ob=vec2(a.x*140.,a.y*178.);float X=a.x*view.z,Z=(a.y-.5)*${Dz}.;wall=a.w;float Y=a.w>.5?(a.w>1.5?-${THK}.:a.z*cam.z*${Hp}.):a.z*cam.z*${Hp}.;
  n=a.w>.5?vec3(g.x,0.,g.y):vec3(-g.x*cam.z*${Hp}./view.z,1.,-g.y*cam.z*${Hp}./${Dz}.);h=a.z;wy=Y;
  float zm=view.w;float x=X*yaw.x+Z*yaw.y,z=Z*yaw.x-X*yaw.y,up=z*cam.x+Y*cam.y,d=z*cam.y-Y*cam.x,s=1./(1.+.0011*d);
  gl_Position=vec4((cx+x*s*zm)/view.x*2.-1.,1.-(cam.w-up*s*zm)/view.y*2.,d/900.,1.);}`,
            `in float h;in vec3 n;in float wy;in float wall;in vec2 tc;in vec2 ob;in float mac;uniform sampler2D tH,tS;uniform vec3 lo,mi,hi,rk;uniform vec4 fx;uniform float lift;uniform vec2 yaw;uniform vec4 cam;uniform float wm;out vec4 o;
 float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
 void main(){vec3 L=vec3(${LIGHT.map(v => v.toFixed(4)).join()});vec3 key=vec3(1.12,1.02,.84),sky=vec3(.44,.49,.50);
  vec3 E=normalize(vec3(cam.y*yaw.y,cam.x,-cam.y*yaw.x));float dith=(hs(gl_FragCoord.xy)-.5)/170.;
  vec4 S=texture(tS,tc);float band=h-mix(1.35,-.25,fx.y);band=exp(-band*band*130.)*step(.001,fx.y)*(1.-step(.999,fx.y));
  if(wall>.5){vec3 N=normalize(n);float q=wy+1.6*sin(ob.x*.045+1.)+1.1*sin(ob.y*.06)+.5*sin(ob.x*.17),b=q/5.2,i=floor(b),f=fract(b),w=fwidth(b);
   vec3 c=mix(vec3(.17,.115,.075),vec3(.40,.275,.165),hs(vec2(i,3.)));c=mix(c,vec3(.72,.56,.31),step(.80,hs(vec2(i,9.)))*.42);
   c*=1.-.45*(1.-smoothstep(0.,w*1.5+.07,f));c*=.93+.12*hs(floor(vec2(ob.x*1.4+ob.y*1.4,q*2.2)));
   float top=h*cam.z*${Hp}.-wy;c*=(.34+.95*max(dot(N,L),0.)+.16*max(dot(N,E),0.))*mix(.55,1.,smoothstep(-${THK}.,6.,wy));c+=vec3(.50,.37,.18)*exp(-top*.55)*.55;c+=vec3(.9,.66,.3)*band*.25;o=vec4(c+dith,1.);return;}
  vec4 H=texture(tH,tc);float a=mix(mac,H.x,smoothstep(0.,.5,lift));vec3 N=normalize(vec3(-H.y*cam.z*${Hp}./wm,1.,-H.z*cam.z*${Hp}./${Dz}.));
  float steep=1.-N.y,nl=max(dot(N,L),0.),sh=mix(1.,smoothstep(0.,1.,S.x),lift),ao=mix(1.,S.y*S.y,lift);
  vec3 c=a<.42?mix(lo,mi,smoothstep(.0,.42,a+H.w*.05)):mix(mi,hi,smoothstep(.42,.86,a+H.w*.09));c*=1.+.20*H.w*mix(.25,1.,lift);
  c=mix(c,rk*(1.+.25*H.w),smoothstep(.34,.62,steep)*lift*(1.-.55*smoothstep(.55,.95,a)));
  vec3 lit=c*(key*nl*sh*1.28+sky*(.45+.55*N.y)*ao+vec3(.10,.07,.03)*max(-N.x,0.));
  vec3 R=normalize(L+E);float sp=pow(max(dot(N,R),0.),38.)*sh;lit+=vec3(1.,.84,.55)*sp*mix(.05,.42,smoothstep(.55,.95,a))*lift;
  lit+=vec3(.95,.74,.42)*pow(1.-max(dot(N,E),0.),4.)*.13*lift*ao;
  c=mix(c*1.02,lit,lift);
  float k=a*15.,w=fwidth(k),f=abs(fract(k-.5)-.5),mj=step(3.5,mod(floor(k+.5),4.)+.5);
  float line=(1.-smoothstep(w*mix(.35,.65,mj),w*mix(1.,1.5,mj),f))*clamp(.42/w,0.,1.);
  c=mix(c,c*1.25+vec3(.17,.13,.065),line*mix(.62,1.,mj)*mix(1.,.55,lift));
  float lt=exp(-S.z*S.z/46.)*.5+exp(-S.z/13.)*.26,on=1.-smoothstep(fx.x-.012,fx.x+.004,S.w),hot=exp(-abs(S.w-fx.x)*26.)*on*fx.z;
  c+=vec3(1.,.72,.34)*lt*on*(.34+.9*hot)*(.35+.65*ao);c+=vec3(1.,.78,.42)*band*(line*.85+.20);
  c=c/(1.+max(c-.82,0.)*.75);o=vec4(c+dith,1.);}`);
        rib = prog(`in vec3 p;in vec2 e;uniform vec4 view;out vec2 q;void main(){q=e;gl_Position=vec4(p.x/view.x*2.-1.,1.-p.y/view.y*2.,p.z/900.,1.);}`,
            `in vec2 q;uniform vec4 col;uniform float dash;uniform float soft;out vec4 o;void main(){float a=col.a*(soft>0.?exp(-q.x*q.x*4.5)-.011:1.-smoothstep(1.-fwidth(q.x)*1.2,1.,abs(q.x)));if(dash>0.)a*=step(fract(q.y/dash),.45);o=vec4(col.rgb*a,a);}`);
    } catch { return null; }
    const U = (p, n) => gl.getUniformLocation(p, n), u3 = (p, n, v) => gl.uniform3f(U(p, n), ...v.map(x => x / 255));
    const at = (p, n, c, st, of) => { const l = gl.getAttribLocation(p, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, st * 4, of * 4); };
    const mip = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    const tex = (u, n, d, m) => {
        const T = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, T);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.FLOAT, d);
        [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, m ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]].forEach(([a, b]) => gl.texParameteri(gl.TEXTURE_2D, a, b));
        if (m) { gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
        return T;
    };
    const vb = gl.createVertexArray(), bb = gl.createBuffer();
    gl.bindVertexArray(vb); gl.bindBuffer(gl.ARRAY_BUFFER, bb); at(rib, "p", 3, 5, 0); at(rib, "e", 2, 5, 3);
    let ground = null, c = null;
    const T = {
        upload(g, NSz, NLz) {
            gl.useProgram(land); gl.uniform1i(U(land, "tH"), 0); gl.uniform1i(U(land, "tS"), 1);
            const va = gl.createVertexArray(); gl.bindVertexArray(va);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, g.V, gl.STATIC_DRAW);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.I, gl.STATIC_DRAW);
            at(land, "a", 4, 6, 0); at(land, "g", 2, 6, 4);
            ground = { va, n: g.I.length, tH: tex(0, NSz, g.H, mip), tS: tex(1, NLz, g.T, 0) };
        },
        begin(o) {
            c = o; gl.viewport(0, 0, canvas.width, canvas.height); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
            gl.useProgram(land); gl.uniform4f(U(land, "cam"), o.se, o.ce, o.hs * o.hh, o.cy); gl.uniform4f(U(land, "view"), o.w, o.h, o.Wm, o.Z);
            gl.uniform2f(U(land, "yaw"), Math.cos(o.yaw), Math.sin(o.yaw)); gl.uniform1f(U(land, "cx"), o.cx); gl.uniform1f(U(land, "lift"), o.hs);
            u3(land, "lo", o.lo); u3(land, "mi", o.mi); u3(land, "hi", o.hi); u3(land, "rk", o.rk); gl.uniform4f(U(land, "fx"), o.k, o.wave, o.hot, 0); gl.uniform1f(U(land, "wm"), o.Wm);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ground.tH); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ground.tS);
            gl.bindVertexArray(ground.va); gl.drawElements(gl.TRIANGLES, ground.n, gl.UNSIGNED_INT, 0);
        },
        ribbon(P, w, col, bias, dash, dy = 0, soft = 0, thru = 0) {
            if (P.length < 2) return;
            const D = new Float32Array(P.length * 10); let L = 0;
            P.forEach((p, i) => {
                const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let x = b[0] - a[0], y = b[1] - a[1]; const l = Math.hypot(x, y) || 1; x /= l; y /= l;
                if (i) L += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]);
                const r = w * p[3] * c.Z / 2;
                D.set([p[0] - y * r, p[1] + x * r + dy, p[2] - bias, -1, L, p[0] + y * r, p[1] - x * r + dy, p[2] - bias, 1, L], i * 10);
            });
            gl.useProgram(rib); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
            gl.uniform4f(U(rib, "view"), c.w, c.h, 0, 0); gl.uniform4f(U(rib, "col"), ...col); gl.uniform1f(U(rib, "dash"), dash || 0); gl.uniform1f(U(rib, "soft"), soft);
            gl.bindVertexArray(vb); gl.bindBuffer(gl.ARRAY_BUFFER, bb); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW);
            if (thru) gl.disable(gl.DEPTH_TEST);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, P.length * 2); gl.enable(gl.DEPTH_TEST);
        },
        hasGround: () => !!ground,
        clear() { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); },
        destroy() { try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* gone already */ } }
    };
    return T;
}

const SVG = `<svg class="rs-ov" aria-hidden="true" focusable="false"><g class="rs-mk"></g><g class="rs-flag"><path class="rs-pole" d="M0,0L0,-20"/><path class="rs-cloth"/></g>
<g class="rs-pin"><circle class="rs-pr" r="9"/><circle class="rs-pc" r="4"/></g><circle class="rs-start" r="6"/><circle class="rs-halo" r="20"/><circle class="rs-head" r="4.2"/></svg>`;

/* layer: an empty element the scene fills (position it behind the words). slot: the element the mountain should sit in.
   onBeat(name): "count" when the climb starts, "flag" when the flag lands, "end" when the screen can show its buttons. */
export function createRunScene({ layer, slot, miles = 0, palette, still = false, onBeat = () => {}, onFail = () => {} }) {
    layer.innerHTML = `<canvas class="rs-globe"></canvas><div class="rs-sun"></div><div class="rs-gnd"></div><canvas class="rs-cv"></canvas>${SVG}`;
    const q = s => layer.querySelector(s), cv = q(".rs-cv"), gb = q(".rs-globe"), sun = q(".rs-sun"), gnd = q(".rs-gnd"), ov = q(".rs-ov");
    const terrain = makeTerrain(cv);
    if (!terrain) { layer.innerHTML = ""; return null; }
    const globe = makeGlobe(gb), tl = timeline(!!globe && !still), { TIP, TR2, TOP, END, OF, GATE } = tl, ZG = !!globe && !still;
    const mks = markersFor(miles).map(m => {
        const g = document.createElementNS(NS, "g"); g.innerHTML = `<circle class="rs-rip"/><g class="rs-p"><circle class="rs-d" r="8.5"/><text>${m.mile}</text></g>`;
        q(".rs-mk").appendChild(g); return { g, idx: m.idx, rp: g.children[0], p: g.children[1] };
    });
    let ground = null, dead = false, raf = 0, t = 0, last = 0, geo = null, beats = {}, shown = -1;
    const TAt = v => { let a = 0, b = 1; for (let i = 0; i < 22; i++) { const x = (a + b) / 2; .55 * x + .45 * inOut(x) < v ? a = x : b = x; } return TR2[0] + TR2[1] * a; };
    const fmt = p => p[0].toFixed(1) + "," + p[1].toFixed(1), dot = (s, p, o) => { const e = q(s); e.setAttribute("cx", p[0]); e.setAttribute("cy", p[1]); e.style.opacity = o; };

    // where everything goes: the mountain fills the slot; the globe is as big as the slot's height allows
    function layout() {
        const L = layer.getBoundingClientRect(), S = slot.getBoundingClientRect(), sw = L.width, sh = L.height, dpr = Math.min(3, devicePixelRatio || 1);
        const low = S.top - L.top, floor = S.bottom - L.top, Wm = 142, deep = 62, base0 = 16, ceP = Hp * Math.cos(22 * Math.PI / 180);
        const room = Math.max(120, floor - low - 18), ZM = Math.min((sw - 14) / 2 / Wm, room / (deep + base0 + 20 + .8 * ceP));
        const hh = clamp(((room / ZM - deep - base0 - 20) / ceP - .8) / .42) * .2 + .8, tall = (deep + base0 + 20 + ceP * hh) * ZM;
        const cy1 = floor - Math.max(0, room - tall) * .45 - deep * ZM, cy0 = (low + 10 + floor) / 2, RGL = Math.min(sw * .40, (floor - low) * .46);
        geo = { sw, sh, low, floor, Wm, ZM, hh, cy0, cy1, RGL, cx: sw / 2 - 3 };
        cv.width = Math.round(sw * Math.min(2.5, dpr)); cv.height = Math.round(sh * Math.min(2.5, dpr));
        if (globe) {
            globe.resize(sw, sh, Math.min(2, dpr));
            gb.style.webkitMaskImage = gb.style.maskImage = `linear-gradient(transparent,rgba(0,0,0,.14) 56px,rgba(0,0,0,.16) ${low - 6}px,#000 ${low + 64}px,#000 78%,rgba(0,0,0,.35))`;
        }
    }

    function draw(tt) {
        if (!geo || dead) return;
        const { sw, sh, ZM, hh, cy0, cy1, RGL, cx, Wm } = geo, fin = clamp((tt - TOP) / 1000), wave = tt >= 1e8 ? 1 : fin;
        const x = clamp((tt - TR2[0]) / TR2[1]), k = .55 * x + .45 * inOut(x), tp = soft5(clamp((tt - TIP[0]) / TIP[1]));
        const E = (90 - (90 - 22) * tp) * Math.PI / 180, hs = rise(clamp((tt - TIP[0] - 120) / (TIP[1] + 150)));
        const yaw = -.40 * tp + .23 * soft5(clamp((tt - TIP[0]) / (TOP - TIP[0] + 350))), cy = cy0 + (cy1 - cy0) * tp;
        const se = Math.sin(E), ce = Math.cos(E), yc = Math.cos(yaw), ys = Math.sin(yaw);
        const pr = (px, pz, ph) => { const X = px * Wm, Z = (pz - .5) * Dz, Y = ph * hs * hh * Hp, xx = X * yc + Z * ys, zz = Z * yc - X * ys, up = zz * se + Y * ce, d = zz * ce - Y * se, s = 1 / (1 + .0011 * d); return [cx + xx * s * ZM, cy - up * s * ZM, d, s]; };
        // the globe: turns into place, zooms toward the fixed spot, and the flat map grows out of the pin
        let show;
        if (ZG) {
            const z = clamp((tt - 900) / 2350), e = z * z * (3 - 2 * z), m0 = 12742000 / (2 * RGL), m1 = 6000, out = 1 - soft5(clamp((tt - 3100) / 560));
            const al = tt >= 1e8 ? 0 : clamp((tt - 150) / 500) * out, sc = tt >= 1e8 ? 1 : .86 + .14 * outCubic(clamp((tt - 150) / 900));
            gb.style.opacity = al > 0 ? 1 : 0; gb.style.transformOrigin = cx + "px " + cy0 + "px"; gb.style.transform = "scale(" + sc.toFixed(4) + ")";
            if (al > 0) globe.draw({ mpp: m0 * Math.pow(m1 / m0, e), cx, cy: cy0, spin: -38 * Math.pow(1 - clamp((tt - 420) / 1250), 2.4), alpha: al });
            show = soft5(clamp((tt - 2500) / 450));
            const ps = tt >= 1e8 ? 1 : .05 + .95 * outCubic(clamp((tt - 2500) / 950));
            cv.style.transformOrigin = cx + "px " + cy0 + "px"; cv.style.transform = ps < 1 ? "scale(" + ps.toFixed(4) + ")" : "none";
            const pn = tt < 1e8 ? clamp((tt - 1500) / 250) * (1 - clamp((tt - 2950) / 250)) : 0, pu = (tt % 900) / 900;
            q(".rs-pin").style.opacity = pn; if (pn > 0) { q(".rs-pin").setAttribute("transform", "translate(" + cx.toFixed(1) + "," + cy0.toFixed(1) + ")"); q(".rs-pr").setAttribute("r", (5 + 20 * outCubic(pu)).toFixed(1)); q(".rs-pr").style.opacity = 1 - pu; }
        } else { show = clamp((tt - 300) / 320); cv.style.transform = "none"; q(".rs-pin").style.opacity = 0; gb.style.opacity = 0; }
        cv.style.opacity = show;
        if (!ground) { terrain.clear(); return; }
        const PT = ground.TR.map((p, i) => pr(p[0], p[1], ground.HT[i] + .012)), n = k * (N - 1), mi = Math.floor(n), fr = n - mi, ia = PT[mi], ib = PT[Math.min(mi + 1, N - 1)];
        const tip = ia.map((v, j) => v + (ib[j] - v) * fr), cut = [...PT.slice(0, mi + 1), tip];
        if (show > 0) {
            terrain.begin({ se, ce, hs, hh, Z: ZM, yaw, cx, cy, Wm, w: sw, h: sh, ...palette, k: k > 0 ? k : -1, wave, hot: 1 - clamp((tt - TOP) / 500) });
            const rim = ground.OUT.map((p, i) => pr(p[0], p[1], ground.HO[i])); rim.push(rim[0]);
            const rg = Math.exp(-Math.pow((fin - .8) * 5, 2)) * (wave < 1);
            terrain.ribbon(rim, 2 + rg, [.93, .79, .52, 1], 3); if (rg > .02) terrain.ribbon(rim, 16, [1, .8, .45, .5 * rg], 3, 0, 0, 1);
            const gh = clamp((tt - 820 - OF) / 300); if (gh > 0 && k < 1) terrain.ribbon(PT, 1.6, [.97, .9, .72, .5 * gh], 6, 6);
            if (k > 0) { terrain.ribbon(cut, 2, [1, .86, .56, .34], 7, 0, 0, 0, 1); terrain.ribbon(cut, 15, [1, .74, .36, .42], 7, 0, 0, 1); terrain.ribbon(cut, 6, [.10, .06, .02, .55], 7, 0, 1.3); terrain.ribbon(cut, 3.6, [.96, .79, .47, 1], 8); terrain.ribbon(cut, 1.7, [1, .97, .86, 1], 9); }
        } else terrain.clear();
        sun.style.opacity = (.55 * hs + .45 * clamp((tt - TOP) / 600)).toFixed(3) * show; sun.style.top = (cy - 60 * ZM - 215) + "px";
        gnd.style.opacity = clamp(tp * 1.4) * show; gnd.style.top = (cy + (Dz * .5 * se + THK * ce) * ZM - 16 * ZM) + "px";
        mks.forEach(o => {
            const p = PT[o.idx], hit = TAt(o.idx / (N - 1)), u = (tt - hit) / 520, v = spring(u), r = clamp((tt - hit) / 620);
            o.g.setAttribute("transform", "translate(" + fmt(p) + ")"); o.p.setAttribute("transform", "scale(" + (Math.max(.01, v) * (.8 + .3 * ZM)).toFixed(3) + ")"); o.p.style.opacity = clamp(u * 6);
            o.rp.setAttribute("r", (9 + 20 * outCubic(r)).toFixed(1)); o.rp.style.opacity = r > 0 && r < 1 ? .8 * (1 - r) : 0;
        });
        const top = PT[N - 1], fu = (tt - TOP + 30) / 750, fl = spring(fu), fw = tt >= 1e8 ? 0 : 1 - clamp((tt - TOP) / 1100), wv = i => Math.sin(tt / 85 - i * 1.3) * 2.4 * fw * i / 2;
        const flag = q(".rs-flag"); flag.setAttribute("transform", "translate(" + fmt(top) + ") scale(" + (Math.max(.01, fl) * ZM).toFixed(3) + ")"); flag.style.opacity = clamp(fu * 6);
        q(".rs-cloth").setAttribute("d", "M0,-20Q5," + (-20 + wv(1)).toFixed(1) + " 15," + (-15 + wv(2)).toFixed(1) + "Q6," + (-12 + wv(1)).toFixed(1) + " 0,-9.5Z");
        const on = clamp((tt - TR2[0] + 120) / 120) * show, off = 1 - clamp((tt - TR2[0] - TR2[1]) / 250);
        dot(".rs-start", PT[0], on); dot(".rs-head", tip, on * off); dot(".rs-halo", tip, on * off);
    }

    const beat = (name, at, tt) => { if (!beats[name] && tt >= at) { beats[name] = 1; onBeat(name); } };
    const tick = now => {
        if (dead) return;
        const dt = last ? Math.min(now - last, 100) : 16; last = now; t += dt;
        if (!ground && t > GATE) t = GATE;                 // wait at the globe until the mountain is ready
        draw(t); beat("count", TR2[0], t); beat("flag", TOP, t); beat("end", TOP - 150, t);
        if (t < END) raf = requestAnimationFrame(tick); else { beat("end", 0, t); }
    };
    const finish = () => { t = 1e9; beats.count || (beats.count = 1, onBeat("count")); beats.flag || (beats.flag = 1, onBeat("flag")); beats.end || (beats.end = 1, onBeat("end")); if (ground) draw(1e9); };

    layout();
    const relayout = () => { if (dead) return; layout(); if (ground) draw(t >= END ? 1e9 : t); };
    addEventListener("resize", relayout);
    const S = {
        ready: Promise.all([loadGround(), globe ? globe.ready.catch(() => null) : null]).then(([g]) => {
            if (dead) return S;
            ground = g; terrain.upload(g, 768, 256); return S;
        }, e => { if (!dead) onFail(e); }),
        start() {
            if (still) { S.ready.then(() => { if (dead || !ground) return; finish(); }); return; }
            draw0(); raf = requestAnimationFrame(tick);
        },
        skip() { if (dead) return; cancelAnimationFrame(raf); S.ready.then(() => { if (!dead) finish(); }); if (ground) finish(); },
        relayout,
        destroy() { dead = true; cancelAnimationFrame(raf); removeEventListener("resize", relayout); try { globe?.destroy(); } catch { /* fine */ } terrain.destroy(); layer.innerHTML = ""; },
        get done() { return t >= END || t >= 1e8; },
        tl
    };
    function draw0() { if (ground) draw(0); else { terrain.clear(); } }
    return S;
}
