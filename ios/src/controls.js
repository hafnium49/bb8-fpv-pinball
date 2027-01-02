// Start motion only after a deliberate tap. The browser and Core Motion feed
// the same relative yaw / pitch controller (radians, roll discarded).
const RAD = Math.PI / 180;
export const native = window.webkit?.messageHandlers?.ball8;
export const send = (action, data = {}) => native?.postMessage({ action, ...data });
const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
export class Motion {
  active = false;
  yaw = 0;
  pitch = 0;
  turn = 0;
  steady = true;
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
    this.yaw = this.pitch = this.turn = 0;
    this.sample = this.zero = null;
    clearTimeout(this.timer);
    window.removeEventListener('deviceorientation', this.browser);
    send('stop');
  }
  center() {
    if (!this.sample) return false;
    this.zero = this.sample;
    this.yaw = this.pitch = this.turn = 0;
    this.active = true;
    return true;
  }
  input = (heading, pitch, gen) => {
    if (gen !== this.gen || !Number.isFinite(heading) || !Number.isFinite(pitch)) return;
    clearTimeout(this.timer);
    // The iPhone monitors the sensor itself. A long WebGL frame can delay a
    // healthy stream, and browsers may emit events only on orientation changes.
    // Looking straight down makes yaw indeterminate. Keep the last trusted
    // heading and ask for a new neutral grip at initial setup.
    if (Math.abs(Math.cos(pitch)) < 0.09) {
      if (!this.sample) {
        this.onError('Tilt your screen toward you slightly, then retry motion.');
        return;
      }
      heading = this.sample[0];
    }
    const first = !this.sample;
    this.sample = [heading, pitch];
    if (first) this.onSample();
    if (!this.zero) return;
    const gain = this.config.gain / 100;
    const y = this.config.reduce ? 25 : 72,
      p = this.config.reduce ? 7 : 22;
    let turn = wrap(heading - this.zero[0]);
    // Keep the same side until 30 degrees past straight behind, so the view does
    // not flicker across. Within 30 degrees of vertical, tipping the phone sweeps
    // or reverses the heading without a turn. Do not start that overlap there, or
    // afterwards until the phone has faced away from straight behind again.
    if (Math.abs(pitch) >= Math.PI / 3) this.steady = false;
    else if (Math.abs(turn) < (5 / 6) * Math.PI) this.steady = true;
    const onward = turn - Math.sign(turn) * 2 * Math.PI;
    if (
      (this.steady || Math.abs(this.turn) > Math.PI) &&
      Math.abs(onward) < (7 / 6) * Math.PI &&
      Math.abs(onward - this.turn) < Math.PI / 2
    )
      turn = onward;
    this.turn = turn;
    this.yaw = Math.max(-y * RAD, Math.min(y * RAD, turn * gain));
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
    this.input(Math.atan2(x, y), Math.asin(-Math.cos(b) * Math.cos(g)), this.gen);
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
