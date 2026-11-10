// Wind (PLAN 5.2), M1 version: a slowly rotating direction with gusts. Position-independent for now;
// the signature already takes (x, z) so gust fronts that sweep across the dunes can be added later.
import { noise2 } from './noise.ts'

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
