# Rebuilds data/hotspots-ma.js: every MHC inventory site in Massachusetts whose recorded use or name
# suggests coins and relics were dropped there (military, taverns, banks/stores, commons/ferries).
# Run from the project folder (takes ~5 minutes):
#   powershell -ExecutionPolicy Bypass -File tools\build-hotspots.ps1
# Keep the patterns in step with HOT_CATS in app.js.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$svc = 'https://services1.arcgis.com/hGdibHYSPO59RG1h/ArcGIS/rest/services/MHC_Inventory_GDB/FeatureServer/0/query'

$cats = @(   # bit, use pattern, name pattern
  @(1, 'Military|Armory|Barracks|Arsenal|Powder', '\b(Fort|Battle|Redoubt|Muster|Encampment|Garrison|Minute ?m[ae]n|Training (Field|Green)|Powder House|Arsenal|Armory|Camp [A-Z])'),
  @(2, 'Tavern|Hotel or Inn|Boarding House', '\b(Tavern|Inn|Ordinary|Coffee House|Stage House|Hotel)\b'),
  @(4, 'Bank|Store|Market|Post Office|Blacksmith|Toll|Custom', '\b(Bank|Store|Toll|Custom House|Exchange|Smithy|Blacksmith)\b'),
  @(8, 'Common|Meeting House|Fair|Picnic|Bandstand|Ferry|Wharf', '\b(Common|Meeting ?house|Ferry|Wharf|Fair ?grounds?|Grove|Landing)\b')
)

$stats = '[{"statisticType":"max","onStatisticField":"OBJECTID","outStatisticFieldName":"mx"}]'
$maxId = (Invoke-RestMethod $svc -Body @{ where = '1=1'; outStatistics = $stats; f = 'json' }).features[0].attributes.mx
$rows = New-Object System.Collections.Generic.List[string]
$total = 0
for ($lo = 0; $lo -lt $maxId; $lo += 2000) {
  $q = @{ where = "OBJECTID > $lo AND OBJECTID <= $($lo + 2000)"; outFields = 'OBJECTID,TYPE,USE_TYPE,HISTORIC_N,COMMON_NAM,CONSTRUCTI,DEMOLISHED'
          outSR = '4326'; geometryPrecision = '5'; f = 'json' }
  $r = $null
  for ($try = 0; $try -lt 5 -and -not $r; $try++) { try { $r = Invoke-RestMethod $svc -Body $q -TimeoutSec 120 } catch { Start-Sleep 5 } }
  if (-not $r) { throw "MHC query failed at OBJECTID $lo" }
  foreach ($f in $r.features) {
    $a = $f.attributes; $total++
    if (-not $f.geometry -or $a.TYPE -eq 'Burial Ground' -or "$($a.USE_TYPE)" -match 'Funerary|Cemetery') { continue }   # never point people at graves
    $use = "$($a.USE_TYPE)"; $name = "$($a.HISTORIC_N) $($a.COMMON_NAM)"
    $mask = 0; foreach ($c in $cats) { if ($use -match $c[1] -or $name -match $c[2]) { $mask = $mask -bor $c[0] } }
    if (-not $mask) { continue }
    $y = [regex]::Match("$($a.CONSTRUCTI)", '\b(1[5-9]\d\d|20[0-2]\d)\b'); $year = if ($y.Success) { [int]$y.Value } else { 0 }
    $demo = if ("$($a.DEMOLISHED)".Trim() -eq 'y') { 1 } else { 0 }
    $label = ("$($a.HISTORIC_N)".Trim(), "$($a.COMMON_NAM)".Trim() | Where-Object { $_ } | Select-Object -First 1)
    if ($label.Length -gt 60) { $label = $label.Substring(0, 57) + '...' }
    $rows.Add((ConvertTo-Json -Compress @($a.OBJECTID, [math]::Round($f.geometry.y, 5), [math]::Round($f.geometry.x, 5), $mask, $year, $demo, "$label")))
  }
  Write-Host "MHC: read $total, kept $($rows.Count) (OBJECTID $($lo + 2000) of $maxId)"
}
# [OBJECTID, lat, lng, category bits (1 military, 2 tavern, 4 money, 8 gathering), year built or 0, demolished 0/1, name]
$out = Join-Path $root 'data\hotspots-ma.js'
[IO.File]::WriteAllText($out, "window.MA_HOTSPOTS = [`n" + ($rows -join ",`n") + "`n];`n", [Text.UTF8Encoding]::new($false))
Write-Host "Wrote $($rows.Count) high-detection sites from $total MHC records"
