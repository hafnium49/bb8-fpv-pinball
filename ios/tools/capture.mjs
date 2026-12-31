import { chromium } from '@playwright/test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const binary =
  process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({
  executablePath: binary,
  args: ['--enable-unsafe-swiftshader'],
});
const source = fs.readFileSync('Ball8/Game/index.html', 'utf8');
fs.mkdirSync('.work', { recursive: true });
const errors = [];
async function pageFor(width, height, scale = 1, top = 58, bottom = 34, controlled = false) {
  const pg = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  pg.setDefaultTimeout(90000);
  pg.on('pageerror', (e) => {
    errors.push(e);
    console.error(e);
  });
  // Use a local intercepted document. The build requires no network.
  await pg.route('https://ball8.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: source }),
  );
  if (controlled)
    await pg.addInitScript(() => {
      let time = 1000,
        idx = 0;
      window.framesToDraw = new Map();
      window.tick = (n = 1, ms = 1000 / 60) => {
        for (let i = 0; i < n; i++) {
          time += ms;
          const next = Array.from(framesToDraw.values());
          framesToDraw.clear();
          for (const f of next) f(time);
        }
      };
      performance.now = () => time;
      window.requestAnimationFrame = (f) => {
        framesToDraw.set(++idx, f);
        return idx;
      };
      window.cancelAnimationFrame = (id) => framesToDraw.delete(id);
    });
  await pg.goto('https://ball8.test/');
  await pg.waitForFunction(() => document.querySelector('#home [data-act=start]:enabled'), undefined, {
    polling: 50,
  });
  await pg.addStyleTag({
    content:
      ':root{--inT:' +
      top +
      'px;--inB:' +
      bottom +
      'px} * {transition:none!important;animation:none!important}',
  });
  await pg.evaluate(() => document.fonts.ready);
  return pg;
}
const action = (pg, key) =>
  pg.evaluate(
    (k) => document.querySelector('dialog[open] [data-act="' + k + '"], [data-act="' + k + '"]').click(),
    key,
  );
const shot = async (pg, key) => {
  await pg.evaluate(() => document.activeElement.blur());
  await pg.screenshot({ path: '.work/' + key + '.png' });
  console.log(key);
};
try {
  const pg = await pageFor(393, 852, 2, 58, 34, true);

  await shot(pg, 'home');
  await action(pg, 'gyro');
  await action(pg, 'start');
  await shot(pg, 'gyro');
  await action(pg, 'fallback');
  await pg.evaluate(() => tick(2));
  await shot(pg, 'serve');
  assert.equal(await pg.locator('dialog').isVisible(), false);
  await pg.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    tick(1, 660);
  });
  await shot(pg, 'charge');
  await pg.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    // Skip rasterizing intermediate frames on the software GPU. The final
    // captures use normal drawing, pose, collisions and controls.
    const gl = WebGL2RenderingContext.prototype,
      draw = gl.drawArrays,
      indexed = gl.drawElements;
    gl.drawArrays = gl.drawElements = () => {};
    try {
      tick(66, 1000 / 13.6);
    } finally {
      gl.drawArrays = draw;
      gl.drawElements = indexed;
    }
    tick(2, 1000 / 13.6);
  });
  await shot(pg, 'game');
  await pg.evaluate(() => tick(1, 75));
  await shot(pg, 'play');
  assert.ok(await pg.locator('#flippers').isVisible());
  await action(pg, 'pause');
  await shot(pg, 'pause');
  const score = await pg.locator('#score').innerText();
  await pg.evaluate(() => tick(10));
  assert.equal(await pg.locator('#score').innerText(), score);
  await action(pg, 'settings');
  await shot(pg, 'settings');
  await action(pg, 'close');
  await action(pg, 'continue');
  await pg.evaluate(() => tick(2));
  await action(pg, 'pause');
  await action(pg, 'quit');
  await action(pg, 'home');
  await action(pg, 'help');
  await shot(pg, 'help');
  await pg.close();
  const desktop = await pageFor(1280, 850, 1, 18, 16, true);
  await action(desktop, 'start');
  await desktop.evaluate(() => tick(2));
  await shot(desktop, 'desktop');
  await desktop.close();
  const ico = await pageFor(1024, 1024, 1, 0, 0);
  await ico.addStyleTag({
    content: `
 #app{width:1024px;height:1024px;max-width:none}
 #home .top,.title,.cta,.fade,.poster>.spark{display:none}
 .poster{inset:0}
 .road{width:154%;height:155%;top:-31%;left:-23%}
 .orb{width:77%;left:11.5%;top:11.5%;filter:drop-shadow(-18px 29px 24px #020812ce)}
 #sky{height:100%}
 `,
  });
  await ico.screenshot({ path: 'Ball8/Assets.xcassets/AppIcon.appiconset/Ball8.png' });
  await ico.close();
  for (const [w, h, t, b] of [
    [320, 568, 20, 12],
    [375, 667, 20, 16],
    [430, 932, 59, 34],
    [852, 393, 14, 21],
    [667, 375, 8, 14],
    [393, 852, 18, 16],
  ]) {
    const p = await pageFor(w, h, 1, t, b);
    await shot(p, 'check' + w + 'x' + h);
    const bounds = await p.evaluate(() => {
      const orb = document.querySelector('.orb').getBoundingClientRect(),
        best = document.querySelector('.best').getBoundingClientRect();
      return { bottom: orb.bottom, best: best.y };
    });
    if (w < h) assert.ok(bounds.bottom < bounds.best + 4, JSON.stringify({ w, h, bounds }));
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
