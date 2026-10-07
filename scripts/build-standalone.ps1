param([switch]$Offline, [switch]$SkipLint)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
# Reuse environment inspection and SDK/JDK setup from the existing project helper.
& (Join-Path $PSScriptRoot 'android.ps1') -Action Inspect
$env:JAVA_HOME = Join-Path $env:USERPROFILE '.gradle/jdks/eclipse_adoptium-17-amd64-windows.2'
if (-not (Test-Path "$env:JAVA_HOME/bin/java.exe")) { throw 'Set up the supported JDK 17 installation first.' }
$env:GRADLE_USER_HOME = Join-Path $projectRoot '.gradle-workspace'
Push-Location (Join-Path $projectRoot 'android')
try {
 $arguments = @(':app:assembleStandalone', '--no-daemon', '--console=plain', '-PreactNativeArchitectures=arm64-v8a', '-Pkotlin.compiler.execution.strategy=in-process')
 if ($Offline) { $arguments += '--offline' }
 # lintVital* resolves extra dependencies that can stall on slow networks; skipping it does not change the APK.
 if ($SkipLint) { $arguments += @('-x', 'lintVitalAnalyzeStandalone', '-x', 'lintVitalReportStandalone', '-x', 'lintVitalStandalone', '--max-workers=2') }
 & ./gradlew.bat @arguments
 if ($LASTEXITCODE -ne 0) { throw "Standalone build failed with exit $LASTEXITCODE" }
} finally { Pop-Location }
& (Join-Path $projectRoot 'landing/prepare-download.ps1')
