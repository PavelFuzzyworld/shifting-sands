// Camera field of view (deg) for a ship speed (m/s): widens with speed up to gear 4's top speed, then further up to the ludicrous-speed top speed.
import { TUNING } from './tuning.ts'

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** One step of the low-pass on the field of view: `current` moves toward `target` with time constant TUNING.camera.fovSmoothing (no smoothing at 0). */
export const smoothFov = (current: number, target: number, dt: number): number => {
  const tau = TUNING.camera.fovSmoothing
  return tau > 0 ? current + (target - current) * (1 - Math.exp(-dt / tau)) : target
}

export function fovForSpeed(speed: number): number {
  const c = TUNING.camera
  const vTop = TUNING.ship.vMax[TUNING.ship.vMax.length - 1]!
  const base = c.fovMin + (c.fovMax - c.fovMin) * clamp01(speed / vTop)
  const extra = (c.fovBoost - c.fovMax) * clamp01((speed - vTop) / Math.max(1, TUNING.ship.ludicrous.speed - vTop))
  return base + Math.max(0, extra)
}
