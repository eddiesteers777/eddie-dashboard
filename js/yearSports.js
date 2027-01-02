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
import { loadYears, loadYearsWithData, refreshYearActivities, hasCoros } from "./yearSportsData.js";
import { clearYearCoords, forgetStravaPlaces, loadCoords } from "./yearCoords.js";
import { LN_START, gcArc, citiesReached, totalRunMiles } from "./yearLine.js";
import { recapFor, hasRecap, openDeck, wireDeck, deckOpen, closeDeck } from "./yearDeck.js";
import { isGlitchRun, stateAt, whereYouRan, tallyText, pickMoments, placeOf } from "./yearScenes.js";
import { T, planReel, pickCities } from "./yearReel.js";
import { loadStrava, syncStrava, STRAVA_EVENT } from "./stravaStore.js";
import { stravaSummary } from "./stravaHistory.js";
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
const fmtHours = s => s >= 36000 ? Math.round(s/3600).toLocaleString() : (s/3600).toFixed(1);
const fmtDur = s => { const h = Math.floor(s/3600), m = Math.round((s%3600)/60); return h ? h+'h '+String(m).padStart(2,'0')+'m' : m+' min'; };
const paceMi = (km, sec) => { if(!km||!sec||km<0.3) return ''; const p = Math.round(sec/(km/MI)); return Math.floor(p/60)+':'+String(p%60).padStart(2,'0'); };
const hms = s => { s = Math.max(0, Math.round(s)); return `${s/3600|0}:${String((s%3600)/60|0).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; };
const isRun = a => a.g === 'run';
const dayOf = d => new Date(d+'T12:00:00');
const hav = (a,b,c,d) => { const R=6371,r=Math.PI/180,x=(c-a)*r,y=(d-b)*r; const h=Math.sin(x/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(y/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };

let NAMED = [], ACT = [], SPOTS = [], GEO = {}, HOME = null;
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
const whereIs = (lo, la) => stateAt(GEO.fill.features, lo, la);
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
  // places the watch named, for workouts whose own name is a title ("6x400m")
  // a name counts once two workouts carry it: one on its own may be a title too
  const seen = new Map(); for (const a of ACT) { const n = a.pin && placeOf(a); if (n) { if (!seen.has(n)) seen.set(n, []); seen.get(n).push({ n, lat:a.lat, lon:a.lon }); } }
  NAMED = [...seen.values()].filter(l => l.length > 1).flat();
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
  // the replay's speed button also speeds up the camera (SPEED is 1 outside a replay)
  for (const fn of ['easeTo','flyTo','fitBounds']) { const go = map[fn].bind(map); map[fn] = (a, o, e) => fn === 'fitBounds' ? go(a, o && o.duration ? { ...o, duration:o.duration/SPEED } : o, e) : go(a && a.duration ? { ...a, duration:a.duration/SPEED } : a, o); }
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
function sheetPad() { return innerWidth > 760 ? {top:90,left:60,right:470,bottom:60} : {top:110,left:36,right:36,bottom:330}; }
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
  drawYrs(); $('yrs').onclick = e => { const b = e.target.closest('button'); if (b) setYear(b.dataset.y); };
  $('chips').innerHTML = '<button class="ys-chip" data-g="all" aria-pressed="true">All</button>' +
    Object.entries(GROUPS).map(([k,v]) => `<button class="ys-chip" data-g="${k}" aria-pressed="false"><span class="ys-dot" style="background:${v.color}"></span>${v.label}</button>`).join('');
  $('chips').onclick = e => { const b = e.target.closest('.ys-chip'); if (!b) return; state.sport = b.dataset.g; closeCard(); refresh(true); };
  $('months').innerHTML = MONTHS.map((m,i) => `<button class="ys-mo" data-m="${i}" aria-pressed="false" aria-label="${m}"><i style="height:4px"></i><span>${m[0]}</span></button>`).join('');
  $('months').onclick = e => { const b = e.target.closest('.ys-mo'); if (!b) return; const m = +b.dataset.m; state.month = state.month===m ? null : m; closeCard(); refresh(true); };
  $('reelStop').onclick = () => stopPlay();
  $('reelSpd').onclick = () => setSpeed(SPEED === 4 ? 1 : SPEED * 2);
  $('play').onclick = () => state.playing ? stopPlay() : playYear();
  wireDeck(); $('deckOpen').onclick = () => showDeck($('deckOpen')); syncDeckButton();
  $('grab').onclick = () => setSheet($('sheet').dataset.s==='full' ? 'peek' : 'full');
  $('grab').onkeydown = e => { if (e.key==='Enter'||e.key===' ') { e.preventDefault(); $('grab').click(); } };
  $('cardX').onclick = closeCard;
  if (!dragBound) { dragSheet(); dragBound = true; }
  setPlayButton(state.playing);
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
  $('stats').classList.toggle('ys-long', km/MI >= 9999.5);
  $('stats').innerHTML = [[list.length.toLocaleString(),'Workouts'],[fmtMi(km),'Miles'],[fmtHours(sec),'Hours'],[days.toLocaleString(),'Days active']].map(s=>`<div class="ys-stat"><b>${s[0]}</b><span>${s[1]}</span></div>`).join('');
  $('statNote').textContent = `${pins.toLocaleString()} on the map. ` + (YEARS[year] && YEARS[year].needsPlaces ? `${(list.length-pins).toLocaleString()} aren't: some were indoors, and some from Strava still need their places.` : `${(list.length-pins).toLocaleString()} had no GPS start (gym, strength, treadmill, indoor bike).`) + (state.month!=null ? ` Showing ${MONTHS[state.month]} only.` : '');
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
  $('card').classList.remove('ys-on'); if (!state.playing) $('sheet').classList.remove('ys-hidden');   // a tap on the map mid-replay must not bring the sheet back
  state.selected = null; map.setFilter('sel',['==',['get','key'],'']);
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

/* ---------- play the year: the reel ---------- */
// What it stops on and how long each part takes: js/yearReel.js (under a minute for a year or a whole career).
// The map stays north up (the marathon scene only leans a little). No route is drawn: the app doesn't keep one.
let SPEED = 1;                                // replay speed: 1, 2 or 4
let playToken = 0;
const ease = x => x<.5 ? 2*x*x : 1-Math.pow(-2*x+2,2)/2;
/** A gentle curved hop from one start point to the next (no real route implied). */
function arcCoords(p, q) {
  const dx = q[0]-p[0], dy = q[1]-p[1], n = 48, bulge = .18, out = [];
  for (let i=0;i<=n;i++){ const s=i/n, k=Math.sin(Math.PI*s)*bulge; out.push([p[0]+dx*s - dy*k, p[1]+dy*s + dx*k]); }
  return out;
}
const EMPTY_FC = () => ({type:'FeatureCollection',features:[]});
const REEL_SRC = ['reelArc','reelPulse','reelDone'];
function ensureReel() {
  if (map.getSource('reelArc')) return;
  REEL_SRC.forEach(id => map.addSource(id,{type:'geojson',data:EMPTY_FC()}));
  const lp = {'line-cap':'round','line-join':'round'};
  map.addLayer({id:'reel-done',type:'line',source:'reelDone',layout:lp,paint:{'line-color':'#D2AD62','line-width':1.2,'line-opacity':.35}});
  map.addLayer({id:'reel-arc-glow',type:'line',source:'reelArc',layout:lp,paint:{'line-color':'#D2AD62','line-width':9,'line-blur':7,'line-opacity':.55}});
  map.addLayer({id:'reel-arc',type:'line',source:'reelArc',layout:lp,paint:{'line-color':'#FFE9B0','line-width':2.2}});
  map.addLayer({id:'reel-pulse',type:'circle',source:'reelPulse',paint:{'circle-radius':['get','r'],'circle-color':'rgba(0,0,0,0)','circle-stroke-color':'#F1D48A','circle-stroke-width':['get','w'],'circle-stroke-opacity':['get','o'],'circle-pitch-alignment':'map'}});
  map.addLayer({id:'reel-dot',type:'circle',source:'reelPulse',filter:['==',['get','dot'],1],paint:{'circle-radius':6,'circle-color':'#FFF3CF','circle-stroke-color':'#D2AD62','circle-stroke-width':3}});
}
const lineF = c => ({type:'FeatureCollection',features:c&&c.length>1?[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:c}}]:[]});
function clearReel() {
  if (!map || !map.getSource('reelArc')) return;
  REEL_SRC.forEach(id => map.getSource(id).setData(EMPTY_FC()));
}
/** The town an activity started in: its own name, the closest place the watch named, or the closest listed town. */
function townOf(a) {
  const own = placeOf(a); if (own) return own;
  let best = null, bd = 25; for (const p of NAMED) { const d = hav(p.lat,p.lon,a.lat,a.lon); if (d < bd) { bd = d; best = p.n; } }
  const s = best ? null : SPOTS.find(x => x.key === a.spot);
  return best || (s && s.near && s.nearKm < 30 ? s.near.name : null);
}
const regionOf = a => ((SPOTS.find(x => x.key === a.spot) || {}).where || {}).name || '';
function setSpeed(v) { SPEED = v; $('reelSpd').textContent = v + '×'; $('reelSpd').setAttribute('aria-label', `Replay speed ${v} times. Change speed`); }
const playLabel = () => year === 'all' ? 'Play all time' : 'Play the year';
const PLAY_ICON = '<svg viewBox="0 0 14 14"><path d="M3 1.5v11l9-5.5z"/></svg>';
const setPlayButton = playing => { $('play').innerHTML = playing ? '<svg viewBox="0 0 14 14"><path d="M3 2h3v10H3zM8 2h3v10H8z"/></svg>Stop' : PLAY_ICON + playLabel(); };

