/* ==========================================
   Southbound — Year in sports (year-sports.html)

   The globe is the page. It is on screen from the first moment and never
   leaves: a panel beside it (under it on a phone) picks a year or all time,
   lights up every place from that time, shows the numbers, and lists every
   run. Pointing at a run marks its spot; picking it flies there.
   Drawn on the device from bundled public-domain data (data/yearmap):
   no tile server, so nothing tells an outside service where you ran.
   Start points come from js/yearSportsData.js (device-only; never synced).
   The panel's list logic is js/yearRuns.js, its look css/yearPanel.css.
   Ideas for the recap (totals, days, hours, biggest day) come from how
   free "year in sport" tools present a year; no code was copied.
========================================== */
import { loadYears, loadYearsWithData, refreshYearActivities, hasCoros } from "./yearSportsData.js";
import { clearYearCoords, forgetStravaPlaces, loadCoords } from "./yearCoords.js";
import { LN_START, gcArc, citiesReached, totalRunMiles } from "./yearLine.js";
import { recapFor, hasRecap, openDeck, wireDeck, deckOpen, closeDeck } from "./yearDeck.js";
import { isGlitchRun, stateAt, whereYouRan, tallyText, pickMoments, placeOf } from "./yearScenes.js";
import { T, planReel, pickCities } from "./yearReel.js";
import { findRuns, monthTotals, monthName, gatherLights, PAGE } from "./yearRuns.js";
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

