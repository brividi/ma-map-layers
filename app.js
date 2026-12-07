/* MA Map Layers — stack historic maps of Massachusetts.
 * Data sources (all public, CORS-enabled):
 *  - Leventhal Center / Atlascope georeferenced atlases (tilejson per volume)
 *  - Esri-hosted USGS Historical Topographic Map Collection (ImageServer exportImage)
 *  - MassGIS aerial imagery and LiDAR tile services
 */
(() => {
  'use strict';

  // ---------- Config ----------
  const MA_BOUNDS = L.latLngBounds([41.18, -73.55], [42.9, -69.85]);
  const YEAR_MIN = 1790, YEAR_MAX = 2026;
  const ATLAS_INDEX = 'https://s3.us-east-2.wasabisys.com/urbanatlases/extents/boston-volume-extents.geojson';
  const TOPO_SERVICE = 'https://historical1.arcgis.com/arcgis/rest/services/USGS_Historical_Topographic_Maps/ImageServer';
  const MASSGIS = 'https://tiles.arcgis.com/tiles/hGdibHYSPO59RG1h/arcgis/rest/services/';
  const TOPO_MIN_ZOOM = 10;
  const ATLAS_MIN_ZOOM = 12;

  const STATEWIDE = [
    { id: 'aerial-1995', kind: 'aerial', year: 1995, title: 'Aerial photos, 1990s (black & white)', svc: 'BW_Orthos_Tile_Package', max: 19 },
    { id: 'aerial-2001', kind: 'aerial', year: 2001, title: 'Aerial photos, 2001–2003', svc: 'orthos_2001_tile_package', max: 19 },
    { id: 'aerial-2005', kind: 'aerial', year: 2005, title: 'Aerial photos, 2005', svc: 'orthos2005_tile_package', max: 19 },
    { id: 'aerial-2009', kind: 'aerial', year: 2009, title: 'Aerial photos, 2008–2009', svc: 'coq0809_from_sids_package', max: 19 },
    { id: 'aerial-2012', kind: 'aerial', year: 2012, title: 'Aerial photos, 2011–2012', svc: 'DigitalGlobe_2011_2012', max: 19 },
    { id: 'aerial-2014', kind: 'aerial', year: 2014, title: 'Aerial photos, 2013–2014', svc: 'USGS_Orthos_2013_2014', max: 20 },
    { id: 'aerial-2015', kind: 'aerial', year: 2015, title: 'Satellite imagery, 2015', svc: 'imagery2015', max: 18 },
    { id: 'aerial-2019', kind: 'aerial', year: 2019, title: 'Aerial photos, 2019', svc: 'USGS_Orthos_2019', max: 20 },
    { id: 'aerial-2021', kind: 'aerial', year: 2021, title: 'Aerial photos, 2021', svc: 'orthos2021', max: 20 },
    { id: 'aerial-2023', kind: 'aerial', year: 2023, title: 'Aerial photos, 2023', svc: 'orthos2023', max: 20 },
    { id: 'aerial-2025', kind: 'aerial', year: 2025, title: 'Aerial photos, 2025', svc: 'Massachusetts_Aerial_Imagery_2025', max: 20 },
    { id: 'lidar-hillshade', kind: 'terrain', year: null, title: 'LiDAR bare-earth hillshade', sub: 'Trees removed. Look for stone walls, cellar holes, old roads, dams.', svc: 'LiDAR_ShadedRelief', max: 20 },
    { id: 'lidar-elevation', kind: 'terrain', year: null, title: 'LiDAR elevation (colored)', sub: 'Elevation tint over hillshade, 2013–2021 lidar.', svc: 'Elevation_and_ShadedRelief_from_Lidar_2013to2021', max: 20 },
    { id: 'macris', kind: 'macris', year: null, title: 'MHC historic inventory (MACRIS)', sub: 'Historic buildings, burial grounds, structures and monuments — including ones since demolished.' },
    { id: 'hotspots', kind: 'hotspot', year: null, title: 'High-detection areas', sub: 'Statewide: battlefields, forts and musters, old taverns, banks and stores, commons and ferries: where coins and war relics turn up most.' },
  ].map(e => ({ ...e, bounds: MA_BOUNDS, statewide: true }));

  // Seamless USGS topo coverage for a whole era: every sheet of that period mosaicked together.
  const TOPO_ERAS = [
    { id: 'topoera-1890', year: 1893, title: 'USGS topos c. 1886–1899, seamless', sub: '1:62,500 — covers the whole state', where: 'Map_Scale=62500 AND DateCurrent<=1899' },
    { id: 'topoera-1910', year: 1915, title: 'USGS topos 1900–1930s, seamless', sub: '1:62,500 — revised sheets, partial coverage', where: 'Map_Scale=62500 AND DateCurrent BETWEEN 1900 AND 1939' },
    { id: 'topoera-1940', year: 1943, title: 'USGS topos 1935–1949, seamless', sub: '1:31,680 and 1:24,000 (wartime surveys)', where: 'Map_Scale IN (24000,25000,31680) AND DateCurrent BETWEEN 1935 AND 1949' },
    { id: 'topoera-1950', year: 1955, title: 'USGS topos 1950s, seamless', sub: '1:24,000 and 1:31,680', where: 'Map_Scale IN (24000,25000,31680) AND DateCurrent BETWEEN 1950 AND 1959' },
    { id: 'topoera-1970', year: 1970, title: 'USGS topos 1960s–1970s, seamless', sub: '1:24,000 and 1:25,000', where: 'Map_Scale IN (24000,25000) AND DateCurrent BETWEEN 1960 AND 1979' },
    { id: 'topoera-1985', year: 1985, title: 'USGS topos 1980s–1990s, seamless', sub: '1:25,000', where: 'Map_Scale IN (24000,25000) AND DateCurrent BETWEEN 1980 AND 1999' },
  ].map(e => ({ ...e, kind: 'topoera', bounds: MA_BOUNDS, statewide: true, minZoom: 11 }));

  const KIND_LABEL = {
    atlas: 'Town & city atlases (Leventhal Center)', harvard: 'Historic town & county maps (Harvard)', topoera: 'USGS topos by era — whole area',
    topo: 'USGS topo sheets', aerial: 'Aerial photos', terrain: 'Terrain (LiDAR)', macris: 'Historic sites (Mass. Historical Commission)',
  };
  const KIND_COLOR = { atlas: '#9a4a1c', harvard: '#a3366b', topoera: '#6d5410', topo: '#8a6d1f', aerial: '#2f6b8a', terrain: '#4f6b3a', macris: '#6b4f9a' };
  const KIND_ORDER = ['atlas', 'harvard', 'topoera', 'topo', 'aerial', 'terrain'];

  // MHC inventory (MACRIS data), hosted by MassGIS.
  const MHC_SERVICE = 'https://services1.arcgis.com/hGdibHYSPO59RG1h/ArcGIS/rest/services/MHC_Inventory_GDB/FeatureServer';
  const MACRIS_MIN_ZOOM = 14;
  const MHC_FIELDS = 'OBJECTID,MHCN,DEMOLISHED,TYPE,DESIGNATIO,LEGEND,HISTORIC_N,COMMON_NAM,ADDRESS,TOWN_NAME,CONSTRUCTI,USE_TYPE,SIGNIFICAN';
  const MHC_TYPES = ['Building', 'Structure', 'Object', 'Burial Ground'];
  const MHC_LEGEND = [
    ['Inventoried Property', '#8a7e6c', 'Inventoried'],
    ['NRHP', '#2f6b8a', 'National Register'],
    ['NRHP and LHD', '#2f6b8a', null],
    ['LHD', '#6b4f9a', 'Local historic district'],
    ['PR', '#4f8a3a', 'Preservation restriction'],
    ['MA/HL', '#d08a00', 'Mass. Historic Landmark'],
  ];
  const MHC_COLOR = Object.fromEntries(MHC_LEGEND.map(([k, c]) => [k, c]));
  const MHC_DEMOLISHED = '#c0392b';
  const macrisFilter = { types: new Set(MHC_TYPES), demolishedOnly: false };

  // High-detection areas: NPS battlefield boundaries + MHC sites whose past use drew money or soldiers,
  // with public land shaded so it's clear where detecting is banned or needs a permit.
  const BATTLE_SERVICE = 'https://services1.arcgis.com/fBc8EJBxQRMcHlei/ArcGIS/rest/services/ABPP_Battlefield_Boundaries/FeatureServer';
  const OPENSPACE = 'https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/openspace/MapServer';
  const HOT_CATS = [
    { id: 'war', label: 'Military, forts & musters', color: '#b3261e',
      use: /Military|Armory|Barracks|Arsenal|Powder/i, name: /\b(Fort|Battle|Redoubt|Muster|Encampment|Garrison|Minute ?m[ae]n|Training (Field|Green)|Powder House|Arsenal|Armory|Camp [A-Z])/i,
      why: 'Soldiers or militia camped, drilled, marched or fought here. Buttons, musket balls, buckles and coins often turn up nearby.' },
    { id: 'tavern', label: 'Taverns & inns', color: '#d08a00',
      use: /Tavern|Hotel or Inn|Boarding House/i, name: /\b(Tavern|Inn|Ordinary|Coffee House|Stage House|Hotel)\b/i,
      why: 'Travelers paid, gambled and lost coins at taverns and inns. Yards, stable areas, wells and the roadside in front are classic find spots.' },
    { id: 'money', label: 'Banks, stores & post offices', color: '#2e7d32',
      use: /Bank|Store|Market|Post Office|Blacksmith|Toll|Custom/i, name: /\b(Bank|Store|Toll|Custom House|Exchange|Smithy|Blacksmith)\b/i,
      why: 'Money changed hands here every day. Coins, tokens and trade items were dropped around doorways, yards and privies.' },
    { id: 'gather', label: 'Commons, meeting houses & ferries', color: '#1f6fb2',
      use: /Common|Meeting House|Fair|Picnic|Bandstand|Ferry|Wharf/i, name: /\b(Common|Meeting ?house|Ferry|Wharf|Fair ?grounds?|Grove|Landing)\b/i,
      why: 'Crowds gathered here for town meetings, militia training days, fairs, picnics and river crossings, and lost coins and keepsakes.' },
  ];
  const HOT_LAND = [   // MassGIS open space OWNER_TYPE
    { code: 'F', label: 'Federal land: no detecting', color: [200, 30, 30], note: 'Metal detecting and collecting are banned on National Park and other federal land (36 CFR 2.1, ARPA). Fines and jail time apply.' },
    { code: 'S', label: 'State land: permit needed', color: [230, 120, 0], note: 'State land (DCR, MassWildlife, etc.): detecting needs a DCR permit where allowed at all, and digging for artifacts needs an MHC permit.' },
    { code: 'M', label: 'Town land: check local rules', color: [220, 190, 0], note: 'Town or city land: many towns ban digging in parks and commons. Ask the town (conservation or parks dept.) first.' },
  ];
  const HOT_LAND_OTHER = { label: 'Other protected land: owner permission', color: [130, 130, 130], note: 'Land trust, nonprofit or other protected land. You need the owner\'s permission.' };
  const hotFilter = { cats: new Set(HOT_CATS.map(c => c.id)), battle: true, land: true, pre1900: true, demoOnly: false };

  // ---------- State ----------
  const catalog = new Map();          // id -> entry
  STATEWIDE.forEach(e => catalog.set(e.id, e));
  TOPO_ERAS.forEach(e => catalog.set(e.id, e));
  let stack = [];                     // [{entry, layer, opacity, visible, pane}], index 0 = top
  let paneSeq = 0;
  let yearLo = YEAR_MIN, yearHi = YEAR_MAX;
  let swipeOn = false, swipeX = 0.5;
  let cmp = null;                     // compare mode: { a, b, v (0-1), mode: 'fade' | 'swipe' } — A underneath, B on top

  // ---------- Helpers ----------
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = s => esc(s).replace(/_([^_]+)_/g, '<i>$1</i>').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const stripMd = s => String(s ?? '').replace(/_/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  function toast(msg, ms = 2600) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
  }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  function entryLabel(e) {
    const y = e.year ? e.year + ' ' : '';
    return y + (e.kind === 'atlas' ? stripMd(e.short || e.title) : e.title);
  }

  // ---------- Map ----------
  const map = L.map('map', { zoomControl: true, minZoom: 7, maxZoom: 21 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 21, maxNativeZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  map.createPane('labels').style.zIndex = 640;
  map.getPane('labels').style.pointerEvents = 'none';
  const labelsLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png', {
    pane: 'labels', subdomains: 'abcd', maxZoom: 21, maxNativeZoom: 20,
    attribution: '&copy; <a href="https://carto.com/attributions">CARTO</a>',
  });

  map.createPane('footprint').style.zIndex = 630;
  const footprint = L.geoJSON(null, { pane: 'footprint', interactive: false, style: { color: '#9a4a1c', weight: 2, dashArray: '5 4', fill: false } }).addTo(map);

  const msgCtl = L.control({ position: 'topright' });
  msgCtl.onAdd = () => { const d = L.DomUtil.create('div', 'map-msg'); d.id = 'map-msg'; return d; };
  msgCtl.addTo(map);
  const setMapMsg = t => { $('#map-msg').textContent = t || ''; };

  // ---------- Layer factories ----------
  function makeTileLayer(entry, pane) {
    return L.tileLayer(MASSGIS + entry.svc + '/MapServer/tile/{z}/{y}/{x}', {
      pane, maxZoom: 21, maxNativeZoom: entry.max, bounds: MA_BOUNDS,
      attribution: '<a href="https://www.mass.gov/orgs/massgis-bureau-of-geographic-information">MassGIS</a>',
    });
  }

  // Atlas: tilejson is fetched lazily, so wrap in a LayerGroup and fill it.
  function makeAtlasLayer(entry, pane) {
    const group = L.layerGroup();
    const tj = entry.tilejson
      ? Promise.resolve(entry.tilejson)
      : fetch(entry.sourceUrl).then(r => r.json()).then(j => (entry.tilejson = j));
    tj.then(j => {
      const b = j.bounds ? L.latLngBounds([j.bounds[1], j.bounds[0]], [j.bounds[3], j.bounds[2]]) : entry.bounds;
      const minN = parseInt(j.minzoom, 10) || 13, maxN = parseInt(j.maxzoom, 10) || 20;
      group.addLayer(L.tileLayer(j.tiles[0], {
        pane, bounds: b.pad(0.02), minZoom: Math.min(ATLAS_MIN_ZOOM, minN), maxZoom: 21,
        minNativeZoom: minN, maxNativeZoom: maxN, attribution: j.attribution,
      }));
      group.fire('ready');
    }).catch(() => group.fire('failed'));
    group.setOpacity = o => group.eachLayer(l => l.setOpacity && l.setOpacity(o));
    return group;
  }

  // USGS topo: one exportImage request per view — either one scanned sheet (entry.oid)
  // or every sheet of an era mosaicked together (entry.where).
  const TopoLayer = L.Layer.extend({
    initialize(entry, pane) { this.entry = entry; this.pane = pane; this.opacity = 1; this.status = ''; },
    onAdd(m) {
      this._img = null;
      this._update = debounce(() => this._request(), 250);
      m.on('moveend', this._update, this);
      this._request();
    },
    onRemove(m) {
      m.off('moveend', this._update, this);
      if (this._img) m.removeLayer(this._img);
      this._img = null; this._token = null;
    },
    setOpacity(o) { this.opacity = o; if (this._img) this._img.setOpacity(o); },
    _setStatus(s) { this.status = s; renderStackStatus(); },
    _request() {
      const m = this._map; if (!m) return;
      if (m.getZoom() < (this.entry.minZoom || TOPO_MIN_ZOOM)) { this._setStatus('Zoom in to see this map'); if (this._img) this._img.setOpacity(0); return; }
      if (this._img) this._img.setOpacity(this.opacity);
      const view = m.getBounds();
      const eb = this.entry.bounds;
      if (!view.intersects(eb)) { this._setStatus('Outside this map’s area'); return; }
      const b = L.latLngBounds(
        [Math.max(view.getSouth(), eb.getSouth()), Math.max(view.getWest(), eb.getWest())],
        [Math.min(view.getNorth(), eb.getNorth()), Math.min(view.getEast(), eb.getEast())]);
      const sw = m.project(b.getSouthWest()), ne = m.project(b.getNorthEast());
      const p1 = L.CRS.EPSG3857.project(b.getSouthWest()), p2 = L.CRS.EPSG3857.project(b.getNorthEast());
      // The server draws nothing coarser than ~60 m per pixel, so ask for a sharper image when zoomed out.
      let w = Math.max(Math.abs(ne.x - sw.x), Math.abs(p2.x - p1.x) / 50);
      let h = Math.max(Math.abs(sw.y - ne.y), Math.abs(p2.y - p1.y) / 50);
      const scale = Math.min(1, 4000 / Math.max(w, 1), 4000 / Math.max(h, 1));
      w = Math.max(16, Math.round(w * scale)); h = Math.max(16, Math.round(h * scale));
      const rule = JSON.stringify(this.entry.where
        ? { mosaicMethod: 'esriMosaicAttribute', where: `State='MA' AND ${this.entry.where}`, sortField: 'DateCurrent', sortValue: String(this.entry.year) }
        : { mosaicMethod: 'esriMosaicLockRaster', lockRasterIds: [this.entry.oid] });
      const url = `${TOPO_SERVICE}/exportImage?bbox=${p1.x},${p1.y},${p2.x},${p2.y}&bboxSR=3857&imageSR=3857` +
        `&size=${w},${h}&format=jpgpng&f=image&mosaicRule=${encodeURIComponent(rule)}`;
      const token = this._token = {};
      this._setStatus('Loading from USGS…');
      const img = new Image();
      img.onload = () => {
        if (this._token !== token || !this._map) return;
        if (this._img) this._map.removeLayer(this._img);
        this._img = L.imageOverlay(url, b, { pane: this.pane, opacity: this.opacity, attribution: 'USGS Historical Topographic Map Collection, Esri' }).addTo(this._map);
        this._setStatus('');
      };
      img.onerror = () => { if (this._token === token) this._setStatus('USGS server did not answer — pan a little to retry'); };
      img.src = url;
    },
  });

  // MHC inventory: points + areas for the current view, drawn on canvas.
  const firstYear = s => { const m = String(s || '').match(/\b(1[5-9]\d\d|20[0-2]\d)\b/); return m ? +m[1] : null; };
  const clean = s => { const t = String(s ?? '').trim().replace(/;\s*$/, '').replace(/;\s*/g, ', '); return t === '0' ? '' : t; };
  const MacrisLayer = L.Layer.extend({
    initialize(entry, pane) { this.entry = entry; this.pane = pane; this.status = ''; this.byOid = new Map(); this.areaIds = new Set(); },
    onAdd(m) {
      this._renderer = L.canvas({ pane: this.pane, padding: 0.3, tolerance: 3 });
      this.areas = L.featureGroup().addTo(m);
      this.points = L.featureGroup().addTo(m);
      this._update = debounce(() => this._load(), 300);
      m.on('moveend', this._update, this);
      this._load();
    },
    onRemove(m) {
      m.off('moveend', this._update, this);
      m.removeLayer(this.areas); m.removeLayer(this.points);
      this.byOid.clear(); this.areaIds.clear(); this._token = null;
    },
    setOpacity(o) { const p = this._map && this._map.getPane(this.pane); if (p) p.style.opacity = o; else this._op = o; },
    _setStatus(s) { this.status = s; renderStackStatus(); },
    async _query(layer, b, extra = {}) {
      const out = [];
      for (let offset = 0; offset < 6000; offset += 2000) {
        const qs = new URLSearchParams({
          where: '1=1', geometry: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(','),
          geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects',
          outFields: MHC_FIELDS, resultOffset: offset, resultRecordCount: 2000, f: 'geojson', ...extra,
        });
        const j = await fetch(`${MHC_SERVICE}/${layer}/query?${qs}`).then(r => r.json());
        if (j.error) throw new Error(j.error.message);
        out.push(...(j.features || []));
        if (!(j.properties && j.properties.exceededTransferLimit)) break;
      }
      return out;
    },
    async _load() {
      const m = this._map; if (!m) return;
      if (this._op != null) { this.setOpacity(this._op); this._op = null; }
      if (m.getZoom() < MACRIS_MIN_ZOOM) { this._setStatus('Zoom in to street level to see historic sites'); return; }
      if (this.byOid.size > 25000) { this.points.clearLayers(); this.byOid.clear(); }
      const b = m.getBounds().pad(0.15);
      const token = this._token = {};
      this._setStatus('Loading historic sites…');
      try {
        const res = m.getZoom() < 17 ? 0.00002 * 2 ** (17 - m.getZoom()) : 0;
        const [pts, areas] = await Promise.all([
          this._query(0, b),
          this._query(1, b, { outFields: 'OBJECTID,MHCN,LEGEND,HISTORIC_N,COMMON_NAM,TOWN_NAME,CONSTRUCTI,DESIGNATIO', geometryPrecision: 5, ...(res ? { maxAllowableOffset: res } : {}) }),
        ]);
        if (this._token !== token || !this._map) return;
        let newAreas = 0;
        for (const f of areas) {
          const id = f.properties.OBJECTID; if (this.areaIds.has(id)) continue;
          this.areaIds.add(id); newAreas++;
          L.geoJSON(f, {
            renderer: this._renderer, pane: this.pane,
            style: { color: MHC_COLOR[f.properties.LEGEND] || '#8a7e6c', weight: 1.5, dashArray: '4 3', fillOpacity: 0.06 },
          }).bindPopup(() => macrisPopup(f.properties, true)).addTo(this.areas);
        }
        for (const f of pts) {
          const p = f.properties; if (this.byOid.has(p.OBJECTID)) continue;
          const [lng, lat] = f.geometry.coordinates;
          const demo = String(p.DEMOLISHED).trim().toLowerCase() === 'y';
          const burial = p.TYPE === 'Burial Ground';
          const mk = L.circleMarker([lat, lng], {
            renderer: this._renderer, pane: this.pane, radius: burial ? 7 : 5,
            color: demo ? MHC_DEMOLISHED : '#fff', weight: demo ? 2.5 : 1.2,
            fillColor: demo ? '#fff' : (MHC_COLOR[p.LEGEND] || '#8a7e6c'), fillOpacity: demo ? 0.6 : 0.95,
            dashArray: demo ? '2 2' : null,
          }).bindPopup(() => macrisPopup(p, false));
          mk.props = p; mk.demo = demo; mk.built = firstYear(p.CONSTRUCTI);
          this.byOid.set(p.OBJECTID, mk);
        }
        if (newAreas) this.points.eachLayer(l => l.bringToFront());   // keep points clickable above areas
        this.applyFilter();
        const shown = this.points.getLayers().length;
        this._setStatus(pts.length >= 6000 ? `Showing the first 6,000 sites here — zoom in for the rest` : `${shown.toLocaleString()} sites loaded nearby`);
      } catch (e) {
        if (this._token === token) this._setStatus('Could not reach the MHC inventory — pan to retry');
      }
    },
    applyFilter() {
      if (!this._map) return;
      for (const mk of this.byOid.values()) {
        const ok = macrisFilter.types.has(mk.props.TYPE) &&
          (!macrisFilter.demolishedOnly || mk.demo) &&
          (mk.built == null || (mk.built <= yearHi));
        const has = this.points.hasLayer(mk);
        if (ok && !has) this.points.addLayer(mk); else if (!ok && has) this.points.removeLayer(mk);
      }
    },
  });

  const mhcPopupProps = new Map();   // "p123" / "a45" -> properties, for "Save to My sites"
  function macrisPopup(p, isArea) {
    mhcPopupProps.set((isArea ? 'a' : 'p') + p.OBJECTID, p);
    const v = k => clean(p[k]);
    const name = v('HISTORIC_N') || v('COMMON_NAM') || v('ADDRESS') || 'Historic property';
    const rows = [
      ['Also called', v('HISTORIC_N') && v('COMMON_NAM') !== v('HISTORIC_N') ? v('COMMON_NAM') : ''],
      ['Address', [v('ADDRESS'), v('TOWN_NAME')].filter(Boolean).join(', ')],
      ['Built', v('CONSTRUCTI')], ['Type', isArea ? 'Historic area' : v('TYPE')],
      ['Use', v('USE_TYPE')], ['Significance', v('SIGNIFICAN')], ['Designation', v('DESIGNATIO')],
    ].filter(r => r[1]);
    const demo = String(p.DEMOLISHED || '').trim().toLowerCase() === 'y';
    return `<div class="mhc-pop"><b>${esc(name)}</b>${demo ? '<span class="demo-tag">Demolished</span>' : ''}
      <table>${rows.map(([k, val]) => `<tr><th>${k}</th><td>${esc(val)}</td></tr>`).join('')}</table>
      <div class="mhc-foot">MHC ID <code>${esc(v('MHCN'))}</code> · <a href="https://mhc-macris.net/" target="_blank" rel="noopener">look up in MACRIS</a></div>
      <a href="#" data-save-mhc="${isArea ? 'a' : 'p'}${p.OBJECTID}">Save to My sites</a></div>`;
  }

  // Data files are plain <script>s (not fetch) so the page also works when index.html is opened straight from disk.
  function loadDataScript(u, name) {
    return new Promise((ok, fail) => {
      if (window[name]) return ok(window[name]);
      const s = document.createElement('script'); s.src = u;
      s.onload = () => (window[name] ? ok(window[name]) : fail(new Error('empty')));
      s.onerror = () => fail(new Error('load ' + u));
      document.head.appendChild(s);
    });
  }
  function pointInGeom(lat, lng, g) {
    const inRing = ring => { let ins = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ins = !ins;
      } return ins; };
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.some(rings => inRing(rings[0]) && !rings.slice(1).some(inRing));
  }
  const landSym = ([r, g, b], a) => ({ type: 'esriSFS', style: 'esriSFSSolid', color: [r, g, b, a], outline: { type: 'esriSLS', style: 'esriSLSSolid', color: [r, g, b, 230], width: 1 } });
  const LAND_DYNAMIC = JSON.stringify([{ id: 0, source: { type: 'mapLayer', mapLayerId: 0 }, drawingInfo: { renderer: {
    type: 'uniqueValue', field1: 'OWNER_TYPE', defaultSymbol: landSym(HOT_LAND_OTHER.color, 45),
    uniqueValueInfos: HOT_LAND.map(l => ({ value: l.code, symbol: landSym(l.color, l.code === 'F' ? 110 : 85) })) } } }]);
  const LandTiles = L.TileLayer.extend({
    getTileUrl(c) {
      const size = this.getTileSize(), nw = c.scaleBy(size), se = nw.add(size);
      const crs = this._map.options.crs, z = c.z;
      const a = crs.project(this._map.unproject(nw, z)), b = crs.project(this._map.unproject(se, z));
      return `${OPENSPACE}/export?bbox=${a.x},${b.y},${b.x},${a.y}&bboxSR=3857&imageSR=3857&size=${size.x},${size.y}` +
        `&format=png32&transparent=true&f=image&dynamicLayers=${encodeURIComponent(LAND_DYNAMIC)}`;
    },
  });

  const HotspotLayer = L.Layer.extend({
    initialize(entry, pane) { this.entry = entry; this.pane = pane; this.status = ''; this.byOid = new Map(); this.battles = []; },
    onAdd(m) {
      this._renderer = L.canvas({ pane: this.pane, padding: 0.3, tolerance: 4 });
      this.land = new LandTiles('', { pane: this.pane, opacity: 1, minZoom: 9, maxZoom: 21, attribution: 'Open space: MassGIS' });
      this.battleGroup = L.featureGroup();
      this.points = L.featureGroup().addTo(m);
      this._update = debounce(() => { if (this.byOid.size) this._count(); }, 300);
      m.on('moveend', this._update, this);
      m.on('zoomend', this._restyle, this);
      m.on('click', this._onClick, this);
      this.applyFilter();
      this._loadBattles();
      this._load();
    },
    onRemove(m) {
      m.off('moveend', this._update, this); m.off('zoomend', this._restyle, this); m.off('click', this._onClick, this);
      [this.land, this.battleGroup, this.points].forEach(l => m.removeLayer(l));
      this.byOid.clear();
    },
    setOpacity(o) { const p = this._map && this._map.getPane(this.pane); if (p) p.style.opacity = o; else this._op = o; },
    _setStatus(s) { this.status = s; renderStackStatus(); },
    async _loadBattles() {
      if (this.battles.length) return;
      try {
        const get = layer => fetch(`${BATTLE_SERVICE}/${layer}/query?` + new URLSearchParams({
          where: "STATE='MA'", outFields: 'NAME,WAR,BOUNDARY,Acres', outSR: '4326', maxAllowableOffset: '0.0002', geometryPrecision: '5', f: 'geojson' })).then(r => r.json());
        const [study, core] = await Promise.all([get(5), get(6)]);
        if (!this._map) return;
        const add = (fc, core) => (fc.features || []).forEach(f => {
          this.battles.push({ f, core });
          L.geoJSON(f, { renderer: this._renderer, pane: this.pane, interactive: false,
            style: core ? { color: '#8e1b14', weight: 2, fillColor: '#b3261e', fillOpacity: 0.16 }
                        : { color: '#b3261e', weight: 1.5, dashArray: '6 5', fill: false } }).addTo(this.battleGroup);
        });
        add(study, false); add(core, true);
        this.battleGroup.eachLayer(l => l.bringToBack && l.bringToBack());
      } catch { toast('Could not load the battlefield boundaries'); }
    },
    async _load() {
      const m = this._map; if (!m) return;
      if (this._op != null) { this.setOpacity(this._op); this._op = null; }
      if (!this.byOid.size) {
        this._setStatus('Loading high-detection sites for the whole state…');
        let rows;
        try { rows = await loadDataScript('data/hotspots-ma.js?v=1', 'MA_HOTSPOTS'); }
        catch { this._setStatus('Could not load the high-detection sites'); return; }
        if (!this._map) return;
        const r = this._radius();
        for (const [oid, lat, lng, mask, year, demo, name] of rows) {
          const cats = HOT_CATS.filter((c, i) => mask & (1 << i));
          const c = cats[0].color;
          const mk = L.circleMarker([lat, lng], {
            renderer: this._renderer, pane: this.pane, radius: r, bubblingMouseEvents: false,
            color: demo ? c : '#1b1b1b', weight: demo ? 3 : 1.2, dashArray: demo ? '3 2' : null,
            fillColor: demo ? '#fff' : c, fillOpacity: demo ? 0.75 : 0.95,
          }).bindPopup('<div class="mhc-pop">Loading…</div>', { maxWidth: 320 });
          if (name) mk.bindTooltip(name, { direction: 'top', offset: [0, -6] });
          mk.on('popupopen', e => this._fillPopup(e.popup, oid, cats, !!demo));
          mk.cats = cats; mk.built = year || null; mk.demo = !!demo;
          this.byOid.set(oid, mk);
        }
        this.applyFilter();
      }
      this._count();
    },
    _radius() { const z = this._map.getZoom(); return z < 10 ? 2.5 : z < 12 ? 3.5 : z < 14 ? 5 : 7; },
    _restyle() {
      const r = this._radius(); if (r === this._r) return; this._r = r;
      for (const mk of this.byOid.values()) mk.setRadius(mk.demo ? r + 0.5 : r);
    },
    _count() {
      const b = this._map.getBounds(); let n = 0;
      this.points.eachLayer(mk => { if (b.contains(mk.getLatLng())) n++; });
      this._setStatus(n ? `${n.toLocaleString()} high-detection sites in view` : 'No high-detection sites recorded in this view');
    },
    async _fillPopup(popup, oid, cats, demo) {
      try {
        const j = await fetch(`${MHC_SERVICE}/0/query?` + new URLSearchParams({ objectIds: oid, outFields: MHC_FIELDS, returnGeometry: 'false', f: 'json' })).then(r => r.json());
        const p = j.features && j.features[0] && j.features[0].attributes;
        if (!p) throw new Error('missing');
        popup.setContent(hotPopup(p, cats, demo));
      } catch { popup.setContent('<div class="mhc-pop">Could not load the details for this site. Try again in a moment.</div>'); }
    },
    applyFilter() {
      const m = this._map; if (!m) return;
      const tog = (l, on) => { if (on && !m.hasLayer(l)) l.addTo(m); else if (!on && m.hasLayer(l)) m.removeLayer(l); };
      tog(this.land, hotFilter.land);
      tog(this.battleGroup, hotFilter.battle);
      for (const mk of this.byOid.values()) {
        const ok = mk.cats.some(c => hotFilter.cats.has(c.id)) && (!hotFilter.demoOnly || mk.demo) &&
          (mk.built == null || (mk.built <= yearHi && (!hotFilter.pre1900 || mk.built < 1900)));
        const has = this.points.hasLayer(mk);
        if (ok && !has) this.points.addLayer(mk); else if (!ok && has) this.points.removeLayer(mk);
      }
      if (this.byOid.size) this._count();
    },
    // Clicking open map: which battlefield is this, and who owns the land?
    async _onClick(e) {
      if (addingSite || (!hotFilter.battle && !hotFilter.land)) return;
      const { lat, lng } = e.latlng;
      const fields = hotFilter.battle ? this.battles.filter(b => pointInGeom(lat, lng, b.f.geometry)) : [];
      const seen = new Set();
      const bf = fields.filter(b => { const k = b.f.properties.NAME.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
        .map(b => { const core = fields.some(x => x.core && x.f.properties.NAME.toLowerCase() === b.f.properties.NAME.toLowerCase());
          return `<div class="hot-battle"><b>${esc(b.f.properties.NAME)}</b> — ${esc(cap(b.f.properties.WAR))} battlefield
            <small>${core ? 'Inside the core area, where the main fighting happened.' : 'Inside the wider study area (troop movements, camps, skirmishes).'}</small></div>`; });
      let land = null;
      if (hotFilter.land) {
        try {
          const j = await fetch(`${OPENSPACE}/0/query?` + new URLSearchParams({ geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326',
            spatialRel: 'esriSpatialRelIntersects', outFields: 'SITE_NAME,FEE_OWNER,OWNER_TYPE,PUB_ACCESS', returnGeometry: 'false', f: 'json' })).then(r => r.json());
          land = (j.features || [])[0]?.attributes || null;
        } catch { land = undefined; }
      }
      if (!this._map) return;
      if (!bf.length && land === null) return;
      const lt = land && (HOT_LAND.find(l => l.code === land.OWNER_TYPE) || HOT_LAND_OTHER);
      const landHtml = land ? `<div class="hot-land" style="border-color:rgb(${lt.color})"><b>${esc(clean(land.SITE_NAME) || 'Protected land')}</b>
            <small>Owner: ${esc(clean(land.FEE_OWNER) || 'unknown')}</small><span>${esc(lt.note)}</span></div>`
        : land === undefined ? '<div class="hot-land"><span>Could not check land ownership here.</span></div>'
        : hotFilter.land ? '<div class="hot-land ok"><span>Not on mapped public or protected land. If it\'s private property, get the owner\'s permission first.</span></div>' : '';
      L.popup({ maxWidth: 300 }).setLatLng(e.latlng).setContent(`<div class="mhc-pop">${bf.join('')}${landHtml}
        ${bf.length ? '<div class="mhc-foot">Battlefield lines: National Park Service American Battlefield Protection Program.</div>' : ''}</div>`).openOn(this._map);
    },
  });
  const cap = s => String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

  function hotPopup(p, cats, demo) {
    const head = cats.map(c => `<span class="hot-tag" style="background:${c.color}">${esc(c.label)}</span>`).join('');
    return `<div class="hot-why">${head}<p>${esc(cats[0].why)}</p>
      ${demo ? '<p><b>The building is gone.</b> Its yard and cellar area may hold finds, but check who owns the land now.</p>' : ''}</div>` +
      macrisPopup(p, false) +
      `<div class="mhc-foot hot-legal">Always get the landowner's permission. No detecting on federal land; state land needs permits.</div>`;
  }

  // Harvard Map Collection: Cloud-Optimized GeoTIFFs read straight from Harvard's server.
  // A volume of atlas plates loads only the plates near the view.
  let cogLibs = null;
  function loadCogLibs() {
    const add = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    return cogLibs || (cogLibs = add('https://unpkg.com/georaster@1.6.0/dist/georaster.browser.bundle.min.js')
      .then(() => add('https://unpkg.com/georaster-layer-for-leaflet@3.10.0/dist/v3/webpack/bundle/georaster-layer-for-leaflet.min.js')));
  }
  const HarvardLayer = L.Layer.extend({
    initialize(entry, pane) { this.entry = entry; this.pane = pane; this.opacity = 1; this.status = ''; this.plates = new Map(); },
    onAdd(m) {
      this.group = L.layerGroup().addTo(m);
      this._update = debounce(() => this._load(), 250);
      m.on('moveend', this._update, this);
      this._load();
    },
    onRemove(m) { m.off('moveend', this._update, this); m.removeLayer(this.group); this.plates.clear(); this._gone = true; },
    setOpacity(o) { this.opacity = o; this.group && this.group.eachLayer(l => l.setOpacity(o)); },
    _setStatus(s) { this.status = s; renderStackStatus(); },
    async _load() {
      const m = this._map; if (!m) return;
      const multi = this.entry.plates.length > 1 && this.entry.plates.every(p => p.bounds.getNorth() - p.bounds.getSouth() < 0.05);
      const minZ = multi ? 14 : 11;
      if (m.getZoom() < minZ) { this._setStatus(multi ? 'Zoom in to street level to see these plates' : 'Zoom in to see this map'); return; }
      const near = this.entry.plates.filter(p => p.bounds.intersects(m.getBounds().pad(0.3)) && !this.plates.has(p.url));
      if (!near.length) { if (!this.plates.size) this._setStatus('Outside this map’s area'); return; }
      this._setStatus('Loading from Harvard…');
      try {
        await loadCogLibs();
        await Promise.all(near.slice(0, 24).map(async p => {
          this.plates.set(p.url, null);
          const gr = await parseGeoraster(p.url);
          if (this._gone) return;
          // Scans rotated onto the map have black (or alpha-0) corners: draw those as see-through.
          // Many of these JPEG-compressed files store colour as YCbCr, which must be converted to RGB.
          let ycbcr = false;
          try { ycbcr = (await gr._geotiff.getImage()).fileDirectory.PhotometricInterpretation === 6; } catch { /* assume RGB */ }
          const bands = gr.numberOfRasters;
          const clamp = x => (x < 0 ? 0 : x > 255 ? 255 : Math.round(x));
          const lyr = new GeoRasterLayer({
            georaster: gr, pane: this.pane, opacity: this.opacity, resolution: 256, keepBuffer: 4,
            pixelValuesToColorFn: v => {
              if (bands === 4 && v[3] === 0) return null;
              let r = v[0], g = bands >= 3 ? v[1] : v[0], b = bands >= 3 ? v[2] : v[0];
              if (ycbcr && bands >= 3) {
                const Y = v[0], cb = v[1] - 128, cr = v[2] - 128;
                r = clamp(Y + 1.402 * cr); g = clamp(Y - 0.344136 * cb - 0.714136 * cr); b = clamp(Y + 1.772 * cb);
              }
              return r < 6 && g < 6 && b < 6 ? null : `rgb(${r},${g},${b})`;
            },
          });
          this.plates.set(p.url, lyr);
          this.group.addLayer(lyr);
        }));
        this._setStatus(near.length > 24 ? 'Pan or zoom to load more plates' : '');
      } catch (e) {
        near.forEach(p => { if (!this.plates.get(p.url)) this.plates.delete(p.url); });
        this._setStatus('Could not load from Harvard — pan to retry');
      }
    },
  });

  function makeLayer(entry, pane) {
    if (entry.kind === 'harvard') return new HarvardLayer(entry, pane);
    if (entry.kind === 'topo' || entry.kind === 'topoera') return new TopoLayer(entry, pane);
    if (entry.kind === 'macris') return new MacrisLayer(entry, pane);
    if (entry.kind === 'hotspot') return new HotspotLayer(entry, pane);
    if (entry.kind === 'atlas') return makeAtlasLayer(entry, pane);
    if (entry.kind === 'topo') return new TopoLayer(entry, pane);
    return makeTileLayer(entry, pane);
  }

  // ---------- Stack ----------
  function inStack(id) { return stack.findIndex(s => s.entry.id === id); }

  function addToStack(entry, { silent } = {}) {
    if (inStack(entry.id) >= 0) return;
    const pane = 'stack' + (++paneSeq);
    map.createPane(pane);
    const layer = makeLayer(entry, pane);
    const item = { entry, layer, pane, opacity: ['aerial', 'terrain', 'macris', 'hotspot'].includes(entry.kind) ? 1 : 0.85, visible: true };
    layer.on && layer.on('failed', () => toast('Could not load ' + entry.title));
    stack.unshift(item);
    layer.addTo(map);
    layer.setOpacity && layer.setOpacity(item.opacity);
    layer.on && layer.on('ready', () => layer.setOpacity(item.opacity));
    applyOrder();
    if (!silent) {
      if (entry.kind === 'macris' && map.getZoom() < MACRIS_MIN_ZOOM) toast('Zoom in to street level to see historic sites');
      if (entry.kind === 'atlas' && map.getZoom() < ATLAS_MIN_ZOOM) toast('Zoom in closer to see this atlas');
      if (entry.kind === 'topo' && map.getZoom() < TOPO_MIN_ZOOM) toast('Zoom in closer to see this topo map');
    }
    refresh();
  }

  function removeFromStack(id) {
    const i = inStack(id); if (i < 0) return;
    const it = stack[i];
    map.removeLayer(it.layer);
    const p = map.getPane(it.pane); if (p) p.remove();
    stack.splice(i, 1);
    if (cmp && (id === cmp.a || id === cmp.b)) { cmp = null; cmpBar.hidden = true; }
    applyOrder(); refresh();
  }

  function applyOrder() {
    stack.forEach((it, i) => {
      const p = map.getPane(it.pane);
      p.style.zIndex = 400 + (stack.length - i);
      p.style.display = it.visible ? '' : 'none';
      p.style.clip = '';
    });
    updateSwipe();
  }

  function toggleEntry(entry) { inStack(entry.id) >= 0 ? removeFromStack(entry.id) : addToStack(entry); }

  // ---------- Swipe ----------
  const swipeBar = L.DomUtil.create('div', 'swipe-bar', map.getContainer());
  swipeBar.style.display = 'none';
  function updateSwipe() {
    stack.forEach(it => { const p = map.getPane(it.pane); if (p) p.style.clip = ''; });
    const top = (cmp && cmpItem('b')) || stack.find(s => s.visible);
    if (!swipeOn || !top) { swipeBar.style.display = 'none'; return; }
    const size = map.getSize();
    const nw = map.containerPointToLayerPoint([0, 0]);
    const se = map.containerPointToLayerPoint(size);
    const x = nw.x + size.x * swipeX;
    map.getPane(top.pane).style.clip = `rect(${nw.y}px, ${x}px, ${se.y}px, ${nw.x}px)`;
    swipeBar.style.display = '';
    swipeBar.style.left = (size.x * swipeX) + 'px';
  }
  map.on('move zoomend resize', updateSwipe);
  swipeBar.addEventListener('pointerdown', ev => {
    ev.preventDefault(); ev.stopPropagation();
    map.dragging.disable();
    swipeBar.setPointerCapture(ev.pointerId);
    const move = e => {
      const r = map.getContainer().getBoundingClientRect();
      swipeX = Math.min(0.98, Math.max(0.02, (e.clientX - r.left) / r.width));
      if (cmp && cmp.mode === 'swipe') { cmp.v = swipeX; $('#cmp-slider').value = Math.round(swipeX * 100); }
      updateSwipe();
    };
    const up = () => { swipeBar.removeEventListener('pointermove', move); swipeBar.removeEventListener('pointerup', up); map.dragging.enable(); writeHash(); };
    swipeBar.addEventListener('pointermove', move);
    swipeBar.addEventListener('pointerup', up);
  });
  L.DomEvent.disableClickPropagation(swipeBar);

  // ---------- Catalog loading ----------
  function geomBounds(g) {
    let s = 90, w = 180, n = -90, e = -180;
    const walk = c => { if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); };
    walk(g.coordinates);
    return L.latLngBounds([s, w], [n, e]);
  }

  async function loadAtlases() {
    const indexes = loadIndexes();
    try {
      const j = await fetch(ATLAS_INDEX).then(r => r.json());
      for (const f of j.features) {
        const p = f.properties;
        if (!p.source || p.source.type !== 'tilejson' || !f.geometry) continue;
        const id = 'atlas-' + String(p.identifier).split('/').pop();
        const yr = parseInt(p.year, 10);
        const pub = (p.bibliographicEntry || '').match(/\(([^,)]+)/);
        catalog.set(id, {
          id, kind: 'atlas', year: isNaN(yr) ? null : yr,
          title: stripMd((p.bibliographicEntry || '').replace(/\s*\(.*$/, '')) || p.identifier,
          sub: (p.publisherShort || (pub && pub[1]) || ''),
          bib: p.bibliographicEntry, link: p.catalogPermalink,
          sourceUrl: p.source.url, geometry: f.geometry, bounds: geomBounds(f.geometry),
        });
      }
    } catch (e) {
      toast('Could not load the atlas index (Leventhal Center)');
    }
    await indexes;
    refresh();
    restoreStackFromHash();
  }

  // Static indexes built by tools/build-indexes.ps1 (every MA USGS topo edition; Harvard's georeferenced maps).
  async function loadIndexes() {
    const [topos, harvard] = await Promise.allSettled([loadDataScript('data/usgs-topos-ma.js?v=5', 'MA_TOPOS'), loadDataScript('data/harvard-ma.js?v=5', 'MA_HARVARD')]);
    if (topos.status === 'fulfilled') {
      for (const t of topos.value) {
        const [w, s, e, n] = t.b;
        catalog.set('topo-' + t.id, {
          id: 'topo-' + t.id, oid: t.id, kind: 'topo', year: t.y, scale: t.s,
          title: `${t.n}, MA`, sub: `USGS 1:${Number(t.s).toLocaleString()}`,
          bounds: L.latLngBounds([s, w], [n, e]),
          geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
        });
      }
    } else toast('Could not load the USGS topo list');
    if (harvard.status === 'fulfilled') {
      for (const h of harvard.value) {
        const [w, s, e, n] = h.b;
        // "Concord, Massachusetts, 1830" -> "Concord" (the year has its own column)
        let title = h.t.replace(/,\s*Massachusetts\b/, '');
        if (/^\s*[,(]/.test(title)) title = h.t;
        const noYear = title.replace(new RegExp(`,?\\s*(ca\\.\\s*)?${h.y}\\b`), '').trim();
        if (noYear && !/^[,(]/.test(noYear)) title = noYear;
        const plates = h.p.map(([url, pw, ps, pe, pn]) => ({ url, bounds: L.latLngBounds([ps, pw], [pn, pe]) }));
        catalog.set('hv-' + h.id.replace(/^harvard-/, ''), {
          id: 'hv-' + h.id.replace(/^harvard-/, ''), kind: 'harvard', year: h.y,
          title, sub: 'Harvard Map Collection',
          link: h.l, plates, bounds: L.latLngBounds([s, w], [n, e]),
          geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
        });
      }
    } else toast('Could not load the Harvard map list');
  }
  // ---------- Rendering: maps list ----------
  function visibleEntries() {
    const view = map.getBounds();
    const z = map.getZoom();
    const out = [];
    for (const e of catalog.values()) {
      if (e.year != null && (e.year < yearLo || e.year > yearHi)) continue;
      if (!e.bounds.intersects(view)) continue;
      if ((e.kind === 'topo' || e.kind === 'harvard') && z < TOPO_MIN_ZOOM) continue;
      out.push(e);
    }
    return out;
  }

  function renderMaps() {
    const z = map.getZoom();
    const list = visibleEntries();
    const groups = { hotspot: [], macris: [], atlas: [], harvard: [], topoera: [], topo: [], aerial: [], terrain: [] };
    list.forEach(e => groups[e.kind].push(e));
    groups.atlas.sort((a, b) => (a.year || 0) - (b.year || 0));
    groups.harvard.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
    groups.topo.sort((a, b) => (a.year - b.year) || (a.scale - b.scale));
    groups.aerial.sort((a, b) => a.year - b.year);

    let hint = '';
    if (!MA_BOUNDS.intersects(map.getBounds())) hint = 'Pan back to Massachusetts.';
    else if (z < TOPO_MIN_ZOOM) hint = 'Search for a town or zoom in to list its old town maps, atlases and USGS topo sheets.';
    $('#maps-hint').textContent = hint;

    const html = [];
    for (const kind of ['hotspot', 'macris', ...KIND_ORDER]) {
      const items = groups[kind];
      const extra = '';
      if (kind === 'hotspot') { if (items.length) html.push(hotGroupHtml(items[0])); continue; }
      if (kind === 'macris') {
        if (!items.length) continue;
        html.push(macrisGroupHtml(items[0]));
        continue;
      }
      if (kind === 'atlas' && !items.length) {
        if (z >= TOPO_MIN_ZOOM) html.push(`<div class="group"><h4>${KIND_LABEL.atlas}</h4><p class="empty">No georeferenced atlas covers this view yet. Atlases exist mostly for eastern MA cities and towns.</p></div>`);
        continue;
      }
      if (!items.length) continue;
      html.push(`<div class="group"><h4>${KIND_LABEL[kind]} <small>${items.length || ''}</small> ${extra}</h4>`);
      for (const e of items) {
        const on = inStack(e.id) >= 0;
        html.push(`<div class="item ${on ? 'on' : ''}" data-id="${esc(e.id)}">
          <span class="swatch k-${e.kind}"></span>
          <span class="yr">${e.year ?? ''}</span>
          <span class="t">${esc(e.title)}${e.sub ? `<small>${esc(e.sub)}</small>` : ''}</span>
          <span class="add">${on ? '✓' : '+'}</span></div>`);
      }
      html.push('</div>');
    }
    $('#maps-list').innerHTML = html.join('');
    renderTimeline(list);
  }

  function macrisGroupHtml(e) {
    const on = inStack(e.id) >= 0;
    const legend = MHC_LEGEND.filter(l => l[2]).map(([, c, label]) => `<span><i style="background:${c}"></i>${label}</span>`).join('') +
      `<span><i class="demo"></i>Demolished / lost</span>`;
    const types = MHC_TYPES.map(t => `<label><input type="checkbox" data-mhc-type="${t}" ${macrisFilter.types.has(t) ? 'checked' : ''}> ${t === 'Burial Ground' ? 'Burial grounds' : t + 's'}</label>`).join('');
    return `<div class="group"><h4>${KIND_LABEL.macris}</h4>
      <div class="item ${on ? 'on' : ''}" data-id="${e.id}">
        <span class="swatch k-macris"></span>
        <span class="t">${esc(e.title)}<small>${esc(e.sub)}</small></span>
        <span class="add">${on ? '✓' : '+'}</span></div>
      ${on ? `<div class="mhc-panel">
        <div class="mhc-legend">${legend}</div>
        <div class="mhc-filters">${types}</div>
        <label class="mhc-demo"><input type="checkbox" id="mhc-demolished" ${macrisFilter.demolishedOnly ? 'checked' : ''}> Only show demolished / lost buildings</label>
        <p class="hint">Sites built after the upper year on the slider are hidden. Archaeological site locations are confidential and are not in this public data.</p>
      </div>` : ''}</div>`;
  }

  function hotGroupHtml(e) {
    const on = inStack(e.id) >= 0;
    const cats = HOT_CATS.map(c => `<label><input type="checkbox" data-hot-cat="${c.id}" ${hotFilter.cats.has(c.id) ? 'checked' : ''}><i style="background:${c.color}"></i>${c.label}</label>`).join('');
    const land = [...HOT_LAND, HOT_LAND_OTHER].map(l => `<span><i class="sq" style="background:rgba(${l.color},.45);border-color:rgb(${l.color})"></i>${l.label}</span>`).join('');
    return `<div class="group"><h4>Where to detect</h4>
      <div class="item ${on ? 'on' : ''}" data-id="${e.id}">
        <span class="swatch k-hotspot"></span>
        <span class="t">${esc(e.title)}<small>${esc(e.sub)}</small></span>
        <span class="add">${on ? '✓' : '+'}</span></div>
      ${on ? `<div class="mhc-panel hot-panel">
        <label class="hot-row"><input type="checkbox" data-hot="battle" ${hotFilter.battle ? 'checked' : ''}><i class="bf"></i>Revolutionary War battlefields (National Park Service)</label>
        <div class="hot-cats">${cats}</div>
        <label class="hot-row"><input type="checkbox" data-hot="pre1900" ${hotFilter.pre1900 ? 'checked' : ''}> Only places built before 1900</label>
        <label class="hot-row"><input type="checkbox" data-hot="demoOnly" ${hotFilter.demoOnly ? 'checked' : ''}> Only buildings that are gone (cellar holes, lost sites)</label>
        <label class="hot-row"><input type="checkbox" data-hot="land" ${hotFilter.land ? 'checked' : ''}> Shade public &amp; protected land</label>
        ${hotFilter.land ? `<div class="mhc-legend">${land}</div>` : ''}
        <p class="hint">Dots cover the whole state; hover one for its name. A hollow dashed ring means the building is gone. Click anywhere on the map to see which battlefield it's in and who owns the land.
          Burial grounds are left out on purpose: disturbing graves is a crime.</p>
        <p class="hot-warn"><b>Check before you swing.</b> Much of Lexington, Concord, Bunker Hill and Dorchester Heights is National Park land, where detecting is a federal crime.
          State land needs permits, and private land needs the owner's OK.</p>
      </div>` : ''}</div>`;
  }

  function macrisLayer() { const i = inStack('macris'); return i >= 0 ? stack[i].layer : null; }
  function hotLayer() { const i = inStack('hotspots'); return i >= 0 ? stack[i].layer : null; }

  function renderTimeline(list) {
    const span = YEAR_MAX - YEAR_MIN;
    $('#timeline').innerHTML = list.filter(e => e.year).map(e =>
      `<i class="${inStack(e.id) >= 0 ? 'on' : ''}" data-id="${esc(e.id)}" title="${esc(entryLabel(e))}"
          style="left:${((e.year - YEAR_MIN) / span) * 100}%;background:${KIND_COLOR[e.kind]}"></i>`).join('');
  }

  // ---------- Rendering: stack ----------
  function renderStack() {
    $('#stack-count').textContent = stack.length;
    if (!stack.length) {
      $('#stack-list').innerHTML = '<li class="empty" style="border:none;background:none">Nothing stacked yet. Pick maps from “Maps here”.</li>';
      return;
    }
    $('#stack-list').innerHTML = stack.map((it, i) => `
      <li data-id="${esc(it.entry.id)}">
        <div class="top">
          <span class="swatch k-${it.entry.kind}" style="height:18px"></span>
          <input type="checkbox" data-act="vis" ${it.visible ? 'checked' : ''} title="Show / hide">
          <span class="name">${esc(entryLabel(it.entry))}</span>
          <button data-act="up" ${i === 0 ? 'disabled' : ''} title="Move up">▲</button>
          <button data-act="down" ${i === stack.length - 1 ? 'disabled' : ''} title="Move down">▼</button>
          <button data-act="zoom" title="Zoom to map">⌖</button>
          <button data-act="remove" title="Remove">✕</button>
        </div>
        <input type="range" min="0" max="100" value="${Math.round(it.opacity * 100)}" data-act="opacity" title="Opacity">
        <div class="status" data-status></div>
      </li>`).join('');
    renderStackStatus();
  }

  function renderStackStatus() {
    const z = map.getZoom();
    document.querySelectorAll('#stack-list li[data-id]').forEach(li => {
      const it = stack[inStack(li.dataset.id)]; if (!it) return;
      let s = '';
      if (['topo', 'topoera', 'harvard', 'macris', 'hotspot'].includes(it.entry.kind)) s = it.layer.status;
      else if (it.entry.kind === 'atlas' && z < ATLAS_MIN_ZOOM) s = 'Zoom in to see this atlas';
      else if (!it.entry.bounds.intersects(map.getBounds())) s = 'Outside the current view';
      li.querySelector('[data-status]').textContent = s;
    });
  }

  function refresh() { renderMaps(); renderStack(); renderCompareOptions(); writeHash(); }

  // ---------- Sidebar events ----------
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  }));

  $('#maps-list').addEventListener('click', ev => {
    const el = ev.target.closest('.item'); if (!el) return;
    toggleEntry(catalog.get(el.dataset.id));
  });
  $('#maps-list').addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.hotCat || t.dataset.hot) {
      if (t.dataset.hotCat) t.checked ? hotFilter.cats.add(t.dataset.hotCat) : hotFilter.cats.delete(t.dataset.hotCat);
      else hotFilter[t.dataset.hot] = t.checked;
      const hl = hotLayer(); if (hl) hl.applyFilter();
      if (t.dataset.hot === 'land') renderMaps();
      return;
    }
    if (t.dataset.mhcType) t.checked ? macrisFilter.types.add(t.dataset.mhcType) : macrisFilter.types.delete(t.dataset.mhcType);
    else if (t.id === 'mhc-demolished') macrisFilter.demolishedOnly = t.checked;
    else return;
    const ml = macrisLayer(); if (ml) ml.applyFilter();
  });
  $('#maps-list').addEventListener('mouseover', ev => {
    const el = ev.target.closest('.item'); footprint.clearLayers();
    if (!el) return;
    const e = catalog.get(el.dataset.id);
    if (e && e.geometry) footprint.addData(e.geometry);
  });
  $('#maps-list').addEventListener('mouseleave', () => footprint.clearLayers());
  $('#timeline').addEventListener('click', ev => {
    const el = ev.target.closest('i'); if (el) toggleEntry(catalog.get(el.dataset.id));
  });

  function onYears() {
    let lo = +$('#year-min').value, hi = +$('#year-max').value;
    if (lo > hi) [lo, hi] = [hi, lo];
    yearLo = lo; yearHi = hi;
    $('#year-out').textContent = `${lo} – ${hi}`;
    renderMaps();
    const ml = macrisLayer(); if (ml) ml.applyFilter(); const hl = hotLayer(); if (hl) hl.applyFilter();
  }
  $('#year-min').addEventListener('input', onYears);
  $('#year-max').addEventListener('input', onYears);

  $('#stack-list').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-act]'); if (!btn) return;
    const id = btn.closest('li').dataset.id; const i = inStack(id); if (i < 0) return;
    const act = btn.dataset.act;
    if (act === 'remove') removeFromStack(id);
    else if (act === 'up' && i > 0) { [stack[i - 1], stack[i]] = [stack[i], stack[i - 1]]; applyOrder(); refresh(); }
    else if (act === 'down' && i < stack.length - 1) { [stack[i + 1], stack[i]] = [stack[i], stack[i + 1]]; applyOrder(); refresh(); }
    else if (act === 'zoom') {
      const e = stack[i].entry;
      if (e.statewide) map.fitBounds(MA_BOUNDS); else map.fitBounds(e.bounds, { maxZoom: e.kind === 'atlas' ? 14 : 13 });
    } else if (act === 'vis') { stack[i].visible = btn.checked; applyOrder(); }
  });
  $('#stack-list').addEventListener('input', ev => {
    if (ev.target.dataset.act !== 'opacity') return;
    const it = stack[inStack(ev.target.closest('li').dataset.id)];
    it.opacity = ev.target.value / 100; it.layer.setOpacity(it.opacity);
    if (cmp && cmp.mode === 'fade' && it.entry.id === cmp.b) { cmp.v = it.opacity; $('#cmp-slider').value = Math.round(it.opacity * 100); }
  });
  $('#clear-stack').addEventListener('click', () => { [...stack].forEach(s => removeFromStack(s.entry.id)); });
  $('#labels-toggle').addEventListener('change', e => e.target.checked ? labelsLayer.addTo(map) : map.removeLayer(labelsLayer));
  $('#swipe-toggle').addEventListener('change', e => {
    swipeOn = e.target.checked;
    if (cmp) { cmp.mode = swipeOn ? 'swipe' : 'fade'; applyCompare(); writeHash(); } else updateSwipe();
  });

  // ---------- Compare two maps ----------
  const cmpBar = L.DomUtil.create('div', 'cmp-bar', map.getContainer());
  cmpBar.hidden = true;
  cmpBar.innerHTML = `<span class="cmp-name" data-side="a"></span>
    <input type="range" min="0" max="100" value="50" id="cmp-slider" aria-label="Blend between map A and map B">
    <span class="cmp-name" data-side="b"></span>
    <div class="cmp-btns"><button data-cmp="mode" class="ghost"></button><button data-cmp="swap" class="ghost" title="Swap the two maps">⇄ Swap</button><button data-cmp="close" class="ghost" title="Stop comparing">✕</button></div>`;
  L.DomEvent.disableClickPropagation(cmpBar);
  L.DomEvent.disableScrollPropagation(cmpBar);

  function cmpItem(side) { const i = cmp ? inStack(cmp[side]) : -1; return i >= 0 ? stack[i] : null; }

  function startCompare(aId, bId, v = 0.5, mode = 'fade') {
    const A = catalog.get(aId), B = catalog.get(bId);
    if (!A || !B) return toast('Pick two maps first');
    if (aId === bId) return toast('Pick two different maps');
    cmp = null;
    [...stack].forEach(s => { if (![aId, bId, 'macris', 'hotspots'].includes(s.entry.id)) removeFromStack(s.entry.id); });
    addToStack(A, { silent: true });
    addToStack(B, { silent: true });
    const rank = id => (id === 'macris' || id === 'hotspots' ? 0 : id === bId ? 1 : 2);   // site dots stay on top, then B, then A
    stack.sort((x, y) => rank(x.entry.id) - rank(y.entry.id));
    stack.forEach(s => { s.visible = true; });
    cmp = { a: aId, b: bId, v, mode };
    $('#cmp-a').dataset.picked = $('#cmp-b').dataset.picked = '1';
    const a = cmpItem('a'); a.opacity = 1; a.layer.setOpacity(1);
    swipeOn = mode === 'swipe'; $('#swipe-toggle').checked = swipeOn;
    applyOrder(); applyCompare(); refresh();
    const z = map.getZoom();
    const need = e => (e.kind === 'atlas' ? ATLAS_MIN_ZOOM : e.kind === 'topo' ? TOPO_MIN_ZOOM : e.minZoom || (e.kind === 'harvard' ? 11 : 0));
    if (z < Math.max(need(A), need(B))) toast('Zoom in closer to see both maps');
    else if (![A, B].every(e => e.bounds.intersects(map.getBounds()))) toast('One of these maps is outside the current view');
  }

  function applyCompare() {
    const A = cmpItem('a'), B = cmpItem('b');
    if (!cmp || !A || !B) { cmpBar.hidden = true; updateSwipe(); return; }
    if (cmp.mode === 'fade') { B.opacity = cmp.v; B.layer.setOpacity(cmp.v); }
    else { B.opacity = 1; B.layer.setOpacity(1); swipeX = Math.min(0.98, Math.max(0.02, cmp.v)); }
    cmpBar.hidden = false;
    cmpBar.querySelector('[data-side=a]').textContent = entryLabel(A.entry);
    cmpBar.querySelector('[data-side=b]').textContent = entryLabel(B.entry);
    cmpBar.querySelector('[data-side=a]').title = entryLabel(A.entry);
    cmpBar.querySelector('[data-side=b]').title = entryLabel(B.entry);
    $('#cmp-slider').value = Math.round(cmp.v * 100);
    cmpBar.querySelector('[data-cmp=mode]').textContent = cmp.mode === 'fade' ? 'Swipe' : 'Fade';
    cmpBar.querySelector('[data-cmp=mode]').title = cmp.mode === 'fade' ? 'Switch to a side-by-side swipe' : 'Switch to fading one map into the other';
    const r = document.querySelector(`#stack-list li[data-id="${CSS.escape(cmp.b)}"] input[data-act=opacity]`);
    if (r) r.value = Math.round(B.opacity * 100);
    updateSwipe();
  }

  function endCompare() {
    cmp = null; cmpBar.hidden = true;
    swipeOn = false; $('#swipe-toggle').checked = false;
    applyOrder(); refresh();
  }

  $('#cmp-slider').addEventListener('input', e => { if (!cmp) return; cmp.v = e.target.value / 100; applyCompare(); });
  $('#cmp-slider').addEventListener('change', () => writeHash());
  cmpBar.addEventListener('click', e => {
    const b = e.target.closest('[data-cmp]'); if (!b || !cmp) return;
    const act = b.dataset.cmp;
    if (act === 'close') return endCompare();
    if (act === 'swap') { startCompare(cmp.b, cmp.a, cmp.mode === 'fade' ? 1 - cmp.v : cmp.v, cmp.mode); $('#cmp-a').value = cmp.a; $('#cmp-b').value = cmp.b; return; }
    if (act === 'mode') {
      cmp.mode = cmp.mode === 'fade' ? 'swipe' : 'fade';
      cmp.v = 0.5;
      swipeOn = cmp.mode === 'swipe'; $('#swipe-toggle').checked = swipeOn;
      applyCompare(); writeHash();
    }
  });

  // Compare tab: Map A / Map B pickers, filled with the maps that cover the current view.
  function renderCompareOptions() {
    const selA = $('#cmp-a'), selB = $('#cmp-b');
    // Keep a map the person picked (or is comparing); otherwise re-suggest for the new view.
    const keepA = (cmp && cmp.a) || (selA.dataset.picked && selA.value), keepB = (cmp && cmp.b) || (selB.dataset.picked && selB.value);
    const list = visibleEntries().filter(e => e.kind !== 'macris' && e.kind !== 'hotspot');
    [keepA, keepB].forEach(id => { const e = id && catalog.get(id); if (e && !list.includes(e)) list.push(e); });
    list.sort((x, y) => (x.year ?? 9999) - (y.year ?? 9999) || entryLabel(x).localeCompare(entryLabel(y)));
    const opts = ['<option value="">Choose a map…</option>'];
    for (const kind of KIND_ORDER) {
      const items = list.filter(e => e.kind === kind); if (!items.length) continue;
      opts.push(`<optgroup label="${esc(KIND_LABEL[kind])}">` + items.map(e =>
        `<option value="${esc(e.id)}">${esc(entryLabel(e))}${e.kind === 'topo' ? ' (' + esc(e.sub) + ')' : ''}</option>`).join('') + '</optgroup>');
    }
    const html = opts.join('');
    selA.innerHTML = html; selB.innerHTML = html;
    // Suggest a pair: the oldest atlas/topo here underneath, the newest aerial photo on top.
    const old = list.find(e => e.kind === 'atlas' || e.kind === 'topo') || list.find(e => e.kind === 'aerial');
    const recent = list.filter(e => e.kind === 'aerial').pop();
    selA.value = keepA && list.some(e => e.id === keepA) ? keepA : (old ? old.id : '');
    selB.value = keepB && list.some(e => e.id === keepB) ? keepB : (recent ? recent.id : '');
    const z = map.getZoom();
    $('#cmp-empty').textContent = z < TOPO_MIN_ZOOM ? 'Zoom in to a town to see its old atlases and topo maps here — for now only statewide maps are listed.' : '';
  }
  ['#cmp-a', '#cmp-b'].forEach(s => $(s).addEventListener('change', e => { e.target.dataset.picked = e.target.value ? '1' : ''; }));
  $('#cmp-go').addEventListener('click', () => startCompare($('#cmp-a').value, $('#cmp-b').value));
  $('#cmp-swap-sel').addEventListener('click', () => {
    const a = $('#cmp-a').value; $('#cmp-a').value = $('#cmp-b').value; $('#cmp-b').value = a;
    $('#cmp-a').dataset.picked = $('#cmp-b').dataset.picked = '1';
    if (cmp) startCompare($('#cmp-a').value, $('#cmp-b').value, cmp.mode === 'fade' ? 1 - cmp.v : cmp.v, cmp.mode);
  });

  // ---------- Search (OpenStreetMap Nominatim, limited to MA) ----------
  $('#search').addEventListener('submit', async ev => {
    ev.preventDefault();
    const q = $('#search-input').value.trim(); if (!q) return;
    const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({
      q: /massachusetts|,\s*ma\b/i.test(q) ? q : q + ', Massachusetts', format: 'json', limit: '1',
      countrycodes: 'us', viewbox: '-73.55,42.9,-69.85,41.18', bounded: '1',
    });
    try {
      const [hit] = await fetch(url, { headers: { 'Accept-Language': 'en' } }).then(r => r.json());
      if (!hit) return toast('No place found in Massachusetts for “' + q + '”');
      const [s, n, w, e] = hit.boundingbox.map(Number);
      map.fitBounds([[s, w], [n, e]], { maxZoom: 15 });
      if (map.getZoom() < TOPO_MIN_ZOOM) map.setZoom(TOPO_MIN_ZOOM + 2);
    } catch { toast('Search failed'); }
  });

  // ---------- Sites (localStorage) ----------
  const SITES_KEY = 'ma-map-layers-sites';
  let sites = [];
  try { sites = JSON.parse(localStorage.getItem(SITES_KEY)) || []; } catch { sites = []; }
  const sitesLayer = L.layerGroup().addTo(map);
  const pinIcon = L.divIcon({ className: '', html: '<div class="site-pin"></div>', iconSize: [16, 16], iconAnchor: [8, 18] });
  let addingSite = false, editing = null;

  function saveSites() { localStorage.setItem(SITES_KEY, JSON.stringify(sites)); renderSites(); }
  function renderSites() {
    $('#site-count').textContent = sites.length;
    sitesLayer.clearLayers();
    sites.forEach(s => {
      L.marker([s.lat, s.lng], { icon: pinIcon, title: s.name }).addTo(sitesLayer)
        .bindPopup(`<b>${esc(s.name)}</b><br><small>${esc(s.kind)}${s.source ? ' · ' + esc(s.source) : ''}</small>${s.notes ? '<p>' + esc(s.notes).replace(/\n/g, '<br>') + '</p>' : ''}<a href="#" data-edit="${s.id}">Edit</a>`);
    });
    $('#sites-list').innerHTML = sites.length ? sites.map(s =>
      `<li data-id="${s.id}"><b>${esc(s.name)}</b><small>${esc(s.kind)}${s.source ? ' · ' + esc(s.source) : ''}</small></li>`).join('')
      : '<li class="empty">No sites yet.</li>';
  }
  function openSiteDialog(site) {
    editing = site;
    const f = $('#site-form');
    f.name.value = site.name || ''; f.kind.value = site.kind || f.kind.options[0].value;
    f.source.value = site.source || ''; f.notes.value = site.notes || '';
    $('#site-form-title').textContent = site.id ? 'Edit site' : 'New site';
    $('#site-delete').hidden = !site.id;
    $('#site-dialog').hidden = false; f.name.focus();
  }
  $('#add-site').addEventListener('click', () => {
    addingSite = !addingSite; document.body.classList.toggle('adding', addingSite);
    $('#add-site').textContent = addingSite ? 'Click the map…' : '+ Add a site';
    if (addingSite) toast('Click on the map where the site is');
  });
  map.on('click', e => {
    if (!addingSite) return;
    addingSite = false; document.body.classList.remove('adding'); $('#add-site').textContent = '+ Add a site';
    const top = stack.find(s => s.visible);
    openSiteDialog({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6), source: top ? entryLabel(top.entry) : '' });
  });
  $('#site-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const f = ev.target;
    Object.assign(editing, { name: f.name.value.trim(), kind: f.kind.value, source: f.source.value.trim(), notes: f.notes.value.trim() });
    if (!editing.id) { editing.id = Date.now().toString(36); editing.created = new Date().toISOString(); sites.push(editing); }
    $('#site-dialog').hidden = true; saveSites();
  });
  $('#site-cancel').addEventListener('click', () => { $('#site-dialog').hidden = true; });
  $('#site-delete').addEventListener('click', () => {
    if (!confirm('Delete “' + editing.name + '”?')) return;
    sites = sites.filter(s => s.id !== editing.id); $('#site-dialog').hidden = true; saveSites();
  });
  $('#sites-list').addEventListener('click', ev => {
    const li = ev.target.closest('li[data-id]'); if (!li) return;
    const s = sites.find(x => x.id === li.dataset.id);
    map.setView([s.lat, s.lng], Math.max(map.getZoom(), 16));
  });
  map.on('popupopen', e => {
    const a = e.popup.getElement().querySelector('[data-edit]');
    if (a) a.addEventListener('click', ev => { ev.preventDefault(); map.closePopup(); openSiteDialog(sites.find(s => s.id === a.dataset.edit)); });
    const sv = e.popup.getElement().querySelector('[data-save-mhc]');
    if (sv) sv.addEventListener('click', ev => {
      ev.preventDefault();
      const p = mhcPopupProps.get(sv.dataset.saveMhc) || {};
      const ll = e.popup.getLatLng();
      const demo = String(p.DEMOLISHED || '').trim().toLowerCase() === 'y';
      const name = clean(p.HISTORIC_N) || clean(p.COMMON_NAM) || clean(p.ADDRESS) || 'Historic property';
      const kind = p.TYPE === 'Burial Ground' ? 'Cemetery' : /mill|dam/i.test(p.USE_TYPE || '') ? 'Mill / dam'
        : /school|church|meeting/i.test(p.USE_TYPE || '') ? 'School / church / meeting house'
        : demo ? 'Cellar hole / house site' : 'Other landmark';
      map.closePopup();
      openSiteDialog({
        lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), name, kind,
        source: `MHC inventory ${clean(p.MHCN)}`,
        notes: [clean(p.ADDRESS) && `${clean(p.ADDRESS)}, ${clean(p.TOWN_NAME)}`, clean(p.CONSTRUCTI) && `Built ${clean(p.CONSTRUCTI)}`, demo && 'Listed as demolished'].filter(Boolean).join('\n'),
      });
    });
  });
  $('#export-sites').addEventListener('click', () => {
    const gj = { type: 'FeatureCollection', features: sites.map(({ lat, lng, ...p }) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [lng, lat] } })) };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(gj, null, 2)], { type: 'application/geo+json' }));
    a.download = 'ma-sites.geojson'; a.click(); URL.revokeObjectURL(a.href);
  });
  $('#import-sites').addEventListener('change', async ev => {
    const file = ev.target.files[0]; if (!file) return;
    try {
      const gj = JSON.parse(await file.text());
      let n = 0;
      for (const f of gj.features || []) {
        if (!f.geometry || f.geometry.type !== 'Point') continue;
        const [lng, lat] = f.geometry.coordinates;
        const p = f.properties || {};
        const id = p.id || (Date.now().toString(36) + n);
        if (sites.some(s => s.id === id)) continue;
        sites.push({ id, lat, lng, name: p.name || 'Imported site', kind: p.kind || 'Other landmark', source: p.source || '', notes: p.notes || '', created: p.created });
        n++;
      }
      saveSites(); toast(`Imported ${n} site${n === 1 ? '' : 's'}`);
    } catch { toast('That file is not valid GeoJSON'); }
    ev.target.value = '';
  });

  // ---------- Permalink (#zoom/lat/lng/layer,layer) ----------
  const bootHash = readHash();
  let restoring = !!(bootHash && bootHash.ids.length);   // don't overwrite the shared link until its layers are restored
  function writeHash() {
    if (restoring) return;
    const c = map.getCenter();
    const ids = stack.map(s => s.entry.id).reverse().join(',');
    const cmpPart = cmp && cmpItem('a') && cmpItem('b') ? `/${cmp.mode === 'swipe' ? 's' : 'f'}${Math.round(cmp.v * 100)},${cmp.a},${cmp.b}` : '';
    history.replaceState(null, '', `#${map.getZoom()}/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}${ids ? '/' + ids : ''}${ids ? cmpPart : ''}`);
  }
  // #zoom/lat/lng[/layer,layer,...][/f50,mapA,mapB]  (f = fade, s = swipe; number = slider %)
  function readHash() { // hoisted: used before writeHash's state is set up
    const [z, lat, lng, ids, cmpPart] = location.hash.slice(1).split('/');
    if (!z || isNaN(+z) || isNaN(+lat) || isNaN(+lng)) return null;
    const m = /^([fs])(\d{1,3}),([^,]+),([^,]+)$/.exec(cmpPart || '');
    const cmpH = m ? { mode: m[1] === 's' ? 'swipe' : 'fade', v: Math.min(100, +m[2]) / 100, a: m[3], b: m[4] } : null;
    return { z: +z, lat: +lat, lng: +lng, ids: ids ? ids.split(',') : [], cmp: cmpH };
  }
  async function restoreStackFromHash() {
    const h = bootHash; if (!h || !h.ids.length) return;
    h.ids.forEach(id => { const e = catalog.get(id); if (e) addToStack(e, { silent: true }); });
    restoring = false;
    if (h.cmp && catalog.has(h.cmp.a) && catalog.has(h.cmp.b)) {
      startCompare(h.cmp.a, h.cmp.b, h.cmp.v, h.cmp.mode);
      $('#cmp-a').value = h.cmp.a; $('#cmp-b').value = h.cmp.b;
    }
    refresh();
  }

  // ---------- Boot ----------
  if (bootHash) map.setView([bootHash.lat, bootHash.lng], bootHash.z); else map.fitBounds(MA_BOUNDS);
  map.on('moveend', refresh);
  window.addEventListener('hashchange', () => {
    const n = readHash(); if (!n) return;
    const c = map.getCenter();
    if (n.z !== map.getZoom() || Math.abs(n.lat - c.lat) > 1e-4 || Math.abs(n.lng - c.lng) > 1e-4) map.setView([n.lat, n.lng], n.z);
  });
  map.on('zoomend', renderStackStatus);
  renderSites();
  refresh();
  loadAtlases();
})();
