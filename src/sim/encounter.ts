// The world side of a fight, pure (Q376 slice 2, kept by Q497): the player's hull health (a persistent stat, repaired at a dock for coins since Pavel 2026-11-20: `repairOffer`; a loss destroys the ship instead), where the player wakes after a loss (`wakeVillage`, `wakeSlot`) and the black fade of a loss
// or a sleep. What a finished fight does (the pirate's fate, the timber, the save) is src/sim/fightSave.ts; the fight itself src/sim/fight.ts. Words are in src/content/battle.ts.
import { TUNING } from './tuning.ts'
import { repairText } from '../content/battle.ts'
import { repairQuote } from './purse.ts'
import { tierOf, type Vessel } from './vessel.ts'

// ---------- the player's hull ----------

/** The player's full hull: its tier's `hull` (TUNING.tiers, Q497; the sand ship = T3 = 12, the default; Q750: the sailboat has its own 5; only the dinghy, which has no hull, answers with the T3's 12 so a saved hull is never clobbered). */
export const hullMax = (vessel: Vessel = 'ship'): number => tierOf(vessel === 'dinghy' ? 'ship' : vessel).hull
/** A hull value kept inside 1..max (a saved or carried one; a missing one is whole). The hull never sits at 0 outside a fight: a ship that reaches 0 loses the fight and wakes repaired. */
export const clampHull = (h: number | undefined, vessel: Vessel = 'ship'): number => (h === undefined || !Number.isFinite(h) ? hullMax(vessel) : Math.max(1, Math.min(hullMax(vessel), Math.round(h))))
/** Is the hull damaged? */
export const needsRepair = (h: number, vessel: Vessel = 'ship'): boolean => h < hullMax(vessel)

/** The Repair row's offer at a dock (Pavel 2026-11-20: "repairing the hull at a village should cost money"; TUNING.money.repairPoint, a placeholder number): the hull is `now` of `max`, the purse holds `coins`. Q692: enabled when the purse pays the whole pack (+3, all or nothing), the note '+3 [hull] / 15 [coin]'; greyed 'Not enough: 15 [coin]' otherwise. (Before Q692: enabled when the coins paid for one point; the note said the price, all of it or the part the coins cover), or why not (the greyed reason). */
export function repairOffer(now: number, max: number, coins: number, perPoint?: number, free = false): { enabled: boolean; note: string } {
  if (free) { const gap = Math.max(0, Math.floor(max) - Math.floor(now)); return { enabled: gap > 0, note: repairText('free', { pts: gap }) } } // (Q782, Pavel 2026-11-29: repairs at the starting village are free, always; one press mends the whole hull, as there is no price to split into packs)
  const per = perPoint ?? TUNING.money.repairPoint, q = repairQuote(now, max, coins, per)
  return q.ok ? { enabled: true, note: repairText('price', { pts: q.points, cost: q.cost }) } : { enabled: false, note: repairText('poor', { cost: q.cost }) } // (Q692: '+3 Hull / 15 [coin]'; greyed with the price when the purse is short)
}

// ---------- the ends ----------

export type Choice = 'take' | 'letgo'
/** The village the player wakes at after a loss: the last FOUND village (in the order found) that has a dock, else village 0. `docks(vi)` = how many docks it has built. */
export function wakeVillage(found: readonly number[], docks: (vi: number) => number): number {
  for (let i = found.length - 1; i >= 0; i--) if (docks(found[i]!) > 0) return found[i]!
  return 0
}

/** Pavel 2026-11-20: a lost fight acts like a restart for the PLAYER: you wake at the first village (village 0, where the game starts) in a sailboat, your ship destroyed and your hired hands gone home; coins and the world's progress are kept (no permadeath). `docks(vi)` = how many docks a village has built: when the first village has none yet, the last found village with a dock (`wakeVillage`). */
export const lossWakeVillage = (found: readonly number[], docks: (vi: number) => number): number => (docks(0) > 0 ? 0 : wakeVillage(found, docks))
/** The vessel the player wakes in after a loss. */
export const LOSS_VESSEL = 'sailboat' as const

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
