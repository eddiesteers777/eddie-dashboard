#!/usr/bin/env python3
"""Build offline map data for the year-in-sports globe. Usage: python3 build_geo.py [cache_dir]
Needs: numpy, pillow, shapely. Downloads Natural Earth (public domain) + AWS Terrarium tiles."""
import json, os, sys, math, io, tempfile, urllib.request
import numpy as np
from shapely.geometry import shape, mapping, LineString, MultiLineString, box
from shapely.ops import unary_union, linemerge
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'yearmap')
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tempfile.gettempdir(), 'yearmap-geo-cache')
os.makedirs(OUT, exist_ok=True)
os.makedirs(CACHE, exist_ok=True)
NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/%s.geojson'
TERR = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png'

def ne(name):
    p = os.path.join(CACHE, name + '.geojson')
    if not os.path.exists(p):
        urllib.request.urlretrieve(NE % name, p)
    return json.load(open(p))

def rnd(o, nd=3):
    if isinstance(o, float): return round(o, nd)
    if isinstance(o, (list, tuple)): return [rnd(x, nd) for x in o]
    return o

def clean(g, nd=3):
    m = mapping(g)
    return {'type': m['type'], 'coordinates': rnd(m['coordinates'], nd)}

def dump(fc, name):
    p = os.path.join(OUT, name)
    with open(p, 'w') as f:
        json.dump(fc, f, separators=(',', ':'), ensure_ascii=False)
    print(name, os.path.getsize(p) // 1024, 'KB')

def parts(g):
    return list(g.geoms) if hasattr(g, 'geoms') else [g]

def feat(g, props=None):
    return {'type': 'Feature', 'properties': props or {}, 'geometry': clean(g)}

def fc(fs): return {'type': 'FeatureCollection', 'features': fs}

def simp_polys(g, tol, min_area):
    out = []
    for p in parts(g):
        if p.geom_type != 'Polygon' or p.area < min_area: continue
        s = p.simplify(tol, preserve_topology=True)
        if s.is_empty: continue
        out.extend(x for x in parts(s) if x.geom_type == 'Polygon')
    return out

# 1 land
def build_land():
    d = ne('ne_50m_land')
    polys = []
    for f in d['features']:
        polys += simp_polys(shape(f['geometry']), 0.035, 0.02)
    from shapely.geometry import MultiPolygon
    mp = MultiPolygon(polys)
    dump(fc([feat(mp)]), 'land.json')
    return mp

# 2 countries
def build_countries():
    d = ne('ne_50m_admin_0_boundary_lines_land')
    lines = unary_union([shape(f['geometry']) for f in d['features']])
    lines = linemerge(lines) if lines.geom_type != 'LineString' else lines
    fs = [feat(l.simplify(0.02)) for l in parts(lines)]
    dump(fc(fs), 'countries.json')

# 3 states
def build_states():
    d = ne('ne_10m_admin_1_states_provinces')
    fs = [f for f in d['features'] if f['properties']['iso_a2'] in ('US', 'CA', 'MX')]
    fill = []; bounds = []
    for f in fs:
        g = shape(f['geometry'])
        bounds.append(g.boundary)
        polys = simp_polys(g, 0.035, 0.002)
        from shapely.geometry import MultiPolygon
        fill.append(feat(MultiPolygon(polys), {'name': f['properties']['name'], 'country': f['properties']['iso_a2']}))
    dump(fc(fill), 'states_fill.json')
    # internal borders only: noded union of boundaries, minus the country outlines
    allb = unary_union(bounds)
    countries = {}
    for f in fs: countries.setdefault(f['properties']['iso_a2'], []).append(shape(f['geometry']).buffer(0))
    outer = unary_union([unary_union(v).boundary for v in countries.values()])
    internal = allb.difference(outer.buffer(1e-6))
    lines = linemerge(internal) if internal.geom_type == 'MultiLineString' else internal
    ls = [l.simplify(0.015) for l in parts(lines) if l.length > 0.05]
    dump(fc([feat(l) for l in ls]), 'states.json')

# 4 water
NA = box(-170, 14, -50, 75)
def build_water():
    fs = []
    for f in ne('ne_10m_lakes')['features']:
        g = shape(f['geometry'])
        if not g.intersects(NA) or f['properties']['scalerank'] > 5: continue
        polys = simp_polys(g, 0.025, 0.01)
        if polys:
            from shapely.geometry import MultiPolygon
            fs.append(feat(MultiPolygon(polys), {'kind': 'lake', 'name': f['properties']['name'] or ''}))
    for f in ne('ne_10m_rivers_lake_centerlines')['features']:
        p = f['properties']
        g = shape(f['geometry'])
        if not g.intersects(NA) or p['scalerank'] > 6 or p['featurecla'] != 'River': continue
        fs.append(feat(g.simplify(0.02), {'kind': 'river', 'name': p['name'] or ''}))
    dump(fc(fs), 'water.json')

# 5 places
def build_places():
    out = []
    for f in ne('ne_10m_populated_places_simple')['features']:
        p = f['properties']; c = p['iso_a2']; pop = p['pop_max'] or 0
        if (c in ('US', 'CA', 'MX') and pop >= 5000) or pop >= 500000:
            x, y = f['geometry']['coordinates']
            out.append({'type': 'Feature', 'properties': {'name': p['name'], 'state': p['adm1name'], 'country': c, 'pop': pop, 'rank': p['rank_max']},
                        'geometry': {'type': 'Point', 'coordinates': [round(x, 3), round(y, 3)]}})
    dump(fc(out), 'places.json')
    print('places', len(out))

# 6 hillshade
def tile_xy(lon, lat, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y
def tile_lonlat(x, y, z):
    n = 2 ** z
    return x / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))

