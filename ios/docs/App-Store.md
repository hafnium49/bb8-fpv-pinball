# App Store listing

Text and answers for a public release in App Store Connect. Nothing here has been submitted. Items marked **Owner** need a decision or personal details from the owner.

## Listing

| Field | Value |
| --- | --- |
| Name | Be the Ball 8 |
| Subtitle | First-person neon pinball |
| Category | Games: Action, Casual |
| Promotional text | Launch into the Night Market and ride the table as the ball. |
| Keywords | pinball,arcade,first person,ball,neon,flipper,ramp,gyro,offline,retro,table,bumper,score,night |
| Support URL | https://hafnium49.github.io/bb8-fpv-pinball/support.html |
| Privacy policy URL | https://hafnium49.github.io/bb8-fpv-pinball/privacy.html |
| Copyright | **Owner** |
| Price and countries | **Owner** |
| App Review contact name, phone and email | **Owner** |

### Description

```text
See the table from inside the ball.

Be the Ball 8 is pinball in first person. Launch into the Night Market, a neon table of lanterns, shopfronts and rails, and ride every bumper, ramp and drain from the ball's point of view.

• Two cameras: Follow ball keeps your eyes on the action, and Gyro look lets you look around by moving your iPhone
• Three ramps and two decks of flippers
• Three balls per game, with your best score saved on your iPhone
• Portrait or landscape, with big controls for both thumbs
• Reduce motion, sound and haptics settings
• Plays offline, with no ads, no accounts and no purchases
```

## Answers

- **Privacy:** Data Not Collected. Check this again if a dependency or feature changes.
- **Encryption:** no non-exempt encryption. The project already declares this.
- **Age rating:** no violence, gambling, web access or user content. The owner answers Apple's questions.
- **Review notes:** No sign-in is needed. Tap Play for Follow ball. Gyro look needs a physical iPhone and motion access.

## Screenshots

`ios/store/` holds 6.9-inch screenshots, 1320 × 2868 and 2868 × 1320, with High graphics on. Run `node tools/store-screens.mjs` in `ios/` to take them again. It takes several minutes. They come from the bundled game in Chrome, so compare them with the game on an iPhone before submitting.

## Before a public release

1. Finish the device checks in [TestFlight.md](TestFlight.md).
2. Add an upload that is not limited to internal testing. `scripts/testflight.py` sets `testFlightInternalTestingOnly`, and Apple does not accept those builds for the App Store.
3. Check the name and artwork for trademark risk. The app's own text does not mention droids or BB8, but the repository name does, and the support page links to it.
