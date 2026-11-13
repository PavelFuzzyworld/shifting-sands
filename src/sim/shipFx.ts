// Pure rules for the ship's effects (Q231 dust and debris, Q233 wake): how strong each is at a given speed, how many particles to
// spawn this tick, and where the hull meets the sand. The drawing (engine particles and ribbons) is src/render/shipFx.ts.
import { TUNING } from './tuning.ts'
import { forward, right } from './axes.ts'

/** Hull plan (m, from ship-medium.glb: 10.6 long, 4.8 wide; the sim's hull circles are 3 m apart): bow at +HALF_LENGTH along the heading, stern at -HALF_LENGTH, widest amidships. */
export const HULL_HALF_LENGTH = 5.3
export const HULL_HALF_WIDTH = 2.3

/** 0 below `lo`, 1 above `hi`, smooth between (so an effect eases in and out rather than switching). */
export function ramp(v: number, lo: number, hi: number): number {
  if (hi <= lo) return v >= hi ? 1 : 0
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

/** Dust particles per second at `speed` (m/s): none when stopped or off, TUNING.fx.dustRate at dustFull and above. */
export function dustPerSecond(speed: number): number {
  const f = TUNING.fx
  return f.enabled ? f.dustRate * ramp(speed, f.dustMin, f.dustFull) : 0
}
/** Debris chunks per second: rises with speed (squared, so a slow ship throws almost none), same top speed as the dust. */
export function debrisPerSecond(speed: number): number {
  const f = TUNING.fx
  return f.enabled ? f.debrisRate * ramp(speed, f.debrisMin, f.dustFull) ** 2 : 0
}
/** The wake's opacity multiplier 0..1: 0 when stopped (the ribbons then fade out on their own). */
export function wakeStrength(speed: number): number {
  const f = TUNING.fx
  return f.enabled ? ramp(speed, f.wakeMin, f.wakeFull) : 0
}

/** Whole particles to spawn this tick from a fractional accumulator: returns the count and the remainder to carry. `cap` limits the live count (`live` now): never above it. */
export function takeCount(acc: number, perSecond: number, dt: number, live = 0, cap = Infinity): { n: number; acc: number } {
  const total = acc + perSecond * dt
  const whole = Math.floor(total)
  const n = Math.max(0, Math.min(whole, cap - live))
  return { n, acc: n < whole ? 0 : total - whole } // at the cap the backlog is dropped, not saved up for a burst later
}

/** A point on the hull's contact line with the sand: `u` in [-1, 1] from stern to bow, `side` -1 (port) or +1 (starboard). Returns the world x, z and the outward direction (unit, horizontal) there. */
export function hullContact(x: number, z: number, heading: number, u: number, side: -1 | 1, halfLength = HULL_HALF_LENGTH, halfWidth = HULL_HALF_WIDTH): { x: number; z: number; ox: number; oz: number } {
  const [fx, fz] = forward(heading), [rx, rz] = right(heading)
  const a = u * halfLength
  const w = halfWidth * Math.pow(Math.max(0, 1 - Math.abs(u) ** 3), 0.7) // blunt at the stern, a point at the bow
  return { x: x + fx * a + rx * side * w, z: z + fz * a + rz * side * w, ox: rx * side, oz: rz * side }
}

/** Where a wake ribbon's head sits: behind the hull, on the centre line for `side` 0 (the wake is one ribbon) or out to one side (-1 / +1). */
export function wakePoint(x: number, z: number, heading: number, side: number, halfLength = HULL_HALF_LENGTH): [number, number] {
  const [fx, fz] = forward(heading), [rx, rz] = right(heading)
  const f = TUNING.fx, back = f.wakeBack * halfLength / HULL_HALF_LENGTH
  return [x - fx * back + rx * side * f.wakeSpread, z - fz * back + rz * side * f.wakeSpread]
}
