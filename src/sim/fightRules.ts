// Q497, the per-ship rules of a fight, PURE (no engine, no DOM): a ship's stats, the chance a shot hits a part (position, range, dust, ammunition), the dice of a shot (`resolveShot`, rolled when it is FIRED) and what it does
// when it LANDS (`applyShot`), hail and strike. No sides here: every function takes the ship it concerns, so fights of any number of ships can be built on it (src/sim/fight.ts). Replaced the turn-based Standoff's rules (deleted); this file
// reuses src/sim/battle.ts's `Part`, `PARTS`, `speedMul` and `sailsOfHull`.
import { sailsOfHull, type Part } from './battle.ts'
import type { Facing, Geo } from './fightGeometry.ts'
import { broadside, rangeFactor } from './fightGeometry.ts'
import { ammoDef, type Ammo, type WeaponDef, type WeaponId } from './weapons.ts'
import { TUNING } from './tuning.ts'

/** A ship in a fight: 'you:0', 'pir:<band id>' (strings, so a fleet of any size has ids). */
export type ShipId = string
export type ShotEffect = 'sailTorn' | 'sailLost' | 'gunSilenced' | 'crewOverboard' | 'fire'
export interface Guns { port: number; starboard: number }
export interface ShipStats {
  hull: number; hullMax: number
  /** Hit points of each sail (0 = lost). */
  sailHp: number[]
  /** Working guns per side (the side facing the shooter is the one hit). */
  guns: Guns; gunsMax: Guns
  crew: number; crewMax: number
  morale: number; moraleMax: number
  /** Braced: incoming shots are easier to dodge (cleared by src/sim/fight.ts when the brace runs out). */
  braced: boolean
}
/** One cannon ball: the dice are rolled when it is fired (`hit`, `crit`), the damage is applied when it lands (`landsAt`), which sets `effect`, `sail` and the final `damage`. */
export interface Shot {
  from: ShipId; to: ShipId; weapon: WeaponId; ammo: Ammo; mount: 'port' | 'starboard'; part: Part
  /** Which of the shooter's guns on that side (0-based). */
  gun: number
  /** The side of the target that faces the shooter. */
  facing: Facing
  chance: number; hit: boolean; crit: boolean; damage: number
  effect?: ShotEffect; sail?: number
  firedAt: number; landsAt: number
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
const B = (): typeof TUNING.battle => TUNING.battle

export const makeStats = (hull: number, morale: number, guns: Guns, sails: number, crew: number): ShipStats =>
  ({ hull, hullMax: hull, sailHp: Array.from({ length: sails }, () => B().sailHp), guns: { ...guns }, gunsMax: { ...guns }, crew, crewMax: crew, morale, moraleMax: morale, braced: false })
export const cloneStats = (s: ShipStats): ShipStats => ({ ...s, sailHp: [...s.sailHp], guns: { ...s.guns }, gunsMax: { ...s.gunsMax } })
export { sailsOfHull }
/** What a part is worth in points (the numbers a fight's messages tell): hull points, the sails' points together, guns standing, crew aboard. */
export const partPoints = (s: ShipStats, part: Part): number => part === 'hull' ? s.hull : part === 'sails' ? s.sailHp.reduce((a, b) => a + b, 0) : part === 'gun' ? s.guns.port + s.guns.starboard : s.crew
/** Sails of this ship that are gone. */
export const sailsGone = (s: Pick<ShipStats, 'sailHp'>): number => s.sailHp.filter((h) => h <= 0).length
export const gunsTotal = (s: ShipStats): number => s.guns.port + s.guns.starboard

/** The parts a shot can aim at on `target` right now: the hull always, the sails while one is left, the guns while one works, the crew while someone is aboard. */
export function targetsOf(target: ShipStats): Part[] {
  const out: Part[] = ['hull']
  if (target.sailHp.some((h) => h > 0)) out.push('sails')
  if (gunsTotal(target) > 0) out.push('gun')
  if (target.crew > 0) out.push('crew')
  return out
}

/**
 * The chance (whole %) a `ammo` shot from a weapon `w` hits `part` of `target` in geometry `geo`, in dust `dust` (0..1): (the part's base + the ammunition's + the position's (aspect) + each lost sail of the target - Brace)
 * x the range factor x the end-on penalty (1 - endOn x (1 - |sin bearing|): smooth, hardest dead ahead or astern of the shooter, none abeam; Pavel 2026-11-20: no firing arcs) x (1 - dustAim x dust), plus the shooter's `bonus` (Q657 S2: the Fighter skill, whole % points), clamped to hitMin..hitMax; 0 out of range.
 */
export function hitChance(target: ShipStats, part: Part, geo: Pick<Geo, 'dist' | 'aspect'> & { bearing?: number }, w: WeaponDef, ammo: Ammo = 'round', dust = 0, bonus = 0): number {
  const K = B(), rf = rangeFactor(geo.dist, w)
  if (rf <= 0) return 0
  const base = K.hit[part] + ammoDef(ammo).chance[part] + K.aspect[geo.aspect][part] + K.sailsLostHit * sailsGone(target) - (target.braced ? K.braceCut : 0)
  const end = 1 - K.endOn * (1 - broadside(geo.bearing ?? Math.PI / 2))
  return clamp(Math.round(base * rf * end * (1 - K.dustAim * clamp(dust, 0, 1))) + bonus, K.hitMin, K.hitMax)
}

/** Q558 S2 (Pavel 2026-11-27: pirates are used to storms): the dust a shooter's shots feel: a pirate's at `TUNING.battle.pirateDust` (0.5) of the dust, the player's side's in full. */
export const shotDust = (dust: number, isPirate: boolean): number => isPirate ? dust * B().pirateDust : dust

/** Would this ship strike its colours on its own now? Morale at or under `yieldMorale`, or the hull at `yieldHull` of full with morale at half or less; a PIRATE also with no crew left (Q397). */
export function wouldStrike(s: ShipStats, isPirate: boolean): boolean {
  const K = B()
  return s.morale <= K.yieldMorale || (s.hull <= s.hullMax * K.yieldHull && s.morale <= s.moraleMax / 2) || (isPirate && s.crewMax > 0 && s.crew <= 0)
}
/** The chance (whole %) a Hail makes `target` strike (plus the hailer's Fighter `bonus`, Q657 S2): the more morale, hull and crew it has lost, the likelier; 100 when it would strike on its own anyway (Q397). */
export function hailChance(target: ShipStats, isPirate: boolean, bonus = 0): number {
  const K = B()
  if (wouldStrike(target, isPirate)) return 100
  return clamp(Math.round(K.hailMorale * (1 - target.morale / target.moraleMax) + K.hailHull * (1 - target.hull / target.hullMax) + K.hailCrew * (target.crewMax > 0 ? 1 - target.crew / target.crewMax : 0)) + bonus, K.hitMin, K.hitMax)
}

/** The dice of a shot fired at `part` with `chance`: `rollFn` gives numbers in [0, 1). Hit first, then (round shot at the hull) the crit. Nothing is applied: that is `applyShot`, when the ball lands. */
export function resolveShot(rollFn: () => number, part: Part, chance: number, ammo: Ammo): { hit: boolean; crit: boolean; damage: number } {
  const K = B(), A = ammoDef(ammo), hit = rollFn() * 100 < chance
  if (!hit) return { hit: false, crit: false, damage: 0 }
  if (part === 'hull') { const crit = A.crits && rollFn() < K.critChance; return { hit, crit, damage: crit ? K.critDamage : A.hullDamage } }
  return { hit, crit: false, damage: part === 'sails' ? A.sailDamage : 1 }
}

/** Applies a landed shot to `target` (a miss does nothing): sets the shot's `effect` / `sail` / final `damage`. Returns 'fire' when the hull reached 0 with this shot (the ship catches fire; the caller starts the countdown).
 *  `crewFloor` = the crew the ship never goes below (Q608, Pavel 2026-11-22: the player's CAPTAIN STAYS ABOARD, so 1 for the player, 0 for pirates): a crew hit at the floor knocks nobody overboard and costs the morale a lost sailor would (`crewLostMorale`) instead. */
export function applyShot(target: ShipStats, shot: Shot, crewFloor = 0): 'fire' | undefined {
  const K = B()
  if (!shot.hit) return undefined
  if (shot.part === 'hull') {
    const was = target.hull
    target.hull = Math.max(0, target.hull - shot.damage)
    target.morale = Math.max(0, target.morale - K.hullHitMorale)
    if (was > 0 && target.hull <= 0) { shot.effect = 'fire'; return 'fire' }
  } else if (shot.part === 'sails') {
    const i = target.sailHp.findIndex((h) => h > 0)
    if (i >= 0) { target.sailHp[i] = Math.max(0, target.sailHp[i]! - shot.damage); shot.sail = i; shot.effect = target.sailHp[i]! <= 0 ? 'sailLost' : 'sailTorn' }
  } else if (shot.part === 'gun') {
    const side: keyof Guns = target.guns[shot.facing] > 0 ? shot.facing : shot.facing === 'port' ? 'starboard' : 'port'
    if (target.guns[side] > 0) { target.guns[side]--; shot.effect = 'gunSilenced' }
  } else if (target.crew > crewFloor) { target.crew--; target.morale = Math.max(0, target.morale - K.crewLostMorale); shot.effect = 'crewOverboard' }
  else if (crewFloor > 0) target.morale = Math.max(0, target.morale - K.crewLostMorale) // (Q608: the captain stands firm: no one goes overboard, the morale still drops; no effect, so the line is the plain hit and the shot report says 'the captain stands firm')
  return undefined
}
