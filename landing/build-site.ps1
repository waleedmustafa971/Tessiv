# Assembles the deployable website in landing/.site: the page from dist/, plus the verified standalone APK and its
# release.json. The repository copy of dist/ keeps the download disabled because APKs are not committed.
param([string]$Apk = (Join-Path $PSScriptRoot '../android/app/build/outputs/apk/standalone/app-standalone.apk'))
$ErrorActionPreference = 'Stop'
$site = Join-Path $PSScriptRoot '.site'
if (Test-Path $site) { Get-ChildItem -LiteralPath $site -Force | Where-Object { $_.Name -ne '.vercel' } | Remove-Item -Recurse -Force }
else { New-Item -ItemType Directory $site | Out-Null }
Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'dist') -Force | Where-Object { $_.Name -ne 'downloads' } | Copy-Item -Destination $site -Recurse -Force
& (Join-Path $PSScriptRoot 'prepare-download.ps1') -Apk $Apk -OutDir $site
Copy-Item (Join-Path $PSScriptRoot 'vercel.json') $site
# Never upload local-only files (vercel link writes an OIDC token to .env.local).
Copy-Item (Join-Path $PSScriptRoot '.vercelignore') $site
Get-ChildItem -LiteralPath $site -Force -Filter '.env*' | Remove-Item -Force
node (Join-Path $PSScriptRoot 'check.mjs') --site
if ($LASTEXITCODE -ne 0) { throw 'Site check failed.' }
Write-Output "Site ready in $site"