def fetch_tile(z, x, y):
    p = os.path.join(CACHE, 'terr_%d_%d_%d.png' % (z, x, y))
    if not os.path.exists(p):
        urllib.request.urlretrieve(TERR % (z, x, y), p)
    return Image.open(p).convert('RGB')

def hillshade(name, w, s, e, n, z, scale=1, exag=2.0, webp=True, Q=70):
    x0, y0 = tile_xy(w, n, z); x1, y1 = tile_xy(e, s, z)
    X0, Y0, X1, Y1 = int(x0), int(y0), int(x1), int(y1)
    tw, th = X1 - X0 + 1, Y1 - Y0 + 1
    mosaic = Image.new('RGB', (tw * 256, th * 256))
    for ty in range(Y0, Y1 + 1):
        for tx in range(X0, X1 + 1):
            mosaic.paste(fetch_tile(z, tx, ty), ((tx - X0) * 256, (ty - Y0) * 256))
    a = np.asarray(mosaic).astype(np.float64)
    elev = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    elev = np.maximum(elev, 0)
    # metres per pixel at the mid latitude (Mercator pixel)
    lat_mid = tile_lonlat(0, (Y0 + Y1 + 1) / 2, z)[1]
    mpp = 40075016.686 * math.cos(math.radians(lat_mid)) / (256 * 2 ** z)
    if scale > 1:  # upsample elevation for a crisper 2x image
        im = Image.fromarray(elev.astype(np.float32), mode='F')
        im = im.resize((im.width * scale, im.height * scale), Image.BICUBIC)
        elev = np.asarray(im).astype(np.float64); mpp /= scale
    elev = elev * exag
    pad = np.pad(elev, 1, mode='edge')
    dzdx = ((pad[:-2, 2:] + 2 * pad[1:-1, 2:] + pad[2:, 2:]) - (pad[:-2, :-2] + 2 * pad[1:-1, :-2] + pad[2:, :-2])) / (8 * mpp)
    dzdy = ((pad[2:, :-2] + 2 * pad[2:, 1:-1] + pad[2:, 2:]) - (pad[:-2, :-2] + 2 * pad[:-2, 1:-1] + pad[:-2, 2:])) / (8 * mpp)  # +y = south
    # light from upper left (NW), 45 deg altitude
    az = math.radians(315); alt = math.radians(45)
    slope = np.arctan(np.hypot(dzdx, dzdy))
    aspect = np.arctan2(dzdy, -dzdx)  # y down image coords -> north-up convention
    hs = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    hs = np.clip(hs, 0, 1)
    flat = math.sin(alt)
    shade = 1 + (hs - flat) * 1.5   # 1.0 on flat ground
    shade = np.clip(shade, 0.55, 1.15)
    cream = np.array([0xEF, 0xE7, 0xD6], float)
    forest = np.array([0x0F, 0x20, 0x19], float)
    # valley tint: low elevation (relative to this image) gets up to 16% forest, fading to 8% on ridges
    lo, hi = np.percentile(elev, 2), np.percentile(elev, 98)
    t = np.clip((elev - lo) / max(hi - lo, 1), 0, 1)
    alpha = (0.17 - 0.09 * t)[..., None]
    base = cream[None, None, :] * (1 - alpha) + forest[None, None, :] * alpha
    rgb = np.clip(base * shade[..., None], 0, 255).astype(np.uint8)
    img = Image.fromarray(rgb)
    # crop to the requested box? No: keep whole tile rectangle so corners are exact.
    wn = tile_lonlat(X0, Y0, z); se = tile_lonlat(X1 + 1, Y1 + 1, z)
    ext = {'bounds': [wn[0], se[1], se[0], wn[1]],
           'corners_lonlat_tl_tr_br_bl': [[wn[0], wn[1]], [se[0], wn[1]], [se[0], se[1]], [wn[0], se[1]]],
           'requested_box': [w, s, e, n], 'zoom': z, 'scale': scale,
           'size': list(img.size),
           'attribution': 'Terrain: AWS Open Data Terrain Tiles (USGS, NASA, and others)'}
    ext['bounds'] = [round(v, 6) for v in ext['bounds']]
    ext['corners_lonlat_tl_tr_br_bl'] = [[round(a, 6), round(b, 6)] for a, b in ext['corners_lonlat_tl_tr_br_bl']]
    fn = name + ('.webp' if webp else '.png')
    img.save(os.path.join(OUT, fn), 'WEBP', quality=Q, method=6) if webp else img.save(os.path.join(OUT, fn), optimize=True)
    json.dump(ext, open(os.path.join(OUT, name + '.json'), 'w'), indent=1)
    print(fn, img.size, os.path.getsize(os.path.join(OUT, fn)) // 1024, 'KB', ext['bounds'])

def build_hillshade():
    hillshade('hillshade-bham', -87.15, 33.05, -86.45, 33.65, 11, exag=2.0, Q=72)
    hillshade('hillshade-bham-2x', -87.15, 33.05, -86.45, 33.65, 12, Q=40)
    hillshade('hillshade-us-south', -90, 30, -82, 37, 8, exag=3.0, Q=65)

if __name__ == '__main__':
    build_land(); build_countries(); build_states(); build_water(); build_places(); build_hillshade()
