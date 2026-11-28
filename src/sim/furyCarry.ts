// Q558 S5 / Q452 (Pavel, 2026-11-27): the Fury's pick-up. A ship in a Fury's core is lifted, carried 150-300 m downwind over ~6 s (in the air, wobbling a little) and dropped on OPEN sand. Pure: no engine, no DOM; the drop spot's
// validity is the caller's `ok` (rocks, palms, villages, rifts and the world's rim: src/main.ts carryDropOk). `u` is a draw in [0, 1) from the lightning state's own random stream (src/sim/lightning.ts), so a run is repeatable.
import { TUNING } from './tuning.ts'

export interface Carry {
  /** Seconds carried so far, and the whole carry (s). */
  t: number
  dur: number
  /** Where it was lifted and where it is dropped (world m), and the unit direction between them. */
  x0: number; z0: number; x1: number; z1: number
  dx: number; dz: number
}
export interface CarryPose { x: number; z: number; vx: number; vz: number; /** m above the ground. */ lift: number; /** visual yaw, pitch, roll offsets (rad; 0 at both ends). */ yaw: number; pitch: number; roll: number }

const TAU = Math.PI * 2
const smooth = (t: number): number => { const c = t <= 0 ? 0 : t >= 1 ? 1 : t; return c * c * (3 - 2 * c) }

/** The chance (0..1) that an eligible ship in the core is lifted during `dt` s: 1 - exp(-pickRate x dt). The caller also makes it once per Fury (`Storm.carried`). */
export const pickChance = (dt: number): number => 1 - Math.exp(-TUNING.fury.pickRate * Math.max(0, dt))

/** The spot to drop at: `dist` m from (x, z) along (dx, dz) if `ok`; else the nearest valid spot round it: the other distances 150..300 m (alternating out from `dist`) at the same heading, then fanned out by 12 degrees steps each way up to
 *  TUNING.fury.dropFan rad (the nearer side first), then shorter hops back toward the ship; at the very last the ship's own spot (it was sailing there). `ok(x, z)` says whether a ship may be dropped there. */
export function dropSpot(x: number, z: number, dx: number, dz: number, dist: number, ok: (x: number, z: number) => boolean): { x: number; z: number } {
  const K = TUNING.fury, lo = K.carryMin, hi = K.carryMax, step = 12 * Math.PI / 180
  const dists: number[] = [dist]
  for (let k = 1; k <= 15; k++) for (const sgn of [1, -1]) { const d = dist + sgn * k * 10; if (d >= lo && d <= hi) dists.push(d) }
  const a0 = Math.atan2(dz, dx)
  for (let f = 0; f * step <= K.dropFan + 1e-9; f++) {
    for (const sgn of f === 0 ? [1] : [1, -1]) {
      const a = a0 + sgn * f * step, ux = Math.cos(a), uz = Math.sin(a)
      for (const d of dists) { const px = x + ux * d, pz = z + uz * d; if (ok(px, pz)) return { x: px, z: pz } }
    }
  }
  for (let d = lo - 10; d >= 40; d -= 20) { const px = x + dx * d, pz = z + dz * d; if (ok(px, pz)) return { x: px, z: pz } }
  return { x, z }
}

/** What a drop spot is checked against. `clear(x, z, r)`: open ground (rim, rifts, villages, forests, islands); `solid(x, z, r)`: a collider, an NPC ship, train car or pirate within r of the spot; `region`: the pirate line's cut-off region test, if the world has one (a carry never hops the line, Q518: the drop must be on the same side as `from`). */
export interface DropWorld { clear: (x: number, z: number, r: number) => boolean; solid: (x: number, z: number, r: number) => boolean; region?: (x: number, z: number) => boolean; from: { x: number; z: number } }
/** The `ok` for `startCarry` / `dropSpot` over a world (TUNING.fury.dropClear m clear). */
export function dropCheck(w: DropWorld): (x: number, z: number) => boolean {
  const r = TUNING.fury.dropClear, side = w.region ? w.region(w.from.x, w.from.z) : false
  return (x, z) => (!w.region || w.region(x, z) === side) && w.clear(x, z, r) && !w.solid(x, z, r)
}

/** A new carry of the ship at (x, z) downwind along the unit heading (dx, dz); `u` in [0, 1) sets the distance (carryMin..carryMax). */
export function startCarry(x: number, z: number, dx: number, dz: number, u: number, ok: (x: number, z: number) => boolean): Carry {
  const K = TUNING.fury, n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n
  const to = dropSpot(x, z, ux, uz, K.carryMin + (K.carryMax - K.carryMin) * Math.max(0, Math.min(1, u)), ok)
  const len = Math.hypot(to.x - x, to.z - z) || 1
  return { t: 0, dur: K.carryTime, x0: x, z0: z, x1: to.x, z1: to.z, dx: (to.x - x) / len, dz: (to.z - z) / len }
}

/** Advances the carry by `dt` s; true when it is over (the ship is at the drop spot). */
export function stepCarry(c: Carry, dt: number): boolean { c.t = Math.min(c.dur, c.t + Math.max(0, dt)); return c.t >= c.dur }

/** Where the ship is now: eased along the straight line, up and down in a hump of TUNING.fury.liftMax m, with a gentle wobble that dies away at both ends. */
export function carryPose(c: Carry, out: CarryPose = { x: 0, z: 0, vx: 0, vz: 0, lift: 0, yaw: 0, pitch: 0, roll: 0 }): CarryPose {
  const K = TUNING.fury, tau = c.dur > 0 ? Math.max(0, Math.min(1, c.t / c.dur)) : 1, s = smooth(tau), len = Math.hypot(c.x1 - c.x0, c.z1 - c.z0)
  const hump = Math.sin(Math.PI * tau), speed = c.dur > 0 ? (len * 6 * tau * (1 - tau)) / c.dur : 0
  out.x = c.x0 + (c.x1 - c.x0) * s; out.z = c.z0 + (c.z1 - c.z0) * s
  out.vx = c.dx * speed; out.vz = c.dz * speed
  out.lift = K.liftMax * hump ** 0.8
  out.yaw = K.yaw * Math.sin(TAU * 1.5 * tau) * hump
  out.roll = K.tilt * Math.sin(TAU * 2 * tau) * hump
  out.pitch = K.tilt * 0.6 * Math.sin(TAU * 1.2 * tau + 1) * hump
  return out
}