let NAMED = [], ACT = [], SPOTS = [], SPOT = new Map(), GEO = {}, HOME = null;
// what the panel is showing. spot / day narrow the list of runs; pick = the run that is marked on the globe
const state = { sport:'run', month:null, spot:null, day:null, pick:null, view:'stats', q:'', sort:'new', playing:false, terrain:true, framed:false };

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
  SPOTS = [...by.values()]; SPOT = by; whereCache.clear();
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
    const s = SPOT.get(k), cnt = {run:0,walk:0,other:0};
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
let map, ready = false;
function hsSource(h, png) { return h ? { type:'image', url:GEO_BASE+png, coordinates:h.corners_lonlat_tl_tr_br_bl } : null; }
function buildMap() {
  const style = {
    version: 8,
    projection: { type: 'globe' },
    sky: { 'atmosphere-blend': ['interpolate',['linear'],['zoom'],0,1,5,1,7,0], 'sky-color':'#10261D', 'horizon-color':'#2E5A45', 'fog-color':'#0F2019', 'sky-horizon-blend':.4, 'horizon-fog-blend':.6, 'fog-ground-blend':.3 },
    sources: {
      land:{type:'geojson',data:GEO.land}, countries:{type:'geojson',data:GEO.countries}, states:{type:'geojson',data:GEO.states},
      water:{type:'geojson',data:GEO.water},
      spots:{type:'geojson',data:EMPTY_FC(),cluster:true,clusterRadius:46,clusterMaxZoom:13,
        clusterProperties:{ runs:['+',['get','n']], km:['+',['get','km']], r:['+',['get','r']], w:['+',['get','w']], o:['+',['get','o']] }}
    },
    layers: [
      {id:'ocean',type:'background',paint:{'background-color':'#0B1A14'}},
      {id:'land',type:'fill',source:'land',paint:{'fill-color':['interpolate',['linear'],['zoom'],0,'#264A3A',4,'#2F5A45',6.3,'#35634D',8,'#D9D0BB',9,'#E8DFCB'],'fill-antialias':true}},
      {id:'land-edge',type:'line',source:'land',paint:{'line-color':['interpolate',['linear'],['zoom'],0,'#8FB79A',6.3,'#8FB79A',8,'#8A7A5A'],'line-opacity':['interpolate',['linear'],['zoom'],0,.35,6,.7],'line-width':['interpolate',['linear'],['zoom'],0,.6,8,1.2]}}
    ],
  };
  const sB = hsSource(GEO.hsB,'hillshade-bham-2x.webp'), sS = hsSource(GEO.hsS,'hillshade-us-south.webp');
  if (sS) { style.sources.hsS = sS; style.layers.push({id:'hsS',type:'raster',source:'hsS',paint:{'raster-opacity':['interpolate',['linear'],['zoom'],6.3,0,8,state.terrain?.95:0,9.6,state.terrain?.95:0,10.4,0],'raster-fade-duration':0}}); }
  if (sB) { style.sources.hsB = sB; style.layers.push({id:'hsB',type:'raster',source:'hsB',paint:{'raster-opacity':['interpolate',['linear'],['zoom'],9,0,10.4,state.terrain?1:0,12.2,state.terrain?.9:0,14.2,state.terrain?.22:0,17,state.terrain?.12:0],'raster-fade-duration':0}}); }
  style.layers.push(
    {id:'water-fill',type:'fill',source:'water',filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':['interpolate',['linear'],['zoom'],0,'#0B1A14',6.3,'#173B34',8,'#355B57'],'fill-opacity':['interpolate',['linear'],['zoom'],0,0,4,.9]}},
    {id:'water-line',type:'line',source:'water',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#4E7A73','line-opacity':['interpolate',['linear'],['zoom'],3,0,6,.8],'line-width':['interpolate',['linear'],['zoom'],4,.4,10,1.6]}},
    {id:'countries',type:'line',source:'countries',paint:{'line-color':['interpolate',['linear'],['zoom'],0,'#C9AD84',6.3,'#C9AD84',8,'#6B4A2D'],'line-opacity':.75,'line-width':['interpolate',['linear'],['zoom'],0,.7,6,1.5]}},
    {id:'states',type:'line',source:'states',paint:{'line-color':['interpolate',['linear'],['zoom'],2,'#C9AD84',6.3,'#C9AD84',8,'#8A5A3B'],'line-opacity':['interpolate',['linear'],['zoom'],2,0,3.5,.5,6,.8],'line-width':['interpolate',['linear'],['zoom'],3,.5,8,1.3],'line-dasharray':[3,2]}},
    {id:'glow',type:'circle',source:'spots',minzoom:BUBBLES,filter:['!',['has','point_count']],paint:{'circle-radius':['interpolate',['linear'],['zoom'],4,10,12,28],'circle-color':'#D2AD62','circle-opacity':['interpolate',['linear'],['zoom'],8,.18,13,.05],'circle-blur':1}},
    {id:'clusters',type:'symbol',source:'spots',minzoom:BUBBLES,filter:['has','point_count'],layout:{'icon-image':['concat','cl-',['get','runs'],'-',['get','r'],'-',['get','w']],'icon-allow-overlap':true,'icon-ignore-placement':true,'icon-size':1}},
    {id:'pins',type:'symbol',source:'spots',minzoom:BUBBLES,filter:['!',['has','point_count']],layout:{'icon-image':['concat','pin-',['get','grp'],'-',['get','n']],'icon-anchor':'bottom','icon-allow-overlap':true,'icon-ignore-placement':true,'symbol-sort-key':['-',0,['get','n']]}}
  );
  map = new maplibregl.Map({
    container:'ys-map', style, center:[-40,22], zoom:globeZoom(22)-.2, minZoom:0.2, maxZoom:17, maxPitch:62,
    attributionControl:false, renderWorldCopies:false, fadeDuration:0, canvasContextAttributes:{antialias:true}, dragRotate:true, pitchWithRotate:true,
    dragPan:{linearity:.22, deceleration:2100, maxSpeed:2600}, touchPitch:true, doubleClickZoom:true
  });
  // the replay's speed button also speeds up the camera (SPEED is 1 outside a replay)
  for (const fn of ['easeTo','flyTo','fitBounds']) { const go = map[fn].bind(map); map[fn] = (a, o, e) => fn === 'fitBounds' ? go(a, o && o.duration ? { ...o, duration:o.duration/SPEED } : o, e) : go(a && a.duration ? { ...a, duration:a.duration/SPEED } : a, o); }
  map.addControl(new maplibregl.ScaleControl({maxWidth:90,unit:'imperial'}),'top-left');
  map.addControl(new maplibregl.AttributionControl({compact:true, customAttribution:'Natural Earth · Terrain: AWS Open Data (USGS, NASA)'}), 'bottom-left');
  map.on('styleimagemissing', e => makeImage(e.id));
  map.setPadding(viewPad());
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
  ready = true; $('nogl').hidden = true; ensureVis(); ensureLights();
  const over = (layer, on, off) => { map.on('mousemove', layer, on); map.on('mouseleave', layer, off); };
  for (const n of ['clusters','pins']) over(n, () => map.getCanvas().style.cursor = 'pointer', () => map.getCanvas().style.cursor = '');
  over('light-hit', e => { if (state.playing) return; map.getCanvas().style.cursor = 'pointer'; tip(e.point, LIGHTS[e.features[0].properties.i]); }, () => { map.getCanvas().style.cursor = ''; tip(null); });
  map.on('click', e => {
    if (state.playing) return;
    const at = layers => map.queryRenderedFeatures(e.point, { layers })[0];
    const c = at(['clusters']), p = at(['pins']), l = at(['light-hit']); idleStop(); idleArm(); tip(null);
    if (p) openSpot(p.properties.key, true);
    else if (c) map.getSource('spots').getClusterExpansionZoom(c.id ?? c.properties.cluster_id).then(z => { state.framed = false; map.easeTo({ center:c.geometry.coordinates, zoom:Math.min(z+.15, 15.5), padding:viewPad(), duration:reduce?0:900, essential:true }); });
    else if (l && LIGHTS[l.properties.i]) { clearPick(); frame(LIGHTS[l.properties.i].acts, { max:AREA }); }
    else { const spot = state.spot; clearPick(); if (spot) { state.spot = null; drawRuns(); } }
  });
  map.on('movestart', e => { if (e.originalEvent) { state.framed = false; idleStop(); idleArm(); } });
  map.on('moveend', updateLabels); map.on('idle', updateLabels); map.on('zoom', () => { clearTimeout(lt); lt = setTimeout(updateLabels, 120); });
  $('stage').classList.add('ys-in');
  // the map credit folds to its "i" where the globe has little room
  if (innerWidth < 820) { const c = $('map').querySelector('.maplibregl-ctrl-attrib'); if (c) { c.classList.remove('maplibregl-compact-show'); c.removeAttribute('open'); } }
  arrive(); $('play').hidden = !HOME;
  const a = state.pick != null && ROWS.find(x => x.id === state.pick); if (a) pickRun(a);   // picked before the globe was drawn
}
let lt;

/* ---------- labels: towns drawn as HTML so no glyph server is needed ---------- */
const ABBR = {Alberta:'AB'};
'Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY,District of Columbia DC,British Columbia BC,Ontario ON,Quebec QC'
  .split(',').forEach(t => { ABBR[t.slice(0,-3)] = t.slice(-2); });
function updateLabels() {
  const host = $('labels'); const z = map.getZoom();
  host.innerHTML = '';
  if (z < 4.2) return;
  const R = room(), rects = [pickPin, hoverPin].filter(Boolean).map(m => { const p = map.project(m.getLngLat()); return [p.x-120, p.y-106, p.x+120, p.y+10]; });
  const minPop = z<5 ? 1.5e6 : z<6.5 ? 3e5 : z<8 ? 6e4 : z<10 ? 1.2e4 : 0;
  const cand = GEO.places.features.filter(f => (f.properties.pop||0) >= minPop).sort((a,b)=>(b.properties.pop||0)-(a.properties.pop||0));
  const b = map.getBounds(); let n = 0;
  const size = f => f.layer.id === 'clusters' ? Math.min(15+Math.sqrt(f.properties.runs)*2.9, 46) : 0;
  const bubbles = z < BUBBLES || state.playing ? [] : map.queryRenderedFeatures({ layers:['clusters','pins'] }).map(f => { const p = map.project(f.geometry.coordinates), r = size(f); return r ? { x:p.x, y:p.y, r } : { x:p.x, y:p.y-18, r:20 }; });
  for (const f of cand) {
    const [lo,la] = f.geometry.coordinates;
    if (lo<b.getWest()-.1||lo>b.getEast()+.1||la<b.getSouth()-.1||la>b.getNorth()+.1) continue;
    const p = map.project([lo,la]), on = bubbles.find(q => Math.hypot(q.x-p.x, q.y-p.y-12) < q.r+12); if (on) { p.x = on.x; p.y = on.y+on.r-2; } if (p.x<R.l+30||p.x>R.r-30||p.y<R.t+30||p.y>R.b-24) continue;
    const name = f.properties.name; const w = name.length*7.4+8, h = 16; const r = [p.x-w/2,p.y-h/2,p.x+w/2,p.y+h/2];
    if (rects.some(q => r[0]<q[2]&&r[2]>q[0]&&r[1]<q[3]&&r[3]>q[1])) continue;
    rects.push(r);
    const el = document.createElement('div'); el.className = 'ys-plabel'+((f.properties.pop||0)>4e5?' ys-big':'')+(z<7.2?' ys-lite':''); el.textContent = name;
    el.style.left = p.x+'px'; el.style.top = (p.y+12)+'px'; host.appendChild(el);
    if (++n > 26) break;
  }
}

/* ---------- the room the globe has: beside the panel, or above it on a phone ---------- */
const WIDE = matchMedia('(min-width:820px),(orientation:landscape) and (min-width:560px)');
function viewPad() {
  if (state.playing) return { top:0, left:0, right:0, bottom:0 };
  const sh = $('sheet');
  return WIDE.matches ? { top:0, left:0, right:sh.offsetWidth+16, bottom:0 }
    : { top:56, left:0, right:0, bottom:sh.dataset.s === 'low' ? $('head').offsetHeight : sh.offsetHeight };
}
const room = () => { const p = viewPad(); return { l:0, t:Math.max(p.top, 56), r:innerWidth-p.right, b:innerHeight-p.bottom }; };
/** The zoom that shows the whole planet in that room, with `lat` in the middle. */
function globeZoom(lat) { const r = room(); return Math.log2(Math.max(120, Math.min(r.r-r.l, r.b-r.t))*.96*Math.PI*Math.cos(lat*Math.PI/180)/512); }

/* ---------- camera moves ---------- */
/**
 * Puts a list of workouts in the middle of the room. Without `max` it stays far enough out that it is still a globe;
 * with it, it goes in close (a town, a run). A list spread over more than a continent shows the whole planet.
 */
function frame(list, { max = null, ms = 1600 } = {}) {
  if (!ready) return false; idleStop(); idleArm();
  const pts = list.filter(a => a.pin), home = HOME || { lon:-95, lat:36 }, go = (center, zoom) => map.flyTo({ center, zoom, padding:viewPad(), pitch:0, bearing:0, curve:1.3, duration:reduce?0:ms, essential:true });
  state.framed = max == null;
  let w = 180, e = -180, s = 90, n = -90; for (const a of pts) { w = Math.min(w, a.lon); e = Math.max(e, a.lon); s = Math.min(s, a.lat); n = Math.max(n, a.lat); }
  if (!pts.length || e-w > 75 || n-s > 55) { go([home.lon, 24], globeZoom(24)); return pts.length > 0; }
  const r = room(), lat = (s+n)/2, fit = px => 360*px*.78/512, cos = Math.cos(lat*Math.PI/180);
  const close = Math.log2(Math.min(fit(r.r-r.l)/Math.max(e-w, .004), fit(r.b-r.t)*cos/Math.max(n-s, .004)));
  go([(w+e)/2, lat], Math.min(close, max ?? globeZoom(lat) + (WIDE.matches ? .95 : .8))); return true;
}
/** The replay's own framing (the panel is away, its captions are over the map). */
function fitTo(list, opts) {
  const pts = list.filter(a=>a.pin); if (!pts.length) return false;
  const b = new maplibregl.LngLatBounds(); pts.forEach(a => b.extend([a.lon,a.lat]));
  map.fitBounds(b, Object.assign({maxZoom:11.5, duration:reduce?0:1600, essential:true}, opts||{})); return true;
}
/** The page opens: the planet turns to where you run, then the places light up. */
function arrive() {
  const list = filtered(), lon = HOME ? HOME.lon : -95;
  setGlow(0); drawMap(list);
  if (!HOME) { map.jumpTo({ center:[lon, 28], zoom:globeZoom(28), padding:viewPad() }); idleArm(); return; }
  map.jumpTo({ center:[lon-75, 12], zoom:globeZoom(12)-.25, padding:viewPad() });
  frame(list, { ms:2600 }); setTimeout(() => glow(filtered(), true), reduce ? 0 : 1500);
}
function goGlobe() {
  if (state.playing) stopPlay(true);
  reset(); refresh(false);
  idleStop(); state.framed = true;
  map.flyTo({ center:[HOME ? HOME.lon : -95, 24], zoom:globeZoom(24), padding:viewPad(), pitch:0, bearing:0, duration:reduce?0:1800, essential:true });
  glow(filtered(), true); idleArm();
}
$('btnGlobe').onclick = () => ready && goGlobe();
$('btnTerrain').onclick = e => {
  state.terrain = !state.terrain; e.currentTarget.setAttribute('aria-pressed', state.terrain); if (!ready) return;
  if (map.getLayer('hsS')) map.setPaintProperty('hsS','raster-opacity',['interpolate',['linear'],['zoom'],6.3,0,8,state.terrain?.95:0,9.6,state.terrain?.95:0,10.4,0]);
  if (map.getLayer('hsB')) map.setPaintProperty('hsB','raster-opacity',['interpolate',['linear'],['zoom'],9,0,10.4,state.terrain?1:0,12.2,state.terrain?.9:0,14.2,state.terrain?.22:0,17,state.terrain?.12:0]);
};

/* ---------- the glow: every place from the time on screen, lit from home outward ----------
   From far out a place is a light and its state is gold. Closer in (BUBBLES) the lights give way to counted bubbles and pins. */
const BUBBLES = 5;
const FILL = v => ['interpolate',['linear'],['zoom'],5.5,v,7.5,0];
let LIGHTS = [], glowRAF = 0;
function ensureLights() {
  if (map.getSource('lights')) return;
  map.addSource('lights', { type:'geojson', data:EMPTY_FC() });
  const add = (id, paint) => map.addLayer({ id, type:'circle', source:'lights', maxzoom:6.4, paint }, 'glow');
  add('light-halo', { 'circle-color':'#F1D48A', 'circle-blur':1, 'circle-radius':0 });
  add('light-core', { 'circle-color':'#FFF6DC', 'circle-blur':.15, 'circle-radius':0 });
  add('light-hit', { 'circle-color':'#000', 'circle-opacity':0, 'circle-radius':16 });
}
/** k 0..1: how far the light has spread. Each light has its own start (t), nearest to home first. */
function setGlow(k) {
  const s = ['max',0,['min',1,['/',['-',k*1.4,['get','t']],.4]]], burst = Math.sin(Math.PI*k), far = v => ['interpolate',['linear'],['zoom'],4.9,v,6.1,0];
  map.setPaintProperty('light-halo','circle-radius',['*',['get','r'],['+',.35,['*',.65+burst*.5,s]]]); map.setPaintProperty('light-halo','circle-opacity',far(['*',.72,s]));
  map.setPaintProperty('light-core','circle-radius',['*',['get','c'],s]); map.setPaintProperty('light-core','circle-opacity',far(s));
  const on = Math.min(1, k*1.6);
  map.setPaintProperty('vis-state','fill-opacity',FILL(.24*on+.3*burst)); map.setPaintProperty('vis-glow','line-opacity',.8*on); map.setPaintProperty('vis-edge','line-opacity',.95*on);
}
/** Puts a list on the map: lights and gold states from far out, bubbles and pins close in. */
function drawMap(list) {
  if (!ready) return;
  map.getSource('spots').setData(spotFeatures(list));
  const at = new Map(); for (const a of list) if (a.pin && SPOT.has(a.spot)) { if (!at.has(a.spot)) at.set(a.spot, { ...SPOT.get(a.spot), acts:[] }); at.get(a.spot).acts.push(a); }
  LIGHTS = gatherLights([...at.values()], hav);
  const away = LIGHTS.map(l => hav(HOME.lat, HOME.lon, l.lat, l.lon)), top = Math.max(1, ...away);
  map.getSource('lights').setData({ type:'FeatureCollection', features:LIGHTS.map((l, i) => ({ type:'Feature', properties:{ i, t:Math.sqrt(away[i]/top), r:Math.min(44, 15+Math.sqrt(l.acts.length)*1.7), c:Math.min(5.5, 2.4+Math.sqrt(l.acts.length)*.16) }, geometry:{ type:'Point', coordinates:[l.lon, l.lat] } })) });
  litStates([...new Set([...at.values()].map(s => s.where && s.where.name).filter(Boolean))]);
}
function glow(list, animate) {
  if (!ready || state.playing) return;
  drawMap(list); cancelAnimationFrame(glowRAF);
  if (reduce || !animate) { setGlow(1); return; }
  const t0 = performance.now(), step = now => { if (state.playing) return; const k = Math.min(1, Math.max(0, now-t0)/1500); setGlow(k); if (k < 1) glowRAF = requestAnimationFrame(step); };
  setGlow(0); glowRAF = requestAnimationFrame(step);
}
/** The replay draws its own story: bubbles at every zoom, no lights. */
function reelMap(on) {
  cancelAnimationFrame(glowRAF); setGlow(1);
  ['light-halo','light-core','light-hit'].forEach(l => map.setLayoutProperty(l,'visibility', on ? 'none' : 'visible'));
  ['glow','clusters','pins'].forEach(l => map.setLayerZoomRange(l, on ? 0 : BUBBLES, 24));
}

/* ---------- a mark on the globe: thin line, slow ripple, and what it is ---------- */
const AREA = 6.3;   // how close a tapped place is shown: its counted bubbles, still on the green globe
const NEAR = 5.9;   // how close a picked run is shown: its town and the ones around it
/** The counted bubbles step back while one run is marked. */
const quiet = on => ready && ['clusters','pins'].forEach(l => map.setPaintProperty(l, 'icon-opacity', on ? .38 : 1));
let hovered = null, hoverPin = null, pickPin = null, revealT = 0, landsAt = 0;
function pin(at, title, sub, cls) {
  const el = document.createElement('div'); el.className = 'ys-mark ' + cls;
  el.innerHTML = '<i></i><i></i><u></u><span><b></b><em></em></span>'; el.querySelector('b').textContent = title; el.querySelector('em').textContent = sub;
  return new maplibregl.Marker({ element:el, anchor:'center' }).setLngLat([at.lon, at.lat]).addTo(map);
}
const dayText = (a, o = { month:'short', day:'numeric', year:'numeric' }) => dayOf(a.date).toLocaleDateString('en-US', o);
const runPin = (a, cls) => pin(a, a.name || a.sport, [dayText(a), a.km ? fmtMi(a.km)+' mi' : ''].filter(Boolean).join(' · '), cls);
function unhover() { clearTimeout(revealT); hovered = null; $('root').classList.remove('ys-hovering'); if (hoverPin) { hoverPin.remove(); hoverPin = null; } }
/** Pointing at a run marks its spot. If the spot is round the back or off the edge, the globe turns to it. */
function hover(a) {
  if (hovered === a) return; unhover(); if (!a || !a.pin || !ready || state.playing) return;
  hovered = a; idleStop(); if (state.pick === a.id) return;
  hoverPin = runPin(a, 'ys-soft'); $('root').classList.add('ys-hovering'); updateLabels();
  revealT = setTimeout(() => {
    if (hovered !== a || performance.now() < landsAt) return; const c = map.getCenter(), z = map.getZoom(), km = hav(c.lat, c.lng, a.lat, a.lon), p = map.project([a.lon, a.lat]), r = room();
    if ((z > 6 || km < 7000) && p.x > r.l+40 && p.x < r.r-40 && p.y > r.t+64 && p.y < r.b-14) return;
    map.easeTo({ center:[a.lon, a.lat], zoom:z > 6 && km > 120 ? globeZoom(a.lat)+1 : z, padding:viewPad(), duration:reduce?0:900, essential:true });
  }, 260);
}
function clearPick() {
  unhover(); if (pickPin) { pickPin.remove(); pickPin = null; quiet(false); } state.pick = null;
  const on = $('runs').querySelector('[aria-current]'); if (on) on.removeAttribute('aria-current');
}
/** Picking a run: its mark stays, and the globe flies down to where it started. */
function pickRun(a) {
  clearPick(); state.pick = a.id; markRow(a.id); if (!ready || !a.pin) return;
  state.framed = false; idleStop(); pickPin = runPin(a, 'ys-hard');
  quiet(true);
  // already close to it: stay that close, and just go over
  const c = map.getCenter(), z = map.getZoom(), zoom = z > NEAR && hav(c.lat, c.lng, a.lat, a.lon) < 80 ? Math.min(z, 13) : NEAR, ms = reduce ? 0 : 1900;
  landsAt = performance.now()+ms+100;
  map.flyTo({ center:[a.lon, a.lat], zoom, padding:viewPad(), pitch:0, bearing:0, curve:1.35, duration:ms, essential:true });
}
function markRow(id) { const b = [...$('runs').querySelectorAll('.ys-run')].find(x => x.dataset.id === String(id)); if (b) b.setAttribute('aria-current', 'true'); }
function tip(p, l) {
  const t = $('tip'); if (!p || !l) { t.classList.remove('ys-on'); return; }
  t.textContent = `${placeText(l.spot)} · ${l.acts.length.toLocaleString()} ${noun(l.acts.length)}`; t.style.transform = `translate(${p.x}px,${p.y}px)`; t.classList.add('ys-on');
}

/* ---------- words ---------- */
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const noun = n => state.sport === 'run' ? (n === 1 ? 'run' : 'runs') : n === 1 ? 'workout' : 'workouts';
const placeText = s => { const p = placeLabel(s); return (p.near ? 'Near ' : '') + p.name.replace(/, $/, ''); };
/** "Birmingham, AL": the town a workout started in, or the state when no town is close. */
const whereCache = new Map();
function whereText(a) {
  if (!a.pin || !SPOT.has(a.spot)) return '';
  const own = placeOf(a), k = own ? own+a.spot : a.spot; if (whereCache.has(k)) return whereCache.get(k);
  const town = townOf(a), region = regionOf(a), t = town && region && town !== region ? `${town}, ${ABBR[region] || region}` : town || region;
  whereCache.set(k, t); return t;
}

/** The state and country in full, so a search for either finds it. */
const countryText = a => { const w = (SPOT.get(a.spot) || {}).where; return w ? `${w.name} ${({ US:'United States USA', CA:'Canada', MX:'Mexico' })[w.country] || w.country}` : ''; };

/* ---------- the panel ---------- */
let panelBound = false;
function buildPanel() {
  if (panelBound) return; panelBound = true;
  $('year').onchange = e => { if (e.target.value) setYear(e.target.value); };
  $('allTime').onclick = () => { if (year !== 'all') return setYear('all'); reset(); refresh(true); };
  $('chips').innerHTML = ['run','all','walk','other'].map(k => `<button type="button" class="ys-chip" data-g="${k}">${k === 'all' ? 'All sports' : `<span class="ys-dot" style="background:${GROUPS[k].color}"></span>${k === 'other' ? 'Other' : GROUPS[k].label}`}</button>`).join('');
  $('chips').onclick = e => { const b = e.target.closest('.ys-chip'); if (!b) return; state.sport = b.dataset.g; narrow(); };
  $('months').innerHTML = MONTHS.map((m,i) => `<button type="button" class="ys-mo" data-m="${i}" aria-pressed="false" aria-label="${m}"><i style="height:4px"></i><span>${m[0]}</span></button>`).join('');
  $('months').onclick = e => { const b = e.target.closest('.ys-mo'); if (!b) return; const m = +b.dataset.m; state.month = state.month===m ? null : m; narrow(); };
  $('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { setView(b.dataset.v); setSheet('half'); } };
  $('tabs').onkeydown = e => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; e.preventDefault(); setView(state.view === 'stats' ? 'runs' : 'stats'); $('tab-'+state.view).focus(); };
  $('reelStop').onclick = () => stopPlay();
  $('reelSpd').onclick = () => setSpeed(SPEED === 4 ? 1 : SPEED * 2);
  $('play').onclick = () => state.playing ? stopPlay() : playYear();
  wireDeck(); $('deckOpen').onclick = () => showDeck($('deckOpen'));
  // the list: point at a run to mark it, pick it to fly there
  const row = e => { const b = e.target.closest('.ys-run'); return b && ROWS.find(a => String(a.id) === b.dataset.id); };
  $('runs').addEventListener('pointerover', e => { if (e.pointerType === 'mouse') hover(row(e)); });
  $('runs').addEventListener('pointerleave', unhover);
  $('runs').addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) hover(row(e)); });
  $('runs').addEventListener('focusout', unhover);
  $('runs').onclick = e => { const a = row(e); if (a) pickRun(a); };
  let qt = 0; $('q').oninput = () => { clearTimeout(qt); qt = setTimeout(() => { state.q = $('q').value; clearPick(); drawRuns(); }, 120); };
  $('sort').onchange = () => { state.sort = $('sort').value; drawRuns(); };
  $('only').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.k === 'month') { state.month = null; narrow(); } else if (b.dataset.k === 'day') { clearPick(); closeDay(); refresh(true); } else { state.spot = null; clearPick(); drawRuns(); if (ready) frame(filtered()); } $('tab-runs').focus({ preventScroll:true }); };
  $('sheetBody').addEventListener('scroll', fillRuns, { passive:true });
  dragSheet();
}
/** A day on the calendar can switch to all sports to show a rest-from-running day; closing it switches back. */
function closeDay() { state.day = null; if (state.was) { state.sport = state.was; state.was = null; } }
/** Back to everything: no month, spot, day, search or marked run. */
function reset() { clearPick(); closeDay(); state.spot = state.month = null; state.q = ''; $('q').value = ''; }
/** A filter changed: the numbers, the list and the glow follow it. */
function narrow() { clearPick(); state.spot = state.day = state.was = null; refresh(true); }
function setView(v) {
  state.view = v; $('root').dataset.view = v; clearPick();
  for (const k of ['stats','runs']) { const on = k === v, t = $('tab-'+k); t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $('v-'+k).hidden = !on; }
  $('sheetBody').scrollTop = 0; if (v === 'runs') drawRuns();
}

