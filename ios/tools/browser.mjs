import { chromium } from '@playwright/test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const executablePath =
  process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
const errors = [];
const pg = await browser.newPage({
  viewport: { width: 375, height: 812 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
});
pg.on('pageerror', (e) => errors.push(e));
pg.setDefaultTimeout(60000);
const tap = (key) =>
  pg
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .tap();
try {
  await pg.route('https://ball8.test/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: fs.readFileSync('Ball8/Game/index.html', 'utf8') }),
  );
  await pg.goto('https://ball8.test/');
  await tap('settings');
  const reduce = pg.locator('[data-toggle="reduce"]');
  await pg.emulateMedia({ reducedMotion: 'reduce' });
  await pg.waitForSelector('[data-toggle=reduce]:disabled');
  assert.equal(await reduce.getAttribute('aria-checked'), 'true');
  assert.equal(await pg.evaluate(() => JSON.parse(localStorage.getItem('ball8-v1')).reduce), false);
  await pg.emulateMedia({ reducedMotion: 'no-preference' });
  await pg.waitForSelector('[data-toggle=reduce]:enabled');
  assert.equal(await reduce.getAttribute('aria-checked'), 'false');
  await reduce.tap();
  await tap('close');
  await tap('gyro');
  await tap('start');
  await pg.evaluate(() => {
    window.DeviceOrientationEvent.requestPermission = async () => 'denied';
  });
  await tap('enable');
  assert.match(await pg.locator('#liveStatus').textContent(), /unavailable/);
  await tap('fallback');
  assert.equal(await pg.locator('#recenter').isVisible(), false);
  await pg.waitForTimeout(1100);
  await pg.locator('#launch').tap();
  await pg.locator('#left').waitFor({ state: 'visible' });
  const cdp = await pg.context().newCDPSession(pg);
  const fingers = [];
  for (let id of ['left', 'right']) {
    const { x, y, width, height } = await pg.locator('#' + id).boundingBox();
    fingers.push({ x: x + width / 2, y: y + height / 2, id: fingers.length });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers });
  assert.equal(await pg.locator('.flipper.active').count(), 2);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  assert.equal(await pg.locator('.flipper.active').count(), 0);
  await pg.evaluate(() => window.ball8Pause());
  assert.equal(await pg.locator('#sheetTitle').innerText(), 'PAUSED');
  // A pinch enlarges the menu. Resuming restores normal size, and the playfield ignores a pinch.
  const scale = () => pg.evaluate(() => visualViewport.scale);
  const pinch = (x, y) =>
    cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 2, gestureSourceType: 'touch' });
  const title = await pg.locator('#sheetTitle').boundingBox();
  await pinch(title.x + title.width / 2, title.y + title.height / 2);
  assert.ok((await scale()) > 1.5, 'The pause menu did not zoom');
  await pg.evaluate(() => document.querySelector('dialog [data-act=continue]').click());
  await pg.waitForFunction(() => !document.querySelector('dialog').open && visualViewport.scale === 1);
  await pinch(187, 300);
  assert.equal(await scale(), 1, 'The playfield zoomed');
  await pg.evaluate(() => window.ball8Pause());
  assert.equal(await pg.locator('#sheetTitle').innerText(), 'PAUSED');
  await tap('gyro');
  await tap('continue');
  await pg.evaluate(() => {
    window.DeviceOrientationEvent.requestPermission = async () => 'granted';
  });
  await tap('enable');
  await pg.evaluate(() => {
    window.dispatchEvent(
      new DeviceOrientationEvent('deviceorientation', { alpha: 30, beta: 55, gamma: 0 }),
    );
  });
  await tap('calibrate');
  await pg.locator('#recenter').waitFor();
  await pg.evaluate(() =>
    window.dispatchEvent(
      new DeviceOrientationEvent('deviceorientation', { alpha: 35, beta: 57, gamma: -15 }),
    ),
  );
  await tap('center');
  await pg.evaluate(() => window.ball8Pause());
  await tap('quit');
  await tap('home');
  await pg.reload();
  assert.equal(await pg.locator('[data-act=gyro]').getAttribute('aria-pressed'), 'true');
  await tap('follow');
  await tap('start');
  await pg.setViewportSize({ width: 812, height: 375 });
  await pg.keyboard.down('Space');
  await pg.waitForTimeout(250);
  await pg.keyboard.up('Space');
  await pg.locator('#flippers').waitFor();
  await pg.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await pg.locator('#sheetTitle').innerText(), 'PAUSED');
  await tap('continue');
  await pg.keyboard.press('Escape');
  assert.ok(await pg.locator('dialog').isVisible());
  assert.deepEqual(errors, []);
  console.log(
    'Passed touch, gyro refusal, fallback, two flippers, cancellation, menu zoom, simulated calibration, recenter, background pause, preference persistence, rotation and keyboard checks.',
  );
} finally {
  await browser.close();
}
