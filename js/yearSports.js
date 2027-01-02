/* ==========================================
   Southbound — Year in sports (year-sports.html)

   The page shows the year in numbers and opens an immersive globe: the
   whole planet down to the exact spot each outdoor workout started.
   Drawn on the device from bundled public-domain data (data/yearmap):
   no tile server, so nothing tells an outside service where you ran.
   MapLibre GL (vendor/maplibre, BSD-3) is loaded only when the globe opens.
   Start points come from js/yearSportsData.js (device-only; never synced).
   Ideas for the recap (totals, days, hours, biggest day) come from how
   free "year in sport" tools present a year; no code was copied.
========================================== */
import { loadYearActivities, refreshYearActivities, hasCoros } from "./yearSportsData.js";
import { clearYearCoords } from "./yearCoords.js";
import { toast, sbConfirm, friendlyError } from "./ui.js";


const MI = 1.609344;
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const GROUPS = {
  run:  {label:'Runs',         color:'#D2AD62'},
  walk: {label:'Hikes & walks', color:'#8FB79A'},
  other:{label:'Other sports',  color:'#C07A52'}
};
const grpOf = s => /run/i.test(s) ? 'run' : /hike|walk/i.test(s) ? 'walk' : 'other';
const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
const $ = id => document.getElementById('ys-' + id);
const fmtMi = km => { const m = km / MI; return m >= 100 ? Math.round(m).toLocaleString() : m.toFixed(1); };
const fmtDur = s => { const h = Math.floor(s/3600), m = Math.round((s%3600)/60); return h ? h+'h '+String(m).padStart(2,'0')+'m' : m+' min'; };
const paceMi = (km, sec) => { if(!km||!sec||km<0.3) return ''; const p = sec/(km/MI); return Math.floor(p/60)+':'+String(Math.round(p%60)).padStart(2,'0'); };
const dayOf = d => new Date(d+'T12:00:00');
const hav = (a,b,c,d) => { const R=6371,r=Math.PI/180,x=(c-a)*r,y=(d-b)*r; const h=Math.sin(x/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(y/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };

let ACT = [], SPOTS = [], GEO = {}, HOME = null;
const state = { sport:'all', month:null, selected:null, playing:false, terrain:true };

/* ---------- geo data (bundled in data/yearmap, public domain) ---------- */
const GEO_BASE = 'data/yearmap/';
const j = u => fetch(GEO_BASE + u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
let geoP = null;
function ensureGeo() {
  return geoP || (geoP = Promise.all([j('land.json'), j('countries.json'), j('states.json'), j('states_fill.json'), j('water.json'), j('places.json'),
    j('hillshade-bham-2x.json').catch(() => null), j('hillshade-us-south.json').catch(() => null)])
    .then(([land, countries, states, fill, water, places, hsB, hsS]) => { GEO = { land, countries, states, fill, water, places, hsB, hsS }; return GEO; })
    .catch(e => { geoP = null; throw e; }));
}
let libP = null;
function loadLibrary() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  if (libP) return libP;
  libP = new Promise((resolve, reject) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'vendor/maplibre/maplibre-gl.js';
    s.onload = () => window.maplibregl ? resolve(window.maplibregl) : reject(new Error('Globe library missing'));
    s.onerror = () => { libP = null; reject(new Error("Couldn't load the globe")); };
    document.head.appendChild(s);
  });
  return libP;
}
function webglOk() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }

/* ---------- which state was a point in (bundled polygons, no lookup service) ---------- */
function inPoly(pt, poly) { let c = false; for (const ring of poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) c = !c; } return c; }
function whereIs(lo, la) { for (const f of GEO.fill.features) { const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; for (const p of polys) if (inPoly([lo, la], p)) return f.properties; } return null; }
/* "Near Birmingham, AL" when a listed town is within 60 km, otherwise the state. */
const placeLabel = s => s.near ? { name: s.near.name + ', ' + (ABBR[s.near.state] || s.near.state || ''), near: true } : s.where ? { name: s.where.name, near: false } : { name: 'Other places', near: false };

/* ---------- spots: one per exact start point ---------- */
function buildSpots() {
  const by = new Map();
  for (const a of ACT) if (a.pin) {
    const la = Math.round(a.lat*1000)/1000, lo = Math.round(a.lon*1000)/1000, k = la+','+lo;
    if (!by.has(k)) by.set(k, { key:k, lat:la, lon:lo, acts:[] });
    by.get(k).acts.push(a); a.spot = k;
  }
  SPOTS = [...by.values()];
  const pl = GEO.places.features;
  for (const s of SPOTS) {
    let best = null, bd = 1e9;
    for (const f of pl) { const [x,y] = f.geometry.coordinates; if (Math.abs(y-s.lat)>1.6||Math.abs(x-s.lon)>2) continue; const d = hav(s.lat,s.lon,y,x); if (d<bd) { bd=d; best=f; } }
    s.near = best && bd < 60 ? best.properties : null; s.nearKm = bd; s.where = whereIs(s.lon, s.lat);
  }
  // home = the busiest spot's town
  HOME = SPOTS.slice().sort((a,b)=>b.acts.length-a.acts.length)[0];
}
function filtered() {
  return ACT.filter(a => (state.sport==='all' || a.g===state.sport) && (state.month==null || a.m===state.month));
}
function spotFeatures(list) {
  const by = new Map();
  for (const a of list) if (a.pin) { if(!by.has(a.spot)) by.set(a.spot, []); by.get(a.spot).push(a); }
  const out = [];
  for (const [k, arr] of by) {
    const s = SPOTS.find(x => x.key===k), cnt = {run:0,walk:0,other:0};
    let km = 0; for (const a of arr) { cnt[a.g]++; km += a.km||0; }
    const grp = Object.keys(cnt).sort((p,q)=>cnt[q]-cnt[p])[0];
    out.push({type:'Feature', id:out.length, geometry:{type:'Point',coordinates:[s.lon,s.lat]},
      properties:{ key:k, n:arr.length, km:+km.toFixed(2), grp, r:cnt.run, w:cnt.walk, o:cnt.other }});
  }
  return {type:'FeatureCollection', features:out};
}

