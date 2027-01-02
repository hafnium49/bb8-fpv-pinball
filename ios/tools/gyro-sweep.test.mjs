import assert from 'node:assert/strict';
import test from 'node:test';

// Hand-picked angles missed a wrong side in several versions of Gyro look.
// These sweeps move a whole simulated phone through every start, tilt and roll.
globalThis.window = { removeEventListener() {} };
const { Motion } = await import('../src/controls.js');
const deg = Math.PI / 180,
  { sin, cos } = Math;
const mix = (a, u, b, v) => u.map((n, i) => a * n + b * v[i]);

// World axes are right, ahead and up at heading 0. Heading turns clockwise.
function upright(heading, pitch, roll = 0) {
  const [h, p, r] = [heading * deg, pitch * deg, roll * deg];
  const right = [cos(h), -sin(h), 0],
    up = [-sin(h) * sin(p), -cos(h) * sin(p), cos(p)];
  return {
    forward: [sin(h) * cos(p), cos(h) * cos(p), sin(p)],
    x: mix(cos(r), right, -sin(r), up),
    y: mix(sin(r), right, cos(r), up),
  };
}
// Swing the phone down through a point `miss` degrees beside straight down.
// A negative angle is past vertical, with the top of the phone below level.
function tipped(heading, angle, miss) {
  const h = heading * deg,
    a = angle * deg,
    m = miss * deg;
  const ahead = [sin(h), cos(h), 0],
    right = [cos(h), -sin(h), 0],
    down = mix(sin(m), right, -cos(m), [0, 0, 1]);
  return {
    forward: mix(sin(a), ahead, cos(a), down),
    x: mix(cos(m), right, sin(m), [0, 0, 1]),
    y: mix(cos(a), ahead, -sin(a), down),
  };
}
function phone(gain = 100, landscape = false, grip = -40) {
  const motion = new Motion(
    () => {},
    () => assert.fail('Unexpected gyro error'),
    { gain, reduce: false },
  );
  const put = ({ forward: f, x, y }) => {
    const [a, b] = landscape ? [y.map((n) => -n), x] : [x, y];
    motion.input(Math.atan2(f[0], f[1]), Math.asin(Math.max(-1, Math.min(1, f[2]))), 0, [
      a[0],
      a[1],
      b[0],
      b[1],
    ]);
    return motion.yaw / deg;
  };
  put(upright(0, grip));
  motion.center();
  return put;
}
const go = (put, side, from, to, pitch, roll) => {
  const step = to < from ? -2 : 2;
  for (let d = from; step > 0 ? d <= to : d >= to; d += step) put(upright(side * d, pitch, roll));
};

test('Gyro sweep: tipping over vertical and back always returns to the same side', () => {
  for (const landscape of [false, true])
    for (const gain of [50, 85, 130])
      for (const side of [1, -1])
        for (let start = 60; start <= 222; start += 3)
          for (let miss = -30; miss <= 30; miss += 3)
            for (const end of [35, 50]) {
              const put = phone(gain, landscape);
              go(put, side, 0, start, -40);
              const before = put(upright(side * start, -40));
              for (let a = end; a >= -end; a--) put(tipped(side * start, a, miss));
              for (let a = -end; a <= end; a++) put(tipped(side * start, a, miss));
              const id = [landscape, gain, side, start, miss, end].join(' ');
              assert.ok(side * before > 0, 'before the tip: ' + id);
              assert.ok(Math.abs(put(upright(side * start, -40)) - before) < 1e-6, 'after the tip: ' + id);
            }
});

test('Gyro sweep: the view stays still while the phone tips past vertical', () => {
  for (const side of [1, -1])
    for (const grip of [-75, -40, -10, 20])
      for (let at = 0; at <= 220; at += 20)
        for (const step of [0.5, 1, 3]) {
          const put = phone(100, false, grip);
          go(put, side, 0, at, grip);
          const before = put(upright(side * at, grip));
          for (const end of [-130, 130]) {
            const way = Math.sign(end - grip) * step;
            for (let p = grip; way > 0 ? p <= end : p >= end; p += way)
              assert.ok(Math.abs(put(upright(side * at, p)) - before) < 1e-6, [side, grip, at, p, step].join(' '));
            for (let p = end; way > 0 ? p >= grip : p <= grip; p -= way)
              assert.ok(Math.abs(put(upright(side * at, p)) - before) < 1e-6, [side, grip, at, p, step, 'back'].join(' '));
            put(upright(side * at, grip));
          }
        }
});

test('Gyro sweep: wobbling in place never swings the view', () => {
  for (const side of [1, -1])
    for (const pitch of [-10, -40, -65, -80])
      for (const roll of [0, 40, -40])
        for (let at = 90; at <= 215; at += 5) {
          const put = phone(85);
          go(put, side, 0, at, pitch, roll);
          for (let k = 0; k < 40; k++)
            assert.ok(
              side * put(upright(side * (at + (k % 2 ? -3 : 3)), pitch, roll)) > 0,
              [side, pitch, roll, at].join(' '),
            );
        }
});

