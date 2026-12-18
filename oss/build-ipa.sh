#!/usr/bin/env bash
# Builds the unsigned iPhone app (.ipa) for the Open Source App Store. macOS with Xcode only.
#
#   oss/build-ipa.sh            -> oss/dist/fuel-<version>.ipa
#
# SideStore / LiveContainer sign it on the phone with the user's own Apple ID, so no Apple
# certificate is needed here. Only the iPhone app target is built.
# On a failure only the error lines are printed (file:line: error: ...), never a whole log.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_JSON="$ROOT/oss/app.json"
SLUG="$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['slug'])" "$APP_JSON")"
VERSION="$(node -p "require(process.argv[1]).version" "$ROOT/package.json")"
OUT="$ROOT/oss/dist"
mkdir -p "$OUT"

cd "$ROOT"
if ! npm ci --no-audit --no-fund >"$OUT/npm.log" 2>&1; then
  grep -E "ERR!|error" "$OUT/npm.log" | tail -30
  exit 1
fi

# The shared AI plugin (oss/ai-plugin) may need llama.cpp's prebuilt framework before pod install.
if [ -f "$ROOT/oss/ai-plugin/scripts/fetch-llama.sh" ]; then
  bash "$ROOT/oss/ai-plugin/scripts/fetch-llama.sh"
fi

if ! npx vite build >"$OUT/web-build.log" 2>&1; then
  grep -E "error|Error" "$OUT/web-build.log" | tail -40
  exit 1
fi
node scripts/patch-ios.mjs

# cap sync runs pod install, which can fetch from the network; a dropped connection is not a
# broken build, so it gets two more tries.
for i in 1 2 3; do
  if npx cap sync ios >"$OUT/cap-sync.log" 2>&1; then break; fi
  if [ "$i" = 3 ]; then
    grep -E "error|Error|\[!\]" "$OUT/cap-sync.log" | tail -40
    exit 1
  fi
  echo "cap sync attempt $i failed, retrying in 30s"; sleep 30
done
echo "web build and cap sync OK"

cd "$ROOT/ios/App"
mkdir -p build
set +e
xcodebuild -workspace App.xcworkspace -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/App.xcarchive \
  MARKETING_VERSION="$VERSION" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" CODE_SIGN_ENTITLEMENTS="" \
  archive >build/archive.log 2>&1
rc=$?
set -e
if [ $rc -ne 0 ] || [ ! -d build/App.xcarchive/Products/Applications/App.app ]; then
  echo "xcodebuild failed ($rc). Compiler errors:"
  grep -E "error:|\*\* ARCHIVE FAILED" build/archive.log | sed -E "s#^$ROOT/##" | sort -u | head -60
  exit 1
fi
echo "archive OK"

STAGE="$(mktemp -d)"
mkdir -p "$STAGE/Payload"
cp -R build/App.xcarchive/Products/Applications/App.app "$STAGE/Payload/"
rm -f "$OUT/$SLUG-$VERSION.ipa"
(cd "$STAGE" && zip -qry "$OUT/$SLUG-$VERSION.ipa" Payload)
rm -rf "$STAGE"
ls -la "$OUT/$SLUG-$VERSION.ipa"
{
  echo "IPA=$OUT/$SLUG-$VERSION.ipa"
  echo "VERSION=$VERSION"
  echo "SLUG=$SLUG"
} >>"${GITHUB_ENV:-/dev/null}"
