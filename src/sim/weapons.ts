// Q497, the weapons and equipment of a fight, PURE data (no engine, no DOM). One strip entry per weapon (Pavel 2026-11-20): `cannons` (round / chain shot, changed with D-pad left / right or the arrows on the Cannons row; infinite ammo); the cannons keep ONE reload timer
// (one action, either side: no port / starboard) shared by both ammunitions. Brace, Patch, Hail and Yield are entries too (equipment with cooldowns, kept per ship in src/sim/fight.ts). The numbers are TUNING.battle (cannon, chain, aspect, cool); a getter builds the table so tests and the
// tuning panel can change them. Which of a ship's gun rows face which side comes from the hull table (pirates) or the player's tier (src/sim/hulls.ts playerGuns).
import type { BattleTextId } from '../content/battle.ts'
import type { Part } from './battle.ts'
import type { Reach } from './fightGeometry.ts'
import { HULLS, playerGuns, type HullKind } from './hulls.ts'
import { TUNING } from './tuning.ts'
import type { Vessel } from './vessel.ts'

/** Who a fight ship is: the player's vessel, a pirate / other hull, or (Q772 S2) the pirate base. */
export type FighterKind = 'player' | HullKind | 'base'
export type WeaponId = 'cannons'
export type Ammo = 'round' | 'chain'
export const AMMOS: readonly Ammo[] = ['round', 'chain']
/** A panel entry: a weapon or one of the actions. The strip order. */
export type EntryId = WeaponId | 'brace' | 'patch' | 'hail' | 'yield'
export const ENTRIES: readonly EntryId[] = ['cannons', 'brace', 'patch', 'hail', 'yield']
/** Q637 (Pavel 2026-11-22/23: "lump those actions under 'interact' as different 'ammo types'"; "hail + yield are one button, and brace+patch are a 'defense' button"): the panel's strip has ONE row for each pair; the row's choice is stepped like the cannons' ammunition. */
export type DefenceId = 'brace' | 'patch'
export type InteractId = 'hail' | 'yield'
export const DEFENCES: readonly DefenceId[] = ['brace', 'patch']
export const INTERACTS: readonly InteractId[] = ['hail', 'yield']
/** The entries that need a target (a ship and a part). */
export const needsTarget = (e: EntryId): boolean => e === 'cannons'
export const isWeapon = (e: EntryId): e is WeaponId => e === 'cannons'

export interface AmmoDef {
  /** Added to each part's base chance (%). */
  chance: Record<Part, number>
  /** Damage to the hull of a hit, and to a sail (a sail has `TUNING.battle.sailHp` points). */
  hullDamage: number
  sailDamage: number
  /** Multiplies the battery's reload. */
  reloadMul: number
  /** Whether a hull hit may crit (round shot only). */
  crits: boolean
  name: BattleTextId
}
export interface WeaponDef extends Reach {
  id: WeaponId
  /** Default reload (s); a ship's own battery reload is its tier's / hull's `reload`. */
  reload: number
  /** Ball speed (m/s), flight arc height (m), seconds between the guns of one volley. */
  speed: number
  arcH: number
  stagger: number
  /** The parts it can aim at. */
  parts: readonly Part[]
  ammos: readonly Ammo[]
  name: BattleTextId
}

/** The ammunition table (from TUNING.battle: chain, hullDamage, critDamage lives in the rules). */
export function ammoDef(a: Ammo): AmmoDef {
  const B = TUNING.battle
  return a === 'chain'
    ? { chance: B.chain.chance, hullDamage: B.chain.hullDamage, sailDamage: B.chain.sailDamage, reloadMul: B.chain.reloadMul, crits: false, name: 'ammoChain' }
    : { chance: { hull: 0, sails: 0, gun: 0, crew: 0 }, hullDamage: B.hullDamage, sailDamage: B.sailDamage, reloadMul: 1, crits: true, name: 'ammoRound' }
}
/** The weapon table (a getter: it reads TUNING at the call). */
export function weaponDef(id: WeaponId): WeaponDef {
  const C = TUNING.battle.cannon
  return { id, min: C.min, near: C.near, max: C.max, farMul: C.farMul, reload: C.reload, speed: C.speed, arcH: C.arcH, stagger: C.stagger, parts: ['hull', 'sails', 'gun', 'crew'], ammos: AMMOS, name: 'cannons' }
}
/** The weapons a ship carries (stage 1: the cannons, when it has a gun on some side). */
export const weaponsOf = (who: FighterKind, vessel: Vessel = 'ship'): WeaponId[] => (gunsOn(who, 'port', vessel) + gunsOn(who, 'starboard', vessel) > 0 ? ['cannons'] : [])

/** How many guns `who` has on `side` (the player's by `vessel`; a pirate's from its hull row; +side is starboard). They are ornaments on the models and the hit points of the Guns part; the cannons fire as one action. */
export function gunsOn(who: FighterKind, side: 'port' | 'starboard', vessel: Vessel = 'ship'): number {
  if (who === 'base') return TUNING.base.gunsPerSide // (Q772 S2: the pirate base's guns, per side, are tuning, not a hull row)
  const rows = who === 'player' ? playerGuns(vessel) : HULLS[who].guns ?? []
  return rows.filter((g) => Math.sign(g.side) === (side === 'starboard' ? 1 : -1)).length
}
