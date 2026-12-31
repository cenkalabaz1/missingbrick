# LISANSLAR.md'yi proje dosyalarından üretir: PC programıyla dağıtılan parçalar, lisans metinleriyle. Setup bu dosyayı taşır.
# Paket sürümü değişince elle çalıştırılır. Tanımadığı lisansta durur.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot); $pc = Join-Path $root 'src\Alachem.MissingBrick.PC'
dotnet restore $pc -r win-x64 -p:SelfContained=true -v q --nologo | Out-Null; if ($LASTEXITCODE -ne 0) { throw "restore: $pc" }
$pcVarlik = [IO.File]::ReadAllText((Join-Path $pc 'obj\project.assets.json')) | ConvertFrom-Json; $nuget = @($pcVarlik.packageFolders.PSObject.Properties.Name)[0]
function Get-PaketBilgi($yol) {
  $m = ([xml][IO.File]::ReadAllText((Get-ChildItem $yol -Filter *.nuspec | Select-Object -First 1).FullName)).package.metadata
  [pscustomobject]@{ Ad = $m.id; Surum = $m.version; Lisans = $(if ($m.license) { $m.license.'#text' } else { '' }); Hak = $(if ($m.copyright) { [string]$m.copyright } else { [string]$m.authors }); Yol = $yol }
}
function Read-Metin($yol) { ([IO.File]::ReadAllText($yol) -replace "`r", '').Trim() }
$pcPaket = @($pcVarlik.libraries.PSObject.Properties | Where-Object { $_.Value.type -eq 'package' })
if ($pcPaket.Count -ne 1 -or $pcPaket[0].Name -notlike 'Microsoft.Web.WebView2/*') { throw 'PC projesinin NuGet paketleri değişmiş; bu betiğe de ekle.' }
$webview = Get-PaketBilgi (Join-Path $nuget $pcPaket[0].Value.path)
$calisma = @('microsoft.netcore.app.runtime.win-x64', 'microsoft.aspnetcore.app.runtime.win-x64', 'microsoft.windowsdesktop.app.runtime.win-x64' | ForEach-Object {
  $k = Get-ChildItem (Join-Path $nuget $_) -Directory | Where-Object Name -like '10.*' | Sort-Object { [version]$_.Name } | Select-Object -Last 1; if (-not $k) { throw "$_ yok." }; Get-PaketBilgi $k.FullName })
$s = New-Object Collections.Generic.List[string]
$s.Add(@'
# MissingBrick: dağıtılan parçalar ve lisansları

Bu dosya `tools/missingbrick-pc-kurulum/lisans-uret.ps1` ile proje dosyalarından üretilir, elle değiştirilmez.
MissingBrick'in kendi kodu ALACHEM'indir. Aşağıdakiler başkalarının parçalarıdır.

| Parça | Sürüm | Lisans | Hak sahibi |
|---|---|---|---|
'@.Trim())
foreach ($p in $calisma) { $s.Add("| $($p.Ad) | $($p.Surum) | $($p.Lisans) | $($p.Hak) |") }
$s.Add("| $($webview.Ad) | $($webview.Surum) | BSD-3-Clause biçimi, Microsoft | $($webview.Hak) |")
$s.Add(@'

- **Tailscale** ve **WebView2 Runtime** dağıtılmaz.
- **JavaScript** dış kitaplığı ve **yazı tipi** dağıtılmaz.
- LEGO® LEGO Group'un ticari markasıdır; MissingBrick LEGO Group ile bağlantılı değildir.

## Lisans metinleri
'@)
function Add-Metin($baslik, $metin) { $s.Add("`n### $baslik`n`n``````text`n$metin`n``````") }
Add-Metin 'MIT (.NET, ASP.NET Core, Windows Forms)' (Read-Metin (Join-Path $calisma[0].Yol 'LICENSE.TXT'))
Add-Metin 'Microsoft.Web.WebView2' (Read-Metin (Join-Path $webview.Yol 'LICENSE.txt'))
Add-Metin 'WebView2 içindeki üçüncü taraf parçalar' (Read-Metin (Join-Path $webview.Yol 'NOTICE.txt'))
Add-Metin '.NET çalışma zamanının içindeki üçüncü taraf parçalar' (Read-Metin (Join-Path $calisma[0].Yol 'THIRD-PARTY-NOTICES.TXT'))
Add-Metin 'ASP.NET Core''un içindeki üçüncü taraf parçalar' (Read-Metin (Join-Path $calisma[1].Yol 'THIRD-PARTY-NOTICES.TXT'))
[IO.File]::WriteAllText((Join-Path $pc 'LISANSLAR.md'), (($s -join "`n") -replace "`r", '') + "`n", (New-Object Text.UTF8Encoding $false))
Write-Host "LISANSLAR.md: $($calisma.Count + 1) parça"