/* ---------- starfield ---------- */
function drawStars() {
  const c = $('stars'), dpr = Math.min(devicePixelRatio||1, 2); c.width = innerWidth*dpr; c.height = innerHeight*dpr;
  const x = c.getContext('2d'); x.scale(dpr,dpr);
  let seed = 7; const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
  for (let i=0;i<150;i++) { const r = rnd()*1.1+.2; x.globalAlpha = rnd()*.5+.1; x.fillStyle = i%9===0 ? '#D2AD62' : '#EFE7D6'; x.beginPath(); x.arc(rnd()*innerWidth, rnd()*innerHeight, r, 0, 7); x.fill(); }
}

/* ---------- map ---------- */
let map, spinning = true, spinRAF = 0, labels = [];
function hsSource(h, png) { return h ? { type:'image', url:GEO_BASE+png, coordinates:h.corners_lonlat_tl_tr_br_bl } : null; }
function buildMap() {
  const style = {
    version: 8,
    projection: { type: 'globe' },
    sky: { 'atmosphere-blend': ['interpolate',['linear'],['zoom'],0,1,5,1,7,0], 'sky-color':'#10261D', 'horizon-color':'#2E5A45', 'fog-color':'#0F2019', 'sky-horizon-blend':.4, 'horizon-fog-blend':.6, 'fog-ground-blend':.3 },
    sources: {
      land:{type:'geojson',data:GEO.land}, countries:{type:'geojson',data:GEO.countries}, states:{type:'geojson',data:GEO.states},
      water:{type:'geojson',data:GEO.water},
      spots:{type:'geojson',data:spotFeatures(ACT),cluster:true,clusterRadius:46,clusterMaxZoom:13,
        clusterProperties:{ runs:['+',['get','n']], km:['+',['get','km']], r:['+',['get','r']], w:['+',['get','w']], o:['+',['get','o']] }}
    },
    layers: [
      {id:'ocean',type:'background',paint:{'background-color':'#0B1A14'}},
      {id:'land',type:'fill',source:'land',paint:{'fill-color':['interpolate',['linear'],['zoom'],0,'#264A3A',4,'#2F5A45',6.5,'#D9D0BB',8.5,'#E8DFCB'],'fill-antialias':true}},
      {id:'land-edge',type:'line',source:'land',paint:{'line-color':['interpolate',['linear'],['zoom'],0,'#8FB79A',6,'#8A7A5A'],'line-opacity':['interpolate',['linear'],['zoom'],0,.35,6,.7],'line-width':['interpolate',['linear'],['zoom'],0,.6,8,1.2]}}
    ],
  };
  const sB = hsSource(GEO.hsB,'hillshade-bham-2x.webp'), sS = hsSource(GEO.hsS,'hillshade-us-south.webp');
  if (sS) { style.sources.hsS = sS; style.layers.push({id:'hsS',type:'raster',source:'hsS',paint:{'raster-opacity':['interpolate',['linear'],['zoom'],5.6,0,6.8,state.terrain?.95:0,9.6,state.terrain?.95:0,10.4,0],'raster-fade-duration':0}}); }
  if (sB) { style.sources.hsB = sB; style.layers.push({id:'hsB',type:'raster',source:'hsB',paint:{'raster-opacity':['interpolate',['linear'],['zoom'],9,0,10.4,state.terrain?1:0,12.2,state.terrain?.9:0,14.2,state.terrain?.22:0,17,state.terrain?.12:0],'raster-fade-duration':0}}); }
  style.layers.push(
    {id:'water-fill',type:'fill',source:'water',filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':['interpolate',['linear'],['zoom'],0,'#0B1A14',6,'#355B57'],'fill-opacity':['interpolate',['linear'],['zoom'],0,0,4,.9]}},
    {id:'water-line',type:'line',source:'water',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#4E7A73','line-opacity':['interpolate',['linear'],['zoom'],3,0,6,.8],'line-width':['interpolate',['linear'],['zoom'],4,.4,10,1.6]}},
    {id:'countries',type:'line',source:'countries',paint:{'line-color':['interpolate',['linear'],['zoom'],0,'#C9AD84',6,'#6B4A2D'],'line-opacity':.75,'line-width':['interpolate',['linear'],['zoom'],0,.7,6,1.5]}},
    {id:'states',type:'line',source:'states',paint:{'line-color':['interpolate',['linear'],['zoom'],2,'#C9AD84',6,'#8A5A3B'],'line-opacity':['interpolate',['linear'],['zoom'],2,0,3.5,.5,6,.8],'line-width':['interpolate',['linear'],['zoom'],3,.5,8,1.3],'line-dasharray':[3,2]}},
    {id:'glow',type:'circle',source:'spots',filter:['!',['has','point_count']],paint:{'circle-radius':['interpolate',['linear'],['zoom'],4,10,12,28],'circle-color':'#D2AD62','circle-opacity':['interpolate',['linear'],['zoom'],8,.18,13,.05],'circle-blur':1}},
    {id:'clusters',type:'symbol',source:'spots',filter:['has','point_count'],layout:{'icon-image':['concat','cl-',['get','runs'],'-',['get','r'],'-',['get','w']],'icon-allow-overlap':true,'icon-ignore-placement':true,'icon-size':1}},
    {id:'sel',type:'circle',source:'spots',filter:['==',['get','key'],''],paint:{'circle-radius':24,'circle-color':'rgba(0,0,0,0)','circle-stroke-color':'#0F2019','circle-stroke-width':3,'circle-stroke-opacity':.9,'circle-translate':[0,-22],'circle-pitch-alignment':'viewport'}},
    {id:'pins',type:'symbol',source:'spots',filter:['!',['has','point_count']],layout:{'icon-image':['concat','pin-',['get','grp'],'-',['get','n']],'icon-anchor':'bottom','icon-allow-overlap':true,'icon-ignore-placement':true,'symbol-sort-key':['-',0,['get','n']]}}
  );
  const padB = innerWidth > 760 ? {left:0,bottom:0} : {bottom:0};
  map = new maplibregl.Map({
    container:'ys-map', style, center:[-40,22], zoom:reduce?3:0.9, minZoom:0.6, maxZoom:17, maxPitch:62,
    attributionControl:false, renderWorldCopies:false, fadeDuration:0, canvasContextAttributes:{antialias:true}, dragRotate:true, pitchWithRotate:true,
    dragPan:{linearity:.22, deceleration:2100, maxSpeed:2600}, touchPitch:true, doubleClickZoom:true
  });
  map.addControl(new maplibregl.ScaleControl({maxWidth:90,unit:'imperial'}),'top-left');
  map.addControl(new maplibregl.AttributionControl({compact:true, customAttribution:'Natural Earth · Terrain: AWS Open Data (USGS, NASA)'}), 'bottom-left');
  map.on('styleimagemissing', e => makeImage(e.id));
  map.on('load', onLoad);
  map.on('error', e => { if (!/tile|image/i.test(String(e.error&&e.error.message))) console.warn(e.error); });
}

/* ---------- drawn icons (no font server, no sprite sheet) ---------- */
const PIN_COL = { run:'#D2AD62', walk:'#8FB79A', other:'#C07A52' };
function makeImage(id) {
  const P = id.split('-'); const dpr = 2; let c, x, w, h;
  const mk = (W,H) => { c = document.createElement('canvas'); c.width = W*dpr; c.height = H*dpr; x = c.getContext('2d'); x.scale(dpr,dpr); w=W; h=H; };
  if (P[0]==='pin') {
    const n = +P[2], col = PIN_COL[P[1]]||PIN_COL.run, big = n>1;
    const R = big ? 15 : 10.5; mk(R*2+10, R*2+18);
    const cx = w/2, cy = R+4;
    x.shadowColor = 'rgba(8,17,13,.55)'; x.shadowBlur = 6; x.shadowOffsetY = 2;
    x.beginPath(); x.moveTo(cx, h-3); x.bezierCurveTo(cx-R*.2, cy+R*1.0, cx-R, cy+R*.55, cx-R, cy); x.arc(cx, cy, R, Math.PI, 0); x.bezierCurveTo(cx+R, cy+R*.55, cx+R*.2, cy+R*1.0, cx, h-3); x.closePath();
    x.fillStyle = col; x.fill(); x.shadowColor = 'transparent';
    x.lineWidth = 2; x.strokeStyle = '#0F2019'; x.stroke();
    x.beginPath(); x.arc(cx, cy, big ? R-4.5 : 3.6, 0, 7); x.fillStyle = big ? '#0F2019' : '#0F2019'; x.fill();
    if (big) { x.fillStyle = col; x.font = '800 '+(n>99?11:13)+'px "Big Shoulders Display",Arial Narrow,sans-serif'; x.textAlign='center'; x.textBaseline='middle'; x.fillText(n, cx, cy+.6); }
  } else {
    const runs = +P[1], r = +P[2], wk = +P[3]; const R = Math.min(15 + Math.sqrt(runs)*2.9, 46); mk(R*2+12, R*2+12);
    const cx = w/2, cy = h/2, tot = Math.max(runs,1);
    x.shadowColor = 'rgba(8,17,13,.5)'; x.shadowBlur = 8; x.shadowOffsetY = 2;
    x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fillStyle = '#0F2019'; x.fill(); x.shadowColor='transparent';
    // ring split by sport mix
    let a0 = -Math.PI/2; const seg = [[r,PIN_COL.run],[wk,PIN_COL.walk],[tot-r-wk,PIN_COL.other]];
    x.lineWidth = 4; x.lineCap = 'butt';
    for (const [v,col] of seg) { if (v<=0) continue; const a1 = a0 + v/tot*Math.PI*2; x.beginPath(); x.arc(cx, cy, R-2, a0+.02, a1-.02); x.strokeStyle = col; x.stroke(); a0 = a1; }
    x.fillStyle = '#EFE7D6'; x.font = '800 '+Math.round(Math.min(11+R*.42,26))+'px "Big Shoulders Display",Arial Narrow,sans-serif'; x.textAlign='center'; x.textBaseline='middle'; x.fillText(runs>=1000?(runs/1000).toFixed(1)+'k':runs, cx, cy+1);
  }
  const d = x.getImageData(0,0,c.width,c.height);
  if (!map.hasImage(id)) map.addImage(id, d, {pixelRatio:dpr});
}

/* ---------- once the map is ready ---------- */
function onLoad() {
  for (const n of ['clusters','pins']) {
    map.on('mouseenter',n,()=>map.getCanvas().style.cursor='pointer'); map.on('mouseleave',n,()=>map.getCanvas().style.cursor='');
  }
  map.on('click','clusters', e => {
    const f = e.features[0]; stopSpin(); closeCard();
    map.getSource('spots').getClusterExpansionZoom(f.id ?? f.properties.cluster_id).then(z => {
      map.easeTo({center:f.geometry.coordinates, zoom:Math.min(z+.15,15.5), duration:reduce?0:900, essential:true});
    });
  });
  map.on('click','pins', e => { stopSpin(); openSpot(e.features[0].properties.key, true); });
  map.on('click', e => { if (!map.queryRenderedFeatures(e.point,{layers:['pins','clusters']}).length) closeCard(); });
  map.on('dragstart', stopSpin); map.on('zoomstart', e => { if (e.originalEvent) stopSpin(); });
  map.on('moveend', updateLabels); map.on('zoom', () => { clearTimeout(lt); lt = setTimeout(updateLabels, 120); });
  buildPanel(); updateLabels();
  startIntro(false);
}
let lt;

/* ---------- labels: towns drawn as HTML so no glyph server is needed ---------- */
const ABBR = {Alabama:'AL',Georgia:'GA',Tennessee:'TN',Indiana:'IN','North Carolina':'NC',Alberta:'AB',Mississippi:'MS',Florida:'FL','South Carolina':'SC',Kentucky:'KY'};
function updateLabels() {
  const host = $('labels'); const z = map.getZoom();
  host.innerHTML = '';
  if (z < 4.2) return;
  const cam = map.getCenter(); const rects = []; const W = innerWidth, H = innerHeight;
  const minPop = z<5 ? 1.5e6 : z<6.5 ? 3e5 : z<8 ? 6e4 : z<10 ? 1.2e4 : 0;
  const cand = GEO.places.features.filter(f => (f.properties.pop||0) >= minPop).sort((a,b)=>(b.properties.pop||0)-(a.properties.pop||0));
  const b = map.getBounds(); let n = 0;
  for (const f of cand) {
    const [lo,la] = f.geometry.coordinates;
    if (lo<b.getWest()-.1||lo>b.getEast()+.1||la<b.getSouth()-.1||la>b.getNorth()+.1) continue;
    const p = map.project([lo,la]); if (p.x<30||p.x>W-30||p.y<90||p.y>H-40) continue;
    const name = f.properties.name; const w = name.length*7.4+8, h = 16; const r = [p.x-w/2,p.y-h/2,p.x+w/2,p.y+h/2];
    if (rects.some(q => r[0]<q[2]&&r[2]>q[0]&&r[1]<q[3]&&r[3]>q[1])) continue;
    rects.push(r);
    const el = document.createElement('div'); el.className = 'ys-plabel'+((f.properties.pop||0)>4e5?' ys-big':''); el.textContent = name;
    el.style.left = p.x+'px'; el.style.top = (p.y+12)+'px'; host.appendChild(el);
    if (++n > 26) break;
  }
}

/* ---------- camera moves ---------- */
function sheetPad() { return innerWidth > 760 ? {top:90,left:60,right:470,bottom:60} : {top:110,left:36,right:36,bottom:300}; }
function fitTo(list, opts) {
  const pts = list.filter(a=>a.pin); if (!pts.length) return false;
  const b = new maplibregl.LngLatBounds(); pts.forEach(a => b.extend([a.lon,a.lat]));
  map.fitBounds(b, Object.assign({padding:sheetPad(), maxZoom:11.5, duration:reduce?0:1600, essential:true}, opts||{})); return true;
}
function startIntro(quick) {
  const intro = $('intro'); let done = false;
  const SPIN_MS = (reduce || quick) ? 0 : 2600;
  if (quick) { intro.style.display = 'none'; $('skip').style.display = 'none'; map.jumpTo({center:[HOME.lon, HOME.lat], zoom:3.2}); }
  const t0 = performance.now(); const lon0 = -40, lon1 = HOME.lon;
  $('sheet').classList.add('ys-hidden'); $('top').style.opacity = 0;
  const fin = () => {
    if (done) return; done = true; $('skip').style.display = 'none'; cancelAnimationFrame(spinRAF); spinning = false;
    intro.classList.add('ys-gone'); setTimeout(()=>intro.style.display='none', 900);
    $('top').style.opacity = 1; $('top').style.transition = 'opacity .6s';
    $('sheet').classList.remove('ys-hidden');
    map.flyTo({ center:[HOME.lon, HOME.lat - .02], zoom:9.6, curve:1.5, speed:.55, duration:reduce?0:4800, essential:true });
  };
  $('skip').onclick = fin;
  const tick = now => {
    if (done) return; const t = Math.min((now-t0)/SPIN_MS, 1);
    map.jumpTo({ center:[lon0 + (lon1-lon0)*t*.6 , 22 + (HOME.lat-22)*t*.6], zoom:.9+.5*t });
    if (t >= 1) return fin(); spinRAF = requestAnimationFrame(tick);
  };
  if (SPIN_MS) spinRAF = requestAnimationFrame(tick); else fin();
  if (!quick) setTimeout(fin, SPIN_MS + 900);
}
function stopSpin() { spinning = false; idleStop(); idleArm(); }
function goGlobe() {
  closeCard(); stopPlay(true);
  state.month = null; state.sport = 'all'; refresh();
  map.flyTo({ center:[-60, 30], zoom:1.35, pitch:0, bearing:0, duration:reduce?0:2600, essential:true });
}
$('btnGlobe').onclick = goGlobe;
$('close').onclick = () => closeGlobe();

$('btnTerrain').onclick = e => {
  state.terrain = !state.terrain; e.currentTarget.setAttribute('aria-pressed', state.terrain);
  if (map.getLayer('hsS')) map.setPaintProperty('hsS','raster-opacity',['interpolate',['linear'],['zoom'],5.6,0,6.8,state.terrain?.95:0,9.6,state.terrain?.95:0,10.4,0]);
  if (map.getLayer('hsB')) map.setPaintProperty('hsB','raster-opacity',['interpolate',['linear'],['zoom'],9,0,10.4,state.terrain?1:0,12.2,state.terrain?.9:0,14.2,state.terrain?.22:0,17,state.terrain?.12:0]);
};

/* ---------- panel: stats, months, chips ---------- */
let dragBound = false;
function buildPanel() {
  $('chips').innerHTML = '<button class="ys-chip" data-g="all" aria-pressed="true">All</button>' +
    Object.entries(GROUPS).map(([k,v]) => `<button class="ys-chip" data-g="${k}" aria-pressed="false"><span class="ys-dot" style="background:${v.color}"></span>${v.label}</button>`).join('');
  $('chips').onclick = e => { const b = e.target.closest('.ys-chip'); if (!b) return; state.sport = b.dataset.g; closeCard(); refresh(true); };
  $('months').innerHTML = MONTHS.map((m,i) => `<button class="ys-mo" data-m="${i}" aria-pressed="false" aria-label="${m}"><i style="height:4px"></i><span>${m[0]}</span></button>`).join('');
  $('months').onclick = e => { const b = e.target.closest('.ys-mo'); if (!b) return; const m = +b.dataset.m; state.month = state.month===m ? null : m; closeCard(); refresh(true); };
  $('play').onclick = () => state.playing ? stopPlay() : playYear();
  $('grab').onclick = () => setSheet($('sheet').dataset.s==='full' ? 'peek' : 'full');
  $('grab').onkeydown = e => { if (e.key==='Enter'||e.key===' ') { e.preventDefault(); $('grab').click(); } };
  $('cardX').onclick = closeCard;
  if (!dragBound) { dragSheet(); dragBound = true; }
  renderStatic(); renderYear(); refresh(false); idleArm();
}

function renderStatic() {
  // places
  const groups = new Map();
  for (const s of SPOTS) { const pl = placeLabel(s), k = (pl.near ? 'Near ' : 'In ') + pl.name; if(!groups.has(k)) groups.set(k, {name:k, spots:[], acts:[]}); const g = groups.get(k); g.spots.push(s); g.acts.push(...s.acts); }
  const list = [...groups.values()].sort((a,b)=>b.acts.length-a.acts.length);
  $('places').innerHTML = list.slice(0,8).map((g,i) => {
    const km = g.acts.reduce((t,a)=>t+(a.km||0),0);
    return `<button class="ys-pl" data-i="${i}"><span class="ys-n">${g.acts.length}</span><span class="ys-t"><b>${g.name}</b><span>${fmtMi(km)} mi · ${g.spots.length} start point${g.spots.length>1?'s':''}</span></span><svg viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg></button>`;
  }).join('');
  $('places').onclick = e => { const b = e.target.closest('.ys-pl'); if (!b) return; const g = list[+b.dataset.i]; setSheet('peek'); closeCard(); fitTo(g.acts, {maxZoom:12.5}); };
  // highlights
  const pinned = ACT.filter(a=>a.pin);
  const regions = new Map(); const countries = new Set();
  for (const s of SPOTS) { const w = s.where; if (w) { regions.set(w.name, (regions.get(w.name)||0)+s.acts.length); countries.add(w.country); } }
  const far = SPOTS.map(s => ({s, d:hav(HOME.lat,HOME.lon,s.lat,s.lon)})).sort((a,b)=>b.d-a.d)[0];
  const longest = ACT.filter(a=>a.km).sort((a,b)=>b.km-a.km)[0];
  const byMonth = Array(12).fill(0); ACT.forEach(a => byMonth[a.m] += a.km||0);
  const bm = byMonth.indexOf(Math.max(...byMonth));
  const days = new Set(ACT.map(a=>a.date)); const sorted = [...days].sort(); let best=1,cur=1;
  for (let i=1;i<sorted.length;i++){ const d=(dayOf(sorted[i])-dayOf(sorted[i-1]))/864e5; cur = d===1?cur+1:1; best=Math.max(best,cur); }
  const nm = s => placeLabel(s).name;
  const rows = [
    ['Places you started a workout', regions.size+' state'+(regions.size===1?'':'s')+' or province'+(regions.size===1?'':'s')+(countries.size>1?' · '+countries.size+' countries':'')],
    ['Farthest from home', far ? `${nm(far.s)} · ${Math.round(far.d/MI).toLocaleString()} mi away` : '—'],
    ['Longest outing', longest ? `${fmtMi(longest.km)} mi · ${dayOf(longest.date).toLocaleDateString('en-US',{month:'short',day:'numeric'})}` : '—'],
    ['Biggest month', `${MONTHS[bm]} · ${fmtMi(byMonth[bm])} mi`],
    ['Longest streak', `${best} day${best>1?'s':''} in a row`],
    ['Most-used start point', `${HOME.acts.length} times, ${placeLabel(HOME).near ? 'near ' : 'in '}${nm(HOME)}`]
  ];
  $('hl').innerHTML = rows.map(r => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
  STATIC = { regions, countries };
}
let STATIC;

function refresh(fit) {
  const list = filtered();
  // chips + months state
  document.querySelectorAll('.ys-chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.g===state.sport));
  const bySport = ACT.filter(a => state.sport==='all' || a.g===state.sport);
  const byM = Array(12).fill(0); bySport.forEach(a => byM[a.m] += a.km||0); const mx = Math.max(...byM,1);
  document.querySelectorAll('.ys-mo').forEach(b => { const i = +b.dataset.m; b.querySelector('i').style.height = Math.max(3, byM[i]/mx*46)+'px'; b.setAttribute('aria-pressed', state.month===i); b.classList.toggle('ys-dim', state.month!=null && state.month!==i); });
  // stats
  const km = list.reduce((t,a)=>t+(a.km||0),0), sec = list.reduce((t,a)=>t+(a.sec||0),0), days = new Set(list.map(a=>a.date)).size, pins = list.filter(a=>a.pin).length;
  $('stats').innerHTML = [[list.length,'Workouts'],[fmtMi(km),'Miles'],[(sec/3600).toFixed(sec>=36000?0:1),'Hours'],[days,'Days active']].map(s=>`<div class="ys-stat"><b>${s[0]}</b><span>${s[1]}</span></div>`).join('');
  $('statNote').textContent = `${pins} on the map. ${list.length-pins} had no GPS start (gym, strength, treadmill, indoor bike).` + (state.month!=null ? ` Showing ${MONTHS[state.month]} only.` : '');
  // sports
  const tot = {}; ACT.forEach(a => tot[a.sport] = (tot[a.sport]||0)+1);
  const top = Object.entries(tot).sort((a,b)=>b[1]-a[1]).slice(0,6), mxn = top[0][1];
  $('sports').innerHTML = top.map(([s,n]) => `<div class="ys-sp"><span>${s}</span><div><i style="width:${n/mxn*100}%;background:${PIN_COL[grpOf(s)]}"></i></div><b>${n}</b></div>`).join('');
  map.getSource('spots').setData(spotFeatures(list));
  if (fit) { if (!fitTo(list)) map.flyTo({center:[HOME.lon,HOME.lat],zoom:8}); }
}

/* ---------- a spot: every workout that started at this exact place ---------- */
function openSpot(key, fly) {
  const s = SPOTS.find(x=>x.key===key); if (!s) return; state.selected = key;
  const list = s.acts.filter(a => filtered().includes(a)).sort((a,b)=>b.ts-a.ts);
  const all = list.length ? list : s.acts.slice().sort((a,b)=>b.ts-a.ts);
  const km = all.reduce((t,a)=>t+(a.km||0),0);
  { const pl = placeLabel(s); $('cardK').textContent = (pl.near ? 'Near ' : 'In ') + pl.name; }
  $('cardT').textContent = all.length + (all.length===1 ? ' workout here' : ' workouts here');
  $('cardS').textContent = `${fmtMi(km)} mi together · ${s.lat.toFixed(3)}, ${s.lon.toFixed(3)}`;
  $('runs').innerHTML = all.map(a => { const d = dayOf(a.date); const pc = paceMi(a.km,a.sec);
    return `<div class="ys-run"><div class="ys-d">${d.toLocaleDateString('en-US',{weekday:'short'})}<em>${d.toLocaleDateString('en-US',{month:'short',day:'numeric'})}</em></div>
    <div class="ys-w"><b>${esc(a.name||a.sport)}</b><span>${a.sport}${a.sec?' · '+fmtDur(a.sec):''}${pc?' · '+pc+' /mi':''}${a.hr?' · '+a.hr+' bpm':''}</span></div>
    <div class="ys-m">${a.km?fmtMi(a.km):'—'}<small>MI</small></div></div>`; }).join('');
  $('runs').scrollTop = 0;
  $('card').classList.add('ys-on'); $('sheet').classList.add('ys-hidden');
  map.setFilter('sel',['==',['get','key'],key]);
  if (fly) map.easeTo({center:[s.lon, s.lat], offset:[0, -Math.round(innerHeight*.14)], zoom:Math.max(map.getZoom(),15.2), duration:reduce?0:900, essential:true});
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function closeCard() {
  if (!$('card').classList.contains('ys-on')) return;
  $('card').classList.remove('ys-on'); $('sheet').classList.remove('ys-hidden'); state.selected = null; map.setFilter('sel',['==',['get','key'],'']);
}

/* ---------- sheet drag ---------- */
function setSheet(s) { const sh = $('sheet'); sh.dataset.s = s; sh.style.transform = ''; }
function dragSheet() {
  const sh = $('sheet'), g = $('grab'); let y0=0, t0=0, base=0, moving=false, full=0;
  const peekPx = () => parseFloat(getComputedStyle(sh).getPropertyValue('--peek'));
  const ty = () => new DOMMatrix(getComputedStyle(sh).transform).m42;
  g.addEventListener('pointerdown', e => { moving = true; y0 = e.clientY; t0 = performance.now(); base = ty(); full = sh.offsetHeight - peekPx(); sh.classList.add('ys-dragging'); g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', e => { if (!moving) return; const v = Math.min(Math.max(base + e.clientY - y0, 0), full); sh.style.transform = `translateY(${v}px)`; });
  const end = e => { if (!moving) return; moving = false; sh.classList.remove('ys-dragging'); const dy = e.clientY - y0, v = dy/(performance.now()-t0);
    const cur = ty(); const open = Math.abs(dy) < 6 ? (sh.dataset.s==='full') : (v < -.35 ? true : v > .35 ? false : cur < full/2);
    setSheet(open ? 'full' : 'peek'); };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  // body scroll hands back to the sheet when already at top
  const b = $('sheetBody'); let sy = 0, dragFromBody = false;
  b.addEventListener('pointerdown', e => { sy = e.clientY; });
  b.addEventListener('wheel', e => { if (sh.dataset.s==='peek' && e.deltaY>0) setSheet('full'); }, {passive:true});
  b.addEventListener('click', e => { if (sh.dataset.s==='peek' && !e.target.closest('button')) setSheet('full'); });
  let ty0 = 0; b.addEventListener('touchstart', e => { ty0 = e.touches[0].clientY; }, {passive:true});
  b.addEventListener('touchmove', e => { const dy = e.touches[0].clientY - ty0; if (sh.dataset.s==='peek' && dy < -18) setSheet('full'); else if (sh.dataset.s==='full' && b.scrollTop<=0 && dy > 40) setSheet('peek'); }, {passive:true});
}

/* ---------- play the year ---------- */
let playToken = 0;
async function playYear() {
  if (state.playing) return; state.playing = true; const tok = ++playToken;
  closeCard(); state.month = null; state.sport = 'all';
  document.querySelectorAll('.ys-chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.g==='all'));
  document.querySelectorAll('.ys-mo').forEach(b => b.setAttribute('aria-pressed', false));
  $('play').innerHTML = '<svg viewBox="0 0 14 14"><path d="M3 2h3v10H3zM8 2h3v10H8z"/></svg>Stop';
  setSheet('peek'); $('sheet').classList.add('ys-hidden'); $('hud').classList.add('ys-on');
  const sleep = ms => new Promise(r => setTimeout(r, reduce ? 0 : ms));
  map.flyTo({center:[HOME.lon,HOME.lat],zoom:2.4,pitch:0,duration:reduce?0:1600,essential:true}); await sleep(1500);
  let cum = 0, seen = new Set();
  for (let m = 0; m < 12 && tok===playToken; m++) {
    const upto = ACT.filter(a => a.m <= m), inM = ACT.filter(a => a.m === m);
    map.getSource('spots').setData(spotFeatures(upto));
    const km = inM.reduce((t,a)=>t+(a.km||0),0); cum += km;
    $('hudM').textContent = MONTHS[m];
    const fresh = []; for (const a of inM) if (a.pin && !seen.has(a.spot)) { seen.add(a.spot); }
    $('hudS').textContent = `${fmtMi(km)} mi this month · ${fmtMi(cum)} so far`;
    const pts = inM.filter(a=>a.pin);
    if (pts.length) fitTo(pts, {duration:reduce?0:1100, maxZoom:10.2, padding:{top:190,bottom:120,left:40,right:40}});
    await sleep(1500);
  }
  if (tok !== playToken) return;
  $('hudM').textContent = '2026'; $('hudS').textContent = `${fmtMi(cum)} mi · ${ACT.length} workouts`;
  fitTo(ACT, {duration:reduce?0:2200, padding:{top:190,bottom:190,left:30,right:30}, maxZoom:4.2}); await sleep(2600);
  stopPlay();
}
function stopPlay(quiet) {
  if (!state.playing && !quiet) return; playToken++; state.playing = false;
  $('hud').classList.remove('ys-on'); $('sheet').classList.remove('ys-hidden');
  $('play').innerHTML = '<svg viewBox="0 0 14 14"><path d="M3 1.5v11l9-5.5z"/></svg>Play the year';
  refresh(false);
}

/* ---------- idle spin, like a globe on a desk ---------- */
let idleT = 0, idleRAF = 0, idleOn = false;
function idleStop() { idleOn = false; cancelAnimationFrame(idleRAF); clearTimeout(idleT); }
function idleArm() {
  idleStop(); if (reduce) return;
  idleT = setTimeout(() => {
    if (map.getZoom() > 2.6 || state.playing || $('card').classList.contains('ys-on')) return idleArm();
    idleOn = true; let last = performance.now();
    const step = now => { if (!idleOn) return; const dt = now-last; last = now; const c = map.getCenter(); map.jumpTo({center:[c.lng + dt*0.006, c.lat]}); idleRAF = requestAnimationFrame(step); };
    idleRAF = requestAnimationFrame(step);
  }, 5000);
}
['mousedown','touchstart','wheel','keydown'].forEach(ev => addEventListener(ev, () => { idleStop(); idleArm(); }, {passive:true}));

function renderYear() {
  // calendar
  const byDay = new Map(); ACT.forEach(a => { if(!byDay.has(a.date)) byDay.set(a.date, []); byDay.get(a.date).push(a); });
  const yr = +ACT[0].date.slice(0,4); const start = new Date(Date.UTC(yr,0,1)); const lead = start.getUTCDay(); const cal = $('cal'); let h = '';
  for (let i=0;i<lead;i++) h += '<button class="ys-off" tabindex="-1" aria-hidden="true" style="visibility:hidden"></button>';
  const days = (Date.UTC(yr+1,0,1)-Date.UTC(yr,0,1))/864e5;
  for (let d=0; d<days; d++) { const dt = new Date(Date.UTC(yr,0,1+d)); const k = dt.toISOString().slice(0,10); const L = byDay.get(k); const km = L ? L.reduce((t,a)=>t+(a.km||0),0) : 0;
    const cls = !L ? '' : km > 12 ? 'ys-on' : km > 4 ? 'ys-l2' : 'ys-l1'; const pin = L && L.some(a=>a.pin);
    h += `<button class="${cls}${pin?' ys-pinned':' ys-off'}" data-d="${k}" aria-label="${dt.toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'UTC'})}${L?', '+L.length+' workout'+(L.length>1?'s':''):', rest day'}"${L&&pin?'':' tabindex="-1"'}></button>`; }
  cal.innerHTML = h; cal.style.gridTemplateColumns = `repeat(${Math.ceil((days+lead)/7)},1fr)`;
  $('calm').innerHTML = MONTHS.map(m=>`<span>${m[0]}</span>`).join('');
  cal.onclick = e => { const b = e.target.closest('button[data-d]'); if (!b) return; const L = (byDay.get(b.dataset.d)||[]).filter(a=>a.pin); if (!L.length) return; idleStop();
    setSheet('peek'); fitTo(L, {maxZoom:14, duration:reduce?0:1400}); const key = L.sort((a,b)=>(b.km||0)-(a.km||0))[0].spot; setTimeout(()=>openSpot(key,false), reduce?0:1500); };
  // hours (America/Chicago)
  const hr = Array(24).fill(0); const fm = new Intl.DateTimeFormat('en-US',{hour:'numeric',hour12:false});
  ACT.forEach(a => { if (a.ts) hr[(+fm.format(new Date(a.ts*1000)))%24]++; });
  const mx = Math.max(...hr), top = hr.indexOf(mx);
  $('hours').innerHTML = hr.map((n,i) => `<i class="${i===top?'ys-top':''}" style="height:${Math.max(3,n/mx*100)}%" title="${i}:00"></i>`).join('');
  const lab = i => (i%12||12)+(i<12?' AM':' PM');
  const early = hr.slice(4,8).reduce((a,b)=>a+b,0), late = hr.slice(17,24).reduce((a,b)=>a+b,0), tot = hr.reduce((a,b)=>a+b,0);
  $('hoursNote').textContent = `Most starts: ${lab(top)} (${mx} workouts). ${Math.round(early/tot*100)}% began before 8 AM, ${Math.round(late/tot*100)}% after 5 PM.`;
}



/* ==========================================
   The page around the globe
========================================== */
const P = id => document.getElementById(id);
let YEARS = {}, year = null, busy = false, opener = null;
const prep = raw => raw.map((a, i) => ({ ...a, ts: a.ts > 1e12 ? Math.round(a.ts / 1000) : a.ts, i, g: grpOf(a.sport), m: +a.date.slice(5, 7) - 1, pin: a.lat != null && a.lon != null }));
const esc2 = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function loadAll() {
  const thisY = new Date().getFullYear();
  const [a, b] = await Promise.all([loadYearActivities(thisY), loadYearActivities(thisY - 1)]);
  YEARS = { [thisY]: a, [thisY - 1]: b };
  if (year == null || !YEARS[year]) year = (a.activities.length >= 10 || !b.activities.length) ? thisY : thisY - 1;
}

function applyYear() {
  ACT = prep((YEARS[year] && YEARS[year].activities) || []);
  renderPage();
  const done = () => { buildSpots(); renderPagePlaces(); if (map) applyToMap(); };
  if (GEO.places) done(); else ensureGeo().then(done).catch(() => {});
}

function applyToMap() {
  if (!ACT.some(a => a.pin)) { closeGlobe(); return; }
  state.sport = 'all'; state.month = null; closeCard();
  buildPanel(); map.getSource('spots').setData(spotFeatures(ACT));
}

function renderPage() {
  const list = ACT, pins = list.filter(a => a.pin).length;
  const km = list.reduce((t, a) => t + (a.km || 0), 0), sec = list.reduce((t, a) => t + (a.sec || 0), 0);
  const days = new Set(list.map(a => a.date)).size;
  const thisY = new Date().getFullYear();
  P('ysYears').innerHTML = [thisY - 1, thisY].map(y => `<button type="button" class="ys-year-tab" data-y="${y}" aria-pressed="${y === year}">${y}</button>`).join('');
  P('ysYears').onclick = e => { const b = e.target.closest('.ys-year-tab'); if (!b) return; year = +b.dataset.y; applyYear(); };
  P('ysNumbers').innerHTML = list.length ? [[list.length, 'Workouts'], [fmtMi(km), 'Miles'], [(sec / 3600).toFixed(sec >= 36000 ? 0 : 1), 'Hours'], [days, 'Days active']]
    .map(s => `<div><b>${s[0]}</b><span>${s[1]}</span></div>`).join('') : '';
  const st = P('ysState'), open = P('ysOpen'), data = YEARS[year] || {};
  let html = '', primary = false;
  if (!hasCoros()) {
    html = '<strong>COROS isn\'t connected.</strong> Connect it and your year shows up here, with a pin for every outdoor workout.<div class="ys-hero-actions"><a class="sb-btn sb-btn-primary" href="settings.html#coros">Connect COROS</a></div>';
  } else if (!list.length) {
    html = `<strong>No ${year} workouts on this phone yet.</strong> Ask COROS for your year. It sends date ranges only and takes about a minute.<div class="ys-hero-actions"><button type="button" class="sb-btn sb-btn-primary" id="ysGet">Get my ${year}</button></div>`;
  } else if (!pins) {
    html = '<strong>Your workouts are here, but not where they started.</strong> COROS tells us each start point once. Ask for them and they stay on this phone only.<div class="ys-hero-actions"><button type="button" class="sb-btn sb-btn-primary" id="ysGet">Get my places</button></div>';
  } else {
    html = `${pins} of ${list.length} workouts have a start point. The rest were indoors or had no GPS.` + (data.partial ? ' A very busy day was cut off by COROS, so a few workouts may be missing.' : '') +
      `<div class="ys-more"><button type="button" class="sb-btn sb-btn-tertiary" id="ysGet">Refresh from COROS</button></div>`;
    primary = true;
  }
  st.innerHTML = html;
  open.hidden = !pins; open.disabled = !pins;
  const g = P('ysGet'); if (g) g.onclick = getFromCoros;
  P('ysKeep').hidden = !pins && !(ACT.length && hasCoros());
}

function renderPagePlaces() {
  const host = P('ysPlaces'), groups = new Map();
  for (const s of SPOTS) { const pl = placeLabel(s), k = (pl.near ? 'Near ' : 'In ') + pl.name; if (!groups.has(k)) groups.set(k, { name: k, spots: 0, n: 0, km: 0 }); const g = groups.get(k); g.spots++; g.n += s.acts.length; g.km += s.acts.reduce((t, a) => t + (a.km || 0), 0); }
  const rows = [...groups.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  P('ysPlacesWrap').hidden = !rows.length;
  host.innerHTML = rows.map(g => `<div class="ys-placerow"><b>${g.n}</b><span>${esc2(g.name)}<br><small>${fmtMi(g.km)} mi · ${g.spots} start point${g.spots > 1 ? 's' : ''}</small></span></div>`).join('');
}

async function getFromCoros() {
  if (busy) return; busy = true;
  const btn = P('ysGet'); if (btn) { btn.disabled = true; btn.textContent = 'Asking COROS…'; }
  try {
    const res = await refreshYearActivities({ year, onProgress: p => { const b = P('ysGet'); if (b && p && p.total) b.textContent = `Asking COROS… ${p.done} of ${p.total}`; } });
    YEARS[year] = res;
    applyYear();
    toast(res.activities.some(a => a.lat != null) ? 'Your year is on the map.' : 'COROS sent your workouts but no start points.', { type: 'success' });
  } catch (e) {
    toast(friendlyError(e, 'get your year from COROS'), { type: 'error' });
    const b = P('ysGet'); if (b) { b.disabled = false; b.textContent = 'Try again'; }
  } finally { busy = false; }
}

/* ---------- open and close the globe ---------- */
async function openGlobe() {
  if (!ACT.some(a => a.pin)) return;
  if (!webglOk()) { toast("This phone can't draw the globe. The places list on this page still works.", { type: 'error' }); return; }
  opener = document.activeElement;
  const root = P('ys-root'); root.hidden = false; document.documentElement.classList.add('ys-open');
  try { await Promise.all([loadLibrary(), ensureGeo()]); }
  catch (e) { closeGlobe(); toast(navigator.onLine === false ? 'The globe needs a connection the first time. Open it once online and it works offline after that.' : friendlyError(e, 'open the globe'), { type: 'error' }); return; }
  buildSpots(); drawStars();
  if (!map) buildMap();
  else { map.resize(); buildPanel(); startIntro(true); }
  $('close').focus({ preventScroll: true });
}
function closeGlobe() {
  const root = P('ys-root'); if (!root || root.hidden) return;
  root.hidden = true; document.documentElement.classList.remove('ys-open');
  idleStop(); if (map) { closeCard(); if (state.playing) stopPlay(true); }
  if (opener && opener.focus) opener.focus({ preventScroll: true });
}
addEventListener('keydown', e => { if (e.key === 'Escape' && !P('ys-root').hidden) closeGlobe(); });
addEventListener('resize', () => { if (!P('ys-root').hidden) { drawStars(); if (map) map.resize(); } });

P('ysOpen').onclick = openGlobe;
P('ysForget').onclick = async () => {
  const ok = await sbConfirm('Remove the start points saved on this phone? Your workouts stay. The map stays empty until you get places from COROS again.', { title: 'Remove saved places', confirmLabel: 'Remove', danger: true });
  if (!ok) return;
  clearYearCoords(); closeGlobe();
  await loadAll(); applyYear(); toast('Saved places removed from this phone.');
};

loadAll().then(applyYear).catch(e => { P('ysState').textContent = 'Couldn\'t read your year on this phone.'; console.warn(e); });
