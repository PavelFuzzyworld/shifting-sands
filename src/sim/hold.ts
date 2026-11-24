// People and cargo (Q608, Pavel 2026-11-22: "a ship has room for people, and room for cargo. those are separate"; replaces Q474's ONE shared hold). A vessel has SEATS for people (the tier
// table's `seats`: everyone aboard but the captain counts as a traveller there; some may later be assigned to a working spot, Q403 phase 6) and a HOLD for cargo (the tier table's `hold`:
// dinghy 0, sailboat 8, small ship 10, sand ship 12, large ship 16 units). A load of lumber takes TUNING.hold.size.timber (2) units. People take NO hold space, with one exception: a LOST
// traveller (a stranded one found out in the sand, or one waiting at an Inn) takes a free seat first and rides in the hold, at TUNING.hold.size.traveller (1) unit, only when every seat is taken.
// Coins and finds take no room. `roomFor` is the one question every pick-up asks (travellers boarding, timber from trees, logs, finds, wrecks, a pirate's cargo, the dock progress decoder).
// Pure: no engine, no DOM.
import { TUNING } from './tuning.ts'
import { vesselClass, type Vessel } from './vessel.ts'

export type HoldKind = 'traveller' | 'timber' | 'goods'
/** What is aboard: travellers (people in the seats, the overflow in the hold), loads of timber (lumber) and, from Q662, units of trade goods (Supplies, src/sim/goods.ts; missing = 0). */
export interface HoldContents { travellers: number; timber: number; goods?: number }

/** The hold's size in units for a vessel, plus `extra` (Q657 S2: the crew's Engineer at 4+ stows 1 more; only a vessel that has a hold at all gets it, so the dinghy stays at 0). */
export const holdCap = (vessel: Vessel, extra = 0): number => { const base = vessel === 'dinghy' ? TUNING.hold.cap.dinghy : TUNING.tiers[vessel].hold; return base > 0 ? base + Math.max(0, extra) : base }
/** Units a thing of `kind` takes in the hold (a traveller only when no seat is free). */
export const holdSize = (kind: HoldKind): number => TUNING.hold.size[kind]
/** The seats for people (the captain stands at the helm, not in a seat). */
export const seatsOf = (vessel: Vessel): number => vesselClass(vessel).seats
/** Q608: the travellers who ride in the hold: those past the seats (seating follows the order they came aboard). */
export const inHold = (c: HoldContents, vessel: Vessel): number => Math.max(0, c.travellers - seatsOf(vessel))
/** Units of the hold used by `c` on `vessel`: the lumber, the trade goods and the travellers past the seats. */
export const holdUsed = (c: HoldContents, vessel: Vessel): number => inHold(c, vessel) * TUNING.hold.size.traveller + c.timber * TUNING.hold.size.timber + (c.goods ?? 0) * TUNING.hold.size.goods

/** How many MORE things of `kind` fit. Timber: the free hold units divided by its size. Travellers: the free seats, plus what fits in the free hold units. Never negative. */
export function roomFor(kind: HoldKind, c: HoldContents, vessel: Vessel, extra = 0): number {
  const free = Math.max(0, holdCap(vessel, extra) - holdUsed(c, vessel)), n = Math.floor(free / holdSize(kind))
  return kind === 'traveller' ? Math.max(0, seatsOf(vessel) - c.travellers) + n : n
}

/** Q607 / Q608: why a traveller in reach cannot come aboard (every seat and the hold are taken): lumber is aboard (tossing some makes room) or not. */
export const noRoomWhy = (c: HoldContents): 'lumber' | 'goods' | 'full' => (c.timber > 0 ? 'lumber' : (c.goods ?? 0) > 0 ? 'goods' : 'full') // (Q662 slice 3: Supplies fill the hold too; lumber is named first)

/** The most timber loads this vessel could hold with the CURRENT travellers: what `loadTimber(progress, cap)` and src/sim/logs.ts take as `cap` (aboard + the room left). */
export const timberCapFor = (c: HoldContents, vessel: Vessel, extra = 0): number => c.timber + roomFor('timber', c, vessel, extra)
