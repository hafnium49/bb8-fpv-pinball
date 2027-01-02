# Be the Ball 8 · Dots handoff

**Goal** — Get one internal build onto the Apple Account Holder’s iPhone. GitHub Actions provides macOS and Xcode. The owner can complete their part on an iPhone. Ask for one action at a time.

[Repository](https://github.com/hafnium49/bb8-fpv-pinball) · [iOS source](../README.md) · [Design](../design/iPhone-design.pdf) · [Simulator capture](../design/iPhone17e-Simulator.png) · [Builds](https://github.com/hafnium49/bb8-fpv-pinball/actions/workflows/ios.yml) · [TestFlight guide](TestFlight.md)

## Where to resume

The iOS project includes the offline Night Market game, SwiftUI host, motion controls, feedback, tests and a gated internal TestFlight workflow. The private Dots handoff has the original Codex thread and the restricted Safari playtest. Keep those links in the private copy.

A successful branch or PR run verifies an unsigned device archive, Simulator play and automated checks. It leaves signing and delivery pending. Confirm each stage separately before reporting a TestFlight upload or a physical iPhone result. Internal builds come from `main`. Keep the live web game and external testing unchanged during this handoff.

## Next owner action

Save a dedicated App Store Connect **team key** in the protected GitHub environment once. Keep the original key private. Never send credentials, verification codes or key contents through chat, issues, commits, logs or screenshots.

1. In [GitHub Environments](https://github.com/hafnium49/bb8-fpv-pinball/settings/environments), create `ball8-testflight` if missing. Set `hafnium49` as the sole required reviewer and allow self-review for the solo owner. Under selected branches and tags, permit only the **tag** pattern `ball8-internal-*`. Save the protections first.
2. Follow [Phone-only setup in GitHub](TestFlight.md#connect-once-and-request-the-build) to add `BALL8_APPLE_SIGNING` as an **environment secret**. Reuse an existing protected connection. Confirm only that setup is complete and whether one internal build for the Account Holder is authorized.

The [desktop launcher](../setup/README.md) is an alternative on Windows or Linux. It can save the secret and request the build in one step. Use only one setup method.

## What Dots does

1. Verify the current head of `main`, its changes, both successful push workflows and the environment reviewer and tag rules. Check for an existing request before acting. Never request the secret value.
2. With explicit release authorization, queue one lightweight tag `ball8-internal-<full commit SHA>` on that exact reviewed head. Reuse a matching run if present. Send the owner the exact deployment link for approval after verifying the commit. A PR alone cannot authorize an upload.
3. Watch registration and signing. **Only if the job asks**, have the owner create the record under [Apps → + → New App](https://appstoreconnect.apple.com/apps) using iOS, **Be the Ball 8**, English (U.S.), `com.hafnium49.ball8` and SKU `BALL8-001`. The job waits up to 20 minutes. If that expires, rerun the same job after the record exists.
4. Verify Apple processing, the internal-only build and the single Account Holder in `Ball8 iPhone Owner`. Record the commit, run link and build number. Keep public links and external testers disabled.
5. Ask the owner to accept the [TestFlight](https://apps.apple.com/app/testflight/id899247664) invitation, install on iOS 17 or later and try the [device checks](TestFlight.md#device-checks). Prioritize offline launch, Gyro look direction and recentering, both flippers and haptics. Record device model, iOS version and any issues. Retire the dedicated key when no longer needed.

## Reproduce the deliverables

Use the [project instructions](../README.md) for the Xcode project, test suite, design and offline game. The [workflow](../../.github/workflows/ios.yml) produces the Simulator ZIP, screenshot and result. The [setup package](../setup/README.md) is built for the exact reviewed `main` commit. Generated archives stay in build artifacts.

From `ios/`, run `node tools/build-preview.mjs` to reproduce and check the Safari worker at `artifacts/preview/index.mjs`. It serves the same game, icon and notices as the app. Access control belongs to the host. Use an authenticated, owner-only HTTPS site. This build command does not deploy.
