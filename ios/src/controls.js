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
    axes = [...axes, -Math.sin(heading) * Math.cos(pitch), -Math.cos(heading) * Math.cos(pitch)];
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
    // Heading alone cannot tell a turn from tipping the phone over vertical. Count
    // the turn about the vertical axis from the phone's whole orientation instead.
    // Past 225 degrees the other way round is clearly shorter. Leaning the phone away
    // from its centered grip can shift the count by about that angle, so allow for it.
    const from = this.zero[2];
    let across = 0,
      along = 0;
    for (let i = 0; i < 6; i += 2) {
      across += axes[i] * from[i + 1] - axes[i + 1] * from[i];
      along += axes[i] * from[i] + axes[i + 1] * from[i + 1];
    }
    this.turned += wrap(Math.atan2(across, along) - this.turned);
    const lean = Math.acos(Math.max(-1, Math.min(1, Math.hypot(across, along) - 1)));
    if (Math.abs(this.turned) > (5 / 4) * Math.PI + lean) this.turned -= Math.sign(this.turned) * 2 * Math.PI;
    if (!vertical) {
      const turn = this.turned + wrap(heading - this.zero[0] - this.turned);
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
