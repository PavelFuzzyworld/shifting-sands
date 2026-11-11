// Wind (PLAN 5.2). `windAt` is the M1 version: a slowly rotating direction with gusts in time, the same everywhere (the ship tests pin it).
// `windField` (M2 slice 5) adds spatial gusts: fronts of stronger wind that sweep over the world, (no visual for now: backlog Q211); the sails and flags follow it.
// Neither drives the ship while TUNING.ship.windEnabled is false (the powered boat).
import { noise2 } from './noise.ts'
import { TUNING } from './tuning.ts'

/** Smooth 1-D noise in -1..1. */
const noise1 = (seed: number, x: number) => (noise2(seed, x, 0) - 0.5) * 2

export interface Wind {
  /** Unit vector the wind blows TOWARD (world x, z). */
  readonly dx: number
  readonly dz: number
  /** Metres per second. */
  readonly speed: number
}

/** Wind at world position (x, z) and time t (seconds since the run began). Deterministic per seed. */
export function windAt(seed: number, _x: number, _z: number, t: number): Wind {
  const angle = 0.5 + (t / 720) * Math.PI * 2 + 0.26 * noise1(seed + 11, t / 40)
  const speed = 10 + 4 * noise1(seed + 12, t / 9)
  return { dx: Math.cos(angle), dz: Math.sin(angle), speed: Math.max(6, Math.min(14, speed)) }
}

const smooth = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }

/** A direction (unit vector) the wind blows toward. */
export interface Dir { readonly dx: number; readonly dz: number }

/** Gust strength 0..1 at (x, z) and time t: fronts `TUNING.gust.spacing` m apart along the wind, moving `speed` m/s downwind, each patchy across the wind (`width` m, a random strength per front). 0 between fronts. `dir` is the wind direction the fronts move along: the one the sails use (a scene's fixed wind); default the real wind's direction at time t. */
export function gustAt(seed: number, x: number, z: number, t: number, dir: Dir = windAt(seed, 0, 0, t)): number {
  const G = TUNING.gust
  const along = x * dir.dx + z * dir.dz - G.speed * t, across = -x * dir.dz + z * dir.dx
  const q = along / G.spacing
  const front = Math.floor(q), phase = q - front
  const shape = Math.max(0, Math.sin(phase * Math.PI * 2)) ** 2 // a front fills half of each spacing
  const patch = smooth((noise2(seed + 21, across / G.width, front * 5.17) - 0.25) / 0.5)
  return shape * patch
}

/** Wind at (x, z) and time t with the spatial gusts added: the base wind plus up to `TUNING.gust.strength` m/s at the heart of a gust. Deterministic per seed. */
export function windField(seed: number, x: number, z: number, t: number): Wind {
  const b = windAt(seed, x, z, t)
  return { dx: b.dx, dz: b.dz, speed: b.speed + TUNING.gust.strength * gustAt(seed, x, z, t, b) }
}