/* ---------- every run, in the panel ---------- */
let ROWS = [], shownRows = 0, lastHead = '', totals = new Map();
function drawRuns() {
  const list = filtered(), base = list.filter(a => (!state.spot || a.spot === state.spot) && (!state.day || a.date === state.day));
  $('tab-runs').textContent = list.length ? `All ${list.length.toLocaleString()} ${noun(list.length)}` : 'All runs';
  if (state.view !== 'runs') return;
  ROWS = findRuns(base, { q:state.q, sort:state.sort, where:a => `${whereText(a)} ${countryText(a)}` }); shownRows = 0; lastHead = ''; totals = monthTotals(ROWS);
  const chip = (k, t) => `<button type="button" data-k="${k}" aria-label="Stop showing only ${esc(t)}">${esc(t)}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>`;
  const spot = state.spot && SPOT.get(state.spot);
  $('only').innerHTML = (spot ? chip('spot', `${base.length.toLocaleString()} started at this spot, ${placeText(spot).replace(/^Near/, 'near')}`) : '') + (state.day ? chip('day', dayText({ date:state.day }, { month:'long', day:'numeric', year:'numeric' })) : '') + (state.month != null ? chip('month', MONTHS[state.month]) : '');
  $('runs').innerHTML = ROWS.length ? '' : `<p class="ys-note">${state.q ? `Nothing matches "${esc(state.q)}".` : `No ${noun(2)} here.`}</p>`;
  moreRuns(); fillRuns(); if (state.pick != null) markRow(state.pick);
}
/** Keeps a screenful of rows ready below the ones in view. */
function fillRuns() {
  if (state.view !== 'runs') return; const b = $('sheetBody');
  while (shownRows < ROWS.length && b.scrollHeight - b.scrollTop - b.clientHeight < 700) moreRuns();
}
function moreRuns() {
  if (state.view !== 'runs' || shownRows >= ROWS.length) return;
  let h = '';
  for (const a of ROWS.slice(shownRows, shownRows+PAGE)) {
    const d = dayOf(a.date), pc = a.g === 'run' ? paceMi(a.km, a.sec) : '', head = state.sort === 'long' ? '' : monthName(a.date), yr = state.sort === 'long' ? ` ${a.y}` : '';
    if (head && head !== lastHead) { const t = totals.get(a.date.slice(0,7)); h += `<h3 class="ys-mhead">${head}<span>${t.n} · ${fmtMi(t.km)} mi</span></h3>`; lastHead = head; }
    h += `<button type="button" class="ys-run${a.pin ? '' : ' ys-nopin'}" data-id="${esc(a.id)}"><span class="ys-d">${d.toLocaleDateString('en-US',{weekday:'short'})}<em>${d.toLocaleDateString('en-US',{month:'short',day:'numeric'})}</em></span>
      <span class="ys-w"><b>${esc(a.name || a.sport)}${yr ? `<small>${yr}</small>` : ''}</b><span>${[a.pin ? esc(whereText(a)) || 'On the globe' : 'No place on the globe', a.sec ? fmtDur(a.sec) : '', pc ? pc+' /mi' : ''].filter(Boolean).join(' · ')}</span></span>
      <span class="ys-m">${a.km ? fmtMi(a.km) : '—'}<small>MI</small></span></button>`;
  }
  $('runs').insertAdjacentHTML('beforeend', h); shownRows += PAGE;
}
/** A pin on the map: the list shows what started right there. */
function openSpot(key, fly) {
  const s = SPOT.get(key); if (!s) return;
  setView('runs'); state.spot = key; state.day = null; state.q = ''; $('q').value = ''; setSheet('half'); drawRuns();
  if (!ready) return; state.framed = false; state.pick = 'spot'; pickPin = pin(s, placeText(s), `${ROWS.length.toLocaleString()} ${noun(ROWS.length)} from here`, 'ys-hard');
  if (fly) map.easeTo({ center:[s.lon, s.lat], zoom:Math.max(map.getZoom(), 10), padding:viewPad(), duration:reduce?0:900, essential:true });
}
/** A day on the calendar: its workouts in the list, its first start on the globe. */
function openDay(date, acts) {
  if (!acts.some(a => state.sport === 'all' || a.g === state.sport)) { state.was = state.was || state.sport; state.sport = 'all'; }
  if (state.month != null && acts[0].m !== state.month) state.month = null;
  refresh(false); setView('runs'); state.day = date; state.spot = null; state.q = ''; $('q').value = ''; setSheet('half'); drawRuns();
  const a = [...ROWS].sort((x, y) => (y.km||0)-(x.km||0)).find(x => x.pin); if (a) pickRun(a);
}

