import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { stripes } from '../src/icons.js';
const binary =
  process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({
  executablePath: binary,
  args: ['--enable-unsafe-swiftshader'],
});
const file = (p) => fs.readFileSync(p).toString('base64');
const css = fs.readFileSync('Ball8/Game/index.html', 'utf8').match(/@font-face[\s\S]*?(?=<\/style>)/)[0];
const img = (p) => 'data:image/png;base64,' + file(p);
const icon = img('Ball8/Assets.xcassets/AppIcon.appiconset/Ball8.png');
function device(name, wide = false) {
  return (
    '<div class="device ' +
    (wide ? 'wide' : '') +
    '"><div class="glass"><img src="' +
    img('.work/' + name + '.png') +
    '"><div class="notch"></div><div class="line"></div></div></div>'
  );
}
const head = (title, aside, n) =>
  '<header><div class="logo">' +
  stripes +
  title +
  '</div><div class="aside">' +
  aside +
  ' <b>0' +
  n +
  ' / 03</b></div></header>';
function board(title, aside, n, items) {
  return (
    '<section>' +
    head(title, aside, n) +
    '<div class="phones">' +
    items
      .map(
        ([name, h, p]) =>
          '<div class="cell">' + device(name) + '<h2>' + h + '</h2><p>' + p + '</p></div>',
      )
      .join('') +
    '</div></section>'
  );
}
const one = board('BE THE BALL 8', 'IPHONE  /  FPV PINBALL', 1, [
  [
    'home',
    'Choose a camera',
    'Follow ball works immediately. Choose Gyro look to turn the camera yourself.',
  ],
  ['gyro', 'Center your view', 'Hold the phone comfortably, enable motion and tap Center view.'],
  [
    'play',
    'Time the return',
    'The arrow tells you which flipper to tap as the ball rolls back toward you.',
  ],
]);
const two = board('BETWEEN SHOTS', 'CONTROLS  /  RECOVERY', 2, [
  [
    'pause',
    'Pause without losing a ball',
    'Switch camera modes mid-game. Opening another app also pauses play.',
  ],
  [
    'iosSettings',
    'Tune the response',
    'Reduce motion limits camera travel and stops the bumper flashes.',
  ],
  [
    'over',
    'Beat your best',
    'Three balls make a game. The high score stays on the device between runs.',
  ],
]);
const three =
  '<section>' +
  head('LANDSCAPE PLAY', 'NIGHT MARKET  /  TABLE 01', 3) +
  '<div class="hero">' +
  device('landscape', true) +
  '</div>' +
  '<div class="notes">' +
  '<div><h2>Launch</h2><p>Hold to charge for up to 1.1 seconds. Release anywhere to send the ball up the lane.</p></div>' +
  '<div><h2>Flip</h2><p>Tap either side or use both thumbs. The same controls work on both decks.</p></div>' +
  '<div><h2>Look around</h2><p>Turning your phone moves the view. The horizon stays level and the ball keeps its course.</p></div></div>' +
  '<footer><img src="' +
  icon +
  '"><div><strong>Be the Ball 8</strong><br>iPhone edition</div><span>Browser captures with simulated iPhone insets. Motion and haptics require device testing.</span></footer></section>';
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Be the Ball 8 · iPhone design</title><style>
${css}
@page{size:1400px 1100px;margin:0}
*{box-sizing:border-box}
body{margin:0;color:#0d1723;font:500 21px/1.36 Grotesk,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
section{position:relative;overflow:hidden;width:1400px;height:1100px;padding:0 68px;break-after:page;background:radial-gradient(ellipse at 48% 32%,#fffcf5,#f2eee6 95%)}
section:last-child{break-after:auto}
header,footer{height:120px;display:flex;justify-content:space-between;align-items:center}
.logo{display:flex;align-items:center;gap:17px;font:400 55px/1 Tall;transform:skewX(-9deg);letter-spacing:-1px}
.stripes{width:73px;transform:skewX(9deg)}
.stripes path:first-child{fill:#159596}.stripes path:nth-child(2){fill:#eeb643}
.aside{display:flex;align-items:center;gap:24px;font:600 16px Mono;letter-spacing:2px;color:#374353}
.aside b{border-left:1px solid #a6a8a3;padding-left:24px;color:#111c27}
.phones,.notes{display:flex;justify-content:space-between}
.cell,.notes>div{width:384px}
.device{background:linear-gradient(128deg,#4d5158 0,#14171c 20%,#777c83 52%,#2d3139 76%,#15171a);width:376px;padding:4px;border-radius:60px;box-shadow:0 22px 36px -12px #22202d3a,0 5px 8px #27233230,inset 0 0 0 1px #12151c;margin:auto}
.glass{position:relative;overflow:hidden;border:8px solid #030405;border-radius:56px;background:#000;isolation:isolate}
.glass img{display:block;width:100%}
.notch{position:absolute;top:11px;left:50%;transform:translateX(-50%);width:108px;height:32px;border-radius:25px;background:black}
.notch::after{content:"";position:absolute;right:10px;top:10px;background:radial-gradient(#183049,#0a0b13 60%);width:11px;height:11px;border-radius:50%}
.line{position:absolute;bottom:8px;left:50%;width:112px;height:4px;border-radius:3px;transform:translateX(-50%);background:#fffd}
h2{font:700 27px/1.2 Grotesk;letter-spacing:-1.1px;margin:30px 4px 9px}
p{font-size:20px;line-height:1.32;margin:0 4px;letter-spacing:-.42px;color:#354251}
.hero{margin-top:8px}
.wide{width:1180px;border-radius:80px}.wide .glass{border-radius:76px;border-width:10px}
.wide .notch{left:20px;top:50%;transform:translateY(-50%);height:158px;width:42px}
.wide .notch::after{right:15px;top:18px}.wide .line{height:6px;width:246px;bottom:9px}
.notes{margin-top:22px}
footer{position:absolute;bottom:24px;left:68px;right:68px;border-top:1px solid #b5b6b6;justify-content:flex-start;gap:16px;font-size:18px}
footer span{margin-left:auto;font-size:16px;max-width:550px;line-height:1.4;text-align:right;color:#47556a}
footer img{width:72px;height:72px;border-radius:17px}
</style></head><body>${one + two + three}</body></html>`;
try {
  const page = await browser.newPage({
    viewport: { width: 1400, height: 1100 },
    deviceScaleFactor: 1.5,
  });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const bounds = await page.evaluate(() =>
    [...document.querySelectorAll('.cell p,.notes p')].map(
      (n) => n.getBoundingClientRect().bottom - n.closest('section').getBoundingClientRect().top,
    ),
  );
  console.log('End of captions', bounds);
  if (bounds.some((n, i) => n > (i > 5 ? 940 : 1080))) throw Error('Caption overflows');
  await page.screenshot({ path: 'design/Be-the-Ball-8.png' });
  await page.pdf({
    path: 'design/iPhone-design.pdf',
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
  });
} finally {
  await browser.close();
}
