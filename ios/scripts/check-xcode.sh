#!/usr/bin/env bash
# Fail before using any signing credentials on an outdated runner.
set -euo pipefail
xcodebuild -version
xcode="$(xcodebuild -version | awk '/^Xcode / {print $2}')"
sdk="$(xcrun --sdk iphoneos --show-sdk-version)"
echo "iPhoneOS SDK $sdk"
if [[ ! $xcode =~ ^[0-9]+[.] || ! $sdk =~ ^[0-9]+[.] ]] ||
   (( ${xcode%%.*} < 26 || ${sdk%%.*} < 26 )); then
  echo 'App Store Connect requires Xcode 26+ with the iOS 26 SDK or later.' >&2
  exit 1
fi
