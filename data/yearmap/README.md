# Offline map data for Year in sports

Map data for the Year in sports globe (`year-sports.html`). It is bundled so the page never asks a map server where anyone ran. Public data only: there is no activity or personal data in this folder (`tests/yearSportsPrivacy.test.mjs` checks the file list).

## Sources and licences
- Natural Earth (public domain, https://github.com/nvkelso/natural-earth-vector):
  - `land.json`: ne_50m_land. `countries.json`: ne_50m_admin_0_boundary_lines_land.
  - `states.json` (internal borders only) and `states_fill.json`: ne_10m_admin_1_states_provinces (US, CA, MX).
  - `water.json`: ne_10m_lakes (scalerank <= 5) and ne_10m_rivers_lake_centerlines (scalerank <= 6), North America.
  - `places.json`: ne_10m_populated_places_simple (US/CA/MX pop_max >= 5000, world >= 500000).
- Terrain: AWS Open Data Terrain Tiles (USGS, NASA, and others), https://registry.opendata.aws/terrain-tiles/. Shaded into `hillshade-bham-2x.webp` (zoom 12) and `hillshade-us-south.webp` (zoom 8). Each `.json` beside an image holds its exact bounds and corner coordinates.

## Rebuild
`python3 scripts/build-yearmap-geo.py [cache_dir]` from the repo root (needs numpy, pillow and shapely; downloads the sources above). It writes into this folder. It also writes `hillshade-bham.*` (zoom 11), which the page does not use: delete those two files after a rebuild (the privacy test fails if extra files stay).

## Offline
`sw.js` does not precache this folder (about 2.4 MB); it is cached the first time the page loads it.
