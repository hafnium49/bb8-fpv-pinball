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
    this.yaw = this.pitch = this.turned = 0;
    this.sample = this.zero = null;
    clearTimeout(this.timer);
    window.removeEventListener('deviceorientation', this.browser);
    send('stop');
  }
  center() {
    if (!this.sample) return false;
    this.zero = this.sample;
    this.yaw = this.pitch = this.turned = 0;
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
    const [start, , was] = this.zero,
      across = [Math.cos(start), -Math.sin(start)],
      onX = was[0] * across[0] + was[1] * across[1],
      onY = was[2] * across[0] + was[3] * across[1];
    const aim = Math.atan2(-(onX * axes[1] + onY * axes[3]), onX * axes[0] + onY * axes[2]);
    this.turned += wrap(aim - start - this.turned);
    if (!vertical) {
      // Past vertical the heading reads backwards, so take whichever end of it is
      // within a quarter turn of the axis.
      let turn = this.turned + wrap(2 * (heading - start - this.turned)) / 2;
      // Past 225 degrees the other way round is clearly shorter. Tipping can move
      // the heading and rolling the axis, but only a real turn moves both that far.
      if (Math.min(Math.abs(turn), Math.abs(this.turned)) > (5 / 4) * Math.PI) {
        const lap = Math.sign(turn) * 2 * Math.PI;
        this.turned -= lap;
        turn -= lap;
      }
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
