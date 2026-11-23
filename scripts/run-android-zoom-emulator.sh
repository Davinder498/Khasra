#!/usr/bin/env bash
# One persistent process: the emulator runner otherwise starts EACH YAML line
# in a separate shell, losing TEST_APK and exit-status variables.
set -uo pipefail
EVIDENCE=android-gesture-evidence
mkdir -p "$EVIDENCE/screenshots"
echo "Installing release APK"
adb install -r mobile/android/app/build/outputs/apk/release/app-release.apk || exit 1

TEST_APK=$(find mobile/android/app/build/outputs/apk/androidTest -type f -name '*androidTest.apk' -print -quit)
if [ -z "$TEST_APK" ]; then
  echo "Instrumentation test APK not found. Available APK outputs:"
  find mobile/android/app/build/outputs/apk -type f -name '*.apk' -print
  exit 1
fi
echo "Installing actual AndroidX instrumentation APK"
adb install -r "$TEST_APK" || exit 1
adb logcat -c
echo "Running AndroidX two-finger pinch UI test"
adb shell am instrument -w -r com.khasra.mobile.test/androidx.test.runner.AndroidJUnitRunner \
  > "$EVIDENCE/instrumentation.txt" 2>&1
TEST_STATUS=$?
cat "$EVIDENCE/instrumentation.txt"

# Collect evidence even if the instrumentation reported failures.
adb pull /sdcard/Android/data/com.khasra.mobile/files/khasra-zoom-evidence/. \
  "$EVIDENCE/screenshots/" || true
adb logcat -d -v epoch -s ReactNativeJS KhasraZoomUITest \
  > "$EVIDENCE/logcat.txt" || true

if [ "$TEST_STATUS" -ne 0 ] ||
   ! grep -Eq 'OK \(1 test\)' "$EVIDENCE/instrumentation.txt"; then
  echo "AndroidX instrumentation failed or did not complete."
  exit 1
fi

node scripts/verify-android-zoom-trace.mjs \
  "$EVIDENCE/logcat.txt" "$EVIDENCE/report.json"
