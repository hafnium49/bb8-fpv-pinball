# Working on ORBIT

Use `npm ci`, `npm test`, and `npm run build`. Keep simulation rules in `src/physics/` and camera/render behavior in `src/render/`. Table dimensions in `table.ts` are shared by physics and rendering.

Preserve fixed-step physics and ball CCD. Do not attach the stabilized FPV camera to the ball's rotation. Keep the temporary lost-head Spin reaction separate from stabilized FPV; camera choices and number-key shortcuts are removed. No overhead/radar inset may appear in any state, including a lost-head spin. Honor reduced-motion preferences. Test keyboard and simultaneous touch input, pause/blur handling, launch-lane exit, and the three-ball lifecycle after relevant changes.

For visible changes, launch the app and inspect screenshots in both desktop and mobile landscape viewports. Report the checks actually run and any remaining playability limits.

## iPhone version

`ios/` is a separate app with its own `package.json`. After changing `ios/src/`, run `npm run verify` in `ios/` and commit the rebuilt `ios/Ball8/Game/index.html`. CI rejects a stale bundle. The steps are in `.claude/skills/ios-game-change/SKILL.md`.

Some files exist in both versions and must stay identical. `tests/shared-copies.test.ts` lists and checks them, so change both copies together. If a pair should differ on purpose, take it off that list.

Gyro look counts how far the phone has turned about the vertical axis, using its whole orientation (`turned` in `ios/src/controls.js`). Do not go back to guessing the side from heading and tilt, which look the same for a turn and a tip near vertical. `ios/tools/gyro-sweep.test.mjs` moves a simulated phone through the whole range and must pass after any change to `Motion` or to the values `Ball8App.swift` sends.

## Fixing problems

- Write the test first and see it fail on the old code for the expected reason.
- If a fix for a rule needs a second fix, stop adding conditions. Simplify the rule and test the whole input range, not only the reported case.
- Check that a fix does not delay saving or releasing something. The pause before game over once put the best score at risk.
- `scripts/cabinet-browser.cjs` fails at 844x390 because it presses `#sound`, which phones hide. This is a fault in the script.
- Say what was not tested. Motion sensors, and sound after a call, need a physical iPhone.
