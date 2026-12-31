# Hazır PC setup'ını imzalar. GitHub'ın ürettiği dosyalar indirilir, burada imzalanır; özel anahtar bu bilgisayardan çıkmaz.
#   powershell -ExecutionPolicy Bypass -File tools\missingbrick-pc-kurulum\imzala.ps1 -Setup <MissingBrick-Kur-1.0.1.exe> -Notlar <surum-notlari\1.0.1.md>
#       yanına MissingBrick-PC-<sürüm>.tar yazar; yönetici bunu sunucuya yükler
# Setup'ın yanında indirilen SHA256SUMS.txt olmalı: dosya önce onunla karşılaştırılır, sonra liste yenilenir.
param([Parameter(Mandatory)][string]$Setup, [Parameter(Mandatory)][string]$Notlar, [string]$Tarih = (Get-Date -Format 'yyyy-MM-dd'),
  [string]$Ozel = (Join-Path $env:APPDATA 'ALACHEM\MissingBrick-Imza\pc-ozel.dpapi'), [string]$Acik = '')
$ErrorActionPreference = 'Stop'
if (-not $Acik) { $Acik = Join-Path $PSScriptRoot 'pc-acik.pem' }  # param içinde $PSScriptRoot boş kalabilir
$arac = Join-Path $PSScriptRoot 'imzala'
foreach ($y in $Ozel, $Acik, $Setup, $Notlar) { if (-not (Test-Path -LiteralPath $y -PathType Leaf)) { throw "Bulunamadı: $y" } }
$Setup = (Resolve-Path -LiteralPath $Setup).ProviderPath; $surum = (Get-Item -LiteralPath $Setup).VersionInfo.ProductVersion; $tar = Join-Path (Split-Path -Parent $Setup) "MissingBrick-PC-$surum.tar"
function Ozet($y) { (Get-FileHash -LiteralPath $y -Algorithm SHA256).Hash.ToLowerInvariant() }
$klasor = Split-Path -Parent $Setup; $liste = Join-Path $klasor 'SHA256SUMS.txt'
if (-not (Test-Path -LiteralPath $liste)) { throw "Bulunamadı: $liste" }
$satir = @(Get-Content -LiteralPath $liste | Where-Object { $_ })
if ($satir -cnotcontains "$(Ozet $Setup)  $(Split-Path -Leaf $Setup)") { throw "Setup SHA256SUMS.txt ile uyuşmuyor; yeniden indir." }
dotnet run --project $arac -c Release -v q -- pc $Setup $surum $Tarih $Notlar $Ozel $Acik $tar; if ($LASTEXITCODE -ne 0) { throw 'Paket imzalanmadı.' }
& $env:SystemRoot\System32\tar.exe -xf $tar -C $klasor pc.json; if ($LASTEXITCODE -ne 0) { throw 'pc.json çıkarılamadı.' }  # programlar yeni sürümü yayındaki bu dosyadan öğrenir
$adlar = @($satir | ForEach-Object { $_.Substring(66) }) + (Split-Path -Leaf $tar) + 'pc.json' | Select-Object -Unique
$adlar | ForEach-Object { "$(Ozet (Join-Path $klasor $_))  $_" } | Set-Content -LiteralPath $liste
Write-Host "Sunucuya yüklenecek: $tar"
