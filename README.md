# MA Map Layers

Stack historic maps of Massachusetts on top of each other to find old landmarks, lost buildings and places worth a closer look.

**Map sources** (all loaded live from public services):
- Town & city atlases, 1798–1938: Leventhal Map & Education Center at the Boston Public Library (Atlascope)
- USGS historical topographic maps, 1886–1989: USGS Historical Topographic Map Collection, served by Esri
- Aerial photos, 1990s–2025, and LiDAR terrain: MassGIS
- Historic properties inventory: Massachusetts Historical Commission (the data behind MACRIS), served by MassGIS
- Historic town & county maps, 1600s–1960s: Harvard Map Collection (public Cloud-Optimized GeoTIFFs)
- High-detection areas: NPS American Battlefield Protection Program boundaries, MHC sites by past use, and MassGIS protected open space (to show where detecting is banned or needs a permit)

The map indexes in `data/` are rebuilt with `tools/build-indexes.ps1` and `tools/build-hotspots.ps1`.

Sites you save in "My sites" are stored only in your own browser.

Before digging anywhere in Massachusetts, check permit rules with the Massachusetts Historical Commission and get landowner permission.

## Run locally

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```

Then open http://localhost:8080.
