// The fight's shared vocabulary (Q376, rewritten for the real-time fight Q497): the parts a shot can aim at, the sail rule (lost sails slow a ship) and the number of sails a model has. The turn-based Standoff rules that lived here are gone;
// the real-time rules are src/sim/fightRules.ts (per ship) and src/sim/fight.ts (the fight), the numbers TUNING.battle, the words src/content/battle.ts.
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { TUNING } from './tuning.ts'

/** What a shot can aim at: the hull (hits sink the ship: a hull at 0 catches fire), the sails (lost sails make the ship easier to hit and slower), the guns (one is silenced), the crew (one goes overboard: lower morale, a slower reload). */
export type Part = 'hull' | 'sails' | 'gun' | 'crew'
export const PARTS: readonly Part[] = ['hull', 'sails', 'gun', 'crew']

/** Sails of a hull model: its `sail-*` nodes (ship-medium has 2, ship-small 1). */
const sailsOfModel = (model: string): number => Math.max(1, MODEL_FOOTPRINTS[model]?.nodes.filter((n) => n.name.startsWith('sail')).length ?? 1)

/** Q497: the share of its top speed a ship keeps with `lost` of its `sails` gone: 1 - sailSlow x lost / sails (TUNING.battle.sailSlow 0.4: one of two sails gone = 0.8, every sail gone = 0.6). For pirates and the player alike. */
export const speedMul = (lost: number, sails: number): number => 1 - TUNING.battle.sailSlow * Math.max(0, Math.min(lost, sails)) / Math.max(1, sails)
/** The number of sails a ship model has (its `sail-*` nodes, at least 1). */
export const sailsOfHull = (model: string): number => sailsOfModel(model)
