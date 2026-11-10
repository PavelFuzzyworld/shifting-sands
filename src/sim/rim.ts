// The bounded world's rim (M2 slice 2, decisions.md): the ground rises near the edge so the world visibly ends, and the ship
// is pushed back before it gets there (a soft inward push with speed loss and a rumble through the hit path, then a hard stop).
// Pure. `rimRise` is read by terrain.ts, `applyRim` by stepShip.
import { TUNING } from './tuning.ts'
import type { ShipState } from './shipPhysics.ts'

const smoothstep = (t: number): number => t * t * (3 - 2 * t)

/** Extra height (m) the rim adds at (x, z): 0 inside, rising to rimHeight at the edge and staying there beyond. */
export function rimRise(x: number, z: number): number {
  const W = TUNING.world
  const e = Math.max(Math.abs(x), Math.abs(z)) - (W.size / 2 - W.rimWidth)
  return e <= 0 ? 0 : W.rimHeight * smoothstep(Math.min(1, e / W.rimWidth))
}

/** Pushes the ship back from the edge, per axis. Returns the impact (m/s, for the hit rumble): the outward speed scaled by how far into the push zone, or the full outward speed on the hard stop; 0 inside the zone. */
export function applyRim(s: ShipState, dt: number): number {
  const W = TUNING.world
  const half = W.size / 2, limit = half - W.rimClearance
  let impact = 0
  for (const axis of ['x', 'z'] as const) {
    const vKey = axis === 'x' ? 'vx' : 'vz'
    const p = s[axis]
    const d = Math.abs(p) - (half - W.rimPushZone)
    if (d <= 0) continue
    const dir = Math.sign(p)
    const k = Math.min(1, d / W.rimPushZone)
    s[vKey] -= dir * W.rimPush * k * dt
    const out = s[vKey] * dir
    if (out > 0) {
      const keep = Math.exp(-W.rimDrag * k * dt)
      s.vx *= keep
      s.vz *= keep
      impact = Math.max(impact, out * k)
    }
    if (Math.abs(p) > limit) {
      s[axis] = dir * limit
      const o = s[vKey] * dir
      if (o > 0) {
        s[vKey] -= (1 + TUNING.collision.bounce) * o * dir
        impact = Math.max(impact, o)
      }
    }
  }
  return impact
}
