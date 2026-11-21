// The cannon ball's path (Q376, kept by Q497): `cannonArc` is a ball's point along its flight, from the muzzle to the target (src/render/battleView.ts). The turn-based show (beats, playback) and the label spreader are gone: the real-time fight plays
// from src/sim/fight.ts and the labels stand in src/sim/aimGrid.ts's slots.
import { TUNING } from './tuning.ts'
import type { Vec3 } from './battleSetup.ts'

/** A point of the ball's flight at u (0 = the muzzle, 1 = the target): a straight line plus a parabola `arc` m high in the middle. */
export function cannonArc(from: Vec3, to: Vec3, u: number, arc: number = TUNING.battle.cannon.arcH): Vec3 {
  const t = Math.max(0, Math.min(1, u))
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + 4 * arc * t * (1 - t), z: from.z + (to.z - from.z) * t }
}
