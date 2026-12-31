#!/usr/bin/env bash
# Signed local export only. Credentials stay in the Mac's keychain.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DEVELOPMENT_TEAM:?Set DEVELOPMENT_TEAM to your Apple Developer team ID}"
: "${BUILD_NUMBER:?Set BUILD_NUMBER to a new positive build number}"
if [[ ! "$DEVELOPMENT_TEAM" =~ ^[A-Z0-9]{10}$ || ! "$BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]]; then
  echo "Expected a ten-character team ID and a positive integer build number." >&2
  exit 1
fi
bundle="${PRODUCT_BUNDLE_IDENTIFIER:-com.hafnium49.ball8}"
out="$PWD/artifacts/distribution/$BUILD_NUMBER"
if ! command -v xcodebuild >/dev/null; then
  echo "Signed export requires macOS and Xcode." >&2
  exit 1
fi
scripts/check-xcode.sh
if [[ -e "$out" ]]; then
  echo "Output directory already exists at $out. Use a fresh build number." >&2
  exit 1
fi
mkdir -p "$out"
archive="$out/Ball8.xcarchive"
options="$out/ExportOptions.plist"
cat > "$options" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>method</key><string>app-store-connect</string>
    <key>destination</key><string>export</string>
    <key>teamID</key><string>$DEVELOPMENT_TEAM</string>
    <key>signingStyle</key><string>automatic</string>
    <key>manageAppVersionAndBuildNumber</key><false/>
    <key>uploadSymbols</key><true/>
</dict>
</plist>
PLIST
plutil -lint "$options"
signing=()
if [[ "${ALLOW_PROVISIONING_UPDATES:-0}" == 1 ]]; then
  signing+=(-allowProvisioningUpdates)
fi
# Apple still ships Bash 3.2, which treats an empty array as unset under nounset.
xcodebuild -project Ball8.xcodeproj -scheme Ball8 -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  DEVELOPMENT_TEAM="$DEVELOPMENT_TEAM" PRODUCT_BUNDLE_IDENTIFIER="$bundle" \
  CURRENT_PROJECT_VERSION="$BUILD_NUMBER" ${signing[@]+"${signing[@]}"} archive
cmp Ball8/Game/index.html "$archive/Products/Applications/Ball8.app/Game/index.html"
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$options" \
  ${signing[@]+"${signing[@]}"} -exportPath "$out/export"
test -s "$out/export/Ball8.ipa"
echo "Signed IPA exported to $out/export/Ball8.ipa"
