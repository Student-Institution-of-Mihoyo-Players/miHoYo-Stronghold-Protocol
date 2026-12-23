param(
  [Parameter(Mandatory)] [string] $Source,
  [string] $Illustration,
  [Parameter(Mandatory)] [string] $Pistol,
  [Parameter(Mandatory)] [string] $SkillIcon
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$sourceDir = (Resolve-Path -LiteralPath $Source).Path
if ($Illustration) { $image = (Resolve-Path -LiteralPath $Illustration).Path }
$pluginDir = Join-Path $repo 'plugins/hsr-anaxa-test'
$spineDir = Join-Path $pluginDir 'assets/spine/anaxa'
$artDir = Join-Path $pluginDir 'assets/art/anaxa'
$localDir = Join-Path $repo '.cache/anaxa-work'
New-Item -ItemType Directory -Path $spineDir, $artDir, $localDir -Force | Out-Null

$authored = Join-Path $localDir 'anaxa.json'
$skel = Join-Path $spineDir 'anaxa.skel'
node (Join-Path $PSScriptRoot 'author-recoil.mjs') (Join-Path $sourceDir '1405_3.8/1405.json') $authored
if ($LASTEXITCODE -ne 0) { throw 'Could not build the attack timeline.' }
node (Join-Path $PSScriptRoot 'export-skeleton.mjs') $authored $skel
if ($LASTEXITCODE -ne 0) { throw 'Could not encode the Spine skeleton.' }

if ($Illustration) {
# The original 1000 × 1000 composition places Anaxa right of center.
# Keep separate crops for small square icons, shop cards and large illustrations.
$artwork = [Drawing.Image]::FromFile($image)
function Save-ArtCrop([string] $Name, [int[]] $Crop, [int] $Width, [int] $Height) {
  $scale = $artwork.Width / 1000.0
  $sourceRect = [Drawing.RectangleF]::new(
    ($Crop[0] * $scale), ($Crop[1] * $scale), ($Crop[2] * $scale), ($Crop[3] * $scale)
  )
  $result = [Drawing.Bitmap]::new($Width, $Height, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $canvas = [Drawing.Graphics]::FromImage($result)
  try {
    $canvas.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
    $canvas.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $destRect = [Drawing.RectangleF]::new(0, 0, $Width, $Height)
    $canvas.DrawImage($artwork, $destRect, $sourceRect, [Drawing.GraphicsUnit]::Pixel)
    $result.Save((Join-Path $artDir $Name), [Drawing.Imaging.ImageFormat]::Png)
  }
  finally {
    $canvas.Dispose()
    $result.Dispose()
  }
}
try {
  if ($artwork.Width -ne $artwork.Height) { throw 'Use the original square Anaxa illustration for these crops.' }
  Save-ArtCrop 'avatar.png' @(518, 257, 150, 150) 180 180
  Save-ArtCrop 'shop-portrait.png' @(518, 252, 152, 304) 180 360
  Save-ArtCrop 'illustration.png' @(310, 0, 560, 1000) 560 1000
}
finally { $artwork.Dispose() }

}
Copy-Item -LiteralPath (Join-Path $sourceDir '1405.png') -Destination (Join-Path $spineDir '1405.png') -Force
$atlas = [IO.File]::ReadAllText((Join-Path $sourceDir '1405.atlas')).TrimEnd()
$props = @'
anaxa-fx.png
size:368,96
filter:Linear,Linear
anaxa-pistol
bounds:2,2,180,60
anaxa-muzzle
bounds:186,2,52,50
anaxa-ring
bounds:242,2,88,88
anaxa-star
bounds:332,2,34,34
'@
[IO.File]::WriteAllText((Join-Path $spineDir 'anaxa.atlas'), "$atlas`n`n$props`n")

Copy-Item -LiteralPath $SkillIcon -Destination (Join-Path $artDir 'skill.png') -Force
$bitmap = [Drawing.Bitmap]::new(368, 96, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [Drawing.Graphics]::FromImage($bitmap)
function Paint-Polygon([string] $Color, [int[]] $XY) {
  $points = [Drawing.Point[]]@(
    for ($i = 0; $i -lt $XY.Length; $i += 2) {
      [Drawing.Point]::new($XY[$i], $XY[$i + 1])
    }
  )
  $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($Color))
  try { $graphics.FillPolygon($brush, $points) }
  finally { $brush.Dispose() }
}
try {
  $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $gun = [Drawing.Image]::FromFile((Resolve-Path -LiteralPath $Pistol).Path)
  try {
    $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.DrawImage($gun, 2, 2, 180, 60)
  } finally { $gun.Dispose() }
  $graphics.TranslateTransform(88, 0)
  Paint-Polygon '#5bddc6' @(99,24,112,16,123,5,128,19,148,15,138,26,149,32,129,34,123,49,113,37)
  Paint-Polygon '#e9fff5' @(100,24,117,20,123,12,125,23,141,25,125,29,121,40,115,32)
  $graphics.ResetTransform()
  $ring = [Drawing.Pen]::new([Drawing.Color]::FromArgb(218,90,255,217), 3)
  $gold = [Drawing.Pen]::new([Drawing.Color]::FromArgb(240,255,224,147), 2)
  try {
    foreach ($a in @(0,90,180,270)) {
      $graphics.DrawArc($ring,249,9,74,74,$a+8,74)
      $graphics.DrawArc($gold,255,15,62,62,$a+22,46)
    }
    $graphics.DrawEllipse($ring,265,25,42,42)
  } finally { $ring.Dispose(); $gold.Dispose() }
  Paint-Polygon '#ffdf87' @(286,3,290,10,286,17,282,10)
  Paint-Polygon '#ffdf87' @(286,75,290,82,286,89,282,82)
  Paint-Polygon '#56fadb' @(349,2,353,15,365,19,353,23,349,36,345,23,333,19,345,15)
  Paint-Polygon '#fff7d6' @(349,6,351,17,362,19,351,21,349,32,347,21,336,19,347,17)
  $bitmap.Save((Join-Path $spineDir 'anaxa-fx.png'), [Drawing.Imaging.ImageFormat]::Png)
}
finally {
  $graphics.Dispose()
  $bitmap.Dispose()
}
Write-Output "Wrote Spine runtime media to $spineDir and editable JSON to $authored."
