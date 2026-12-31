# Test Be the Ball 8 on your iPhone

The Mac runs in GitHub Actions. The iPhone needs iOS 17 or later and [TestFlight](https://apps.apple.com/app/testflight/id899247664). An ordinary build validates the device archive and runs the game in Simulator. The Simulator ZIP cannot be installed on an iPhone.

## One-time Apple setup

1. In [App Store Connect](https://appstoreconnect.apple.com/), the Account Holder reviews any pending agreements. Go to **Users and Access → Integrations → App Store Connect API** and request access if needed. [Apple's API instructions](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/)
2. Reuse or [register the explicit App ID](https://developer.apple.com/account/resources/identifiers/list) `com.hafnium49.ball8`. No optional capabilities are needed. In [Apps](https://appstoreconnect.apple.com/apps), reuse the matching record or choose **+ → New App**. Select iOS, **Be the Ball 8**, English (U.S.), that bundle ID and SKU `BALL8-001`. If the ID or name is taken, resolve it before signing. [Apple's app record guide](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app)
3. Use a dedicated **team** API key with permission to upload and use Apple cloud-managed distribution signing. Team keys can affect every app on the team. Choose the least privileged role that has the required access. Save Apple's one-time `.p8` download privately, outside the checkout. Keep it and sign-in codes out of chat, git, logs and issues. Note the issuer ID in Integrations and the [team ID](https://developer.apple.com/help/glossary/team-id/) in Membership details.

## Connect the Apple key to GitHub once

Use either method below. Neither starts a build. The secret belongs **only** in the protected `ball8-testflight` environment. Never store it at repository or organization scope.

**With a computer** you can run this from the iOS project folder on Windows, macOS or Linux with Python 3.9+ and [GitHub CLI](https://cli.github.com/) signed in as `hafnium49`. On Windows, use `py` if needed.

```sh
python3 scripts/setup_testflight.py setup "/path/to/AuthKey_XXXXXXXXXX.p8"
```

The helper reads the key ID from the filename and prompts for the team and issuer IDs. It creates a new environment if missing, verifies its restrictions and sends the secret through standard input to GitHub CLI for encryption. It leaves existing rules and secrets intact.

**With only a browser** open [repository environments](https://github.com/hafnium49/bb8-fpv-pinball/settings/environments), create `ball8-testflight`, add `hafnium49` as the sole required reviewer and allow only the tag pattern `ball8-internal-*` under selected branches and tags. Keep self-review available for a solo owner. Save the rules before adding the environment secret `BALL8_APPLE_SIGNING`. Its first line consists of the team ID, key ID and issuer UUID separated by spaces. On the next line paste the complete contents of the team key file, including its BEGIN and END lines.

## Request an internal build

Only when an internal upload is authorized, the maintainer can push one lightweight tag named `ball8-internal-<full commit SHA>` at the current tip of `ios/be-the-ball-8`. This works while the code is on a separate branch. Each new tag runs both checks again. Branch pushes, pull requests and manual workflow runs cannot upload. The workflow checks the environment rules and waits for the owner's approval. Verify the commit and workflow before approving the **ball8-testflight** deployment in GitHub Actions.

A fresh macOS runner builds the archive. Only the last step receives Apple credentials. Xcode handles signing, provisioning, the build number and the [internal-only upload](https://developer.apple.com/videos/play/wwdc2021/10204/). The job keeps export logs and the key out of public artifacts. If an upload fails, check Apple processing status before retrying. Revoke unused keys in App Store Connect.

Once Apple finishes processing, open the app's **TestFlight** tab. Set up an internal group for your own App Store Connect account and select the build. Enable automatic distribution if you want that group to receive future uploads. Check group membership before any upload if automatic distribution is already on. Accept your invitation in TestFlight on the iPhone and tap **Install**. Internal-only builds cannot go to external testing or the App Store. [Apple's internal tester guide](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers)

## Optional local export on a Mac

With a signed-in Xcode 26 or later and a new positive build number, run `DEVELOPMENT_TEAM=YOURTEAMID BUILD_NUMBER=1 scripts/archive-ios.sh`. This produces a local IPA under `artifacts/distribution/1/export/` without uploading. To allow Xcode to update provisioning, set `ALLOW_PROVISIONING_UPDATES=1`.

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