/* ---------- the one long line: total miles, laid out from a general Birmingham start ---------- */
let lnMarkers = [];
async function oneLine(live, tween, sleep) {
  const totalMi = totalRunMiles(ACT, a => a.g === 'run');   // every run, with or without a GPS start
  const { reach, next, far } = citiesReached(totalMi);
  const start = [LN_START.lon, LN_START.lat], ln = $('ln'), root = $('root');
  root.classList.add('ys-lining'); ln.classList.add('ys-on'); $('lnList').innerHTML = ''; $('lnMi').textContent = ''; $('lnK').textContent = "If you'd run it in one line"; ln.classList.remove('ys-vis');
  $('lnT').textContent = `${Math.round(totalMi).toLocaleString()} miles`;
  const mk = (ll, cls, txt) => { const el = document.createElement('div'); if (cls==='dot') el.className = 'ys-lnDot'; else { const i = document.createElement('div'); i.className = 'ys-lnLbl ' + cls; i.textContent = txt; el.appendChild(i); } const m = new maplibregl.Marker({element:el, anchor: cls==='dot'?'center':'bottom'}).setLngLat(ll).addTo(map); lnMarkers.push(m); return m; };
  ['glow','clusters','pins','sel'].forEach(l => map.setLayoutProperty(l,'visibility','none'));
  map.setLayoutProperty('reel-done','visibility','none');
  map.flyTo({center:[ -95, 34 ], zoom: 3.0, pitch: 20, bearing: 0, duration: reduce?0:T.lineFly-100, essential:true}); await sleep(T.lineFly);
  if (!live()) return;
  mk(start,'dot'); mk(start,'ys-home',LN_START.name);
  const done = [];
  const draw = async (c, ms) => { const arc = gcArc(start,[c.lon,c.lat],80);
    await tween(ms, k => map.getSource('reelArc').setData(lineF(arc.slice(0, Math.max(2, Math.round(ease(k)*arc.length))))));
    if (!live()) return; done.push(arc); map.getSource('reelDone').setData({type:'FeatureCollection',features:done.map(a=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:a}}))}); };
  map.setLayoutProperty('reel-done','visibility','visible'); map.setPaintProperty('reel-done','line-width',2.2); map.setPaintProperty('reel-done','line-opacity',.75);
  for (const c of pickCities(reach)) {
    if (!live()) return;
    const last = c === far;
    // the last one pulls back far enough to see both ends of the line
    if (last) { const mid = gcArc(start,[c.lon,c.lat],2)[1]; map.easeTo({center:mid, zoom: c.d > 5500 ? .9 : c.d > 3000 ? 1.9 : 2.8, pitch: c.d > 3000 ? 0 : 20, duration:reduce?0:T.lineFar-150, essential:true}); }
    await draw(c, (last ? T.lineFar : T.lineCity) - 100); if (!live()) return;
    mk([c.lon,c.lat],'dot'); mk([c.lon,c.lat],'', c.n);
    const row = document.createElement('div'); if (last) row.className = 'ys-top';
    const a = document.createElement('span'); a.textContent = c.n; const b = document.createElement('b'); b.textContent = Math.round(c.d).toLocaleString() + ' mi'; row.append(a, b); $('lnList').prepend(row);
    $('lnMi').textContent = Math.round(c.d).toLocaleString() + ' mi';
    await sleep(100);
  }
  $('lnMi').textContent = Math.round(totalMi).toLocaleString() + ' mi';
  if (next) { const row = document.createElement('div'); row.className = 'ys-next';
    const a = document.createElement('span'); a.textContent = `${Math.round(next.d-totalMi).toLocaleString()} mi short of ${next.n}`; const b = document.createElement('b'); b.textContent = Math.round(next.d).toLocaleString() + ' mi'; row.append(a, b); $('lnList').prepend(row); }
  await sleep(T.lineEnd);
}
/* ---------- where you ran: countries, then states and provinces, then places, lit in gold ---------- */
const NONE = ['in',['get','name'],['literal',['~']]];
function ensureVis() {
  if (map.getSource('visFill')) return;
  map.addSource('visFill',{type:'geojson',data:GEO.fill}); map.addSource('visPlaces',{type:'geojson',data:EMPTY_FC()});
  const add = l => map.addLayer(l, 'glow');
  add({id:'vis-country',type:'fill',source:'visFill',filter:NONE,paint:{'fill-color':'#D2AD62','fill-opacity':0,'fill-antialias':false}});
  add({id:'vis-state',type:'fill',source:'visFill',filter:NONE,paint:{'fill-color':'#E9C778','fill-opacity':.2}});
  add({id:'vis-new',type:'fill',source:'visFill',filter:NONE,paint:{'fill-color':'#FFF3CF','fill-opacity':0}});
  add({id:'vis-glow',type:'line',source:'visFill',filter:NONE,layout:{'line-join':'round'},paint:{'line-color':'#F1D48A','line-width':['interpolate',['linear'],['zoom'],2,5,6,12],'line-blur':7,'line-opacity':.85}});
  add({id:'vis-edge',type:'line',source:'visFill',filter:NONE,paint:{'line-color':'#FFE9B0','line-width':1.4,'line-opacity':.95}});
  add({id:'vis-place-glow',type:'circle',source:'visPlaces',paint:{'circle-radius':['get','r'],'circle-color':'#F1D48A','circle-blur':.9,'circle-opacity':.85}});
  add({id:'vis-place',type:'circle',source:'visPlaces',paint:{'circle-radius':2.6,'circle-color':'#FFF3CF'}});
}
function litStates(names) { const f = names.length ? ['in',['get','name'],['literal',names]] : NONE; ['vis-state','vis-glow','vis-edge'].forEach(l => map.setFilter(l, f)); }
function clearVis() {
  if (!map || !map.getSource('visFill')) return;
  litStates([]); map.setFilter('vis-new', NONE); map.setFilter('vis-country', NONE); map.getSource('visPlaces').setData(EMPTY_FC());
}
async function whereScene(live, tween, sleep) {
  const w = whereYouRan(SPOTS, isRun); if (!w.states.length) return;
  clearVis(); const ln = $('ln'), CN = { US:'United States', CA:'Canada' };
  const row = (a, b, top) => { const d = document.createElement('div'); if (top) d.className = 'ys-top'; const x = document.createElement('span'), y = document.createElement('b'); x.textContent = a; y.textContent = b; d.append(x, y); $('lnList').prepend(d); };
  $('root').classList.add('ys-lining'); ln.classList.add('ys-on','ys-vis'); $('lnList').innerHTML = ''; $('lnK').textContent = 'Where you ran'; $('lnT').textContent = yearLabel(); $('lnMi').textContent = '';
  ['glow','clusters','pins','sel','reel-done'].forEach(l => map.setLayoutProperty(l,'visibility','none'));
  // frame the whole outline of every state, not just the pins
  const b = new maplibregl.LngLatBounds(), names = new Set(w.states.map(o => o.name));
  for (const f of GEO.fill.features) if (names.has(f.properties.name)) { const g = f.geometry; (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(p => p[0].forEach(c => b.extend(c))); }
  const short = innerHeight < 640;
  map.fitBounds(b, {padding:{top:short?140:170, bottom:short?270:330, left:30, right:30}, maxZoom:3.4, pitch:0, bearing:0, duration:reduce?0:T.goldFly-100, essential:true}); await sleep(T.goldFly); if (!live()) return;
  map.setFilter('vis-country',['in',['get','country'],['literal',w.countries]]);
  tween(900, k => map.setPaintProperty('vis-country','fill-opacity',.22*ease(k)), true); if (!live()) return;
  for (let i = 0; i < w.countries.length; i++) { row(CN[w.countries[i]] || w.countries[i], 'country', true); $('lnMi').textContent = tallyText(i+1, []); await sleep(T.goldCountry); if (!live()) return; }
  const each = Math.min(450, T.goldStates / w.states.length);
  for (let i = 0; i < w.states.length; i++) {
    const o = w.states[i], lit = w.states.slice(0, i+1);
    litStates(lit.map(x => x.name)); map.setFilter('vis-new',['==',['get','name'],o.name]);
    $('lnMi').textContent = tallyText(w.countries.length, lit); row(o.name, `${o.n} ${o.n===1?'run':'runs'}`);
    await tween(each*.7, k => map.setPaintProperty('vis-new','fill-opacity', reduce ? 0 : .75*Math.sin(Math.PI*k))); await sleep(each*.3); if (!live()) return;
  }
  if (w.places.length) {
    map.getSource('visPlaces').setData({type:'FeatureCollection',features:w.places.map(o => ({type:'Feature',properties:{r:Math.min(26, 9+Math.sqrt(o.n)*2.4)},geometry:{type:'Point',coordinates:[o.lon,o.lat]}}))});
    $('lnMi').textContent = tallyText(w.countries.length, w.states, w.places.length); row(w.places.every(o => o.name) ? 'Towns and counties you ran in' : 'Places you ran in', String(w.places.length), true);
    await tween(T.goldPlaces, k => { map.setPaintProperty('vis-place-glow','circle-opacity',.85*ease(k)); map.setPaintProperty('vis-place','circle-opacity',ease(k)); }); if (!live()) return;
  }
  await sleep(T.goldEnd);
}

/* ---------- special runs: a longer scene of their own (js/yearScenes.js picks them) ----------
   The app has no route line and no mile splits, so the clock runs at the run's average pace. */
let landFill = null;
function dimLand(on) {
  if (!map || !map.getLayer('land') || on === !!landFill) return;
  if (on) { landFill = map.getPaintProperty('land','fill-color'); map.setPaintProperty('land','fill-color','#17302A'); }
  else { map.setPaintProperty('land','fill-color',landFill); landFill = null; }
  ['hsS','hsB'].forEach(l => map.getLayer(l) && map.setLayoutProperty(l,'visibility', !on && state.terrain ? 'visible' : 'none'));
}
function endMoment() { dimLand(false); $('root').classList.remove('ys-moment'); $('mo').className = ''; }
const pulse = (c, k) => map.getSource('reelPulse').setData({type:'FeatureCollection',features:[
  {type:'Feature',properties:{dot:1,r:1,w:0,o:0},geometry:{type:'Point',coordinates:c}},
  {type:'Feature',properties:{r:10+90*ease(k),w:4*(1-k)+.5,o:1-k},geometry:{type:'Point',coordinates:c}},
  {type:'Feature',properties:{r:6+50*ease(Math.min(1,k*1.5)),w:3*(1-k)+.4,o:Math.max(0,1-k*1.5)},geometry:{type:'Point',coordinates:c}}]});
async function specialRun(a, M, live, tween, sleep) {
  const mo = $('mo'), here = [a.lon,a.lat], mi = a.km/MI, race = M.kind === 'marathon', pace = paceMi(a.km,a.sec);
  map.getSource('reelArc').setData(lineF(null)); map.getSource('reelPulse').setData(EMPTY_FC());
  $('moK').textContent = M.tag; $('moT').textContent = townOf(a) || a.name || 'The run';
  $('moD').textContent = dayOf(a.date).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
  $('moClock').textContent = '0:00:00'; $('moMi').textContent = '0.0'; $('moPace').textContent = pace; $('moBar').style.width = '0';
  $('root').classList.add('ys-moment'); mo.className = 'ys-on ys-intro'; dimLand(true);
  map.flyTo({center:here, zoom:10.6, pitch:50, bearing:-14, duration:reduce?0:T.sceneFly-100, essential:true}); await sleep(T.sceneFly + T.sceneIn);
  if (!live()) return;
  // the clock and the miles run together while the camera leans a little round the start
  mo.className = 'ys-on ys-run';
  await tween(T.sceneRun, k => {
    $('moClock').textContent = hms(a.sec*k); $('moMi').textContent = (mi*k).toFixed(1); $('moBar').style.width = (k*100)+'%';
    map.jumpTo({center:here, zoom:10.6, pitch:50, bearing:-14+28*ease(k)});
    pulse(here, (k*3)%1); });
  if (!live()) return;
  // a marathon ends on its time, the longest run on its miles
  $('moFk').textContent = race ? 'Finished' : 'Done'; $('moFin').textContent = race ? hms(a.sec) : mi.toFixed(1) + ' mi';
  $('moSub').textContent = race ? `${mi.toFixed(1)} mi · ${pace} /mi average` : `${hms(a.sec)} · ${pace} /mi`; $('moBadge').textContent = M.tag;
  mo.className = 'ys-on ys-done'; tween(T.sceneEnd, k => pulse(here, k), true);
  await sleep(T.sceneEnd); if (!live()) return;
  endMoment(); map.getSource('reelPulse').setData(EMPTY_FC());
}
function endLine() {
  if (!map) return; clearVis();
  ['glow','clusters','pins','sel'].forEach(l => map.getLayer(l) && map.setLayoutProperty(l,'visibility','visible'));
  lnMarkers.forEach(m => m.remove()); lnMarkers = []; $('ln').classList.remove('ys-on'); $('root').classList.remove('ys-lining');
  if (map.getLayer('reel-done')) { map.setPaintProperty('reel-done','line-width',1.2); map.setPaintProperty('reel-done','line-opacity',.35); map.setLayoutProperty('reel-done','visibility','visible'); }
}

async function playYear() {
  if (state.playing) return;
  if (reduce && hasRecap(recap())) { showDeck($('play')); return; }   // no motion: straight to the cards
  state.playing = true; const tok = ++playToken;
  const live = () => tok === playToken;
  closeCard(); state.month = null; state.sport = 'all';
  document.querySelectorAll('.ys-chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.g==='all'));
  document.querySelectorAll('.ys-mo').forEach(b => b.setAttribute('aria-pressed', false));
  setPlayButton(true);
  setSheet('peek'); $('sheet').classList.add('ys-hidden'); $('hud').classList.add('ys-on'); $('reelStop').classList.add('ys-on'); setSpeed(1); $('reelSpd').classList.add('ys-on'); $('root').classList.add('ys-reeling');
  ensureReel(); clearReel(); ensureVis(); clearVis();
  // a career goes year by year, one year month by month
  const career = year === 'all' && new Set(ACT.map(a => a.y)).size > 1, moments = pickMoments(ACT, HOME, isRun);
  const plan = planReel({ acts:ACT, home:HOME, moments, isRun, key: a => career ? a.y : a.ym });
  // states turn gold as the first run there lands
  const litSet = new Set(), lightUp = list => { const n = litSet.size; for (const a of list) if (isRun(a) && a.pin) { const w = (SPOTS.find(x => x.key === a.spot) || {}).where; if (w) litSet.add(w.name); } if (litSet.size > n) litStates([...litSet]); };
  // The plan is under a minute; a slow phone that falls behind catches up by cutting the next waits short.
  let due = 0, clock = 0, mark = performance.now();
  const keepTime = () => { const n = performance.now(); clock += (n-mark)*SPEED; mark = n; };
  const span = ms => { keepTime(); due += ms; return Math.min(ms, Math.max(ms*.3, due-clock)); };
  const sleep = ms => { const w = span(ms); return new Promise(r => setTimeout(r, reduce ? 0 : w / SPEED)); };
  // `beside` = runs next to something that is already being waited for, so it isn't counted
  const tween = (ms, fn, beside) => new Promise(res => { if (reduce) { fn(1); return res(); } const len = beside ? ms : span(ms); let last = performance.now(), gone = 0;
    const f = now => { if (!live()) return res(); keepTime(); gone += Math.max(0, now-last)*SPEED; last = now; const k = Math.min(1,gone/len); fn(k); k<1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
  map.jumpTo({pitch:0,bearing:0});
  map.flyTo({center:[HOME.lon,HOME.lat],zoom:2.6,pitch:0,bearing:0,duration:reduce?0:T.open-100,essential:true}); await sleep(T.open);
  if (!live()) return;
  map.getSource('spots').setData(spotFeatures([]));
  let cum = 0, prev = null, shown = [];
  const setMiles = v => { $('hudS').textContent = `${Math.round(v/MI).toLocaleString()} mi so far`; };
  for (const p of plan.periods) {
    if (!live()) return;
    const total = p.acts.reduce((t,a)=>t+(a.km||0),0), base = cum;
    $('hudM').textContent = career ? String(p.key) : MONTHS[p.key%12];
    for (let i = 0; i < p.stops.length; i++) {
      const a = p.stops[i], here = [a.lon,a.lat], m = moments.get(a), tag = isRun(a) && a.km >= 42 && a.km <= 43.6 ? 'Marathon distance' : m && m.kind === 'long' ? m.tag : '';
      const share = base + total*(i+1)/p.stops.length, from = cum; cum = share;   // the count climbs by the whole month, not only the stop
      if (plan.scenes.has(a)) {
        $('cap').classList.remove('ys-on'); await specialRun(a, plan.scenes.get(a), live, tween, sleep); if (!live()) return;
        setMiles(cum); lightUp([a]); prev = here; continue;
      }
      const dist = prev ? hav(prev[1],prev[0],a.lat,a.lon) : 0, trip = hav(HOME.lat,HOME.lon,a.lat,a.lon) > 60, far = dist > 400, hop = far ? T.farHop : T.hop;
      // caption card: what it was, when and where, its name, its distance and pace
      const d = dayOf(a.date), pc = paceMi(a.km,a.sec), town = townOf(a), named = placeOf(a) || (town && String(a.name||'').includes(town));
      $('capK').textContent = [tag, d.toLocaleDateString('en-US', career ? {month:'short',day:'numeric',year:'numeric'} : {weekday:'short',month:'short',day:'numeric'}), named ? regionOf(a) : town || regionOf(a)].filter(Boolean).join(' · ');
      $('capT').textContent = a.name || a.sport;
      $('capM').innerHTML = `${a.km?fmtMi(a.km):'—'}<small>MI</small>` + (pc?`<em>${pc} /mi</em>`:'');
      $('cap').classList.remove('ys-on'); void $('cap').offsetWidth; $('cap').classList.add('ys-on');
      // north stays up; trips pull way out, home sits closer and tilts
      map.easeTo({center:here, zoom: far ? 4.2 : trip || dist > 60 ? 6.2 : 9.8, pitch: trip ? 20 : 45, bearing:0, duration: reduce?0:hop, essential:true});
      if (prev && dist > 1.5) { const arc = arcCoords(prev, here); await tween(hop, k => map.getSource('reelArc').setData(lineF(arc.slice(0, Math.max(2, Math.round(ease(k)*arc.length)))))); }
      else await sleep(hop);
      if (!live()) return;
      lightUp([a]); tween(T.pulse, k => pulse(here, k), true);
      await tween(T.pulse, k => setMiles(from + (share-from)*ease(k))); if (!live()) return;
      prev = here; await sleep(T.hold);
    }
    if (!live()) return;
    // the period ends: everything else in it lands together
    cum = base + total; shown = shown.concat(p.acts); lightUp(p.acts); map.getSource('spots').setData(spotFeatures(shown)); setMiles(cum);
    map.getSource('reelArc').setData(lineF(null));
    if (!p.stops.length) await sleep(T.skip);
  }
  if (!live()) return;
  // finale part 1: the whole year at once
  $('cap').classList.remove('ys-on'); clearReel();
  $('hudM').textContent = yearLabel(); $('hudS').textContent = `${Math.round(cum/MI).toLocaleString()} mi · ${ACT.length.toLocaleString()} workouts`;
  map.getSource('reelPulse').setData(EMPTY_FC());
  fitTo(ACT, {duration:reduce?0:1100, pitch:0, bearing:0, padding:{top:190,bottom:190,left:30,right:30}, maxZoom:4.2}); await sleep(T.whole);
  if (!live()) return;
  // finale part 2: all the run miles as one line from a general city centre
  clearReel(); await oneLine(live, tween, sleep);
  if (!live()) return;
  // finale part 3: every country, state and place you ran in, lit in gold
  endLine(); clearReel(); await whereScene(live, tween, sleep);
  if (!live()) return;
  stopPlay();
  showDeck($('play'));   // the recap cards follow the finale
}
/* ---------- recap cards (js/yearDeck.js) ---------- */
const recap = () => recapFor(ACT, (YEARS.all && YEARS.all.activities) || YEAR_LIST.flatMap(y => (YEARS[y] && YEARS[y].activities) || []), year);
function showDeck(from) { const rc = recap(); if (hasRecap(rc)) openDeck(rc, from); }
function syncDeckButton() { const b = $('deckOpen'); if (b) b.hidden = !hasRecap(recap()); }
function stopPlay(quiet) {
  if (!state.playing && !quiet) return; playToken++; state.playing = false;
  $('hud').classList.remove('ys-on'); $('sheet').classList.remove('ys-hidden'); $('cap').classList.remove('ys-on'); $('reelStop').classList.remove('ys-on'); $('reelSpd').classList.remove('ys-on'); setSpeed(1); $('root').classList.remove('ys-reeling');
  endMoment(); endLine(); clearReel();
  // Stopped mid-replay the camera can be at street zoom over empty ground: bring the whole year back into view.
  if (map && (quiet || !fitTo(ACT, {duration:reduce?0:900, pitch:0, bearing:0}))) map.easeTo({pitch:0,bearing:0,duration:reduce?0:600});
  setPlayButton(false);
  if (map) refresh(false);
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
  if (!ACT.length) return;
  const yr = Math.max(...ACT.map(a => +a.date.slice(0,4))); $('calNote').textContent = (year==='all' ? `Each square is a day of ${yr}, your latest year. ` : 'Each square is a day. ') + 'Gold means you trained. Tap one to see where.'; const start = new Date(Date.UTC(yr,0,1)); const lead = start.getUTCDay(); const cal = $('cal'); let h = '';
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
let YEARS = {}, year = null, picked = false, busy = false, stale = false, opener = null;
// y = calendar year, m = month 0-11, ym = months since the first year on screen (the reel walks ym in order).
let YBASE = new Date().getFullYear();
const prep = raw => {
  YBASE = raw.length ? Math.min(...raw.map(a => +a.date.slice(0, 4))) : new Date().getFullYear();
  return raw.filter(a => !isGlitchRun({ ...a, g: grpOf(a.sport) }, isRun)).map((a, i) => { const y = +a.date.slice(0, 4), m = +a.date.slice(5, 7) - 1;
    return { ...a, ts: a.ts > 1e12 ? Math.round(a.ts / 1000) : a.ts, i, g: grpOf(a.sport), y, m, ym: (y - YBASE) * 12 + m, pin: a.lat != null && a.lon != null }; });
};
const yearLabel = () => { if (year !== 'all') return String(year); const ys = ACT.map(a => a.y); const lo = Math.min(...ys), hi = Math.max(...ys); return lo === hi ? String(lo) : lo + '–' + String(hi).slice(2); };
const esc2 = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The years shown as buttons: every year with data on this device, plus this year and last (so a year can be fetched), oldest first. */
let YEAR_LIST = [];
async function loadAll() {
  const thisY = new Date().getFullYear();
  YEAR_LIST = [...new Set([...loadYearsWithData(), thisY - 1, thisY])].sort((x, y) => x - y);
  YEARS = await loadYears(YEAR_LIST);
  const size = y => YEARS[y] ? YEARS[y].activities.length : 0;
  if (year == null || !YEARS[year]) year = size(thisY) >= 10 || !size(thisY - 1) ? thisY : thisY - 1;
  // nothing in this year or last: open on everything there is
  if (!size(year) && size('all') && !picked) year = 'all';
}

/** One year (number) or "all". Used by the page's buttons and the globe's picker. */
function drawYrs() {
  const has = y => YEARS[y] && YEARS[y].activities.length > 0;
  const btn = (k, l, on) => `<button type="button" data-y="${k}" aria-pressed="${on}">${l}</button>`;
  const some = YEAR_LIST.some(has);
  // the page offers every year (an empty one can be fetched); the globe only years that have a pin to show
  const hasPin = y => YEARS[y] && YEARS[y].activities.some(a => a.lat != null && a.lon != null);
  const page = YEAR_LIST.map(y => btn(y, y, String(year) === String(y))).concat(some ? [btn('all', 'All time', year === 'all')] : []).join('');
  const globe = YEAR_LIST.filter(y => hasPin(y) || y === year).map(y => btn(y, y, String(year) === String(y))).concat(hasPin('all') ? [btn('all', 'All time', year === 'all')] : []).join('');
  const g = P('ys-yrs'); if (g) { g.innerHTML = globe; const on = g.querySelector('[aria-pressed=true]'); if (on) g.scrollLeft = on.offsetLeft - g.clientWidth/2 + on.offsetWidth/2; }
  return page;
}
function setYear(y) {
  y = y === 'all' ? 'all' : +y; picked = true;
  if (y === year) return;
  if (state.playing) stopPlay(true);
  year = y; applyYear();
  if (map && !P('ys-root').hidden) refresh(true);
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
  P('ysYears').innerHTML = drawYrs().replace(/<button type="button"/g, '<button type="button" class="ys-year-tab"');
  P('ysYears').onclick = e => { const b = e.target.closest('.ys-year-tab'); if (b) setYear(b.dataset.y); };
  const yi = P('ys-yr'); if (yi) yi.textContent = yearLabel();
  P('ysNumbers').innerHTML = list.length ? [[list.length.toLocaleString(), 'Workouts'], [fmtMi(km), 'Miles'], [fmtHours(sec), 'Hours'], [days.toLocaleString(), 'Days active']]
    .map(s => `<div><b>${s[0]}</b><span>${s[1]}</span></div>`).join('') : '';
  const st = P('ysState'), open = P('ysOpen'), data = YEARS[year] || {};
  let html = '';
  const coros = hasCoros(), thisY = new Date().getFullYear(), fromCoros = list.some(a => a.source === 'coros');
  // COROS can only add to a year it has workouts in, or this year and last
  const askCoros = coros && (year === 'all' || fromCoros || year >= thisY - 1);
  const n = (k, one, many) => `${k.toLocaleString()} ${k === 1 ? one : many}`;
  const others = YEARS.all && YEARS.all.activities.length, get = (label, cls) => `<button type="button" class="sb-btn ${cls}" id="ysGet">${label}</button>`;
  const connect = '<div class="ys-hero-actions"><a class="sb-btn sb-btn-primary" href="settings.html#coros">Connect COROS</a></div>';
  if (!list.length && others && !askCoros) {
    html = `<strong>No ${year} workouts here.</strong> Pick another year above.` + (coros ? '' : ' Connect COROS to add new ones as you go.' + connect);
  } else if (!list.length && !coros) {
    html = '<strong>COROS isn\'t connected.</strong> Connect it and your year shows up here, with a pin for every outdoor workout. Or choose your Strava download below.' + connect;
  } else if (!list.length) {
    html = `<strong>No ${year === 'all' ? '' : year + ' '}workouts on this phone yet.</strong> Ask COROS for your year. It sends date ranges only and takes about a minute.<div class="ys-hero-actions">${get('Get my ' + (year === 'all' ? thisY : year), 'sb-btn-primary')}</div>`;
  } else {
    const say = [], rest = list.length - pins, left = (data.unfetched || []).filter(y => y >= thisY - 1 || year !== 'all');
    const needFromCoros = list.some(a => a.source === 'coros' && !a.pin && a.km && !/indoor|treadmill/i.test(a.sport || ''));
    if (pins) say.push(`${pins.toLocaleString()} of ${n(list.length, 'workout has', 'workouts have')} a start point.` + (!rest || data.needsPlaces || left.length ? '' : rest === 1 ? ' The other one was indoors or had no GPS.' : ' The rest were indoors or had no GPS.'));
    else if (needFromCoros && coros) say.push('<strong>Your workouts are here, but not where they started.</strong> COROS tells us each start point once. Ask for them and they stay on this phone only.');
    else if (needFromCoros) say.push('<strong>Your workouts are here, but not where they started.</strong> Connect COROS again to get each start point.' + connect);
    else if (!data.needsPlaces) say.push('These workouts were indoors or had no GPS, so there\'s nothing to put on the map.');
    if (data.needsPlaces) say.push(`${n(data.needsPlaces, 'workout', 'workouts')} from Strava ${data.needsPlaces === 1 ? 'isn\'t' : 'aren\'t'} on the map yet. Choose your Strava download below to add ${data.needsPlaces === 1 ? 'it' : 'them'}.`);
    if (left.length && coros && pins) say.push(year === 'all' ? `COROS may have more for ${left.join(' and ')}: pick ${left.length === 1 ? 'that year' : 'each year'} above and refresh it.` : `COROS may have more for ${year}: refresh to get all of it.`);
    if (data.partial) say.push('A very busy day was cut off by COROS, so a few workouts may be missing.');
    html = say.join(' ') + (!askCoros ? '' : pins || !needFromCoros ? `<div class="ys-more">${get('Refresh from COROS', 'sb-btn-tertiary')}</div>` : `<div class="ys-hero-actions">${get('Get my places', 'sb-btn-primary')}</div>`);
  }
  st.innerHTML = html;
  open.hidden = !pins; open.disabled = !pins;
  const g = P('ysGet'); if (g) g.onclick = getFromCoros;
  P('ysKeep').hidden = !Object.keys(loadCoords().items).length;
  renderOlder();
}

/** The Strava card: what's already here, and what choosing the download does. */
function renderOlder() {
  const store = loadStrava(), sm = stravaSummary(store), when = d => d.slice(0, 4), all = YEARS.all || {};
  P('ysOlderText').textContent = !sm.count
    ? 'COROS only goes back to when you got the watch. Your Strava download fills in the years before it, places included. The workouts save to your private account; where they started stays on this phone.'
    : `${sm.count.toLocaleString()} Strava ${sm.count === 1 ? 'activity is' : 'activities are'} here, ${when(sm.from) === when(sm.to) ? 'from ' + when(sm.from) : 'from ' + when(sm.from) + ' to ' + when(sm.to)}. ` +
      (all.needsPlaces ? 'Choose the same download once on this phone to put them on the map. Nothing counts twice.' : 'Got a newer download? Choose it and only the new ones are added.');
  P('ysZip').textContent = sm.count && !all.needsPlaces ? 'Choose a newer .zip' : 'Choose your Strava .zip';
}

function renderPagePlaces() {
  const host = P('ysPlaces'), groups = new Map();
  for (const s of SPOTS) { const pl = placeLabel(s), k = (pl.near ? 'Near ' : 'In ') + pl.name; if (!groups.has(k)) groups.set(k, { name: k, spots: 0, n: 0, km: 0 }); const g = groups.get(k); g.spots++; g.n += s.acts.length; g.km += s.acts.reduce((t, a) => t + (a.km || 0), 0); }
  const rows = [...groups.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  P('ysPlacesWrap').hidden = !rows.length;
  host.innerHTML = rows.map(g => `<div class="ys-placerow"><b>${g.n}</b><span>${esc2(g.name)}<br><small>${fmtMi(g.km)} mi · ${g.spots} start point${g.spots > 1 ? 's' : ''}</small></span></div>`).join('');
}

async function addStrava(file) {
  if (!file) return;
  if (busy) { toast('COROS is still sending your year. Choose your download once it finishes.'); return; }
  busy = true;
  const btn = P('ysZip'), wait = P('ysZipWait'), res = P('ysZipResult'), bar = P('ysZipBar');
  btn.disabled = true; res.hidden = true; wait.hidden = false; bar.removeAttribute('value'); P('ysZipText').textContent = 'Opening your download…';
  let text;
  try {
    const { ingestStrava } = await import('./stravaIngest.js');
    const got = await ingestStrava([file], { onProgress: ({ done, total }) => { bar.max = Math.max(1, total); bar.value = done; P('ysZipText').textContent = total ? `Reading ${done.toLocaleString()} of ${total.toLocaleString()} workouts` : 'Reading your download…'; } });
    if (!got.activities.length) text = 'There were no activities in that file. Choose the .zip that Strava emails you, without opening it first.';
    else {
      year = 'all'; await loadAll(); applyYear();   // show the whole career right away
      const s = stravaSummary({ acts: Object.fromEntries(got.activities.map(a => [a.k, a])) }), y0 = s.from.slice(0, 4), y1 = s.to.slice(0, 4), k = got.stats.placed;
      text = `${s.count.toLocaleString()} ${s.count === 1 ? 'activity' : 'activities'} read, ${y0 === y1 ? 'from ' + y0 : 'from ' + y0 + ' to ' + y1}. ` +
        (!k ? 'None of them had a start point.' : got.placesSaved ? `${k.toLocaleString()} ${k === 1 ? 'has' : 'have'} a start point, kept on this phone only.` : 'This phone is out of space, so their places weren\'t saved.') +
        (ACT.some(a => a.source === 'coros') ? ' Anything COROS already had is counted once.' : '') + (got.stats.unreadable ? ` ${got.stats.unreadable} ${got.stats.unreadable === 1 ? 'file' : 'files'} couldn't be read.` : '');
      toast('Your Strava years are in.', { type: 'success' });
    }
  } catch (e) { text = /zip|out of space/i.test(e?.message || '') ? e.message : friendlyError(e, 'read that download'); }
  finally { busy = false; btn.disabled = false; wait.hidden = true; res.textContent = text || ''; res.hidden = !text; renderOlder(); btn.focus({ preventScroll: true }); catchUp(); }
}

async function getFromCoros() {
  if (busy) return; busy = true;
  const btn = P('ysGet'); if (btn) { btn.disabled = true; btn.textContent = 'Asking COROS…'; }
  try {
    const fetchYear = year === 'all' ? new Date().getFullYear() : year;
    const res = await refreshYearActivities({ year: fetchYear, onProgress: p => { const b = P('ysGet'); if (b && p && p.total) b.textContent = `Asking COROS… ${p.done} of ${p.total}`; } });
    await loadAll(); if (!YEARS[year]) YEARS[year] = res;
    applyYear();
    toast(res.activities.some(a => a.lat != null) ? 'Your year is on the map.' : 'COROS sent your workouts but no start points.', { type: 'success' });
  } catch (e) {
    toast(friendlyError(e, 'get your year from COROS'), { type: 'error' });
    const b = P('ysGet'); if (b) { b.disabled = false; b.textContent = 'Try again'; }
  } finally { busy = false; catchUp(); }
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
  closeDeck(); root.hidden = true; document.documentElement.classList.remove('ys-open');
  idleStop(); if (map) { closeCard(); if (state.playing) stopPlay(true); }
  if (opener && opener.focus) opener.focus({ preventScroll: true });
  catchUp();
}
addEventListener('keydown', e => { if (e.key === 'Escape' && !P('ys-root').hidden && !deckOpen()) closeGlobe(); });
addEventListener('resize', () => { if (!P('ys-root').hidden) { drawStars(); if (map) map.resize(); } });

P('ysOpen').onclick = openGlobe;
P('ysForget').onclick = async () => {
  const ok = await sbConfirm('Remove the start points saved on this phone? Your workouts stay. The map stays empty until you get places from COROS, or choose your Strava download, again.', { title: 'Remove saved places', confirmLabel: 'Remove', danger: true });
  if (!ok) return;
  clearYearCoords(); closeGlobe();
  await loadAll(); applyYear(); toast('Saved places removed from this phone.');
};

P('ysZip').onclick = () => P('ysZipInput').click();
P('ysZipInput').onchange = async e => { const f = e.target.files[0]; await addStrava(f); e.target.value = ''; };
// The account's copy of the Strava history may be newer than this phone's (imported or removed somewhere else).
// It waits while the globe is open or something is loading, so nobody's view changes under them.
async function catchUp() {
  if (!stale || busy || !P('ys-root').hidden) return;
  stale = false; forgetStravaPlaces(loadStrava().acts); await loadAll(); applyYear();
}
const redraw = () => { stale = true; catchUp(); };
addEventListener(STRAVA_EVENT, redraw);

loadAll().then(applyYear).then(syncStrava).catch(e => { P('ysState').textContent = 'Couldn\'t read your year on this phone.'; console.warn(e); });
