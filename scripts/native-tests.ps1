param([switch]$CompileAndroid)
# Executes pure Kotlin/JVM security tests without claiming Android framework runtime coverage.
$ErrorActionPreference='Stop'
$taskRoot=Split-Path $PSScriptRoot -Parent
Set-Location $taskRoot
$cacheRoot=Join-Path $env:USERPROFILE '.gradle\caches\modules-2\files-2.1'
$localJdk=Join-Path $env:USERPROFILE '.gradle\jdks\eclipse_adoptium-17-amd64-windows.2'
$jdkRoot=if(Test-Path "$localJdk\bin\java.exe"){$localJdk}else{$env:JAVA_HOME}
function Jar([string]$group,[string]$module,[string]$version='') {
 $base=Join-Path $cacheRoot "$group\$module"
 if($version){$base=Join-Path $base $version}
 $candidate=if(Test-Path $base){Get-ChildItem -LiteralPath $base -Recurse -Filter '*.jar' | Sort-Object FullName -Descending | Select-Object -First 1}
 if(-not $candidate -and $module -in @('junit','hamcrest-core')) {
  $candidate=Get-ChildItem (Join-Path $env:USERPROFILE '.gradle\wrapper\dists') -Recurse -Filter "$module-*.jar" | Select-Object -First 1
 }
 if(-not $candidate){throw "Missing local JVM dependency: $group/$module/$version"}
 return $candidate.FullName
}
$compiler=Jar 'org.jetbrains.kotlin' 'kotlin-compiler-embeddable' '2.1.20'
$stdlib=Jar 'org.jetbrains.kotlin' 'kotlin-stdlib' '2.1.20'
$runtime=Jar 'org.jetbrains.kotlin' 'kotlin-script-runtime' '2.1.20'
$reflect=Jar 'org.jetbrains.kotlin' 'kotlin-reflect'
$coroutines=Jar 'org.jetbrains.kotlinx' 'kotlinx-coroutines-core-jvm'
$trove=Jar 'org.jetbrains.intellij.deps' 'trove4j'
$annotations=Jar 'org.jetbrains' 'annotations'
$junit=Jar 'junit' 'junit' '4.13.2'
$hamcrest=Jar 'org.hamcrest' 'hamcrest-core'
$json=Jar 'org.json' 'json'
$compilerClasspath=@($compiler,$stdlib,$runtime,$reflect,$coroutines,$annotations,$trove) -join ';'
$testClasspath=@($stdlib,$annotations,$junit,$hamcrest,$json) -join ';'
$output=Join-Path $taskRoot 'artifacts\native-tests'
New-Item -ItemType Directory -Force $output | Out-Null
$sources=@('android/app/src/main/java/dev/tessiv/security/engine/RiskRules.kt','android/app/src/main/java/dev/tessiv/security/engine/NetworkRules.kt','android/app/src/main/java/dev/tessiv/security/engine/ThreatDatabase.kt','android/app/src/main/java/dev/tessiv/security/engine/ScanChanges.kt','android/app/src/main/java/dev/tessiv/security/engine/SpecialAccess.kt','android/app/src/main/java/dev/tessiv/security/engine/Attestation.kt','android/app/src/main/java/dev/tessiv/security/engine/IntegrityRules.kt','android/app/src/main/java/dev/tessiv/security/engine/DnsPacket.kt','android/app/src/main/java/dev/tessiv/security/engine/CacheClickPlanner.kt','android/app/src/main/java/dev/tessiv/security/engine/ScamRules.kt','android/app/src/main/java/dev/tessiv/security/engine/BlockerPlan.kt','android/app/src/main/java/dev/tessiv/security/engine/ImageLimits.kt','android/app/src/main/java/dev/tessiv/security/engine/OcrMerge.kt','android/app/src/main/java/dev/tessiv/security/engine/IndicatorPack.kt','android/app/src/main/java/dev/tessiv/security/engine/SpywareRules.kt','android/app/src/main/java/dev/tessiv/security/ai/AiCore.kt','android/app/src/main/java/dev/tessiv/security/ai/Prompts.kt','android/app/src/main/java/dev/tessiv/security/ai/ModelFiles.kt','android/app/src/test/java/dev/tessiv/security/engine/SecurityEngineTest.kt','android/app/src/test/java/dev/tessiv/security/engine/DeviceNetworkTest.kt','android/app/src/test/java/dev/tessiv/security/engine/CacheClickPlannerTest.kt','android/app/src/test/java/dev/tessiv/security/engine/AiTest.kt','android/app/src/test/java/dev/tessiv/security/engine/ScamRulesTest.kt','android/app/src/test/java/dev/tessiv/security/engine/BlockerPlanTest.kt','android/app/src/test/java/dev/tessiv/security/engine/SpywareRulesTest.kt')
if($CompileAndroid) {
 $sdkPath=if($env:ANDROID_HOME){$env:ANDROID_HOME}else{Join-Path $env:LOCALAPPDATA 'Android\Sdk'}
 $testClasspath="$testClasspath;$(Join-Path $sdkPath 'platforms\android-36\android.jar')"
 $sources=@('android/app/src/main/java/dev/tessiv/security/engine/RiskRules.kt','android/app/src/main/java/dev/tessiv/security/engine/NetworkRules.kt','android/app/src/main/java/dev/tessiv/security/engine/ThreatDatabase.kt','android/app/src/main/java/dev/tessiv/security/engine/ScanChanges.kt','android/app/src/main/java/dev/tessiv/security/engine/SpecialAccess.kt','android/app/src/main/java/dev/tessiv/security/engine/Attestation.kt','android/app/src/main/java/dev/tessiv/security/engine/IntegrityRules.kt','android/app/src/main/java/dev/tessiv/security/engine/DnsPacket.kt','android/app/src/main/java/dev/tessiv/security/engine/CacheClickPlanner.kt','android/app/src/main/java/dev/tessiv/security/engine/ScamRules.kt','android/app/src/main/java/dev/tessiv/security/engine/BlockerPlan.kt','android/app/src/main/java/dev/tessiv/security/engine/ImageLimits.kt','android/app/src/main/java/dev/tessiv/security/engine/OcrMerge.kt','android/app/src/main/java/dev/tessiv/security/engine/IndicatorPack.kt','android/app/src/main/java/dev/tessiv/security/engine/SpywareRules.kt','android/app/src/main/java/dev/tessiv/security/engine/AppScanner.kt','android/app/src/main/java/dev/tessiv/security/threat/Indicators.kt','android/app/src/main/java/dev/tessiv/security/data/SecurityDatabase.kt','android/app/src/main/java/dev/tessiv/security/StorageAccess.kt','android/app/src/main/java/dev/tessiv/security/device/DeviceIntegrity.kt','android/app/src/main/java/dev/tessiv/security/network/NetworkMonitor.kt','android/app/src/main/java/dev/tessiv/security/network/Traffic.kt','android/app/src/main/java/dev/tessiv/security/device/Vitals.kt','android/app/src/main/java/dev/tessiv/security/device/CacheCleaner.kt')
 $output=Join-Path $taskRoot 'artifacts\android-components'
 New-Item -ItemType Directory -Force $output | Out-Null
}
& "$jdkRoot\bin\java.exe" -cp $compilerClasspath org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath $testClasspath -jvm-target 17 -d $output @sources
if($LASTEXITCODE -ne 0){throw 'Kotlin compilation failed'}
if($CompileAndroid) { Write-Output 'Android scanner, database, SAF, device and network components compile against API 36. This is not an APK build.'; exit }
& "$jdkRoot\bin\java.exe" -cp "$output;$testClasspath" org.junit.runner.JUnitCore dev.tessiv.security.engine.SecurityEngineTest dev.tessiv.security.engine.DeviceNetworkTest dev.tessiv.security.engine.CacheClickPlannerTest dev.tessiv.security.engine.AiTest dev.tessiv.security.engine.ScamRulesTest dev.tessiv.security.engine.BlockerPlanTest dev.tessiv.security.engine.ImageLimitsTest dev.tessiv.security.engine.OcrMergeTest dev.tessiv.security.engine.SpywareRulesTest
if($LASTEXITCODE -ne 0){throw 'Native JVM tests failed'}
