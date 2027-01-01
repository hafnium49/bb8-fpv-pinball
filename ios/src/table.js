// iPhone input adapter. The web game's fixed 120 Hz simulation remains the
// sole authority for score, launch power, remaining balls and drain timing.
import { PinballSimulation } from './physics/simulation.ts';
import { flipperWarning } from './ui/sound-director.ts';

export class Table {
  static async create() {
    return new Table(await PinballSimulation.create({ course: 'reference' }));
  }
  constructor(sim) {
    this.sim = sim;
    this.pressed = [false, false];
    this.until = [0, 0];
  }
  start() {
    this.sim.start();
    this.release();
  }
  release() {
    this.pressed.fill(false);
    this.until.fill(0);
    this.sim.releaseControls();
    this.sim.cancelLaunchCharge();
  }
  flip(i, on) {
    // A quick tap that starts and ends between screen refreshes must still
    // complete one upstroke. Longer holds stay down until pointer release.
    if (on && !this.pressed[i]) this.until[i] = this.sim.time + 0.067;
    this.pressed[i] = on;
  }
  update(dt) {
    const s = this.sim;
    s.controls.left = this.pressed[0] || s.time < this.until[0];
    s.controls.right = this.pressed[1] || s.time < this.until[1];
    s.update(dt);
  }
  cue() {
    return flipperWarning(this.sim)?.voice ?? '';
  }
}
