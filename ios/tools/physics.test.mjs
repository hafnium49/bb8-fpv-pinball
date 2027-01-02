import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Table } from '../src/table.js';
import xcode from 'xcode';
import fs from 'node:fs';

test('iPhone mode uses the full game and the two decks have paired flippers', async (t) => {
  const table = await Table.create();
  const s = table.sim;
  t.after(() => s.dispose());
  table.start();
  assert.equal(s.flipperBodies.length, 4);
  assert.equal(s.balls, 3);
  const original = s.flipperAngles.slice();
  s.launch(0.5);
  table.flip(0, true);
  table.flip(0, false);
  table.update(0.04);
  assert.notEqual(s.flipperAngles[0], original[0]);
  assert.notEqual(s.flipperAngles[2], original[2]);
  assert.equal(s.flipperAngles[1], original[1]);
  table.flip(1, true);
  table.update(0.04);
  assert.notEqual(s.flipperAngles[3], original[3]);
  table.release();
  table.update(0.08);
  assert.deepEqual(s.flipperAngles, original);
});
test('A three-ball run uses physics scores, preserves pause and resets cleanly', async (t) => {
  const table = await Table.create();
  const s = table.sim;
  t.after(() => s.dispose());
  table.start();
  for (const power of [0, 0.6, 1]) {
    assert.equal(s.phase, 'ready');
    s.launch(power);
    table.update(0.06);
    s.paused = true;
    const p = s.position;
    table.update(0.07);
    assert.deepEqual(s.position, p);
    s.paused = false;
    for (let i = 0; i < 1800 && (s.phase === 'playing' || s.phase === 'draining'); i++)
      table.update(1 / 60);
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.balls, 0);
  assert.equal(s.events.filter((e) => e.type === 'drain').length, 3);
  assert.ok(s.score > 0);
  assert.equal(
    s.score,
    s.events.reduce((points, e) => points + (e.points || 0), 0),
  );
  table.start();
  assert.equal(s.balls, 3);
  assert.equal(s.score, 0);
  assert.equal(s.events.length, 0);
});
test('Motion calibration discards roll, wraps yaw, limits pitch and ignores stopped streams', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  const sensor = new Motion(
    () => {},
    () => {},
    { gain: 100, reduce: true },
  );
  sensor.input(3.13, 0.1, 0);
  assert.equal(sensor.center(), true);
  sensor.input(-3.13, 0.9, 0);
  assert.ok(sensor.yaw > 0 && sensor.yaw < 0.03);
  assert.ok(Math.abs(sensor.pitch - (7 * Math.PI) / 180) < 1e-8);
  sensor.stop();
  sensor.input(0.8, 0.6, 0);
  assert.equal(sensor.center(), false);
});
test('Xcode project names the correct target, source, build settings and bundled resources', () => {
  const project = xcode.project('Ball8.xcodeproj/project.pbxproj').parseSync();
  const target = project.getFirstTarget().firstTarget;
  assert.equal(target.name, 'Ball8');
  const objs = project.hash.project.objects;
  const files = Object.values(objs.PBXFileReference)
    .filter((x) => x.sourceTree !== 'BUILT_PRODUCTS_DIR')
    .map((x) => x.path);
  for (const path of [
    'Assets.xcassets',
    'Game',
    'App.xcconfig',
    'Ball8App.swift',
    'PrivacyInfo.xcprivacy',
  ]) {
    assert.ok(files.includes(path) && fs.existsSync('Ball8/' + path));
  }
  assert.ok(fs.statSync('Ball8/Game/index.html').size > 100000);
  assert.equal(Object.values(objs.PBXResourcesBuildPhase)[0].files.length, 3);
});

