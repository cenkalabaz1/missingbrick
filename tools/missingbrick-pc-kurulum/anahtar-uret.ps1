# Güncelleme paketlerini imzalayan anahtar çifti. Bir kez çalıştırılır; var olanın üstüne yazmaz. Yönetici izni istemez.
#   powershell -ExecutionPolicy Bypass -File tools\missingbrick-pc-kurulum\anahtar-uret.ps1
# Özel anahtar %APPDATA%\ALACHEM\MissingBrick-Imza\pc-ozel.dpapi: bu Windows hesabına bağlı şifreli; paylaşma, depoya koyma.
# Açık anahtar pc-acik.pem bu klasöre yazılır, gizli değildir, depoya girer: programlara derlenirken gömülür.
# Bu Windows hesabı silinirse anahtar açılamaz: yeni çift üretilir ve yeni setup'lar bir kez elle kurulur.
param([string]$Ozel = (Join-Path $env:APPDATA 'ALACHEM\MissingBrick-Imza\pc-ozel.dpapi'), [string]$Acik = '')
$ErrorActionPreference = 'Stop'
if (-not $Acik) { $Acik = Join-Path $PSScriptRoot 'pc-acik.pem' }  # param içinde $PSScriptRoot boş kalabilir
New-Item -ItemType Directory -Force (Split-Path -Parent $Ozel) | Out-Null
dotnet run --project (Join-Path $PSScriptRoot 'imzala') -c Release -v q -- anahtar $Ozel $Acik
if ($LASTEXITCODE -ne 0) { throw 'Anahtar üretilmedi.' }
Write-Host "Özel anahtar: $Ozel`nAçık anahtar: $Acik"
