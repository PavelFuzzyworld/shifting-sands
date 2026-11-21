// The world side of a fight, pure (Q376 slice 2, kept by Q497): the player's hull health (a persistent stat, repaired free at a dock), where the player wakes after a loss (`wakeVillage`, `wakeSlot`) and the black fade of a loss
// or a sleep. What a finished fight does (the pirate's fate, the timber, the save) is src/sim/fightSave.ts; the fight itself src/sim/fight.ts. Words are in src/content/battle.ts.
import { TUNING } from './tuning.ts'
import { isShipTier, tierOf, type Vessel } from './vessel.ts'

// ---------- the player's hull ----------

/** The player's full hull: its tier's `hull` (TUNING.tiers, Q497; the sand ship = T3 = 12, the default and the answer for the unarmed vessels too, so sailing the sailboat never clobbers a saved hull). */
export const hullMax = (vessel: Vessel = 'ship'): number => tierOf(isShipTier(vessel) ? vessel : 'ship').hull
/** A hull value kept inside 1..max (a saved or carried one; a missing one is whole). The hull never sits at 0 outside a fight: a ship that reaches 0 loses the fight and wakes repaired. */
export const clampHull = (h: number | undefined, vessel: Vessel = 'ship'): number => (h === undefined || !Number.isFinite(h) ? hullMax(vessel) : Math.max(1, Math.min(hullMax(vessel), Math.round(h))))
/** Is the hull damaged? */
export const needsRepair = (h: number, vessel: Vessel = 'ship'): boolean => h < hullMax(vessel)

// ---------- the ends ----------

export type Choice = 'take' | 'letgo'
/** The village the player wakes at after a loss: the last FOUND village (in the order found) that has a dock, else village 0. `docks(vi)` = how many docks it has built. */
export function wakeVillage(found: readonly number[], docks: (vi: number) => number): number {
  for (let i = found.length - 1; i >= 0; i--) if (docks(found[i]!) > 0) return found[i]!
  return 0
}

/** The dock slot the player wakes at: the first built slot no trade ship claims, else the first one (`slots` = the village's built dock slots, `claimed` = berthClaims). */
export const wakeSlot = (slots: readonly number[], claimed: ReadonlySet<number>): number => slots.find((s) => !claimed.has(s)) ?? slots[0] ?? 0

/** Timber after a loss: none (the pirates take it). The people aboard are scattered (src/sim/scatter.ts, Q395). */
export const timberAfterLoss = (): number => 0

// ---------- the fade of a loss ----------

const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }

/** The black overlay's opacity `t` seconds into the loss fade (out, hold at black, in), and the moment (`at`) the world changes under it. */
export function fadeAlpha(t: number): number {
  const F = TUNING.pirates.fade
  if (t < F.out) return smooth(t / F.out)
  if (t < F.out + F.hold) return 1
  return 1 - smooth((t - F.out - F.hold) / F.in)
}
export const fadeSwitchAt = (): number => TUNING.pirates.fade.out + TUNING.pirates.fade.hold * 0.5
export const fadeLength = (): number => TUNING.pirates.fade.out + TUNING.pirates.fade.hold + TUNING.pirates.fade.in