/* ---------- numbers ---------- */
function renderStatic() {
  const L = filtered();
  $('has').hidden = !ACT.length; if (!ACT.length) return;
  const at = new Map(); for (const a of filtered()) if (a.pin && SPOT.has(a.spot)) { if (!at.has(a.spot)) at.set(a.spot, { ...SPOT.get(a.spot), acts:[] }); at.get(a.spot).acts.push(a); }
  const spots = [...at.values()], groups = new Map();
  for (const s of spots) { const k = placeText(s); if (!groups.has(k)) groups.set(k, { name:k, spots:0, acts:[] }); const g = groups.get(k); g.spots++; g.acts.push(...s.acts); }
  const list = [...groups.values()].sort((a,b)=>b.acts.length-a.acts.length);
  $('places').innerHTML = list.slice(0,8).map((g,i) => `<button type="button" class="ys-pl" data-i="${i}"><span class="ys-n">${g.acts.length.toLocaleString()}</span><span class="ys-t"><b>${esc(g.name)}</b><span>${fmtMi(g.acts.reduce((t,a)=>t+(a.km||0),0))} mi · ${g.spots} start point${g.spots>1?'s':''}</span></span><svg viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg></button>`).join('');
  $('places').previousElementSibling.hidden = !list.length; $('places').previousElementSibling.textContent = state.sport === 'run' ? 'Where you ran' : 'Where you started';
  $('places').onclick = e => { const b = e.target.closest('.ys-pl'); if (!b) return; clearPick(); frame(list[+b.dataset.i].acts, { max:AREA }); };
  const regions = new Set(), countries = new Set(); for (const s of spots) if (s.where) { regions.add(s.where.name); countries.add(s.where.country); }
  const home = spots.slice().sort((a,b)=>b.acts.length-a.acts.length)[0], far = home && spots.map(s => ({ s, d:hav(home.lat,home.lon,s.lat,s.lon) })).sort((a,b)=>b.d-a.d)[0];
  const longest = L.filter(a=>a.km).sort((a,b)=>b.km-a.km)[0], sum = (of) => { const m = new Map(); L.forEach(a => m.set(of(a), (m.get(of(a))||0)+(a.km||0))); return [...m].sort((a,b)=>b[1]-a[1])[0]; };
  const many = year === 'all' && new Set(L.map(a => a.y)).size > 1, top = sum(a => many ? a.y : a.m);
  const sorted = [...new Set(L.map(a=>a.date))].sort(); let best = sorted.length ? 1 : 0, cur = 1;
  for (let i=1;i<sorted.length;i++) { cur = Math.round((dayOf(sorted[i])-dayOf(sorted[i-1]))/864e5) === 1 ? cur+1 : 1; best = Math.max(best, cur); }
  const s1 = n => n === 1 ? '' : 's';
  $('hlT').textContent = many ? 'All of it in a line' : 'The year in a line';
  $('hl').innerHTML = [
    regions.size && ['Places lit', `${regions.size} state${s1(regions.size)} or province${s1(regions.size)}${countries.size > 1 ? ` · ${countries.size} countries` : ''}`],
    far && far.d > 1 && ['Farthest from home', `${placeText(far.s).replace('Near ', '')} · ${Math.round(far.d/MI).toLocaleString()} mi away`],
    longest && ['Longest', `${fmtMi(longest.km)} mi · ${dayText(longest, many ? undefined : { month:'short', day:'numeric' })}`],
    top && top[1] && [many ? 'Biggest year' : 'Biggest month', `${many ? top[0] : MONTHS[top[0]]} · ${fmtMi(top[1])} mi`],
    best && ['Longest streak', `${best} day${s1(best)} in a row`],
    home && ['Most-used start point', `${home.acts.length} time${s1(home.acts.length)}, ${placeText(home).replace('Near', 'near')}`]
  ].filter(Boolean).map(r => `<div><span>${r[0]}</span><b>${esc(r[1])}</b></div>`).join('');
}

