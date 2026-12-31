#!/usr/bin/env bash
# Requires Xcode and at least one installed iPhone simulator with iOS 17 or later.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v xcodebuild >/dev/null; then
  echo "Run this check on macOS with Xcode installed." >&2
  exit 1
fi
out="$PWD/artifacts/ios"
mkdir -p "$out"
scripts/check-xcode.sh
plutil -lint Ball8/PrivacyInfo.xcprivacy Ball8.xcodeproj/project.pbxproj
common=(-project Ball8.xcodeproj -scheme Ball8 -derivedDataPath "$PWD/DerivedData")
archive="$out/Ball8.xcarchive"
xcodebuild "${common[@]}" -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$archive" CODE_SIGNING_ALLOWED=NO archive
app="$archive/Products/Applications/Ball8.app"
cmp "$app/Game/index.html" Ball8/Game/index.html
plutil -lint "$app/PrivacyInfo.xcprivacy" "$app/Info.plist"
python3 - "$app/Info.plist" <<'CHECK_PLIST'
import plistlib
import sys

with open(sys.argv[1], "rb") as source:
    info = plistlib.load(source)
orientations = info.get("UISupportedInterfaceOrientations~iphone", info.get("UISupportedInterfaceOrientations"))
expected = {"UIInterfaceOrientation" + o for o in ("Portrait", "LandscapeLeft", "LandscapeRight")}
if not isinstance(orientations, list) or not expected.issubset(orientations):
    sys.exit(f"Expected portrait and both landscape orientations, found {orientations!r}")
if not info.get("NSMotionUsageDescription", "").strip():
    sys.exit("Missing motion usage description")
if info.get("CFBundleSupportedPlatforms") != ["iPhoneOS"] or int(info["DTPlatformVersion"].split(".")[0]) < 26:
    sys.exit("Expected a device archive built with the iOS 26 SDK or newer")
print("Verified iPhone archive", info["DTSDKName"], info["CFBundleIdentifier"])
print("Verified motion usage description and iPhone orientations", orientations)
CHECK_PLIST
xcodebuild "${common[@]}" -configuration Debug -destination 'generic/platform=iOS Simulator' build
simapp="$PWD/DerivedData/Build/Products/Debug-iphonesimulator/Ball8.app"
bundle="$(plutil -extract CFBundleIdentifier raw -o - "$simapp/Info.plist")"
ditto -c -k --keepParent "$simapp" "$out/Ball8-Simulator.zip"

# Prefer a booted device. Otherwise select a recent installed iPhone runtime.
udid="$(xcrun simctl list devices available -j | python3 -c '
import json, sys
options = []
for runtime, devices in json.load(sys.stdin)["devices"].items():
    if ".iOS-" not in runtime:
        continue
    version = tuple(map(int, runtime.split(".iOS-")[-1].split("-")))
    for dev in devices:
        if version[0] >= 17 and dev["name"].startswith("iPhone"):
            options.append((dev["state"] == "Booted", version, dev["udid"]))
if not options:
    sys.exit("Install an iOS 17 or newer iPhone simulator runtime in Xcode.")
print(max(options)[-1])
')"
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$simapp"
container="$(xcrun simctl get_app_container "$udid" "$bundle" data)"
run="$(uuidgen | tr '[:lower:]' '[:upper:]')"
report="$container/Library/Caches/ball8-$run.txt"
xcrun simctl launch --terminate-running-process "$udid" "$bundle" --ball8-smoke "$run"
for ((attempt=0; attempt<100; attempt++)); do
  if [[ -s "$report" ]]; then break; fi
  sleep 1
done
xcrun simctl io "$udid" screenshot "$out/simulator.png"
if [[ ! -s "$report" ]]; then
  echo "Timed out waiting for the Simulator to play the bundled table." | tee "$out/result.txt"
  exit 1
fi
cp "$report" "$out/result.txt"
cat "$report"
echo
grep -Fxq PASS "$report"
