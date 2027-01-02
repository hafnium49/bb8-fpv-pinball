# Test Be the Ball 8 on your iPhone

The Mac runs in GitHub Actions. The iPhone needs iOS 17 or later and [TestFlight](https://apps.apple.com/app/testflight/id899247664). An ordinary build validates the device archive and runs the game in Simulator. The Simulator ZIP cannot be installed on an iPhone.

## First internal build

The workflow registers the App ID, checks who can receive the build, signs it, waits for Apple processing and assigns the build to an internal group containing just the Apple Account Holder. TestFlight may email the Account Holder an invitation. Nothing here submits an app for sale.

1. The Account Holder handles any Apple terms and requests [App Store Connect API access](https://appstoreconnect.apple.com/access/integrations/api) if needed. Use a dedicated team key that can read the Account Holder, manage identifiers, use cloud-managed Apple distribution signing, upload builds and manage internal TestFlight. Team keys cover all apps on that team. Keep the one-time `.p8` download outside git and chat. [Apple's API instructions](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/)
2. Connect that key once using the helper below. Review the commit and the **ball8-testflight** deployment at [GitHub Actions](https://github.com/hafnium49/bb8-fpv-pinball/actions). Approving authorizes the Apple operations above.
3. If the app record already exists, the build proceeds automatically. Otherwise the workflow registers the explicit identifier and waits up to 20 minutes for [Apps → + → New App](https://appstoreconnect.apple.com/apps). Use **iOS**, **Be the Ball 8**, **English (U.S.)**, bundle ID `com.hafnium49.ball8` and SKU `BALL8-001`. Apple [requires the website for new app records](https://developer.apple.com/documentation/appstoreconnectapi/apps). If the wait expires, rerun the same job after the record appears.
4. Once the build is available in TestFlight, accept the invitation on your iPhone and tap **Install**.

## Connect once and request the build

Use the phone-only instructions below or the [desktop launcher](../setup/README.md) with its local file picker. The [Dots handoff](Dots-Handoff.md) tracks the owner actions and verification steps. Use one setup method.

For a source checkout, from the iOS folder on Windows, Linux or macOS, with Python 3.9+ and [GitHub CLI](https://cli.github.com/) signed in as `hafnium49`, run this command. Windows can use `py` instead of `python3`.

```sh
python3 scripts/setup_testflight.py setup-and-request "/path/to/AuthKey_XXXXXXXXXX.p8"
```

The helper reads the key ID from the filename, prompts for the [team ID](https://developer.apple.com/help/glossary/team-id/) and issuer UUID, creates the restricted environment if missing, and pipes the key privately to GitHub CLI for encryption. It leaves existing rules and secrets intact. Use `setup` instead of `setup-and-request` to connect without requesting a build. Once connected, `python3 scripts/setup_testflight.py request` queues a new tested commit without needing the key again.

<details>
<summary>Phone-only setup in GitHub</summary>

In [repository environments](https://github.com/hafnium49/bb8-fpv-pinball/settings/environments), create `ball8-testflight`, add `hafnium49` as sole required reviewer and allow only the tag pattern `ball8-internal-*` under selected branches and tags. Keep self-review available for a solo owner. Save the restrictions before adding the environment secret `BALL8_APPLE_SIGNING`. Its first line contains the team ID, key ID and issuer UUID separated by spaces. On the next line paste the complete team key contents with BEGIN and END lines. Keep the secret exclusively within this protected environment. A maintainer can then queue the reviewed commit by tag.

</details>

## Release and retry behavior

A request checks both `main` workflows and queues the current `main` commit with a lightweight tag named `ball8-internal-<full commit SHA>`. Later pushes to `main` do not block that release or a rerun of it. Only a newly created matching tag runs the protected job. Branch pushes, pull requests and manual workflow runs cannot upload.

The fresh macOS runner assigns the GitHub run number to the archive and uses Apple credentials only in the final step. A rerun matches the app, marketing version, iOS platform, run number and upload date to resume without duplicating the upload. The workflow waits up to 30 minutes for processing. It requires a valid, unexpired, internal-only build with the expected encryption declaration. It checks existing automatic distribution groups before upload and verifies owner membership before assigning the build. It never enables a public link. [Apple's internal tester guide](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers)

## Optional local export on a Mac

With a signed-in Xcode 26 or later and a new positive build number, run `DEVELOPMENT_TEAM=YOURTEAMID BUILD_NUMBER=1 scripts/archive-ios.sh`. This produces a local IPA under `artifacts/distribution/1/export/` without uploading. To allow Xcode to update provisioning, set `ALLOW_PROVISIONING_UPDATES=1`.

## Device checks

| Check | Expected behavior |
| --- | --- |
| Cold start and airplane mode | The game opens without a network connection. Follow ball launches without motion permission. |
| Portrait and both landscape grips | Score and buttons stay clear of the camera cutout and home indicator. Both thumbs work together on each deck. |
| Gyro look | Turning right looks right. Raising the sightline looks up. Rolling the phone keeps the horizon level. Recenter resets the neutral grip. |
| Gyro look, turned around | Turn past straight behind, tip the phone down and back up, then turn back to the front. The view stays on the side you turned to. Lower the phone and turn the other way. The view follows that turn. |
| Rotation and interruptions | Rotation in Gyro look prompts for a new center. A lock, app switch or Control Center releases held controls and pauses the run. Resume preserves the score. |
| Fallback and accessibility | Unavailable motion offers Follow ball. System Reduce Motion suppresses the spin and flashes. Test minimum and maximum sensitivity. Pinch to enlarge Settings and How to play, drag to read them, then confirm play returns to normal size. |
| Play and feedback | Try light, full and cancelled launches, fast flips and holds. Check the three ramps, both decks, drains, sound and haptic toggles. |
| Persistence and comfort | Finish three balls. Replay, relaunch and update the app. Confirm the high score persists. Play ten minutes in each graphics mode and check temperature, battery use, drift and frame pacing. |

## Beta notes

**What to test**

Play a full three-ball game in Follow ball. Then choose Gyro look, hold your phone comfortably, tap Enable motion and Center view. Try a ramp, rotate the phone and pause mid-shot. Tell us the iPhone model, iOS version and camera mode if a flipper feels late, the view drifts, the phone gets unusually warm or the motion feels uncomfortable.

**Privacy and review**

The app works offline with no account, advertising, tracking, purchases or analytics. Settings and best score use app-local storage. Live orientation samples are discarded. The privacy manifest declares the app's own UserDefaults use. The project declares no non-exempt encryption. Revisit these statements if dependencies or features change, and supply the publisher's actual support and privacy URLs in App Store Connect.
