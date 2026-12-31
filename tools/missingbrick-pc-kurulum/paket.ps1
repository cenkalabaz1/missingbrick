# MissingBrick PC setup'ı: yayin\MissingBrick-Kur-<sürüm>.exe. Tek dosya; .NET içindedir. Hiçbir şey kurmaz, yayımlamaz.
#   powershell -ExecutionPolicy Bypass -File tools\missingbrick-pc-kurulum\paket.ps1 [-Hedef https://ad.ağ.ts.net:49753] [-Cikti <klasör>] [-SkipTests]
# -Hedef: programın içine yazılan sunucu adresi. Verilmezse setup'ın yanındaki MissingBrick-adres.txt'nin ilk satırı kullanılır; o da yoksa program ilk açılışta sorar.
# Sürüm src\Alachem.MissingBrick.PC\Directory.Build.props'tan, imza anahtarı bu klasördeki pc-acik.pem'den gelir. İmzalama: imzala.ps1.
# Yalnız deneme: -DenemeSurum <sürüm>  -AcikAnahtar <pem>
param([string]$Hedef = '', [string]$Cikti = '', [string]$DenemeSurum = '', [string]$AcikAnahtar = '', [switch]$SkipTests)
$ErrorActionPreference = 'Stop'
if (-not $AcikAnahtar) { $AcikAnahtar = Join-Path $PSScriptRoot 'pc-acik.pem' }  # param içinde $PSScriptRoot boş kalabilir
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot); $proje = Join-Path $root 'src\Alachem.MissingBrick.PC'
if ($Hedef -and $Hedef -cne 'http://localhost:49753' -and $Hedef -cnotmatch '^https://[a-z0-9-]+\.[a-z0-9-]+\.ts\.net(:[1-9][0-9]{0,4})?$') { throw 'Hedef https://ad.ağ.ts.net[:kapı] ya da http://localhost:49753 olmalı.' }
if (-not (Test-Path -LiteralPath $AcikAnahtar -PathType Leaf)) { throw "İmza anahtarı yok: $AcikAnahtar (önce anahtar-uret.ps1)" }
if (-not $Cikti) { $Cikti = Join-Path $root 'yayin' }
New-Item -ItemType Directory -Force $Cikti | Out-Null; $Cikti = (Resolve-Path -LiteralPath $Cikti).ProviderPath; $AcikAnahtar = (Resolve-Path -LiteralPath $AcikAnahtar).ProviderPath
# Ekran ve Paket kopyaları asılla aynı değilse setup üretilmez (-SkipTests ile de). Asıl yalnız Platform'dadır, yayın deposunda yoktur
$asil = Join-Path $root 'src\Alachem.MissingBrick'
if (Test-Path -LiteralPath (Join-Path $asil 'kaynaklar')) {
  foreach ($k in 'kaynaklar\*', 'Paket\*.cs') {
    $a, $b = foreach ($d in $asil, $proje) { @(Get-ChildItem (Join-Path $d $k) -File | Sort-Object Name | ForEach-Object { "$($_.Name) $((Get-FileHash -LiteralPath $_.FullName).Hash)" }) -join "`n" }
    if ($a -cne $b) { throw "PC kopyası asılla aynı değil ($k): önce tools\missingbrick-kopyala.ps1 çalıştır." }
  }
}
& (Join-Path $PSScriptRoot 'lisans-uret.ps1')
if (-not $SkipTests) { dotnet test (Join-Path $root 'tests\Alachem.MissingBrick.PC.Testler') -c Release --nologo -v q; if ($LASTEXITCODE -ne 0) { throw 'Testler geçmedi; setup üretilmedi.' } }
$gecici = Join-Path $Cikti ('gecici-' + [guid]::NewGuid().ToString('N'))
try {
  dotnet publish $proje -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true "-p:Hedef=$Hedef" "-p:AcikAnahtarYeri=$AcikAnahtar" "-p:DenemeSurum=$DenemeSurum" -o $gecici --nologo -v q
  if ($LASTEXITCODE -ne 0) { throw 'Yayın derlemesi başarısız.' }
  $dosya = @(Get-ChildItem $gecici -Recurse -File); if ($dosya.Count -ne 1) { throw "Tek dosya bekleniyordu: $($dosya.Name -join ', ')" }
  # Derleme yasak dosyada zaten durur (csproj); burada çıkan exe'nin içine bir daha bakılır
  $ic = [Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes($dosya[0].FullName))
  foreach ($y in 'Npgsql.dll', 'NpgsqlConnection', 'CREATE TABLE', 'Alachem.MissingBrick.dll', 'OpenCvSharp.dll') { if ($ic.IndexOf($y, [StringComparison]::Ordinal) -ge 0) { throw "PC setup'ında sunucu parçası var: $y" } }
  $anahtar = [IO.File]::ReadAllText($AcikAnahtar) -creplace '-----[A-Z ]+-----|\s', ''; if ($ic.IndexOf($anahtar, [StringComparison]::Ordinal) -lt 0) { throw 'Açık anahtar setup''a girmemiş.' }
  $exe = Join-Path $Cikti "MissingBrick-Kur-$($dosya[0].VersionInfo.ProductVersion).exe"; Move-Item -LiteralPath $dosya[0].FullName $exe -Force
} finally { if (Test-Path -LiteralPath $gecici) { Remove-Item -LiteralPath $gecici -Recurse -Force } }
Write-Host ("Hazır: {0} ({1} MB)`nSHA-256: {2}" -f $exe, [math]::Round((Get-Item -LiteralPath $exe).Length / 1MB, 1), (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant())
if (-not $Hedef) { Write-Host 'Adres verilmedi: program ilk açılışta sorar.' }
