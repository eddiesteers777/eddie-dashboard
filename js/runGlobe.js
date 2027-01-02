/* ==========================================
   Southbound — the globe on the run-complete screen

   A small WebGL2 globe: one world picture (data/runglobe/world.webp) and one relief picture (world-relief.webp),
   both baked ahead of time and bundled, drawn on a sphere with soft light, a thin gold rim and a glow. It turns and
   zooms toward a FIXED spot, chosen for looks: it is not where the run happened, and nothing is looked up or sent.
   The picture is public terrain data (Terrain Tiles on AWS Open Data, built from USGS 3DEP and other public
   sources) baked into the image; see docs/APP_REFERENCE.md "Run complete".
   makeGlobe(canvas) -> { ready, resize(w,h,dpr), draw({mpp,cx,cy,spin,alpha}), destroy() } or null without WebGL2.
   mpp = ground metres per CSS pixel at the centre (about 45000 = the whole globe, 6000 = a country).
========================================== */

export const TARGET = { lat: 35.0, lon: -86.0 };

const R = 6378137.0, D2R = Math.PI / 180;

const VS = "#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}";
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uCen; uniform float uRpx, uLonT, uAlpha; uniform mat3 uM; uniform sampler2D uW, uRW;
out vec4 oC;
const float PI=3.14159265359;
vec3 enc(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
  vec2 fp=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 d=vec2(fp.x-uCen.x,uCen.y-fp.y);
  vec2 pxy=d/uRpx; float r2=dot(pxy,pxy); float r=sqrt(r2);
  float z=sqrt(max(1.-r2,0.)); vec3 P=vec3(pxy,z);
  vec3 q=uM*P;
  float dlon=atan(q.y,q.x); float sl=clamp(q.z,-.99999,.99999); float lat=asin(sl);
  float u=(uLonT+dlon)/(2.*PI)+.5, v=.5-lat/PI; float uf=fract(u), u2=fract(u+.5);
  float dux=abs(dFdx(uf))<abs(dFdx(u2))?dFdx(uf):dFdx(u2);
  float duy=abs(dFdy(uf))<abs(dFdy(u2))?dFdy(uf):dFdy(u2);
  vec2 gx=vec2(dux,dFdx(v))*.82, gy=vec2(duy,dFdy(v))*.82;
  vec3 col=textureGrad(uW,vec2(u,v),gx,gy).rgb; vec3 rel=textureGrad(uRW,vec2(u,v),gx,gy).rgb;
  vec2 nn=(rel.xy-.5)*1.5; float nz=sqrt(max(1.-dot(nn,nn),.05));
  vec2 Ls=vec2(-.5257,.5257);
  float dd=dot(nn,Ls)+nz*.669;
  float hs=1.+.95*(dd-.669); hs=hs>1.?1.+.35*tanh((hs-1.)/.35):hs; hs*=rel.z;
  col*=hs*hs;
  vec3 L=normalize(vec3(-.52,.58,.63));
  float oc=smoothstep(.7,.95,col.b/max(col.g,1e-4));
  float nl=dot(P,L);
  float shade=clamp(1.+.52*(nl-L.z),.40,1.16);
  vec3 H=normalize(L+vec3(0.,0.,1.));
  float nh=max(dot(P,H),0.);
  vec3 rimC=vec3(.87,.66,.30);
  float lit=smoothstep(-.4,.6,nl);
  float fres=pow(1.-z,5.5);
  vec3 c=col*shade;
  c+=oc*(pow(nh,260.)*.09*vec3(1.,.93,.75)+pow(nh,14.)*.010*vec3(.6,.9,.85)+fres*vec3(.02,.05,.05)*lit);
  c+=rimC*fres*.85*(.12+.88*lit);
  float rr=(r-1.)*uRpx;
  float cov=clamp(.5-rr,0.,1.);
  float th=max(uRpx*.02,1.5);
  vec2 ld=normalize(pxy+1e-6); float ll=smoothstep(-.5,.7,dot(ld,L.xy)/length(L.xy));
  float ha=r>1.?.62*exp(-max(rr,0.)/th)*(.22+.78*ll):0.;
  ha*=(1.-smoothstep(5.,9.,max(rr,0.)/th));
  vec3 hc=vec3(.90,.70,.36);
  vec3 rgb=c*cov+hc*ha*(1.-cov); float a=cov+ha*(1.-cov);
  vec3 s=enc(rgb/max(a,1e-4));
  s+=(hash(gl_FragCoord.xy)+hash(gl_FragCoord.xy+17.3)-1.)/255.;
  a*=uAlpha;
  oC=vec4(clamp(s,0.,1.)*a,a);
}`;

const loadImg = src => new Promise((ok, bad) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => bad(new Error("globe image"));
    im.src = src;
});

export function makeGlobe(canvas) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) return null;
    const compile = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("globe shader");
        return s;
    };
    let prog;
    try {
        prog = gl.createProgram();
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("globe link");
    } catch { return null; }
    gl.useProgram(prog);
    const U = {};
    ["uRes", "uCen", "uRpx", "uLonT", "uAlpha", "uM", "uW", "uRW"].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
    gl.uniform1i(U.uW, 0); gl.uniform1i(U.uRW, 1);
    const vao = gl.createVertexArray();
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    const up = (im, slot, srgb) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        return t;
    };
    let ready = false, dead = false, textures = [];
    const base = new URL("../data/runglobe/", import.meta.url).href;
    const G = {
        ready: Promise.all([loadImg(base + "world.webp"), loadImg(base + "world-relief.webp")]).then(([w, r]) => {
            if (dead) return G;
            textures = [up(w, 0, true), up(r, 1, false)];
            ready = true;
            return G;
        })
    };
    let cssW = canvas.clientWidth || 390, cssH = canvas.clientHeight || 664, dpr = 1;
    G.resize = (w, h, d) => {
        cssW = w; cssH = h; dpr = d || 1;
        canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
        gl.viewport(0, 0, canvas.width, canvas.height);
    };
    G.resize(cssW, cssH, 1);
    const m = new Float32Array(9);
    G.draw = o => {
        if (!ready || dead) return;
        const lat = TARGET.lat * D2R, lv = -(o.spin || 0) * D2R;
        const cl = Math.cos(lat), sL = Math.sin(lat), cv = Math.cos(lv), sv = Math.sin(lv);
        m.set([-sv, cv, 0, -sL * cv, -sL * sv, cl, cl * cv, cl * sv, sL]);
        gl.useProgram(prog);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        gl.uniform2f(U.uCen, (o.cx == null ? cssW / 2 : o.cx) * dpr, (o.cy == null ? cssH / 2 : o.cy) * dpr);
        gl.uniform1f(U.uRpx, R / (o.mpp / dpr));
        gl.uniform1f(U.uLonT, TARGET.lon * D2R);
        gl.uniform1f(U.uAlpha, o.alpha == null ? 1 : o.alpha);
        gl.uniformMatrix3fv(U.uM, false, m);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures[0]);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures[1]);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    G.clear = () => { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); };
    G.destroy = () => { dead = true; try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* gone already */ } };
    return G;
}
