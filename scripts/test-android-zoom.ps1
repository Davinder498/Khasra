# Run from repository root:
# powershell -ExecutionPolicy Bypass -File .\scripts\test-android-zoom.ps1
# Real two-finger gestures via UIAutomator on a Wi-Fi-connected Android phone.
param(
  [string]$Serial = "",
  [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$mobile = Join-Path $root 'mobile'
$evidence = Join-Path $root 'android-gesture-evidence'
New-Item -ItemType Directory -Force -Path $evidence | Out-Null
$adbExe = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path $adbExe)) {
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($null -eq $cmd) { throw 'Android ADB not found. Install Android SDK Platform-Tools from Android Studio.' }
  $adbExe = $cmd.Source
}
$sdk = Split-Path (Split-Path $adbExe -Parent) -Parent
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = $sdk }
if (-not $env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT = $sdk }
$jbr = 'C:\Program Files\Android\Android Studio\jbr'
if ((-not $env:JAVA_HOME) -and (Test-Path $jbr)) { $env:JAVA_HOME = $jbr }
if ($env:JAVA_HOME) { $env:Path = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:Path }
$env:Path = (Split-Path $adbExe -Parent) + ';' + $env:Path

$deviceOutput = @(& $adbExe devices -l)
if ($LASTEXITCODE -ne 0) { throw 'adb devices failed.' }
$connected = @($deviceOutput | Where-Object { $_ -match '^\S+\s+device(?:\s|$)' } | ForEach-Object { ($_ -split '\s+')[0] })
if (-not $Serial) {
  if ($connected.Count -eq 0) {
    throw 'No Android device is authorized. In Android Studio open Device Manager > Pair Devices Using Wi-Fi, enable Wireless debugging on your phone, and then retry.'
  }
  if ($connected.Count -gt 1) {
    throw ('More than one device is connected. Rerun with -Serial followed by one of: ' + ($connected -join ', '))
  }
  $Serial = $connected[0]
}
if ($connected -notcontains $Serial) { throw 'The selected device is not authorized in adb devices.' }
Write-Host 'Connected Android device detected. Running real two-finger Khasra UI test.'
$deviceArgs = @('-s', $Serial)
$instrumentationText = ''
$testStarted = $false
$logPath = Join-Path $evidence 'logcat.txt'
$instrumentationPath = Join-Path $evidence 'instrumentation.txt'

try {
  if (-not $SkipBuild) {
    # Expo's standalone Android release build requires an explicit environment.
    $env:NODE_ENV = 'production'
    $env:EXPO_PUBLIC_KHASRA_ZOOM_TRACE = '1'
    Push-Location $mobile
    try {
      & pnpm install --frozen-lockfile
      if ($LASTEXITCODE -ne 0) { throw 'Mobile dependencies could not be installed.' }
      & pnpm exec expo prebuild --platform android --clean --no-install
      if ($LASTEXITCODE -ne 0) { throw 'Expo Android project generation failed.' }
    } finally { Pop-Location }

    & node (Join-Path $root 'scripts\prepare-android-zoom-tests.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'Failed to install Android UI test into the generated project.' }
    $gradle = Join-Path $mobile 'android\gradlew.bat'
    Push-Location (Join-Path $mobile 'android')
    try {
      # Windows PowerShell 5.1 treats a Gradle warning written to stderr as
      # NativeCommandError with Stop preference even when Gradle is still running.
      # Keep both output streams as normal log text and use the real exit code.
      $previousPreference = $ErrorActionPreference
      $ErrorActionPreference = 'Continue'
      try {
        & $gradle :app:assembleRelease :app:assembleAndroidTest --no-daemon --stacktrace 2>&1 |
          ForEach-Object { $_.ToString() } |
          Tee-Object -FilePath (Join-Path $evidence 'gradle-build.txt')
        $gradleExit = $LASTEXITCODE
      } finally {
        $ErrorActionPreference = $previousPreference
      }
      if ($gradleExit -ne 0) { throw 'Android APK build failed. See android-gesture-evidence/gradle-build.txt.' }
    } finally { Pop-Location }
  }
  $releaseApk = Join-Path $mobile 'android\app\build\outputs\apk\release\app-release.apk'
  if (-not (Test-Path $releaseApk)) { throw 'The release APK was not built.' }
  $androidTestDirectory = Join-Path $mobile 'android\app\build\outputs\apk\androidTest'
  $tests = @(Get-ChildItem -Path $androidTestDirectory -Recurse -Filter '*androidTest.apk' -ErrorAction SilentlyContinue)
  if ($tests.Count -ne 1) { throw 'Expected exactly one Android instrumentation APK. Rebuild the test.' }

  & $adbExe @deviceArgs install -r $releaseApk
  if ($LASTEXITCODE -ne 0) {
    throw 'Khasra APK installation failed. If Android reports a signature conflict, do not automatically uninstall your old app; inspect the error first.'
  }
  & $adbExe @deviceArgs install -r $tests[0].FullName
  if ($LASTEXITCODE -ne 0) { throw 'Could not install Android UI test APK.' }

  & $adbExe @deviceArgs logcat -c
  $testStarted = $true
  $instrumentationText = (& $adbExe @deviceArgs shell am instrument -w -r 'com.khasra.mobile.test/androidx.test.runner.AndroidJUnitRunner' 2>&1 | Out-String)
  Set-Content -Path $instrumentationPath -Value $instrumentationText -Encoding UTF8
  Write-Host $instrumentationText
  if (($LASTEXITCODE -ne 0) -or ($instrumentationText -notmatch 'OK \(1 test\)') -or ($instrumentationText -match 'FAILURES!!!')) {
    throw 'Android pinch instrumentation failed. Device evidence will be collected.'
  }
} finally {
  # An APK build failure is not an on-device test failure. Do not try pulling
  # screenshots from a phone that never ran the instrumentation test.
  if ($testStarted) {
    try {
      $screenDir = Join-Path $evidence 'screenshots'
      New-Item -ItemType Directory -Force -Path $screenDir | Out-Null
      & $adbExe @deviceArgs pull '/sdcard/Android/data/com.khasra.mobile/files/khasra-zoom-evidence/.' $screenDir
    } catch { Write-Warning 'Not all Android screenshots could be collected.' }
    try {
      $logs = & $adbExe @deviceArgs logcat -d -v epoch -s ReactNativeJS KhasraZoomUITest 2>&1 | Out-String
      Set-Content -Path $logPath -Value $logs -Encoding UTF8
    } catch { Write-Warning 'Android logcat could not be collected.' }
  }
}
& node (Join-Path $root 'scripts\verify-android-zoom-trace.mjs') $logPath (Join-Path $evidence 'report.json')
if ($LASTEXITCODE -ne 0) {
  throw 'Native zoom telemetry failed its assertions. Review android-gesture-evidence/report.json.'
}
& node (Join-Path $root 'scripts\verify-android-map-coverage.mjs') $logPath (Join-Path $evidence 'screenshots') (Join-Path $evidence 'coverage.json')
if ($LASTEXITCODE -ne 0) {
  throw 'Rendered map coverage failed its assertions. Review android-gesture-evidence/coverage.json.'
}
Write-Host 'Native pinch gestures, camera checks and settled raster coverage passed.'
Write-Host ('Review screenshots, logs and reports: ' + $evidence)
Write-Host 'Visual approval is still required for unique labels and Karam alignment.'