/** Everything that depends on the year and the filters. show = light it up again and bring it into view. */
function refresh(show) {
  if (state.sport !== 'all' && !ACT.some(a => a.g === state.sport) && ACT.length) state.sport = ACT.some(isRun) ? 'run' : 'all';
  const list = filtered(), has = new Set(ACT.map(a => a.g));
  for (const c of $('chips').children) { c.setAttribute('aria-pressed', c.dataset.g === state.sport); c.hidden = c.dataset.g !== 'all' && !has.has(c.dataset.g); }
  $('chips').hidden = has.size < 2;
  const byM = Array(12).fill(0); ACT.forEach(a => { if (state.sport === 'all' || a.g === state.sport) byM[a.m] += a.km||0; }); const mx = Math.max(...byM, 1);
  for (const b of $('months').children) { const i = +b.dataset.m; b.querySelector('i').style.height = Math.max(3, byM[i]/mx*46)+'px'; b.setAttribute('aria-pressed', state.month===i); b.classList.toggle('ys-dim', state.month!=null && state.month!==i); }
  const km = list.reduce((t,a)=>t+(a.km||0),0), sec = list.reduce((t,a)=>t+(a.sec||0),0), days = new Set(list.map(a=>a.date)).size, pins = list.filter(a=>a.pin).length, off = list.length-pins;
  $('stats').hidden = !ACT.length; $('stats').classList.toggle('ys-long', km/MI >= 9999.5);
  $('stats').innerHTML = [[list.length.toLocaleString(), noun(list.length)],[fmtMi(km),'Miles'],[fmtHours(sec),'Hours'],[days.toLocaleString(),'Days']].map(s=>`<div class="ys-stat"><b>${s[0]}</b><span>${s[1]}</span></div>`).join('');
  $('statNote').textContent = (state.month != null ? `Showing ${MONTHS[state.month]} only. ` : '') + `${pins.toLocaleString()} of ${list.length.toLocaleString()} ${noun(list.length)} on the globe.` + (!off || (YEARS[year] && YEARS[year].needsPlaces) ? '' : ` The other${off===1?'':` ${off.toLocaleString()}`} had no GPS start.`);
  const tot = {}; ACT.forEach(a => tot[a.sport] = (tot[a.sport]||0)+1);
  const top = Object.entries(tot).sort((a,b)=>b[1]-a[1]), mxn = top.length ? top[0][1] : 1;
  $('sports').innerHTML = top.map(([s,n]) => `<div class="ys-sp"><span>${esc(s)}</span><div><i style="width:${n/mxn*100}%;background:${PIN_COL[grpOf(s)]}"></i></div><b>${n.toLocaleString()}</b></div>`).join('');
  renderStatic(); drawRuns(); syncDeckButton(); $('play').hidden = !HOME || !ready; setPlayButton(state.playing);
  if (!ACT.length && !WIDE.matches && $('sheet').dataset.s === 'low') setSheet('half'); else sizePanel();
  if (!ready || state.playing) return;
  glow(list, show); if (show) frame(list);
}

