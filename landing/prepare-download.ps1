param([string]$Apk = (Join-Path $PSScriptRoot '../android/app/build/outputs/apk/standalone/app-standalone.apk'), [string]$OutDir = (Join-Path $PSScriptRoot 'dist'))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Apk = (Resolve-Path -LiteralPath $Apk).Path
$archive = [System.IO.Compression.ZipFile]::OpenRead($Apk)
try {
 if (-not $archive.GetEntry('assets/index.android.bundle')) { throw 'APK is Metro-dependent: missing bundled JavaScript. Build assembleStandalone first.' }
 if (-not ($archive.GetEntry('lib/arm64-v8a/libhermesvm.so') -or $archive.GetEntry('lib/arm64-v8a/libhermes.so'))) { throw 'Expected ARM64 Hermes library not found.' }
} finally { $archive.Dispose() }
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
$signer = Get-ChildItem -LiteralPath (Join-Path $sdk 'build-tools') -Filter apksigner.bat -Recurse | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $signer) { throw 'Android apksigner is required to verify the download.' }
$aapt = Join-Path $signer.Directory.FullName 'aapt2.exe'
if (-not (Test-Path -LiteralPath $aapt)) { throw 'aapt2 is required to verify application identity and build flags.' }
$badging = (& $aapt dump badging $Apk) -join "`n"
# The version comes from the APK itself, so the page, file name and manifest always match what users install.
$version = [regex]::Match($badging, "package: name='dev.tessiv.security' versionCode='\d+' versionName='(\d+\.\d+\.\d+)'").Groups[1].Value
if ($LASTEXITCODE -ne 0 -or -not $version -or $badging -match 'application-debuggable') { throw 'Expected a non-debuggable Tessiv APK with a release version. Check the standalone build configuration.' }
& $signer.FullName verify --verbose $Apk
if ($LASTEXITCODE -ne 0) { throw 'APK signing verification failed.' }
$directory = Join-Path $OutDir 'downloads'
New-Item -ItemType Directory -Force $directory | Out-Null
$filename = "tessiv-$version-pilot-arm64.apk"
Copy-Item -LiteralPath $Apk -Destination (Join-Path $directory $filename)
$release = @{version=$version; verified=$true; file="downloads/$filename"; sha256=(Get-FileHash -LiteralPath $Apk -Algorithm SHA256).Hash.ToLowerInvariant(); bytes=(Get-Item -LiteralPath $Apk).Length}
[System.IO.File]::WriteAllText((Join-Path $OutDir 'release.json'), ($release | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
Write-Output 'Bundled APK and signature verified. Download enabled. Physical-device standalone testing must still be recorded separately.'
