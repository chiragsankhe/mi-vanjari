# Renders every banner in src/ to a PNG next to this script, using headless Chrome.
# Usage:  powershell -File docs\launch-banners\render.ps1            (all)
#         powershell -File docs\launch-banners\render.ps1 01-launch-square
param([string]$Only = '')

$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' }

# name = width x height x scale  (flex banner is rendered at 2x for print)
$sizes = [ordered]@{
  '01-launch-square'      = @(1080, 1080, 1)
  '02-launch-story'       = @(1080, 1920, 1)
  '03-launch-wide'        = @(1920, 1080, 1)
  '04-matrimony'          = @(1080, 1350, 1)
  '05-business-services'  = @(1080, 1350, 1)
  '06-flex-print'         = @(2400, 800, 2)
}

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
foreach ($name in $sizes.Keys) {
  if ($Only -and $name -ne $Only) { continue }
  $w, $h, $s = $sizes[$name]
  $src = Join-Path $here "src\$name.html"
  $out = Join-Path $here "$name.png"
  $url = 'file:///' + ($src -replace '\\', '/' -replace ' ', '%20')
  & $chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=$s `
    --window-size="$w,$h" --virtual-time-budget=8000 --screenshot="$out" $url 2>$null | Out-Null
  Write-Output "$name.png  ($($w*$s)x$($h*$s))"
}
