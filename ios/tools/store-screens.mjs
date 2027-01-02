// App Store screenshots at the 6.9-inch size, taken from the bundled game with its
// High graphics setting. Frames advance on a fixed clock, because the game lowers
// its detail when a computer without a graphics card draws slowly.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const binary =
  process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({
  executablePath: binary,
  args: ['--enable-unsafe-swiftshader'],
});
const source = fs.readFileSync('Ball8/Game/index.html', 'utf8');
fs.mkdirSync('store', { recursive: true });
for (const [name, width, height, insets] of [
  ['portrait', 440, 956, '--inT:62px;--inB:34px'],
  ['landscape', 956, 440, '--inL:62px;--inR:62px;--inB:21px'],
]) {
  const pg = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  });
  pg.setDefaultTimeout(120000);
  await pg.route('https://ball8.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: source }),
  );
  await pg.addInitScript(() => {
    window.ball8Settings = { high: true };
    let time = 1000,
      id = 0;
    const frames = new Map();
    performance.now = () => time;
    window.requestAnimationFrame = (draw) => (frames.set(++id, draw), id);
    window.cancelAnimationFrame = (old) => frames.delete(old);
    window.advance = (count) => {
      for (let i = 0; i < count; i++) {
        time += 1000 / 60;
        const due = [...frames.values()];
        frames.clear();
        for (const draw of due) draw(time);
      }
    };
  });
  await pg.goto('https://ball8.test/');
  await pg.waitForFunction(() => document.querySelector('#home [data-act=start]:enabled'), undefined, {
    polling: 100,
  });
  const play = async (seconds) => {
    for (let i = 0; i < seconds * 6; i++) await pg.evaluate(() => window.advance(10));
  };
  await pg.addStyleTag({ content: ':root{' + insets + '}' });
  await pg.evaluate(() => document.fonts.ready);
  const click = (selector) => pg.evaluate((s) => document.querySelector(s).click(), selector);
  const shot = (key) => pg.screenshot({ path: 'store/' + name + '-' + key + '.png' });
  await play(0.5);
  await shot('1-home');
  await click('#home [data-act=follow]');
  await click('#home [data-act=start]');
  await play(2);
  await shot('2-ready');
  await click('#launch');
  await play(4);
  await shot('3-play');
  await pg.close();
}
await browser.close();
