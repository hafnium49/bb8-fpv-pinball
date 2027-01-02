---
name: ios-game-change
description: Use when changing the iPhone game under ios/ (controls, gyro, camera, audio, scoring, game over) or its bundled index.html, before committing or opening a PR
---

# Changing the iPhone game

1. Run `npm ci` in `ios/` if `node_modules` is missing.
2. Add a failing test. Rules and controls go in `ios/tools/physics.test.mjs`, gyro behavior in `ios/tools/gyro-sweep.test.mjs`, and pause, audio or game over behavior in `ios/tools/replay.mjs`. Run it on the old code and read the failure.
3. Make the change. If the file is listed in `tests/shared-copies.test.ts`, change both copies.
4. Run `npm run verify` in `ios/`. It rebuilds `ios/Ball8/Game/index.html`.
5. If a shared file changed, also run `npm test` and `npm run build` at the root.
6. For a visible change, look at desktop and mobile landscape screenshots.
7. Commit the source, the test and the rebuilt `index.html` together. CI fails if the bundle does not match.
8. In the PR, list the checks you ran and what still needs a physical iPhone.

Do not merge, push a `ball8-internal-*` tag or approve a TestFlight release unless the owner asks for it.
