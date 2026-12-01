// Q497, where ships lie relative to each other in a real-time fight, PURE (no engine, no DOM): the bearing from one ship to another, the aspect (stern / bow / beam) the target shows the
// shooter, which side of the target faces the shooter, the range falloff and the named position ("Stern rake"). Poses are flat (x, z, heading); heading h points along forward(h) = (-sin h, -cos h), right(h) = (cos h, -sin h) (src/sim/axes.ts).
import { forward, right } from './axes.ts'
import { TUNING } from './tuning.ts'

export interface Pose2 { x: number; z: number; heading: number }
export type Aspect = 'stern' | 'bow' | 'beam'
export type Facing = 'port' | 'starboard'
/** The geometry of one shooter / target pair: distance (m), the aspect the target shows the shooter, the side of the target facing the shooter and the bearing of the target from the shooter's bow (rad, + = starboard). */
export interface Geo { dist: number; aspect: Aspect; facing: Facing; bearing: number }
/** The range numbers of a weapon (a subset of WeaponDef, src/sim/weapons.ts). */
export interface Reach { min: number; near: number; max: number; farMul: number }

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** The bearing of `to` from `from`'s bow: 0 ahead, +PI/2 to starboard, -PI/2 to port, +-PI astern. */
export function relBearing(from: Pose2, to: { x: number; z: number }): number {
  const dx = to.x - from.x, dz = to.z - from.z, [fx, fz] = forward(from.heading), [rx, rz] = right(from.heading)
  return Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz)
}
/** Q497 (Pavel 2026-11-20): the cannons are one action with no firing sides; the shot's side is only the look: the side of the shooter that faces the target. */
export const sideToward = (shooter: Pose2, target: { x: number; z: number }): 'port' | 'starboard' => (relBearing(shooter, target) >= 0 ? 'starboard' : 'port')
/** How broadside the target lies from the shooter: 1 abeam (either side), 0 dead ahead or dead astern (|sin of the bearing|). */
export const broadside = (bearing: number): number => Math.abs(Math.sin(bearing))
/** The end-on factor of the hit chance (TUNING.battle.endOn): 1 abeam, 1 - endOn at dead ahead or astern, smooth in between (src/sim/fightRules.ts hitChance; the zone's contour lines are drawn at its steps, src/sim/zoneMesh.ts). */
export const endOnFactor = (bearing: number): number => 1 - TUNING.battle.endOn * (1 - broadside(bearing))
/** The aspect `target` shows `shooter`: where the shooter lies from the target's bow: within `rake` of astern = 'stern' (a rake from behind), within `rake` of ahead = 'bow', else 'beam'. */
export function aspectOf(target: Pose2, shooter: { x: number; z: number }): Aspect {
  const b = Math.abs(relBearing(target, shooter)), r = TUNING.battle.aspect.rake
  return b >= Math.PI - r ? 'stern' : b <= r ? 'bow' : 'beam'
}
/** The side of `target` that faces `shooter`: the sign of the shooter's bearing from the target. */
export const facingSide = (target: Pose2, shooter: { x: number; z: number }): Facing => (relBearing(target, shooter) >= 0 ? 'starboard' : 'port')
/** 1 up to `near` m, falling linearly to `farMul` at `max`, 0 outside [`min`, `max`]. */
export function rangeFactor(dist: number, r: Pick<Reach, 'min' | 'near' | 'max' | 'farMul'>): number {
  if (dist < r.min || dist > r.max) return 0
  if (dist <= r.near) return 1
  return 1 - (1 - r.farMul) * (dist - r.near) / Math.max(1e-9, r.max - r.near)
}
/** The zone the cannons can fire in (Pavel 2026-11-20; the numbers are TUNING.battle.cannon): out to `range` m, and the target at least `minOffBow` rad off the shooter's bow and `minOffStern` rad off its stern (the ONE place a visual of the limits would read). `vessel` is for per-tier zones later: every ship has the same one now. */
export function cannonZone(_vessel?: string): { range: number; minOffBow: number; minOffStern: number } {
  const C = TUNING.battle.cannon
  return { range: C.max, minOffBow: C.offBow, minOffStern: C.offStern }
}
export type ZoneRefusal = 'outOfRange' | 'tooAhead' | 'tooAstern'
/** Is a target `dist` m away at `bearing` rad from the shooter's bow inside the zone? The refusal says which limit (range first). `allRound` = no bow / stern limit (the pirate base). */
export function zoneCheck(dist: number, bearing: number, allRound = false): { ok: true } | { ok: false; reason: ZoneRefusal } {
  const Z = cannonZone(), off = Math.abs(wrapAngle(bearing))
  if (dist > Z.range) return { ok: false, reason: 'outOfRange' }
  if (allRound) return { ok: true } // (Q772 S2: the pirate base fires all round: only the range limits it)
  if (off < Z.minOffBow) return { ok: false, reason: 'tooAhead' }
  if (off > Math.PI - Z.minOffStern) return { ok: false, reason: 'tooAstern' }
  return { ok: true }
}
/** `zoneCheck` for two poses: can `shooter` fire at `target` from where they lie? */
export const inCannonZone = (shooter: Pose2, target: { x: number; z: number }): { ok: true } | { ok: false; reason: ZoneRefusal } => zoneCheck(Math.hypot(target.x - shooter.x, target.z - shooter.z), relBearing(shooter, target))
export const geoOf = (shooter: Pose2, target: Pose2): Geo => ({ dist: Math.hypot(target.x - shooter.x, target.z - shooter.z), aspect: aspectOf(target, shooter), facing: facingSide(target, shooter), bearing: relBearing(shooter, target) })
/** The position's name id (src/content/battle.ts): 'positionStern' (a stern rake), 'positionBow' (a bow rake), 'positionBeam' (a broadside). */
export const positionId = (g: Pick<Geo, 'aspect'>): 'positionStern' | 'positionBow' | 'positionBeam' => (g.aspect === 'stern' ? 'positionStern' : g.aspect === 'bow' ? 'positionBow' : 'positionBeam')
