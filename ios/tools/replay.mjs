import { chromium } from '@playwright/test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const executablePath =
  process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
const errors = [];
const pg = await browser.newPage({
  viewport: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
});
pg.on('pageerror', (e) => errors.push(e));
fs.mkdirSync('.work', { recursive: true });
pg.setDefaultTimeout(90000);
const tap = (key) =>
  pg.evaluate(
    (k) => document.querySelector('dialog[open] [data-act="' + k + '"]')?.click() ?? false,
    key,
  );
const shot = async (key) => {
  await pg.evaluate(() => document.activeElement.blur());
  await pg.screenshot({ path: '.work/' + key + '.png' });
};
try {
  await pg.route('https://ball8.test/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: fs.readFileSync('Ball8/Game/index.html', 'utf8') }),
  );
  await pg.addInitScript(() => {
    window.messages = [];
    window.webkit = { messageHandlers: { ball8: { postMessage: (m) => messages.push(m) } } };
    let time = 1000,
      idx = 0;
    const frames = new Map();
    window.tick = (n = 1, ms = 74) => {
      for (let i = 0; i < n; i++) {
        time += ms;
        const next = Array.from(frames.values());
        frames.clear();
        for (const f of next) f(time);
      }
    };
    performance.now = () => time;
    window.requestAnimationFrame = (f) => {
      frames.set(++idx, f);
      return idx;
    };
    window.cancelAnimationFrame = (id) => frames.delete(id);
  });
  await pg.goto('https://ball8.test/');
  await pg.waitForFunction(() => document.querySelector('#home [data-act=start]:enabled'), undefined, {
    polling: 50,
  });
  await pg.addStyleTag({
    content: ':root{--inT:58px;--inB:34px} *{transition:none!important;animation:none!important}',
  });
  await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(() => document.querySelector('[data-act=settings]').click());
  await shot('iosSettings');
  await tap('close');
  await pg.evaluate(() => {
    document.querySelector('[data-act=gyro]').click();
    document.querySelector('[data-act=start]').click();
  });
  await tap('enable');
  const gen = await pg.evaluate(() => messages.find((m) => m.action === 'start').token);
  await pg.evaluate((token) => window.ball8Motion(token, 0.3, 0.4), gen);
  await tap('calibrate');
  await pg.evaluate(() => {
    tick(2);
    window.ball8Motion(window.messages.find((m) => m.action === 'start').token, 0.45, 0.4);
    tick(3);
  });
  assert.ok(await pg.locator('#recenter').isVisible());
  // A real sensor interruption pauses play and offers a working fallback.
  await pg.evaluate((token) => window.ball8MotionError(token), gen);
  assert.match(await pg.locator('#liveStatus').textContent(), /unavailable/);
  await pg.evaluate((token) => window.ball8Motion(token, 0, 0), gen);
  assert.equal(await pg.locator('#enable').textContent(), 'Retry motion');
  await tap('fallback');
  await pg.setViewportSize({ width: 852, height: 393 });
  await pg.addStyleTag({ content: ':root{--inT:13px;--inB:21px}.deck,.hud{left:59px;right:59px}' });
  await pg.evaluate(() => {
    tick(4);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    tick(1, 660);
  });
  await shot('landscape');
  await pg.setViewportSize({ width: 393, height: 852 });
  await pg.addStyleTag({ content: ':root{--inT:58px;--inB:34px}.deck,.hud{left:6%;right:6%}' });
  // Suppress GPU draws only when fast-forwarding between gameplay states.
  // The UI, physics, score, timers and bridge all continue to run.
  const results = await pg.evaluate(() => {
    const gl = WebGL2RenderingContext.prototype,
      arrays = gl.drawArrays,
      elements = gl.drawElements;
    gl.drawArrays = gl.drawElements = () => {};
    const balls = [];
    for (let k = 0; k < 3; k++) {
      balls.push(document.getElementById('count').textContent);
      if (k > 0)
        document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
      for (
        let f = 0;
        f < 700 && !document.querySelector('dialog').open && document.getElementById('serve').hidden;
        f++
      )
        tick();
    }
    gl.drawArrays = arrays;
    gl.drawElements = elements;
    return {
      balls,
      score: document.getElementById('score').textContent,
      hits: messages.filter((m) => m.action === 'impact').length,
    };
  });
  assert.deepEqual(results.balls, ['1', '2', '3']);
  assert.ok(results.hits > 0);
  assert.equal(await pg.locator('#sheetTitle').textContent(), 'GAME OVER');
  assert.equal(await pg.locator('#best').textContent(), results.score);
  await shot('over');
  await tap('start');
  assert.equal(await pg.locator('#score').textContent(), '000,000');
  assert.equal(await pg.locator('#count').textContent(), '1');
  assert.ok(await pg.locator('#launch').isVisible());
  const prefs = await pg.evaluate(() => messages.filter((m) => m.action === 'preferences').at(-1).value);
  assert.equal(prefs.best, Number(results.score.replaceAll(',', '')));
  assert.deepEqual(Object.keys(prefs).sort(), [
    'best',
    'gain',
    'haptics',
    'high',
    'mode',
    'reduce',
    'sound',
    'spin',
  ]);
  await pg.evaluate(() => localStorage.clear());
  await pg.addInitScript((value) => (window.ball8Settings = value), prefs);
  await pg.reload();
  assert.equal(await pg.locator('#best').textContent(), results.score);
  assert.deepEqual(errors, []);
  console.log(
    'Browser bridge simulation, three balls, game over, best score and replay passed',
    results,
  );
} finally {
  await browser.close();
}