test('Gyro motion ignores an initial vertical sightline and stabilizes yaw near the pole', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  let message = '';
  const sensor = new Motion(
    () => {},
    (text) => {
      message = text;
    },
    { reduce: false, gain: 100 },
  );
  sensor.input(0, Math.PI / 2, 0);
  assert.match(message, /Tilt/);
  assert.equal(sensor.center(), false);
  sensor.input(0.4, 0, 0);
  assert.equal(sensor.center(), true);
  sensor.input(0.6, 0, 0);
  const yaw = sensor.yaw;
  sensor.input(-2.9, Math.PI / 2, 0);
  assert.equal(sensor.yaw, yaw);
  assert.ok(Math.abs(sensor.pitch - (22 * Math.PI) / 180) < 1e-8);
  sensor.stop();
});
test('Gyro look holds its side past straight behind and recovers after a full turn', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  const deg = Math.PI / 180;
  const turn = (gain, to) => {
    const sensor = new Motion(
      () => {},
      () => assert.fail('Unexpected gyro error'),
      { reduce: false, gain },
    );
    const look = (d) => {
      // The phone reports a heading from -180 to 180 degrees.
      sensor.input(Math.atan2(Math.sin(d * deg), Math.cos(d * deg)), 0, 0);
      return sensor.yaw / deg;
    };
    look(0);
    sensor.center();
    const seen = {};
    for (let d = 0; Math.abs(d) <= Math.abs(to); d += Math.sign(to) * 5) seen[d] = look(d);
    return seen;
  };
  for (const side of [1, -1]) {
    const full = turn(100, side * 360);
    for (const d of [90, 175, 185, 220])
      assert.ok(Math.abs(full[side * d] - side * 72) < 1e-6, side * d + ' degrees');
    assert.ok(Math.abs(full[side * 360]) < 1e-6, 'facing forward again');
  }
  const gentle = turn(30, 200);
  assert.ok(Math.abs(gentle[185] - gentle[175] - 3) < 1e-6);
});
test('Gyro look shows the correct side on the way back from past straight behind', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  const deg = Math.PI / 180;
  for (const side of [1, -1])
    for (const [peak, tilt] of [
      [200, true],
      [280, false],
    ]) {
      const sensor = new Motion(
        () => {},
        () => assert.fail('Unexpected gyro error'),
        { reduce: false, gain: 85 },
      );
      const look = (d, pitch = -45) => {
        const heading = side * d * deg;
        sensor.input(Math.atan2(Math.sin(heading), Math.cos(heading)), pitch * deg, 0);
        return (side * sensor.yaw) / deg;
      };
      look(0);
      sensor.center();
      for (let d = 0; d <= peak; d++) look(d);
      // Tilting without turning must not swing the view across.
      if (tilt)
        for (const pitch of [-59, -61, -75, -45])
          assert.ok(Math.abs(look(peak, pitch) - 72) < 1e-6, side * peak + ' at pitch ' + pitch);
      for (let d = peak; d >= 90; d--) {
        const view = look(d);
        if (tilt || d < 135) assert.ok(Math.abs(view - 72) < 1e-6, side * peak + ' back to ' + d);
      }
    }
});
test('Gyro look forgets an earlier side before a turn the other way with the phone lowered', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  const deg = Math.PI / 180;
  for (const side of [1, -1])
    for (const [back, low, raise] of [
      [-40, -65, true],
      [-58, -62, true],
      [-65, -65, false],
    ]) {
      const sensor = new Motion(
        () => {},
        () => assert.fail('Unexpected gyro error'),
        { reduce: false, gain: 100 },
      );
      const look = (d, pitch) => {
        sensor.input(side * d * deg, pitch * deg, 0);
        return (side * sensor.yaw) / deg;
      };
      look(0, -40);
      sensor.center();
      for (let d = 0; d <= 110; d += 2) look(d, -40);
      for (let d = 110; d >= 0; d -= 2) look(d, back);
      for (let d = 0; d >= -178; d -= 2)
        if (d <= -72) assert.ok(Math.abs(look(d, low) + 72) < 1e-6, [side, back, low, d].join(' '));
        else look(d, low);
      if (raise) assert.ok(Math.abs(look(-178, -40) + 72) < 1e-6, 'raised again');
    }
});
test('Gyro look returns to the same side after the phone tips over vertical and back', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  const deg = Math.PI / 180;
  for (const side of [1, -1]) {
    const sensor = new Motion(
      () => {},
      () => assert.fail('Unexpected gyro error'),
      { reduce: false, gain: 85 },
    );
    const look = (d) => {
      sensor.input(side * d * deg, 0, 0);
      return (side * sensor.yaw) / deg;
    };
    look(0);
    sensor.center();
    for (const d of [40, 80, 120]) look(d);
    // Tipping over reverses the reported heading, then reverses it again.
    look(-59);
    look(-62);
    for (const d of [120, 110, 95]) assert.ok(Math.abs(look(d) - 72) < 1e-6, side * d + ' degrees');
  }
});
test('Gyro look returns to the same side after a slow tip close to straight down and back', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  const deg = Math.PI / 180;
  for (const side of [1, -1])
    for (let start = 90; start <= 185; start += 5)
      for (const miss of [2, 7, 10, 15])
        for (const lean of [1, -1]) {
          const sensor = new Motion(
            () => {},
            () => assert.fail('Unexpected gyro error'),
            { reduce: false, gain: 85 },
          );
          // Swing the sightline along an arc that passes `miss` degrees beside straight down.
          const tip = (angle) => {
            const ahead = Math.sin(angle * deg),
              beside = lean * Math.cos(angle * deg) * Math.sin(miss * deg),
              down = Math.cos(angle * deg) * Math.cos(miss * deg);
            const heading = side * start * deg + Math.atan2(beside, ahead);
            sensor.input(Math.atan2(Math.sin(heading), Math.cos(heading)), -Math.asin(down), 0);
          };
          sensor.input(0, -50 * deg, 0);
          sensor.center();
          for (let d = 0; d <= start; d += 5) sensor.input(side * d * deg, -50 * deg, 0);
          for (let a = 50; a >= -50; a--) tip(a);
          for (let a = -50; a <= 50; a++) tip(a);
          sensor.input(side * start * deg, -50 * deg, 0);
          const view = (side * sensor.yaw) / deg;
          assert.ok(Math.abs(view - 72) < 1e-6, [side * start, miss, lean, view].join(' '));
          for (let d = start; d >= 90; d -= 5) {
            const heading = side * d * deg;
            sensor.input(Math.atan2(Math.sin(heading), Math.cos(heading)), -50 * deg, 0);
            assert.ok(Math.abs((side * sensor.yaw) / deg - 72) < 1e-6, side * start + ' back to ' + d);
          }
        }
});
test('A phone rotated about its optical axis keeps the calibrated view', async () => {
  global.window = { removeEventListener() {} };
  const { Motion } = await import('../src/controls.js');
  const sensor = new Motion(
    () => {},
    () => assert.fail('Unexpected gyro error'),
    { reduce: false, gain: 85 },
  );
  sensor.browser({ alpha: 0, beta: 90, gamma: 0 });
  assert.equal(sensor.center(), true);
  // Both landscape grips point the back of the phone in the same direction.
  for (const side of [-1, 1]) {
    sensor.browser({ alpha: side * 90, beta: 0, gamma: -side * 90 });
    assert.ok(Math.abs(sensor.yaw) < 1e-8);
    assert.ok(Math.abs(sensor.pitch) < 1e-8);
  }
  sensor.stop();
});
