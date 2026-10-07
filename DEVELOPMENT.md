# Development and USB deployment

Required: Node >=22.11, npm, JDK 17, Android SDK platform/build tools 36, NDK 27.1.12297006 and a supported React Native/dependency matrix. Local baseline is RN 0.83.1 / React 19.2.3 / Reanimated 4.2.1 / Worklets 0.7.2 / CLI 20.1.3. This offline baseline needs an upgrade to an active RN release before production. See the [RN support schedule](https://reactnative.dev/releases/) and [Reanimated compatibility](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/).

The official initialization attempt was:

```powershell
node 'C:\Users\Waleed\AppData\Local\npm-cache\_npx\2788f5fbd47acb89\node_modules\@react-native-community\cli\build\bin.js' init Tessiv --version 0.83.1 --directory . --skip-install --pm npm
```

It failed due to process restrictions. Files were manually established using the same Gradle/TurboModule conventions. Do not rerun init over the implemented workspace. `scripts/bootstrap-offline.cjs` and `repair-offline.cjs` are machine-specific package-copy recovery tools, not release installation procedures. They never copy existing app source or signing secrets.

Normal build after restoring network/package access:

```powershell
$env:JAVA_HOME='C:\Users\Waleed\.gradle\jdks\eclipse_adoptium-17-amd64-windows.2'
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
$env:GRADLE_USER_HOME=Join-Path (Get-Location) '.gradle-workspace'
npm install --offline=false --cache .npm-cache
npm run build
npm test
npm run test:ui
npm run build:android
```

Review and commit the generated lockfile after dependency compatibility and tests pass. Do not publish the recovered offline node_modules tree. The wrapper pins Gradle 9.0.0. Gradle writes inside `.gradle-workspace`; `local.properties` is generated locally and ignored. No release credentials exist. Android's standard debug key must be generated before the first build if absent:

The Android helper validates the detected SDK directory and writes `android/local.properties` with forward slashes and escaped properties metacharacters. Do not write raw Windows backslashes into `sdk.dir`: Java properties parsing consumes them and can cause `SdkLocator.validateSdkPath` to fail with “The filename, directory name, or volume label syntax is incorrect.”

```powershell
& "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore android/app/debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Android Debug,O=Android,C=US'
```

Those publicly conventional credentials are only for debug signing, not a release secret. Release configuration is unsigned; do not claim a release APK is installable.

USB flow:

```powershell
$adbPath="$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adbPath devices -l
# Unlock phone, enable USB debugging if necessary, approve this computer's RSA prompt.
& $adbPath -s 8do7ob9tqktogyei shell getprop ro.product.manufacturer
& $adbPath -s 8do7ob9tqktogyei shell getprop ro.product.model
& $adbPath -s 8do7ob9tqktogyei shell getprop ro.build.version.release
& $adbPath -s 8do7ob9tqktogyei shell getprop ro.build.version.sdk
& $adbPath -s 8do7ob9tqktogyei shell getprop ro.product.cpu.abilist
npm start
```

In a second terminal, after a successful APK build:

```powershell
& $adbPath -s 8do7ob9tqktogyei reverse tcp:8081 tcp:8081
& $adbPath -s 8do7ob9tqktogyei reverse --list
& $adbPath -s 8do7ob9tqktogyei install -r android/app/build/outputs/apk/debug/app-debug.apk
& $adbPath -s 8do7ob9tqktogyei shell am start -n dev.tessiv.security/.MainActivity
& $adbPath -s 8do7ob9tqktogyei shell pidof dev.tessiv.security
& $adbPath -s 8do7ob9tqktogyei logcat -s AndroidRuntime ReactNativeJS
```

Use another serial if it changes. `npm run deploy` automates the authorized single-device path. Verify Metro's `/status`, app process and screen rendering; process start alone is not proof of a usable app. JavaScript changes use Fast Refresh; Kotlin changes require rebuilding/reinstalling. Logcat may expose personal device logs; keep diagnostics local and do not attach unredacted broad logs.

Offline engine checks on this machine:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/native-tests.ps1
powershell -ExecutionPolicy Bypass -File scripts/native-tests.ps1 -CompileAndroid
node node_modules/@react-native/codegen/lib/cli/combine/combine-js-to-schema-cli.js artifacts/tessiv-schema.json specs
node node_modules/react-native/scripts/generate-specs-cli.js --platform android --schemaPath artifacts/tessiv-schema.json --outputDir android/app/build/generated/source/codegen --libraryName TessivSpecs --javaPackageName dev.tessiv.security.specs
```

These do not build an APK or verify the full React Native native module against a complete Android dependency graph.

For an explicit offline build diagnosis, use `npm run build:android -- -Offline`. The wrapper distribution can be reused locally, but uncached Maven/Gradle dependencies still prevent assembly. JavaScript tests run in one process with Node's `--test-isolation=none` so restricted child-process creation does not prevent the test cases from executing.

The Android build script explicitly uses [Kotlin's supported in-process compiler strategy](https://kotlinlang.org/docs/compiler-execution-strategy.html) to avoid failed Kotlin daemon connections in this restricted environment, including compilation of included Gradle builds. This changes compiler execution, not Android permissions or SDK security settings.