test('Gyro sweep: raising, lowering or rolling the phone never swaps the side', () => {
  for (const side of [1, -1])
    for (const from of [-10, -40, -62, -80])
      for (let at = 90; at <= 220; at += 5) {
        const put = phone();
        go(put, side, 0, at, from);
        for (const pitch of [-80, -58, -40, 0, 30, -40, -62])
          assert.ok(side * put(upright(side * at, pitch)) > 0, [side, from, at, pitch].join(' '));
        if (at <= 215)
          for (const roll of [20, 45, 20, 0, -20, -45, -20, 0])
            assert.ok(side * put(upright(side * at, -40, roll)) > 0, [side, from, at, 'roll', roll].join(' '));
      }
});

test('Gyro sweep: an earlier look one way never decides a later turn the other way', () => {
  for (const side of [1, -1])
    for (let first = 30; first <= 210; first += 10)
      for (const dip of [-40, -65, -80])
        for (const low of [-40, -58, -62, -80]) {
          const put = phone();
          go(put, side, 0, first, -40);
          go(put, side, first, 0, dip);
          put(upright(0, -40));
          for (let d = 2; d <= 214; d += 2)
            assert.ok(side * put(upright(-side * d, low)) < 0, [side, first, dip, low, d].join(' '));
          assert.ok(side * put(upright(-side * 214, -40)) < 0, 'raised again: ' + [side, first, dip, low].join(' '));
        }
});

test('Gyro sweep: a full turn arrives back at the front', () => {
  for (const side of [1, -1])
    for (const pitch of [-10, -40, -65]) {
      const put = phone();
      for (let turns = 0; turns < 3; turns++) go(put, side, 0, 360, pitch);
      assert.ok(Math.abs(put(upright(0, -40))) < 1e-6, side + ' ' + pitch);
      assert.ok(Math.abs(put(upright(20, -40)) - 20) < 1e-6, side + ' ' + pitch);
    }
});

test('Gyro sweep: browser sensor angles keep the side through a tip past vertical', () => {
  for (const side of [1, -1])
    for (let start = 60; start <= 220; start += 5) {
      const motion = new Motion(
        () => {},
        () => assert.fail('Unexpected gyro error'),
        { gain: 100, reduce: false },
      );
      const put = (turn, beta) => {
        motion.browser({ alpha: (720 - turn) % 360, beta, gamma: 0 });
        return (side * motion.yaw) / deg;
      };
      put(0, 50);
      motion.center();
      for (let d = 0; d <= start; d += 5) put(side * d, 50);
      for (let b = 50; b >= -50; b--) put(side * start, b);
      for (let b = -50; b <= 50; b++) put(side * start, b);
      assert.ok(put(side * start, 50) > 0, side + ' ' + start);
    }
});

test('Gyro sweep: rolling never swaps the side, whatever grip was centered', () => {
  for (const landscape of [false, true])
    for (const side of [1, -1])
      for (const grip of [0, -20, -40, -60, -70, -80])
        for (let at = 90; at <= 220; at += 10)
          for (const way of [1, -1]) {
            const put = phone(100, landscape, grip);
            go(put, side, 0, at, grip);
            for (const roll of [0, 20, 40, 60, 80, 60, 40, 20, 0])
              assert.ok(
                side * put(upright(side * at, grip, way * roll)) > 0,
                [landscape, side, grip, at, way * roll].join(' '),
              );
          }
});

test('Gyro sweep: the view changes sides at 225 degrees at every tilt', () => {
  for (const side of [1, -1])
    for (const grip of [0, -40, -70])
      for (const low of [20, 0, -40, -60, -80]) {
        const put = phone(100, false, grip),
          id = [side, grip, low].join(' ');
        for (let d = 0; d <= 260; d += 2) {
          const view = side * put(upright(side * d, low));
          if (d > 90) assert.ok(d < 225 ? view > 0 : view < 0, id + ' at ' + d);
        }
        for (const pitch of [grip, 0, -80, -40])
          assert.ok(side * put(upright(side * 260, pitch)) < 0, id + ' moved to ' + pitch);
      }
});

test('Gyro sweep: random turning, tipping and rolling always ends on the side turned to', () => {
  let seed = 8;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    between = (a, b) => a + random() * (b - a);
  for (let run = 0; run < 1500; run++) {
    const grip = between(-80, 10),
      put = phone(100, run % 2 === 1, grip);
    let now = [0, grip, 0];
    for (let move = 0; move < 30; move++) {
      // Turn up to 224 degrees, tip past vertical and roll. Every third move is held level.
      const next = [between(-224, 224), between(-130, 60), between(-75, 75)];
      if (move % 3 === 2) [next[1], next[2]] = [between(-75, 30), 0];
      const steps = Math.ceil(Math.max(...next.map((n, i) => Math.abs(n - now[i]))) / 4);
      let view = 0;
      for (let i = 1; i <= steps; i++) view = put(upright(...now.map((n, k) => n + ((next[k] - n) * i) / steps)));
      now = next;
      if (move % 3 === 2 && Math.abs(now[0]) > 1)
        assert.ok(view * now[0] > 0, [run, move, ...now.map(Math.round), 'shows', Math.round(view)].join(' '));
    }
  }
});