/* ---------- the panel on a phone: half the screen, or just its top, so the globe is never covered ---------- */
function setSheet(s) {
  const sh = $('sheet'), was = sh.dataset.s; sh.dataset.s = s; sh.style.transform = '';
  $('grab').setAttribute('aria-expanded', s === 'half'); $('grab').setAttribute('aria-label', s === 'half' ? 'Make the panel smaller' : 'Make the panel bigger');
  sizePanel(); if (was !== s && ready && !state.playing && !WIDE.matches) { if (state.framed) frame(filtered(), { ms:500 }); else map.easeTo({ padding:viewPad(), duration:reduce?0:400 }); }
}
/** The panel's size, for the styles that sit beside it, and the folded part out of reach of the keyboard. */
function sizePanel() {
  const low = !WIDE.matches && $('sheet').dataset.s === 'low'; $('sheetBody').inert = low; $('tabs').inert = low;
  const r = $('root').style; r.setProperty('--low', $('head').offsetHeight+'px'); r.setProperty('--under', (WIDE.matches ? 0 : viewPad().bottom)+'px'); r.setProperty('--beside', (WIDE.matches ? $('sheet').offsetWidth+16 : 0)+'px');
}
function dragSheet() {
  const sh = $('sheet'), g = $('grab'); let y0 = 0, t0 = 0, base = 0, moving = false, dragged = false;
  const full = () => sh.offsetHeight - $('head').offsetHeight;
  g.addEventListener('pointerdown', e => { if (WIDE.matches) return; moving = true; dragged = false; y0 = e.clientY; t0 = performance.now(); base = sh.dataset.s === 'low' ? full() : 0; g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', e => { if (!moving || (!dragged && Math.abs(e.clientY-y0) < 6)) return; dragged = true; sh.classList.add('ys-dragging'); sh.style.transform = `translateY(${Math.min(Math.max(base+e.clientY-y0, 0), full())}px)`; });
  const end = e => { if (!moving) return; moving = false; sh.classList.remove('ys-dragging'); if (!dragged) return;
    const dy = e.clientY-y0, v = dy/Math.max(1, performance.now()-t0), at = base+dy; setSheet(v < -.35 ? 'half' : v > .35 ? 'low' : at < full()/2 ? 'half' : 'low'); };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  g.onclick = () => { if (dragged) { dragged = false; return; } setSheet(sh.dataset.s === 'half' ? 'low' : 'half'); };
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
  const s = best ? null : SPOT.get(a.spot);
  return best || (s && s.near && s.nearKm < 30 ? s.near.name : null);
}
const regionOf = a => ((SPOT.get(a.spot) || {}).where || {}).name || '';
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
  ['glow','clusters','pins'].forEach(l => map.setLayoutProperty(l,'visibility','none'));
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
  add({id:'vis-state',type:'fill',source:'visFill',filter:NONE,paint:{'fill-color':'#E9C778','fill-opacity':FILL(.24)}});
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
  ['glow','clusters','pins','reel-done'].forEach(l => map.setLayoutProperty(l,'visibility','none'));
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
  ['glow','clusters','pins'].forEach(l => map.getLayer(l) && map.setLayoutProperty(l,'visibility','visible'));
  lnMarkers.forEach(m => m.remove()); lnMarkers = []; $('ln').classList.remove('ys-on'); $('root').classList.remove('ys-lining');
  if (map.getLayer('reel-done')) { map.setPaintProperty('reel-done','line-width',1.2); map.setPaintProperty('reel-done','line-opacity',.35); map.setLayoutProperty('reel-done','visibility','visible'); }
}

async function playYear() {
  if (state.playing || !ready || !HOME) return;
  if (reduce && hasRecap(recap())) { showDeck($('play')); return; }   // no motion: straight to the cards
  state.playing = true; const tok = ++playToken;
  const live = () => tok === playToken;
  clearPick(); idleStop(); state.back = { sport:state.sport, month:state.month }; state.month = null; state.sport = 'all';   // the replay tells the whole story; the filter comes back after
  setPlayButton(true);
  $('sheet').classList.add('ys-hidden'); $('sheet').inert = true; map.setPadding({top:0,left:0,right:0,bottom:0}); reelMap(true); $('hud').classList.add('ys-on'); $('reelStop').classList.add('ys-on'); setSpeed(1); $('reelSpd').classList.add('ys-on'); $('root').classList.add('ys-reeling');
  ensureReel(); clearReel(); ensureVis(); clearVis();
  // a career goes year by year, one year month by month
  const career = year === 'all' && new Set(ACT.map(a => a.y)).size > 1, moments = pickMoments(ACT, HOME, isRun);
  const plan = planReel({ acts:ACT, home:HOME, moments, isRun, key: a => career ? a.y : a.ym });
  // states turn gold as the first run there lands
  const litSet = new Set(), lightUp = list => { const n = litSet.size; for (const a of list) if (isRun(a) && a.pin) { const w = (SPOT.get(a.spot) || {}).where; if (w) litSet.add(w.name); } if (litSet.size > n) litStates([...litSet]); };
  // The plan is under a minute; a slow phone that falls behind catches up by cutting the next waits short.
  let due = 0, clock = 0, mark = performance.now();
  const keepTime = () => { const n = performance.now(); clock += (n-mark)*SPEED; mark = n; };
  const span = ms => { keepTime(); due += ms; return Math.min(ms, Math.max(ms*.3, due-clock)); };
  const sleep = ms => { const w = span(ms); return new Promise(r => setTimeout(r, reduce ? 0 : w / SPEED)); };
  // `beside` = runs next to something that is already being waited for, so it isn't counted
  const tween = (ms, fn, beside) => new Promise(res => { if (reduce) { fn(1); return res(); } const len = beside ? ms : span(ms); let last = performance.now(), gone = 0;
    const f = now => { if (!live()) return res(); keepTime(); gone += Math.max(0, now-last)*SPEED; last = now; const k = Math.min(1,gone/len); fn(k); k<1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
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
  stopPlay();   // back to the lit globe; the recap cards are one button away
}
/* ---------- recap cards (js/yearDeck.js) ---------- */
const recap = () => recapFor(ACT, (YEARS.all && YEARS.all.activities) || YEAR_LIST.flatMap(y => (YEARS[y] && YEARS[y].activities) || []), year);
function showDeck(from) { const rc = recap(); if (hasRecap(rc)) openDeck(rc, from); }
function syncDeckButton() { const b = $('deckOpen'); if (b) b.hidden = !hasRecap(recap()); }
function stopPlay(quiet) {
  if (!state.playing) return; playToken++; state.playing = false;
  $('hud').classList.remove('ys-on'); $('sheet').classList.remove('ys-hidden'); $('sheet').inert = false; $('cap').classList.remove('ys-on'); $('reelStop').classList.remove('ys-on'); $('reelSpd').classList.remove('ys-on'); setSpeed(1); $('root').classList.remove('ys-reeling');
  endMoment(); endLine(); clearReel();
  reelMap(false); setPlayButton(false);
  if (state.back) Object.assign(state, state.back); state.back = null; sizePanel(); setTimeout(() => { if (document.activeElement === document.body) $('play').focus({ preventScroll:true }); }, 500);
  // Stopped mid-replay the camera can be at street zoom over empty ground: bring everything back into view.
  if (!quiet) refresh(true); catchUp();
}

/* ---------- left alone, the globe drifts: a slow sway around what's lit, or a full turn when nothing is ---------- */
let idleT = 0, idleRAF = 0, idleOn = false;
function idleStop() { idleOn = false; cancelAnimationFrame(idleRAF); clearTimeout(idleT); }
function idleArm() {
  idleStop(); if (reduce) return;
  idleT = setTimeout(() => {
    if (!ready || document.hidden || state.playing || deckOpen() || state.pick || hovered || map.isMoving() || map.getZoom() > globeZoom(30) + 1.3) return idleArm();
    tip(null); idleOn = true; const t0 = performance.now(), c0 = map.getCenter(), lit = LIGHTS.length;
    const step = now => { if (!idleOn) return; const t = now-t0, soft = Math.min(1, t/4000, (60000-t)/4000); if (t > 60000) return idleStop();   // a minute, then it rests (battery)
     
      map.jumpTo({ center:[lit ? c0.lng + 9*soft*Math.sin(t/8000) : c0.lng + soft*t*.005, c0.lat] }); idleRAF = requestAnimationFrame(step); };
    idleRAF = requestAnimationFrame(step);
  }, 5000);
}
['mousedown','touchstart','wheel','keydown','mousemove'].forEach(ev => addEventListener(ev, () => { idleStop(); idleArm(); }, {passive:true}));

function renderYear() {
  // calendar
  const byDay = new Map(); ACT.forEach(a => { if(!byDay.has(a.date)) byDay.set(a.date, []); byDay.get(a.date).push(a); });
  if (!ACT.length) return;
  const yr = Math.max(...ACT.map(a => +a.date.slice(0,4))); $('calNote').textContent = (year==='all' ? `Each square is a day of ${yr}, your latest year. ` : 'Each square is a day. ') + 'Gold means you trained. Tap one to see it.'; const cal = $('cal'); let h = '', first = true;
  for (let q = 0; q < 12; q += 4) {   // four months to a row, so a square is big enough to tap
    const from = Date.UTC(yr,q,1), lead = new Date(from).getUTCDay(), days = (Date.UTC(yr,q+4,1)-from)/864e5; let names = '';
    h += `<div class="ys-calr" style="grid-template-columns:repeat(19,1fr)">`;
    for (let d=0; d<days; d++) { const dt = new Date(from+d*864e5), k = dt.toISOString().slice(0,10), L = byDay.get(k), km = L ? L.reduce((t,a)=>t+(a.km||0),0) : 0, col = Math.floor((d+lead)/7)+1, at = `grid-area:${(d+lead)%7+2}/${col}`;
      if (dt.getUTCDate() === 1) names += `<span style="grid-area:1/${col}/2/span 4">${MONTHS[dt.getUTCMonth()]}</span>`;
      const say = dt.toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'UTC'});
      h += L ? `<button type="button" class="${km > 12 ? 'ys-on' : km > 4 ? 'ys-l2' : 'ys-l1'}" data-d="${k}" style="${at}" tabindex="${first ? 0 : -1}" aria-label="${say}, ${L.length} workout${L.length>1?'s':''}"></button>` : `<i style="${at}"></i>`; if (L) first = false; }
    h += names+'</div>';
  }
  cal.innerHTML = h;
  // one Tab stop; the arrow keys walk the days you trained
  cal.onkeydown = e => { const step = { ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1 }[e.key]; if (!step) return; const all = [...cal.querySelectorAll('button')], to = all[all.indexOf(document.activeElement)+step]; e.preventDefault(); if (to) { document.activeElement.tabIndex = -1; to.tabIndex = 0; to.focus(); } };
  cal.onclick = e => { const b = e.target.closest('button[data-d]'); if (b && byDay.get(b.dataset.d)) openDay(b.dataset.d, byDay.get(b.dataset.d)); };
  // hours (America/Chicago)
  const hr = Array(24).fill(0); const fm = new Intl.DateTimeFormat('en-US',{hour:'numeric',hour12:false});
  ACT.forEach(a => { if (a.ts) hr[(+fm.format(new Date(a.ts*1000)))%24]++; });
  const mx = Math.max(...hr), top = hr.indexOf(mx);
  for (const x of [$('hours').previousElementSibling, $('hours'), $('hoursNote')]) x.hidden = !mx; if (!mx) return;
  $('hours').innerHTML = hr.map((n,i) => `<i class="${i===top?'ys-top':''}" style="height:${Math.max(3,n/mx*100)}%" title="${i}:00"></i>`).join('');
  const lab = i => (i%12||12)+(i<12?' AM':' PM');
  const early = hr.slice(4,8).reduce((a,b)=>a+b,0), late = hr.slice(17,24).reduce((a,b)=>a+b,0), tot = hr.reduce((a,b)=>a+b,0);
  $('hoursNote').textContent = `Most starts: ${lab(top)} (${mx} workouts). ${Math.round(early/tot*100)}% began before 8 AM, ${Math.round(late/tot*100)}% after 5 PM.`;
}



/* ==========================================
   What the panel shows, and where it comes from
========================================== */
const P = id => document.getElementById(id);
let YEARS = {}, year = null, busy = false, stale = false;
// y = calendar year, m = month 0-11, ym = months since the first year on screen (the reel walks ym in order).
let YBASE = new Date().getFullYear();
const prep = raw => {
  YBASE = raw.length ? Math.min(...raw.map(a => +a.date.slice(0, 4))) : new Date().getFullYear();
  return raw.filter(a => !isGlitchRun({ ...a, g: grpOf(a.sport) }, isRun)).map((a, i) => { const y = +a.date.slice(0, 4), m = +a.date.slice(5, 7) - 1;
    return { ...a, ts: a.ts > 1e12 ? Math.round(a.ts / 1000) : a.ts, i, g: grpOf(a.sport), y, m, ym: (y - YBASE) * 12 + m, pin: a.lat != null && a.lon != null }; });
};
const yearLabel = () => { if (year !== 'all') return String(year); if (!ACT.length) return ''; const ys = ACT.map(a => a.y); const lo = Math.min(...ys), hi = Math.max(...ys); return lo === hi ? String(lo) : lo + '–' + String(hi).slice(2); };
const sizeOf = y => YEARS[y] ? YEARS[y].activities.length : 0;

/** The years in the dropdown: every year with data on this device, plus this year and last (so a year can be fetched). */
let YEAR_LIST = [];
async function loadAll() {
  const thisY = new Date().getFullYear();
  YEAR_LIST = [...new Set([...loadYearsWithData(), thisY - 1, thisY])].sort((x, y) => x - y);
  YEARS = await loadYears(YEAR_LIST);
  if (year == null || !YEARS[year]) year = 'all';   // the page opens on everything there is
}

/** The dropdown (newest first, with how many runs each year holds) and the All time button beside it. */
function drawPicker() {
  const runs = y => YEARS[y].activities.filter(a => grpOf(a.sport) === 'run' && !isGlitchRun({ ...a, g: 'run' }, isRun)).length, n = y => runs(y) ? `${runs(y).toLocaleString()} ${runs(y) === 1 ? 'run' : 'runs'}` : sizeOf(y) ? `${sizeOf(y)} workouts` : 'nothing yet';
  $('year').innerHTML = `<option value="" ${year === 'all' ? 'selected' : ''} disabled>Pick a year</option>` + [...YEAR_LIST].reverse().map(y => `<option value="${y}" ${String(year) === String(y) ? 'selected' : ''}>${y}  ·  ${n(y)}</option>`).join('');
  $('year').parentElement.classList.toggle('ys-on', year !== 'all');
  $('allTime').setAttribute('aria-pressed', year === 'all');
}
function setYear(y) {
  y = y === 'all' ? 'all' : +y; if (y === year) return;
  if (state.playing) stopPlay(true);
  year = y; P('ysZipResult').hidden = true; $('sheetBody').scrollTop = 0; applyYear();
}

/** One year (number) or "all" goes on the globe. quiet = the data changed underneath: nothing moves, and what's open stays open. */
async function applyYear({ quiet = false } = {}) {
  const had = Boolean(HOME);
  ACT = prep((YEARS[year] && YEARS[year].activities) || []); SPOTS = []; SPOT = new Map(); HOME = null;
  const rows = shownRows, top = $('sheetBody').scrollTop; if (!quiet) reset();
  drawPicker(); $('yr').textContent = yearLabel(); renderPage(); renderYear();
  if (!GEO.places) { refresh(false); try { await ensureGeo(); } catch { return; } }
  buildSpots(); refresh(!quiet || (!had && Boolean(HOME)));
  if (quiet && state.view === 'runs') { while (shownRows < Math.min(rows, ROWS.length)) moreRuns(); $('sheetBody').scrollTop = top; }
}

/** What's missing, and the one button that brings it in. It sits on top of the panel while the globe has nothing to show. */
function renderPage() {
  const list = ACT, pins = list.filter(a => a.pin).length, st = P('ysState'), data = YEARS[year] || {};
  const coros = hasCoros(), thisY = new Date().getFullYear(), fromCoros = list.some(a => a.source === 'coros');
  // COROS can only add to a year it has workouts in, or this year and last
  const askCoros = coros && (year === 'all' || fromCoros || year >= thisY - 1);
  const n = (k, one, many) => `${k.toLocaleString()} ${k === 1 ? one : many}`, span = year === 'all' ? '' : year + ' ';
  const get = (label, gold) => `<button type="button" class="ys-btn${gold ? ' ys-gold' : ''}" id="ysGet">${label}</button>`, connect = gold => `<a class="ys-btn${gold ? ' ys-gold' : ''}" href="settings.html#coros">Connect COROS</a>`, zip = gold => `<button type="button" class="ys-btn${gold ? ' ys-gold' : ''}" data-zip>Choose your Strava .zip</button>`;
  let html = '', need = true;
  if (!list.length && sizeOf('all') && !askCoros) {
    html = `<strong>No ${span}workouts here.</strong> Pick another year, or All time.`;
  } else if (!list.length && !coros) {
    html = `<strong>Bring in your runs and this globe lights up.</strong> Connect COROS, or choose your Strava download. Every place you started a run gets a light.<div class="ys-btns">${zip(true)}${connect()}</div>`;
  } else if (!list.length) {
    html = `<strong>No ${span}workouts on this device yet.</strong> COROS can send them. It gets date ranges only and takes about a minute.<div class="ys-btns">${get(year === 'all' ? 'Get my workouts' : `Get my ${year}`, true)}${sizeOf('all') ? '' : zip()}</div>`;
  } else {
    const say = [], rest = list.length - pins, left = (data.unfetched || []).filter(y => y >= thisY - 1 || year !== 'all');
    const needFromCoros = list.some(a => a.source === 'coros' && !a.pin && a.km && !/indoor|treadmill/i.test(a.sport || ''));
    let btn = '';
    if (pins) say.push(`${pins.toLocaleString()} of ${n(list.length, 'workout has', 'workouts have')} a start point.` + (!rest || data.needsPlaces || left.length ? '' : rest === 1 ? ' The other one was indoors or had no GPS.' : ' The rest were indoors or had no GPS.'));
    else if (needFromCoros) { say.push('<strong>Your workouts are here, but not where they started,</strong> so nothing is lit yet. ' + (coros ? 'COROS tells us each start point once. It stays on this device only.' : 'Connect COROS again to get each start point.')); btn = coros ? get('Get my places', true) : connect(true); }
    else if (!data.needsPlaces) say.push('These workouts were indoors or had no GPS, so there\'s nothing to light up.');
    if (data.needsPlaces) { say.push(`<strong>${n(data.needsPlaces, 'workout', 'workouts')} from Strava ${data.needsPlaces === 1 ? 'isn\'t' : 'aren\'t'} on the globe yet.</strong> Choose your Strava download once on this device to light ${data.needsPlaces === 1 ? 'it' : 'them'} up.`); btn += zip(!btn); }
    if (left.length && coros && pins) say.push(`COROS may have more for ${year === 'all' ? left.join(' and ') : year}: refresh to get all of it.`);
    if (data.partial) say.push('A very busy day was cut off by COROS, so a few workouts may be missing.');
    need = !pins || data.needsPlaces > 0;
    if (askCoros && !btn.includes('ysGet')) btn += get('Refresh from COROS');
    html = say.join(' ') + (btn ? `<div class="ys-btns">${btn}</div>` : '');
  }
  st.innerHTML = html; (need ? $('need') : $('stateHome')).append(st);
  const g = P('ysGet'); if (g) { g.onclick = getFromCoros; g.disabled = busy; }
  const z = st.querySelector('[data-zip]'); if (z) { z.onclick = () => P('ysZipInput').click(); z.disabled = busy; }
  P('ysKeep').hidden = !Object.keys(loadCoords().items).length;
  renderOlder();
}

/** The Strava part of "Your data": what's already here, and what choosing the download does. */
function renderOlder() {
  const store = loadStrava(), sm = stravaSummary(store), when = d => d.slice(0, 4), all = YEARS.all || {};
  P('ysOlderText').textContent = !sm.count
    ? 'COROS only goes back to when you got the watch. Your Strava download fills in the years before it, places included. The workouts save to your private account; where they started stays on this device.'
    : `${sm.count.toLocaleString()} Strava ${sm.count === 1 ? 'activity is' : 'activities are'} here, ${when(sm.from) === when(sm.to) ? 'from ' + when(sm.from) : 'from ' + when(sm.from) + ' to ' + when(sm.to)}. ` +
      (all.needsPlaces ? 'Choose the same download once on this device to put them on the globe. Nothing counts twice.' : 'Got a newer download? Choose it and only the new ones are added.');
  P('ysZip').textContent = sm.count && !all.needsPlaces ? 'Choose a newer .zip' : 'Choose your Strava .zip'; P('ysZip').disabled = busy;
}

async function addStrava(file) {
  if (!file) return;
  if (busy) { toast('COROS is still sending your year. Choose your download once it finishes.'); return; }
  busy = true;
  const btn = P('ysZip'), wait = P('ysZipWait'), res = P('ysZipResult'), bar = P('ysZipBar');
  btn.disabled = true; res.hidden = true; wait.hidden = false; setSheet('half'); $('sheetBody').scrollTop = 0; bar.removeAttribute('value'); P('ysZipText').textContent = 'Opening your download…';
  let text;
  try {
    const { ingestStrava } = await import('./stravaIngest.js');
    const got = await ingestStrava([file], { onProgress: ({ done, total }) => { bar.max = Math.max(1, total); bar.value = done; P('ysZipText').textContent = total ? `Reading ${done.toLocaleString()} of ${total.toLocaleString()} workouts` : 'Reading your download…'; } });
    if (!got.activities.length) text = 'There were no activities in that file. Choose the .zip that Strava emails you, without opening it first.';
    else {
      year = 'all'; await loadAll(); await applyYear();   // show the whole career right away
      const s = stravaSummary({ acts: Object.fromEntries(got.activities.map(a => [a.k, a])) }), y0 = s.from.slice(0, 4), y1 = s.to.slice(0, 4), k = got.stats.placed;
      text = `${s.count.toLocaleString()} ${s.count === 1 ? 'activity' : 'activities'} read, ${y0 === y1 ? 'from ' + y0 : 'from ' + y0 + ' to ' + y1}. ` +
        (!k ? 'None of them had a start point.' : got.placesSaved ? `${k.toLocaleString()} ${k === 1 ? 'has' : 'have'} a start point, kept on this device only.` : 'This device is out of space, so their places weren\'t saved.') +
        (ACT.some(a => a.source === 'coros') ? ' Anything COROS already had is counted once.' : '') + (got.stats.unreadable ? ` ${got.stats.unreadable} ${got.stats.unreadable === 1 ? 'file' : 'files'} couldn't be read.` : '');
      toast('Your Strava years are in.', { type: 'success' });
    }
  } catch (e) { text = /zip|out of space/i.test(e?.message || '') ? e.message : friendlyError(e, 'read that download'); }
  finally { busy = false; btn.disabled = false; wait.hidden = true; res.textContent = text || ''; res.hidden = !text; renderPage(); $('sheetBody').scrollTop = 0; catchUp(); }
}

/** All time asks for this year, and for last year too while this device hasn't got the whole of it. */
function yearsToAsk() {
  const now = new Date().getFullYear(); if (year !== 'all') return [year];
  const last = YEARS[now - 1] || { activities: [] }, whole = last.fetchedAt && last.fetchedAt >= +new Date(now, 0, 1) && !(last.unfetched || []).length;
  const noPlace = last.activities.some(a => a.source === 'coros' && a.lat == null && a.km) && !last.activities.some(a => a.source === 'coros' && a.lat != null);
  return whole && !noPlace ? [now] : [now - 1, now];
}
async function getFromCoros() {
  if (busy) return; busy = true;
  const say = t => { const b = P('ysGet'); if (b) { b.disabled = true; b.textContent = t; } }; say('Asking COROS…');
  let error = null, got = [];
  try { for (const y of yearsToAsk()) { const res = await refreshYearActivities({ year: y, onProgress: p => { if (p && p.total) say(`Getting ${y}… ${p.done} of ${p.total}`); } }); got = got.concat(res.activities); } }
  catch (e) { error = e; }
  finally { busy = false; }
  await loadAll(); await applyYear({ quiet: Boolean(HOME) });
  if (error) { toast(friendlyError(error, 'get your workouts from COROS'), { type: 'error' }); const b = P('ysGet'); if (b) b.textContent = 'Try again'; }
  else toast(got.some(a => a.lat != null) ? 'Your places are on the globe.' : got.length ? 'COROS sent your workouts but no start points.' : 'COROS has no workouts for that time.', { type: 'success' });
  catchUp();
}

/* ---------- the page starts: panel first, globe as soon as it's drawn ---------- */
function noGlobe(text) { const n = $('nogl'); n.textContent = text; n.hidden = false; $('stage').classList.add('ys-in'); }
async function startGlobe() {
  drawStars(); setTimeout(() => { if (!ready && $('nogl').hidden) { noGlobe('Loading the globe…'); $('stage').classList.remove('ys-in'); } }, 2000);
  if (!webglOk()) { noGlobe("This device can't draw the globe. Your numbers and runs are in the panel."); return; }
  try { await Promise.all([loadLibrary(), ensureGeo()]); buildMap(); }
  catch (e) { console.warn(e); noGlobe(navigator.onLine === false ? 'The globe needs a connection the first time. Open this page once online and it works offline after that.' : "The globe didn't load. Reload the page to try again."); }
}
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || deckOpen() || document.querySelector('dialog[open]')) return;
  if (state.playing) stopPlay(); else if (state.spot || state.day) { clearPick(); closeDay(); state.spot = null; refresh(true); $('tab-runs').focus({ preventScroll:true }); } else if (state.pick != null) { clearPick(); if (ready) frame(filtered()); }
});
let rt = 0;
function resized() { clearTimeout(rt); rt = setTimeout(() => { sizePanel(); drawStars(); if (!ready) return; map.resize(); if (state.playing) return; if (state.framed) frame(filtered(), { ms:0 }); else map.setPadding(viewPad()); updateLabels(); }, 120); }
addEventListener('resize', resized); WIDE.addEventListener('change', resized);

