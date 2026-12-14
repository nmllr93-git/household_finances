#!/usr/bin/env bash
# Launch smoke test for the Android build check: install an APK on the running emulator, open the
# app, and fail if it crashes or isn't running after it settles. Every APK is tried even if one fails.
# Usage: android-smoke.sh <label-prefix> <apk>...   Writes smoke-out/<label>-logcat.txt and <label>.png.
set -u
PREFIX="$1"; shift; PKG=com.larenest.app; OUT=smoke-out; status=0
mkdir -p "$OUT"
adb shell getprop ro.build.version.sdk | tr -d '\r' | sed 's/^/Emulator API level: /'
running() { [ -n "$(adb shell pidof "$PKG" 2>/dev/null | tr -d '\r')" ] || adb shell "ps -A 2>/dev/null; ps" | tr -d '\r' | grep -q " $PKG\$"; }
for APK in "$@"; do
  LABEL="$PREFIX-$(basename "$APK" .apk)"
  adb uninstall "$PKG" >/dev/null 2>&1 || true
  adb install "$APK" || { echo "::error::$LABEL: install failed"; status=1; continue; }
  adb logcat -c
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
  sleep 30
  adb logcat -d > "$OUT/$LABEL-logcat.txt"
  adb exec-out screencap -p > "$OUT/$LABEL.png" || true
  fail=0
  # Crashes in our process, and the errors a missing API 26+ class or method causes on older Android.
  # ("Rejecting re-init on previously-failed class" is ART noting an optional class it skipped; not a crash.)
  if grep -nE "FATAL EXCEPTION|NoClassDefFoundError|NoSuchMethodError" "$OUT/$LABEL-logcat.txt" | grep -v "Rejecting re-init"; then
    echo "::error::$LABEL: crash or missing-API error in logcat (see the smoke-test artifact)"; fail=1
    grep -A20 "FATAL EXCEPTION" "$OUT/$LABEL-logcat.txt" | head -40
  fi
  if ! running; then
    echo "::error::$LABEL: $PKG is not running 30s after launch"; fail=1
  fi
  grep -E "Capacitor|WebView|chromium" "$OUT/$LABEL-logcat.txt" | grep -iE "version|error|too old" | head -20 || true
  if [ "$fail" = 0 ]; then echo "$LABEL: launched and still running"; else status=1; fi
done
exit "$status"