test('Gyro sweep: rolling the phone all the way over does not move the view', () => {
  for (const side of [1, -1])
    for (const grip of [20, 0, -5, -20, -40, -60, -75])
      for (let at = 0; at <= 220; at += 20)
        for (const way of [1, -1])
          for (const step of [1, 5]) {
            const put = phone(100, false, grip);
            go(put, side, 0, at, grip);
            const before = put(upright(side * at, grip));
            const check = (roll) =>
              assert.ok(
                Math.abs(put(upright(side * at, grip, way * roll)) - before) < 1e-6,
                [side, grip, at, way * roll, step].join(' '),
              );
            for (let roll = 0; roll <= 180; roll += step) check(roll);
            for (let roll = 180; roll >= 0; roll -= step) check(roll);
          }
});

test('Gyro sweep: turning works while the phone is held rolled a quarter turn or more', () => {
  for (const side of [1, -1])
    for (const grip of [-10, -40, -60])
      for (const roll of [88, 90, 92, 120]) {
        const put = phone(100, false, grip);
        for (let r = 0; r <= roll; r += 2) put(upright(0, grip, r));
        for (let turns = 0; turns < 2; turns++) {
          for (let d = 0; d <= 200; d += 2) {
            // A hand is never still, so let the roll waver across the quarter turn.
            const view = side * put(upright(side * d, grip, roll + Math.sin(d) * 3));
            assert.ok(Math.abs(view - (turns && d < 100 ? view : Math.min(72, d))) < 1e-6, [side, grip, roll, turns, d, Math.round(view)].join(' '));
          }
          for (let d = 200; d <= 360; d += 2) put(upright(side * d, grip, roll));
          assert.ok(Math.abs(put(upright(0, grip, roll))) < 1e-6, [side, grip, roll, 'front'].join(' '));
        }
      }
});

test('Gyro sweep: rolling over while raising or lowering the phone keeps the view', () => {
  const move = (put, d, a, b) => {
    for (let i = 1; i <= 25; i++) put(upright(d, ...a.map((n, k) => n + ((b[k] - n) * i) / 25)));
  };
  for (const side of [1, -1])
    for (const grip of [-50, -40, -20, 0])
      for (let at = 0; at <= 220; at += 20)
        for (const raised of [-30, 0, 30])
          for (const roll of [95, 100, 130, 170])
            for (const way of [1, -1]) {
              const put = phone(100, false, grip),
                d = side * at;
              go(put, side, 0, at, grip);
              const before = put(upright(d, grip));
              move(put, d, [grip, 0], [raised, 0]);
              move(put, d, [raised, 0], [raised, way * roll]);
              move(put, d, [raised, way * roll], [grip, 0]);
              assert.ok(
                Math.abs(put(upright(d, grip)) - before) < 1e-6,
                [side, grip, at, raised, way * roll].join(' '),
              );
            }
});

test('Gyro sweep: rolling over after raising or lowering the phone does not move the view', () => {
  for (const side of [1, -1])
    for (const grip of [-75, -45, -20, 0])
      for (const held of [-75, -60, -30, 0, 23, 50])
        for (let at = 0; at <= 220; at += 20)
          for (const way of [1, -1]) {
            const put = phone(100, false, grip),
              d = side * at;
            go(put, side, 0, at, grip);
            for (let i = 1; i <= 30; i++) put(upright(d, grip + ((held - grip) * i) / 30));
            const before = put(upright(d, held));
            for (const roll of [20, 40, 60, 80, 95, 110, 130, 110, 95, 80, 60, 40, 20, 0])
              assert.ok(
                Math.abs(put(upright(d, held, way * roll)) - before) < 1e-6,
                [side, grip, held, at, way * roll].join(' '),
              );
          }
});

test('Gyro sweep: random turning with rolls past a quarter turn ends on the side turned to', () => {
  let seed = 21;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    between = (a, b) => a + random() * (b - a);
  for (let run = 0; run < 1500; run++) {
    const grip = between(-50, 10),
      put = phone(100, run % 2 === 1, grip);
    let now = [0, grip, 0];
    for (let move = 0; move < 30; move++) {
      const next = [between(-224, 224), between(-50, 40), move % 3 === 2 ? 0 : between(-130, 130)];
      const steps = Math.ceil(Math.max(...next.map((n, i) => Math.abs(n - now[i]))) / 4);
      let view = 0;
      for (let i = 1; i <= steps; i++) view = put(upright(...now.map((n, k) => n + ((next[k] - n) * i) / steps)));
      now = next;
      if (move % 3 === 2 && Math.abs(now[0]) > 1)
        assert.ok(view * now[0] > 0, [run, move, ...now.map(Math.round), 'shows', Math.round(view)].join(' '));
    }
  }
});
