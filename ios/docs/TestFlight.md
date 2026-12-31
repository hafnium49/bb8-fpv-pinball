# Be the Ball 8 • TestFlight preparation

The Xcode project targets iPhone on iOS 17 or later, marketing version 1.0. The default bundle identifier is `com.hafnium49.ball8`. Confirm availability with the Apple Developer team before creating the App Store Connect record. Use the same identifier when signing and uploading.

## Build checks

1. Use macOS with an Xcode version and iOS SDK currently accepted by App Store Connect. Install an iPhone simulator runtime. For source changes, run `npm ci`, install Chromium, and run `npm run verify` as described in the [project README](../README.md).
2. Run `scripts/check-ios.sh`. Check the report in `artifacts/ios/result.txt` for PASS and inspect the screenshot. The simulator ZIP is for development only.
3. Select the team's signing identity in Xcode, run on an iPhone and complete the device checks below. Test in airplane mode with a fresh install as well as an upgrade.

## Produce a signed build

Sign in to Xcode with an Apple Developer Program account. The selected team needs access to the App ID, signing certificates and provisioning profiles. Store private keys and profiles on the signing Mac. Run from the project folder with the actual team ID, registered identifier and an unused build number.

```sh
DEVELOPMENT_TEAM=YOURTEAMID \
PRODUCT_BUNDLE_IDENTIFIER=com.hafnium49.ball8 \
BUILD_NUMBER=1 scripts/archive-ios.sh
```

The script creates `artifacts/distribution/1/Ball8.xcarchive` and exports `artifacts/distribution/1/export/Ball8.ipa` locally. Each build number gets a fresh directory. To allow Xcode to update provisioning with the developer account, set `ALLOW_PROVISIONING_UPDATES=1`. With the default setting Xcode relies on existing signing assets. The script performs no upload.

When authorized for distribution, validate the archive in Xcode Organizer. Upload the IPA with Transporter or distribute the archive from Organizer using App Store Connect. Use one upload path per build. After processing, check signing, export compliance and privacy answers in App Store Connect before selecting a TestFlight group. External testing can require Beta App Review.

## Device checks

| Check | Expected behavior |
| --- | --- |
| Cold start and airplane mode | The game opens without a network connection. Follow ball launches without motion permission. |
| Portrait and both landscape grips | Score and buttons stay clear of the camera cutout and home indicator. Both thumbs work together on each deck. |
| Gyro look | Turning right looks right. Raising the sightline looks up. Rolling the phone keeps the horizon level. Recenter resets the neutral grip. |
| Rotation and interruptions | Rotation in Gyro look prompts for a new center. A lock, app switch or Control Center releases held controls and pauses the run. Resume preserves the score. |
| Fallback and accessibility | Unavailable motion offers Follow ball. System Reduce Motion suppresses the spin and flashes. Test minimum and maximum sensitivity. |
| Play and feedback | Try light, full and cancelled launches, fast flips and holds. Check the three ramps, both decks, drains, sound and haptic toggles. |
| Persistence and comfort | Finish three balls. Replay, relaunch and update the app. Confirm the high score persists. Play ten minutes in each graphics mode and check temperature, battery use, drift and frame pacing. |

## Beta notes

**What to test**

Play a full three-ball game in Follow ball. Then choose Gyro look, hold your phone comfortably, tap Enable motion and Center view. Try a ramp, rotate the phone and pause mid-shot. Tell us the iPhone model, iOS version and camera mode if a flipper feels late, the view drifts, the phone gets unusually warm or the motion feels uncomfortable.

**Privacy and review**

The app works offline with no account, advertising, tracking, purchases or analytics. Settings and best score use app-local storage. Live orientation samples are discarded. The privacy manifest declares the app's own UserDefaults use. The project declares no non-exempt encryption. Revisit these statements if dependencies or features change, and supply the publisher's actual support and privacy URLs in App Store Connect.
