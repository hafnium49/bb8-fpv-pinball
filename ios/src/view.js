import { PinballView } from './render/view.ts';
import { HeadLossCamera } from './render/head-loss.ts';

export function makeView(holder, motion, settings, notify) {
  const view = new PinballView(holder, true, true);
  const spin = new HeadLossCamera();
  let baseline = 0,
    yaw = 0,
    pitch = 0;
  const resetLook = () => {
    baseline = view.routeCamera.heading;
    yaw = pitch = 0;
  };
  // Gyro look is world relative. A collision can reverse ball velocity without
  // turning the user's head. Center view realigns to the current travel direction.
  view.orientationInput = (dt) => {
    if (!motion.active) return null;
    const blend = 1 - Math.exp(-dt * (settings.reduce ? 7 : 15));
    yaw += (motion.yaw - yaw) * blend;
    pitch += (motion.pitch - pitch) * blend;
    const yMax = ((settings.reduce ? 25 : 72) * Math.PI) / 180;
    const pMax = ((settings.reduce ? 7 : 22) * Math.PI) / 180;
    yaw = Math.max(-yMax, Math.min(yMax, yaw));
    pitch = Math.max(-pMax, Math.min(pMax, pitch));
    return { heading: baseline + yaw, pitch };
  };
  return {
    reset() {
      view.resetEffects();
      spin.reset();
      resetLook();
    },
    resetLook,
    suspend() {
      spin.reset();
      view.mode = 'fpv';
    },
    resize() {
      view.resize();
    },
    frame(sim, dt, ms) {
      if (view.highQuality !== settings.high) view.setQuality(settings.high);
      view.effects.reduce = settings.reduce;
      const result = spin.update(
        sim,
        sim.events,
        view.effects.reducedMotion || !settings.spin,
        motion.active,
      );
      view.mode = result.mode;
      if (result.started && result.mode === 'spin') notify('SPIN!', 1100);
      view.render(sim, dt, ms);
    },
  };
}
