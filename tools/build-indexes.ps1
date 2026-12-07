# Rebuilds the static map indexes in data/. Run from the project folder:
#   powershell -ExecutionPolicy Bypass -File tools\build-indexes.ps1
# Needs git and internet access. Writes:
#   data/usgs-topos-ma.js     every USGS historical topo sheet for Massachusetts (Esri HTMC service)
#   data/harvard-ma.js        Harvard Map Collection georeferenced historic maps of Massachusetts (public COGs)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dataDir = Join-Path $root 'data'
New-Item -ItemType Directory -Force $dataDir | Out-Null

function Write-Json($path, $rows, $var) {
  # A plain script (window.X = [...]) so index.html also works when opened straight from disk; one record per line keeps diffs readable
  $lines = $rows | ForEach-Object { $_ | ConvertTo-Json -Compress -Depth 4 }
  [IO.File]::WriteAllText($path, "window.$var = [`n" + ($lines -join ",`n") + "`n];`n", [Text.UTF8Encoding]::new($false))
}

# ---------- USGS topos ----------
$svc = 'https://historical1.arcgis.com/arcgis/rest/services/USGS_Historical_Topographic_Maps/ImageServer/query'
$feats = @()
for ($offset = 0; ; $offset += 1000) {
  $q = @{ where = "State='MA'"; outFields = 'OBJECTID,Map_Name,DateCurrent,Map_Scale'; returnGeometry = 'true'; outSR = '4326';
          orderByFields = 'OBJECTID'; resultOffset = $offset; resultRecordCount = 1000; geometryPrecision = 5; f = 'json' }
  $r = $null
  for ($try = 0; $try -lt 4 -and -not $r; $try++) { try { $r = Invoke-RestMethod $svc -Body $q -TimeoutSec 120 } catch { Start-Sleep 3 } }
  if (-not $r) { throw "USGS query failed at offset $offset" }
  $feats += $r.features
  Write-Host "USGS: $($feats.Count) sheets"
  if ($r.features.Count -lt 1000) { break }
}
$seen = @{}
$topos = foreach ($f in $feats) {
  $a = $f.attributes
  $key = "$($a.Map_Name)|$($a.DateCurrent)|$($a.Map_Scale)"
  if ($seen[$key]) { continue }     # many sheets are reprints of the same edition
  $seen[$key] = 1
  $xs = $f.geometry.rings[0] | ForEach-Object { $_[0] }; $ys = $f.geometry.rings[0] | ForEach-Object { $_[1] }
  [ordered]@{ id = $a.OBJECTID; n = $a.Map_Name; y = $a.DateCurrent; s = $a.Map_Scale
              b = @([math]::Round(($xs | Measure-Object -Minimum).Minimum, 4), [math]::Round(($ys | Measure-Object -Minimum).Minimum, 4),
                    [math]::Round(($xs | Measure-Object -Maximum).Maximum, 4), [math]::Round(($ys | Measure-Object -Maximum).Maximum, 4)) }
}
Write-Json (Join-Path $dataDir 'usgs-topos-ma.js') $topos 'MA_TOPOS'
Write-Host "Wrote $($topos.Count) USGS editions"

# ---------- Harvard Map Collection ----------
$ogm = Join-Path $env:TEMP 'ogm-edu.harvard'
if (-not (Test-Path (Join-Path $ogm '.git'))) {
  git clone -q --depth 1 --filter=blob:none --sparse https://github.com/OpenGeoMetadata/edu.harvard.git $ogm
  git -C $ogm sparse-checkout set ogm-aardvark
} else { git -C $ogm pull -q }
$skip = 'Zoning|Water Resource|Wetland|Land Use|Precinct|Census|Flood|Aquifer|Open Space|Overlay|Assessor|Soils|Voting|Tax Map'
$maps = foreach ($file in Get-ChildItem (Join-Path $ogm 'ogm-aardvark') -Recurse -Filter *.json) {
  $r = Get-Content $file.FullName -Raw | ConvertFrom-Json
  if ($r.dct_accessRights_s -ne 'Public' -or -not ($r.gbl_resourceClass_sm -contains 'Maps')) { continue }
  if (($r.dct_spatial_sm -join ' ') -notmatch 'Massachusetts') { continue }
  $refs = $r.dct_references_s | ConvertFrom-Json
  $cog = $refs.'https://github.com/cogeotiff/cog-spec'; if (-not $cog) { continue }
  $title = ($r.dct_title_s -replace '\s*\(Raster Image\)\s*$', '').Trim()
  if ($title -match $skip) { continue }
  # Prefer the year in the title (the year the map shows); fall back to the index year.
  $ty = [regex]::Matches($title, '\b(1[5-9]\d\d)\b') | Select-Object -Last 1
  $year = if ($ty) { [int]$ty.Value } elseif ($r.gbl_indexYear_im) { [int]$r.gbl_indexYear_im[0] } else { $null }
  if (-not $year -or $year -ge 1970) { continue }
  if ($r.dcat_bbox -notmatch 'ENVELOPE\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)') { continue }
  $west = [double]$Matches[1]; $east = [double]$Matches[2]; $north = [double]$Matches[3]; $south = [double]$Matches[4]
  if (($east - $west) * ($north - $south) -gt 6) { continue }   # multi-state maps are too coarse to be useful here
  if ($title -match '\b(Index|Outline)\b.*$' -and $title -match 'Plate|Sanborn|Bromley') { continue }   # atlas index sheets overlap their plates
  $link = ($r.dct_identifier_sm | Where-Object { $_ -like 'https://hgl.harvard.edu/catalog/*' } | Select-Object -First 1)
  [pscustomobject]@{ id = $r.id; t = $title; y = $year; u = $cog; l = $link
                     b = @([math]::Round($west, 4), [math]::Round($south, 4), [math]::Round($east, 4), [math]::Round($north, 4)) }
}
# Atlas plates ("..., 1895 : Vol. 7 Roxbury, Plate 12") become one entry per volume, listing every plate.
# Multi-sheet maps ("Norfolk County, 1858 (Image 2 of 4)") likewise become one entry.
$entries = $maps | Group-Object { ($_.t -replace '\s*[,:]\s*Plate\s+\S+.*$', '') -replace '\s*\(Image \d+ of \d+\)', '' } | ForEach-Object {
  $g = $_.Group | Sort-Object { [int](([regex]::Match($_.t, '(?:Plate|Image)\s+(\d+)')).Groups[1].Value + '0') }
  $plates = @($g | ForEach-Object { , @($_.u, $_.b[0], $_.b[1], $_.b[2], $_.b[3]) })
  $unit = if ($g[0].t -match 'Plate') { 'plates' } else { 'sheets' }
  [ordered]@{ id = $g[0].id; t = $_.Name + $(if ($g.Count -gt 1) { " ($($g.Count) $unit)" } else { '' }); y = $g[0].y; l = $g[0].l
              b = @(($g | ForEach-Object { $_.b[0] } | Measure-Object -Minimum).Minimum, ($g | ForEach-Object { $_.b[1] } | Measure-Object -Minimum).Minimum,
                    ($g | ForEach-Object { $_.b[2] } | Measure-Object -Maximum).Maximum, ($g | ForEach-Object { $_.b[3] } | Measure-Object -Maximum).Maximum)
              p = $plates }
} | Sort-Object { $_.y }, { $_.t }
Write-Json (Join-Path $dataDir 'harvard-ma.js') $entries 'MA_HARVARD'
Write-Host "Wrote $($entries.Count) Harvard map entries from $(@($maps).Count) sheets"