// Back goes to the page you came from, or to Progress.
$('back').onclick = e => { let from = ''; try { from = new URL(document.referrer).origin; } catch { /* opened directly */ } if (from === location.origin && history.length > 1) { e.preventDefault(); history.back(); } };
P('ysForget').onclick = async () => {
  const ok = await sbConfirm('Remove the start points saved on this device? Your workouts stay. The globe stays dark until you get places from COROS, or choose your Strava download, again.', { title: 'Remove saved places', confirmLabel: 'Remove', danger: true });
  if (!ok) return;
  clearYearCoords(); await loadAll(); await applyYear(); $('sheetBody').scrollTop = 0; toast('Saved places removed from this device.');
};
P('ysZip').onclick = () => P('ysZipInput').click();
P('ysZipInput').onchange = async e => { const f = e.target.files[0]; await addStrava(f); e.target.value = ''; };
// The account's copy of the Strava history may be newer than this device's (imported or removed somewhere else).
// It waits for the replay, the recap cards and anything loading, and then changes the numbers without moving the view.
let waitT = 0;
async function catchUp() {
  clearTimeout(waitT); if (!stale) return;
  if (busy || state.playing || deckOpen()) { waitT = setTimeout(catchUp, 2000); return; }
  stale = false; forgetStravaPlaces(loadStrava().acts); await loadAll(); await applyYear({ quiet: true });
}
addEventListener(STRAVA_EVENT, () => { stale = true; catchUp(); });

document.documentElement.classList.add('ys-open'); buildPanel(); sizePanel();
loadAll().then(() => applyYear()).then(syncStrava).catch(e => { P('ysState').textContent = 'Couldn\'t read your workouts on this device.'; $('need').append(P('ysState')); console.warn(e); });
startGlobe();
