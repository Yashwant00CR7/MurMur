#!/usr/bin/env bash
# Build a signed MurMur APK with this repo's screens packed inside it.
# It talks to the existing server; nothing is deployed. See android/README.md.
#
#   ./android/build-bundled-apk.sh
#
# Uses the signing key that build-apk.sh created.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(dirname "$HERE")"
API_URL="https://murmur-3umm.onrender.com/api"

[[ -f "$HERE/keystore.properties" ]] || { echo "android/keystore.properties is missing. Restore it from ../MurMur-signing." >&2; exit 1; }
if [[ -z "${JAVA_HOME:-}" ]]; then
  for c in /opt/homebrew/opt/openjdk@17 /usr/local/opt/openjdk@17; do
    [[ -x "$c/bin/java" ]] && export JAVA_HOME="$c" && break
  done
  [[ -n "${JAVA_HOME:-}" ]] || { JAVA_HOME="$(/usr/libexec/java_home -v 17)"; export JAVA_HOME; }
fi
if [[ -z "${ANDROID_HOME:-}" ]]; then
  for c in "$(dirname "$REPO")/.android-sdk" "$HOME/Library/Android/sdk"; do
    [[ -d "$c/platforms" ]] && export ANDROID_HOME="$c" && break
  done
fi

WWW="$HERE/bundled/src/main/assets/www"
(cd "$REPO" && VITE_API_URL="$API_URL" npx vite build --outDir "$WWW" --emptyOutDir)
rm -f "$WWW/sw.js" # the app never runs the site's service worker

cd "$HERE"
./gradlew --no-daemon :bundled:assembleRelease
VERSION="$(sed -nE 's/.*versionName[ =]+"([^"]+)".*/\1/p' bundled/build.gradle)"
mkdir -p release
OUT="release/MurMur-v$VERSION.apk"
cp bundled/build/outputs/apk/release/bundled-release.apk "$OUT"
"$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)apksigner" verify --print-certs "$OUT" | grep SHA-256
echo "APK: $HERE/$OUT"
