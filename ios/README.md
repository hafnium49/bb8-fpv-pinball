# Be the Ball 8 for iPhone

A first-person pinball game for iOS 17 and later. Play the Night Market table in portrait or either landscape orientation. The app runs offline. Follow ball keeps the view upright and turns with the shot. Gyro look lets you turn the phone to look around independently of the ball.

[View the game screens](design/iPhone-design.pdf) · [Open the offline game bundle](Ball8/Game/index.html) · [Read the TestFlight guide](docs/TestFlight.md) · [Dots handoff](docs/Dots-Handoff.md)

## Play

1. Choose **Follow ball** or **Gyro look**, then tap **Play**. In Gyro look, hold the phone in a comfortable playing position, tap **Enable motion**, then **Center view**. Follow ball is available whenever motion is unavailable.
2. Hold the launcher for up to 1.1 seconds and release. A tap launches a light shot. A cancelled touch leaves the ball in the lane.
3. Watch for the left, right or both-flippers cue. Use either thumb, or both together, to operate the flippers on both decks. The cue predicts an approach. A bounce can still change the shot.
4. Complete the left, wire and sky ramps for 1,000, 1,500 and 2,500 points. The sky ramp feeds the upper deck. Bumpers, target banks, subways, portals, the scoop and gravity well use the web game's physics and scoring.
5. Tap **Center view** to align Gyro look with the current direction of travel. Pause to switch cameras or adjust the settings. Leaving the app releases both flippers, cancels charging and pauses the game. Rotating in Gyro look asks for a fresh center.
6. A run ends after the third drain. The best completed score and settings are saved on this device. **Play again** starts a fresh run.

For a desktop check, open the HTML in a WebGL 2 browser with JavaScript enabled. Use Space to charge and release, A and D or the arrow keys to flip, and Escape to pause. Some file viewers block scripts. Gyro look in a browser requires device orientation support and a secure context.

## Test on iPhone without a Mac

GitHub Actions builds the iPhone archive on macOS and plays the bundled game in Simulator. [Set up internal TestFlight](docs/TestFlight.md) for installation on an iPhone. Only a separately approved, commit-specific internal build can use the protected Apple signing secret.

## Open in Xcode

Open `Ball8.xcodeproj` with Xcode 26 or later. Select the **Ball8** scheme and an iPhone simulator. The Xcode target includes the ready-to-run game, fonts, icon, notices and privacy manifest. No Node installation is required to run this bundle. A real iPhone requires a development team and an available bundle identifier in Signing & Capabilities. The project defaults to `com.hafnium49.ball8`.

The simulator can exercise Follow ball, input and scorekeeping. Use a physical iPhone for motion direction, vibration strength, performance, low power and comfort checks. See [TestFlight preparation](docs/TestFlight.md) for signed export.

## How it works

- The SwiftUI host in [Ball8App.swift](Ball8/Ball8App.swift) loads the bundled document into WKWebView and restricts navigation and native messages to that file. It uses Core Motion at up to 60 Hz, UIKit impact and notification feedback, and UserDefaults for typed settings. Motion data stays in memory.
- The iPhone project imports the MIT-licensed physics, course, rendering and flipper prediction from [the web game at revision 333b57b](https://github.com/hafnium49/bb8-fpv-pinball/tree/333b57b517cdca4dfd77eef8363b147a8556779f). This includes the guided-ramp stall correction from [PR 25](https://github.com/hafnium49/bb8-fpv-pinball/pull/25). This package has its own build and does not deploy the web game.
- Rapier advances the simulation at 120 Hz with continuous collision detection. Three.js draws the playfield. The camera stays level independently of the ball's rotation. Short taps complete an upstroke even between screen refreshes.
- Gyro sensitivity ranges from 30% to 130% and starts at 85%. Normal travel is limited to 72° of yaw and 22° of pitch in either direction. Reduce motion lowers those limits to 25° and 7°, dampens camera movement, and suppresses particles, bumper flashes and spin. Optional Surprise spin gives each launch in Follow ball a 5% chance of a three-second spin.
- When you turn past straight behind, Gyro look keeps the side you turned to until you pass 225°. Tilting or rolling the phone does not change the side.- Default graphics use smaller procedural textures, adaptive resolution and direct rendering. High graphics adds environment reflections, shadows and glow on supported GPUs. The default camera stops drawing when idle in the launch lane.
- The iPhone interface uses local fonts, visual flipper prompts and synthesized contact sounds with independent sound and haptics controls. It omits the desktop cabinet, soundtrack and voice clips. [License](LICENSE) and [third-party notices](NOTICES.txt) are included. The notices are also available in Settings.

## Rebuild the game and verify changes

Use Node 22 or later. The checked-in HTML is generated from `src/`. After code changes, rebuild and include the resulting game and notices in the same commit. Set `CHROMIUM` to the browser executable when needed.

```sh
npm ci
npx playwright install chromium
npm run verify
```

- `npm run build` type-checks the TypeScript and bundles the game, WebAssembly, fonts and notices into a single local document.
- `npm test` covers the camera, course, scoring, launches, flippers, calibration, graphics budget and Xcode project structure.
- `npm run test:course` sweeps guide arrivals on both decks and tests input-only routes to the ramps. It writes the details to `artifacts/reference-course/guide-report.json`.
- `npm run verify` includes those three commands and Chromium checks of multitouch, browser motion, simulated native messages, interruption, rotations, the three-ball lifecycle, storage and offline play. The replay skips GPU drawing during fast-forward only.
- `npm run design` also captures the game, renders the app icon and regenerates the [overview](design/Be-the-Ball-8.png) and design PDF. Captures use simulated phone insets and a controlled frame clock.
- On macOS, `scripts/check-ios.sh` builds a device Release without signing and a Debug app for Simulator. It installs the latter in an available iPhone simulator, opens the bundled file, verifies native settings messages, launches a ball, flips, pauses, resumes and starts a fresh game for the launch-lane screenshot. This changes the game state on that simulator. The test driver is compiled only in simulator Debug builds and requires a test launch argument.
- [GitHub Actions](../.github/workflows/ios.yml) runs independent Linux and macOS checks. The macOS job produces a simulator ZIP, screenshot and test report. The regular jobs have read-only repository permissions and no distribution credentials. The separate internal TestFlight job is skipped for branch builds and pull requests.
