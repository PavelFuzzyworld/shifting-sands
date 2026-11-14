// Night lights of the NPC vessels (Q267): where each vessel's lamps are in the world, and which vessels near the player get light (the nearest few, with a smooth fade).
// Pure: no engine, no DOM; the view is src/render/vesselLights.ts. Lamps come from the hull table (src/sim/hulls.ts), placed with shipPoint (follows heading, pitch, roll).
import { HULLS, type Hull, type HullKind } from './hulls.ts'
import { shipPoint, type LanternMount, type ShipPose } from './shipLanterns.ts'
import { TUNING } from './tuning.ts'
import { LIGHT_SLOTS_NPC } from './lanternLights.ts'

export interface Vessel { id: number | string; pose: ShipPose; hull: HullKind | Hull }
export interface LitVessel<T extends Vessel = Vessel> { vessel: T; level: number; dist: number }

const hullOf = (h: HullKind | Hull): Hull => (typeof h === 'string' ? HULLS[h] : h)

/** World positions of a vessel's lamps: each hull lamp, and for `side != 0` also its mirror on the other side (a pair). A hull without lamps (the ghost) has none. */
export function lampPoints(pose: ShipPose, hull: HullKind | Hull): LanternMount[] {
  const out: LanternMount[] = []
  for (const l of hullOf(hull).lamps) {
    out.push(shipPoint(pose, l.bow, l.side, l.up))
    if (l.side !== 0) out.push(shipPoint(pose, l.bow, -l.side, l.up))
  }
  return out
}

/** How much of a vessel's light shows at `dist` metres from the player: 1 inside `lightFull`, 0 beyond `lightFar`, a smooth fall between (monotone). */
export function vesselLightLevel(dist: number): number {
  const L = TUNING.vesselLights
  const t = Math.max(0, Math.min(1, (L.lightFar - dist) / (L.lightFar - L.lightFull)))
  return t * t * (3 - 2 * t)
}

/** The vessels (with lamps) within `lightFar` of the player at (px, pz), nearest first, each with its fade level (> 0). At most `max` (default LIGHT_SLOTS_NPC). */
export function nearestLitVessels<T extends Vessel>(vessels: readonly T[], px: number, pz: number, max = LIGHT_SLOTS_NPC): LitVessel<T>[] {
  const out: LitVessel<T>[] = []
  for (const v of vessels) {
    if (hullOf(v.hull).lamps.length === 0) continue
    const dist = Math.hypot(v.pose.x - px, v.pose.z - pz), level = vesselLightLevel(dist)
    if (level > 0) out.push({ vessel: v, level, dist })
  }
  out.sort((a, b) => a.dist - b.dist)
  return out.slice(0, max)
}
