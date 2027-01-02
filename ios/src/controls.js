// Start motion only after a deliberate tap. The browser and Core Motion feed
// the same relative yaw / pitch controller (radians, roll discarded).
const RAD = Math.PI / 180;
export const native = window.webkit?.messageHandlers?.ball8;
export const send = (action, data = {}) => native?.postMessage({ action, ...data });
const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
const level = (heading, pitch) => [
  Math.cos(heading),
  -Math.sin(heading),
  -Math.sin(heading) * Math.sin(pitch),
  -Math.cos(heading) * Math.sin(pitch),
];
export class Motion {
  active = false;
  yaw = 0;
  pitch = 0;
  turned = 0;
  last = 0;
  held = 0;
  rolled = false;
  gen = 0;
  sample = null;
  zero = null;
  timer = 0;
  constructor(onSample, onError, config) {
    this.onSample = onSample;
    this.onError = onError;
    this.config = config;
  }
  stop() {
    this.gen++;
    this.active = false;
    this.yaw = this.pitch = this.turned = this.last = 0;
    this.sample = this.zero = null;
    clearTimeout(this.timer);
    window.removeEventListener('deviceorientation', this.browser);
    send('stop');
  }
  center() {
    if (!this.sample) return false;
    this.zero = this.sample;
    this.yaw = this.pitch = this.turned = this.last = 0;
    this.active = true;
    return true;
  }
  // heading and pitch say where the back of the phone points. axes holds the level
  // parts of the phone's x and y directions, or an upright phone when left out.
  input = (heading, pitch, gen, axes = level(heading, pitch)) => {
    if (gen !== this.gen || ![heading, pitch, ...axes].every(Number.isFinite)) return;
    clearTimeout(this.timer);
    // The iPhone monitors the sensor itself. A long WebGL frame can delay a
    // healthy stream, and browsers may emit events only on orientation changes.
    // Looking straight down makes yaw indeterminate. Keep the last trusted
    // heading and ask for a new neutral grip at initial setup.
    const vertical = Math.abs(Math.cos(pitch)) < 0.09;
    if (vertical) {
      if (!this.sample) {
        this.onError('Tilt your screen toward you slightly, then retry motion.');
        return;
      }
      heading = this.sample[0];
    }
    const first = !this.sample;
    this.sample = [heading, pitch, axes];
    if (first) this.onSample();
    if (!this.zero) return;
    const gain = this.config.gain / 100;
    const y = this.config.reduce ? 25 : 72,
      p = this.config.reduce ? 7 : 22;
    // Heading alone cannot tell a turn from tipping the phone over vertical. The
    // phone's sideways axis can, because tipping does not turn it. Find that axis
    // in the centered grip, then count how far it has turned since.
    const [start, , grip] = this.zero,
      across = [Math.cos(start), -Math.sin(start)],
      onX = grip[0] * across[0] + grip[1] * across[1],
      onY = grip[2] * across[0] + grip[3] * across[1];
    const aim = Math.atan2(-(onX * axes[1] + onY * axes[3]), onX * axes[0] + onY * axes[2]);
    // Count the turn about the vertical from the phone's whole rotation since it was
    // centered. Every measure of a turn fails somewhere. This one fails only when the
    // phone is exactly upside down from its grip, so the count is never lost.
    const back = [-Math.sin(heading) * Math.cos(pitch), -Math.cos(heading) * Math.cos(pitch)],
      now = [...axes, ...back],
      from = [...grip, -Math.sin(start) * Math.cos(this.zero[1]), -Math.cos(start) * Math.cos(this.zero[1])];
    let sine = 0,
      cosine = 0;
    for (let i = 0; i < 6; i += 2) {
      sine += now[i] * from[i + 1] - now[i + 1] * from[i];
      cosine += now[i] * from[i] + now[i + 1] * from[i + 1];
    }
    if (Math.hypot(sine, cosine) > 0.01) this.turned += wrap(Math.atan2(sine, cosine) - this.turned);
    // A lean shifts that count, so take the exact angle from the heading. Once the
    // heading and the sideways axis point opposite ways, the phone was either tipped
    // past vertical, which turns the heading round, or rolled over, which turns the
    // axis round. A rolling phone stays nearer the tilt it had before it began to
    // lean than straight up or down.
    const apart = Math.abs(wrap(heading - aim)),
      reversed = apart > Math.PI / 2;
    if (apart < Math.PI / 9) this.held = pitch;
    if (!reversed) this.rolled = !vertical && Math.abs(pitch - this.held) < Math.PI / 2 - Math.abs(pitch);
    if (!vertical) {
      const behind = (5 / 4) * Math.PI;
      let turn;
      if (reversed && this.rolled) {
        turn = this.last + wrap(heading - start - this.last);
        if (Math.abs(turn) > behind) turn -= Math.sign(turn) * 2 * Math.PI;
      } else {
        const near = reversed ? heading + Math.PI : heading;
        turn = this.turned + wrap(near - start - this.turned);
        // Past 225 degrees the other way round is clearly shorter. Tipping can move
        // the heading and rolling the axis, but only a real turn moves both that far.
        const side = turn + wrap(aim - near);
        if (!reversed && Math.min(Math.abs(turn), Math.abs(side)) > behind) {
          const lap = Math.sign(turn) * 2 * Math.PI;
          this.turned -= lap;
          turn -= lap;
        }
      }
      this.last = turn;
      this.yaw = Math.max(-y * RAD, Math.min(y * RAD, turn * gain));
    }
    this.pitch = Math.max(-p * RAD, Math.min(p * RAD, (pitch - this.zero[1]) * gain));
  };
  browser = (e) => {
    if ([e.alpha, e.beta, e.gamma].some((v) => !Number.isFinite(v))) return;
    const a = e.alpha * RAD,
      b = e.beta * RAD,
      g = e.gamma * RAD;
    // Transform the back-facing optical axis, not Euler angles. This also
    // handles a landscape grip without adding the screen angle to yaw.
    const x = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
    const y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
    this.input(Math.atan2(x, y), Math.asin(-Math.cos(b) * Math.cos(g)), this.gen, [
      Math.cos(a) * Math.cos(g) - Math.sin(a) * Math.sin(b) * Math.sin(g),
      Math.sin(a) * Math.cos(g) + Math.cos(a) * Math.sin(b) * Math.sin(g),
      -Math.sin(a) * Math.cos(b),
      Math.cos(a) * Math.cos(b),
    ]);
  };
  async start() {
    this.stop();
    const token = this.gen;
    const fail =
      'Motion is unavailable here. Use Follow ball, or allow motion on your iPhone and retry.';
    const timeout = () => {
      this.timer = setTimeout(() => {
        if (token === this.gen) this.onError(fail);
      }, 4500);
    };
    if (native) {
      send('start', { token });
      timeout();
      return;
    }
    try {
      const ctor = window.DeviceOrientationEvent;
      if (!ctor) throw Error();
      if (typeof ctor.requestPermission === 'function' && (await ctor.requestPermission()) !== 'granted')
        throw Error();
      if (this.gen !== token) return;
      window.addEventListener('deviceorientation', this.browser);
      timeout();
    } catch {
      if (this.gen === token) this.onError(fail);
    }
  }
}
