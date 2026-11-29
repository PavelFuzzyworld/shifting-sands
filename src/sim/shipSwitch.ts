// Q505 (Pavel, 2026-11-20): every dock offers every ship tier (T1 sailboat .. T4 large sand ship), and the player may switch up or down at any dock. They were free ("Limited time only, 100% off") until
// Q783 (Pavel 2026-11-29): a ship not owned yet is BOUGHT (TUNING.money.shipPrice), then stays the player's (`Fleet`): switching back to it is free; a loss destroys the one sailed.
// The Harbour master's Ships screen (src/sim/visit.ts, the village menu's list in src/sim/villageMenu.ts) lists the tiers a dock offers; a ship too small for what is aboard is greyed out WITH the
// reason ("Hold too full: 11 / 8"; Q608: people sit in the seats and only lost travellers past the seats take hold units, so the hold is the one reason). Hired hands without a working spot on the new ship are let go (they head home to their own village). A newly bought ship arrives
// whole (Q783: an owned one comes back with the hull it was parked with) and carries the sail logo over (the game, src/main.ts `switchShip`). Q506 (later) ends the deal: each dock's LIST of tiers then follows the village's size and its shipyard.
// Pure: no engine, no DOM. The words are in src/content/vessel.ts.
import { holdCap, holdUsed, type HoldContents } from './hold.ts'
import { TUNING } from './tuning.ts'
import type { TierVessel, Vessel } from './vessel.ts'

/** The tiers in order, T1 first. */
export const TIER_ORDER: readonly TierVessel[] = ['sailboat', 'shipSmall', 'ship', 'shipLarge']
/** What a dock offers (Q506 will make this a per-dock list from the village's size and shipyard; for the Q505 deal every dock offers every tier). */
export const dockTiers = (): readonly TierVessel[] => TIER_ORDER

// ---------- Q783: ships cost money; the ones bought stay yours ----------
// (Pavel 2026-11-29: "ships cost money"; answer: "Owned ships stay yours": every ship bought is the player's, switching to one owned is free at any dock, a loss still destroys the one sailed.)

/** The ships the player owns besides the one sailed: tier -> the hull it was left with (a parked ship keeps its damage, so a swap is never a free repair). The one sailed may be in it too (its value is then stale: the game's `playerHull` is its hull). */
export type Fleet = Partial<Record<TierVessel, number>>
/** What buying tier `v` costs (TUNING.money.shipPrice; 0 = always the player's: the sailboat). */
export const shipPrice = (v: TierVessel): number => Math.max(0, Math.floor(TUNING.money.shipPrice[v] ?? 0))
/** Does the player own tier `v` (bought before, or free)? */
export const owns = (f: Fleet, v: TierVessel): boolean => shipPrice(v) === 0 || f[v] !== undefined
/** The fleet of a save without one (before Q783, every ship was free): the ship sailed is owned. */
export const fleetStart = (sailed: Vessel): Fleet => (sailed === 'dinghy' ? {} : { [sailed]: 0 })
/** Switching from `from` (its hull now `hull`) to `to`: the fleet after (`from` parked with its hull, `to` owned) and the hull `to` has (a parked one's, else whole = `max`). */
export function fleetSwitch(f: Fleet, from: Vessel, hull: number, to: TierVessel, max: number): { fleet: Fleet; hull: number } {
  const fleet: Fleet = { ...f }
  if (from !== 'dinghy') fleet[from] = hull
  const parked = f[to], h = parked !== undefined && parked >= 1 ? Math.min(max, Math.round(parked)) : max // (0 = a ship owned with no hull noted: the pre-Q783 migration's, or a new one: whole)
  fleet[to] = h
  return { fleet, hull: h }
}
/** A loss destroys the ship sailed: it is no longer owned; the player wakes in a NEW sailboat (free, always theirs), so its parked hull is forgotten too (whole). */
export function fleetAfterLoss(f: Fleet, lost: Vessel): Fleet {
  const fleet: Fleet = { ...f }
  if (lost !== 'dinghy') delete fleet[lost]
  delete fleet.sailboat
  return fleet
}
/** Why a ship cannot be taken now: it is the one sailed, what is aboard does not fit (`n` aboard, `cap` its room), or (Q783) it is not owned and the purse cannot pay its price (`cost`). */
export type SwitchBlock = { why: 'current' } | { why: 'hold'; n: number; cap: number } | { why: 'coins'; cost: number }
/** Q783: what the player owns and holds, for the price check (left out: no price check, as before Q783). */
export interface ShipBuy { fleet: Fleet; coins: number }
/** One row of the Ships screen: the tier, and the block (undefined = it can be taken); `price` = what it costs when it is not owned yet (Q783; undefined = owned or no price check). */
export interface ShipOffer { id: TierVessel; block?: SwitchBlock; price?: number; /** Q657 S3 (nobody is pushed out silently): the names of the hired hands this ship has no working spot for: the row says they go home BEFORE the player takes it. */ goHome?: readonly string[] }

/** Can the player take `to` while sailing `from` with `aboard`? Q608: the travellers take `to`'s seats first; the hold of `to` must take the lumber and the travellers past its seats. */
export function switchBlock(from: TierVessel | 'dinghy', to: TierVessel, aboard: HoldContents, extra = 0, buy?: ShipBuy): SwitchBlock | undefined {
  if (from === to) return { why: 'current' }
  const used = holdUsed(aboard, to), cap = holdCap(to, extra)
  if (used > cap) return { why: 'hold', n: used, cap }
  if (buy && !owns(buy.fleet, to) && buy.coins < shipPrice(to)) return { why: 'coins', cost: shipPrice(to) }
  return undefined
}

/** The Ships screen's rows for a dock offering `tiers`. `extra` = the Engineer's extra hold units, or (Q657 S2) a function of the ship taken: the crew that keeps a Mate spot on it (the others stand down, `pruneMates`). */
export const shipOffers = (from: TierVessel | 'dinghy', aboard: HoldContents, tiers: readonly TierVessel[] = dockTiers(), extra: number | ((to: TierVessel) => number) = 0, buy?: ShipBuy): ShipOffer[] =>
  tiers.map((id) => { const block = switchBlock(from, id, aboard, typeof extra === 'function' ? extra(id) : extra, buy), price = buy && !owns(buy.fleet, id) ? shipPrice(id) : undefined; return { id, ...(block ? { block } : {}), ...(price !== undefined ? { price } : {}) } })

/** Q505: the large pirate band (pirateLarge) is out only while the player sails a T4. */
export const wantsLargeBand = (v: string): boolean => v === 'shipLarge'
