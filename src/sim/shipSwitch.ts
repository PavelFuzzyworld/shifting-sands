// Q505 "Limited time only, 100% off" (Pavel, 2026-11-20): every dock offers every ship tier (T1 sailboat .. T4 large sand ship) for FREE, and the player may switch up or down at any dock.
// The Harbour master's Ships screen (src/sim/visit.ts, the village menu's list in src/sim/villageMenu.ts) lists the tiers a dock offers; a ship too small for what is aboard is greyed out WITH the
// reason ("Hold too full: 11 / 8", "Too many travellers: 6 / 4 seats"). Hired hands without a working spot on the new ship are let go (they head home to their own village). The new ship arrives
// fully repaired and carries the sail logo over (the game, src/main.ts `switchShip`). Q506 (later) ends the deal: each dock's LIST of tiers then follows the village's size and its shipyard.
// Pure: no engine, no DOM. The words are in src/content/vessel.ts.
import { holdCap, holdUsed, type HoldContents } from './hold.ts'
import { vesselClass, type TierVessel } from './vessel.ts'

/** The tiers in order, T1 first. */
export const TIER_ORDER: readonly TierVessel[] = ['sailboat', 'shipSmall', 'ship', 'shipLarge']
/** What a dock offers (Q506 will make this a per-dock list from the village's size and shipyard; for the Q505 deal every dock offers every tier). */
export const dockTiers = (): readonly TierVessel[] => TIER_ORDER

/** Why a ship cannot be taken now: it is the one sailed, or what is aboard does not fit (`n` aboard, `cap` its room). */
export type SwitchBlock = { why: 'current' } | { why: 'hold'; n: number; cap: number } | { why: 'seats'; n: number; cap: number }
/** One row of the Ships screen: the tier, and the block (undefined = it can be taken). */
export interface ShipOffer { id: TierVessel; block?: SwitchBlock }

/** Can the player take `to` while sailing `from` with `aboard` in the hold? Travellers need seats first (the clearer reason), then the hold must take everything. */
export function switchBlock(from: TierVessel | 'dinghy', to: TierVessel, aboard: HoldContents): SwitchBlock | undefined {
  if (from === to) return { why: 'current' }
  const seats = vesselClass(to).cargo
  if (aboard.travellers > seats) return { why: 'seats', n: aboard.travellers, cap: seats }
  const used = holdUsed(aboard), cap = holdCap(to)
  if (used > cap) return { why: 'hold', n: used, cap }
  return undefined
}

/** The Ships screen's rows for a dock offering `tiers`. */
export const shipOffers = (from: TierVessel | 'dinghy', aboard: HoldContents, tiers: readonly TierVessel[] = dockTiers()): ShipOffer[] =>
  tiers.map((id) => { const block = switchBlock(from, id, aboard); return block ? { id, block } : { id } })

/** The hired hands (in hiring order) that keep a working spot on `to` (the captain takes one), and the ones let go (the newest hires go first). */
export function hiresAfterSwitch<H>(hires: readonly H[], to: TierVessel): { keep: H[]; letGo: H[] } {
  const spots = Math.max(0, vesselClass(to).work - 1)
  return { keep: hires.slice(0, spots), letGo: hires.slice(spots) }
}

/** Q505: the large pirate band (pirateLarge) is out only while the player sails a T4. */
export const wantsLargeBand = (v: string): boolean => v === 'shipLarge'
