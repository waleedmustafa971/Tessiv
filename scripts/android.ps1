param([ValidateSet('Inspect','Build','Test','Deploy')][string]$Action = 'Inspect', [string]$Serial, [switch]$Offline, [ValidateSet('all','arm64-v8a','armeabi-v7a','x86','x86_64')][string]$Architecture = 'all')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$sdkPath = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not (Test-Path -LiteralPath $sdkPath -PathType Container)) { throw "Android SDK directory not found: $sdkPath" }
$sdkPath = (Resolve-Path -LiteralPath $sdkPath).Path
# Java .properties treats backslashes as escapes. Normalize the SDK path and
# escape its remaining properties metacharacters before writing the local file.
$sdkPropertyPath = $sdkPath.Replace('\', '/').Replace(':', '\:').Replace('=', '\=').Replace('#', '\#').Replace('!', '\!')
[System.IO.File]::WriteAllText((Join-Path $projectRoot 'android\local.properties'), "sdk.dir=$sdkPropertyPath`n", [System.Text.UTF8Encoding]::new($false))
$adbPath = Join-Path $sdkPath 'platform-tools\adb.exe'
if (-not (Test-Path $adbPath)) { throw 'Android SDK platform-tools are required.' }
$env:ANDROID_HOME = $sdkPath
$env:GRADLE_USER_HOME = Join-Path $projectRoot '.gradle-workspace'
$localJdkPath = Join-Path $env:USERPROFILE '.gradle\jdks\eclipse_adoptium-17-amd64-windows.2'
if (Test-Path "$localJdkPath\bin\java.exe") { $env:JAVA_HOME = $localJdkPath }
if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
 $jdkPath = Join-Path $env:USERPROFILE '.gradle\jdks\eclipse_adoptium-17-amd64-windows.2'
 if (Test-Path "$jdkPath\bin\java.exe") { $env:JAVA_HOME = $jdkPath } else { throw 'Set JAVA_HOME to JDK 17.' }
}
$env:Path = "$env:JAVA_HOME\bin;$sdkPath\platform-tools;$env:Path"
Set-Location $projectRoot
if ($Action -eq 'Inspect') {
 node --version
 npm --version
 & "$env:JAVA_HOME\bin\java.exe" -version
 & $adbPath version
 & $adbPath devices -l
 exit
}
if ($Action -in @('Build','Test')) {
 Push-Location android
 try {
  $task = if ($Action -eq 'Test') { ':app:testDebugUnitTest' } else { ':app:assembleDebug' }
  $gradleArguments = @($task, '--console=plain', '--no-daemon', '-Pkotlin.compiler.execution.strategy=in-process')
  if ($Offline) { $gradleArguments += '--offline' }
  if ($Architecture -ne 'all') { $gradleArguments += "-PreactNativeArchitectures=$Architecture" }
  & .\gradlew.bat @gradleArguments
  if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit $LASTEXITCODE" }
 } finally { Pop-Location }
 exit
}
$authorized = @((& $adbPath devices) | Select-String '^\S+\s+device$' | ForEach-Object { ($_.ToString() -split '\s+')[0] })
if (-not $Serial) { if ($authorized.Count -ne 1) { throw 'Connect one authorized device, or supply -Serial. Approve USB debugging on the phone.' }; $Serial = $authorized[0] }
if ($Serial -notin $authorized) { throw 'Selected device is not authorized.' }
foreach ($property in @('ro.product.manufacturer','ro.product.model','ro.build.version.release','ro.build.version.sdk','ro.product.cpu.abilist')) { Write-Output "$property = $(& $adbPath -s $Serial shell getprop $property)" }
$apkPath = Join-Path $projectRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path $apkPath)) { throw 'Build the APK first: npm run build:android' }
& $adbPath -s $Serial reverse tcp:8081 tcp:8081
if ($LASTEXITCODE -ne 0) { throw 'ADB reverse failed.' }
& $adbPath -s $Serial install -r $apkPath
if ($LASTEXITCODE -ne 0) { throw 'APK installation failed.' }
& $adbPath -s $Serial shell am start -n dev.tessiv.security/.MainActivity
if ($LASTEXITCODE -ne 0) { throw 'Launch failed.' }
& $adbPath -s $Serial shell pidof dev.tessiv.security
& $adbPath -s $Serial reverse --list
