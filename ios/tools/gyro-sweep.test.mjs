import assert from 'node:assert/strict';
import test from 'node:test';

// Hand-picked angles missed a wrong side in four versions of the Gyro look rule.
// These sweeps try every start, tilt path and direction instead.
globalThis.window = { removeEventListener() {} };
const { Motion } = await import('../src/controls.js');
const deg = Math.PI / 180,
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function sensor(gain, side) {
  const motion = new Motion(
    () => {},
    () => assert.fail('Unexpected gyro error'),
    { gain, reduce: false },
  );
  // Heading and pitch in degrees; a positive result is the side the player turned to.
  const look = (heading, pitch) => {
    motion.input(wrap(side * heading * deg), pitch * deg, 0);
    return (side * motion.yaw) / deg;
  };
  look(0, -40);
  motion.center();
  return look;
}

test('Gyro sweep: tipping over vertical and back never leaves the wrong side', () => {
  const wrong = [];
  for (const gain of [50, 85, 130])
    for (const side of [1, -1])
      for (let start = 60; start <= 222; start += 2)
        for (let miss = 1; miss < 30; miss += 2)
          for (const lean of [1, -1])
            for (const end of [35, 50]) {
              const look = sensor(gain, side);
              for (let d = 0; d <= start; d += 2) look(d, -40);
              // Passing 225 degrees, or facing the other side, at a normal tilt is a real turn.
              let turned = false;
              const tip = (a) => {
                const off =
                    Math.atan2(
                      lean * Math.cos(a * deg) * Math.sin(miss * deg),
                      Math.sin(a * deg),
                    ) / deg,
                  pitch = -Math.asin(Math.cos(a * deg) * Math.cos(miss * deg)) / deg,
                  at = wrap((start + off) * deg) / deg;
                if (Math.abs(pitch) < 60)
                  turned ||= (a > 0 && start + off >= 225) || (at < -105 && at > -135);
                look(start + off, pitch);
              };
              for (let a = end; a >= -end; a--) tip(a);
              for (let a = -end; a <= end; a++) tip(a);
              const id = [gain, side, start, miss, lean, end].join(' ');
              if (look(start, -40) <= 0 && !turned) wrong.push('after the tip: ' + id);
              for (let d = Math.min(start, 134); d >= 20; d--)
                if (look(d, -40) <= 0) {
                  wrong.push('turned back to ' + d + ': ' + id);
                  break;
                }
            }
  assert.equal(wrong.length, 0, wrong.length + ' wrong, first ' + wrong[0]);
});

test('Gyro sweep: wobbling in place never swings the view', () => {
  for (const side of [1, -1])
    for (let at = 90; at <= 215; at += 5) {
      const look = sensor(85, side);
      for (let d = 0; d <= at; d++) look(d, -40);
      for (let k = 0; k < 40; k++)
        assert.ok(look(at + (k % 2 ? -3 : 3), -40) > 0, side + ' wobbling at ' + at);
    }
});

test('Gyro sweep: an earlier look one way never decides a later turn the other way', () => {
  for (const side of [1, -1])
    for (let first = 30; first <= 170; first += 10)
      for (const low of [-40, -58, -62, -70, -80]) {
        const look = sensor(100, side);
        for (let d = 0; d <= first; d += 2) look(d, -40);
        for (let d = first; d >= 0; d -= 2) look(d, -40);
        for (let d = 0; d >= -178; d -= 2)
          if (look(d, low) >= 0 && d < 0) assert.fail([side, first, low, d].join(' '));
      }
});
