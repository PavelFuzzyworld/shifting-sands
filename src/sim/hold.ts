// The hold (Q474, Pavel 2026-11-19): ONE shared hold per vessel (the tier table's `hold`, TUNING.tiers: dinghy 0, sailboat 8, small ship 10, sand ship 12, large ship 16 units). A traveller takes TUNING.hold.size.traveller (1) unit, a load of
// timber TUNING.hold.size.timber (2); travellers are also limited by the vessel's seats. Coins and finds take no room. `roomFor` is the one question every pick-up asks (travellers boarding,
// timber from trees, logs, finds, wrecks, a pirate's cargo, the dock progress decoder). Pure: no engine, no DOM.
import { TUNING } from './tuning.ts'
import { vesselClass, type Vessel } from './vessel.ts'

export type HoldKind = 'traveller' | 'timber'
/** What is in the hold: travellers aboard and loads of timber. */
export interface HoldContents { travellers: number; timber: number }

/** The hold's size in units for a vessel. */
export const holdCap = (vessel: Vessel): number => (vessel === 'dinghy' ? TUNING.hold.cap.dinghy : TUNING.tiers[vessel].hold)
/** Units a thing of `kind` takes. */
export const holdSize = (kind: HoldKind): number => TUNING.hold.size[kind]
/** Units used by `c`. */
export const holdUsed = (c: HoldContents): number => c.travellers * TUNING.hold.size.traveller + c.timber * TUNING.hold.size.timber

/** How many MORE things of `kind` fit: units free divided by the size; travellers also stop at the seats. Never negative. */
export function roomFor(kind: HoldKind, c: HoldContents, vessel: Vessel): number {
  const free = Math.max(0, holdCap(vessel) - holdUsed(c)), n = Math.floor(free / holdSize(kind))
  return kind === 'traveller' ? Math.max(0, Math.min(n, vesselClass(vessel).cargo - c.travellers)) : n
}

/** The most timber loads this vessel could hold with the CURRENT travellers: what `loadTimber(progress, cap)` and src/sim/logs.ts take as `cap` (aboard + the room left). */
export const timberCapFor = (c: HoldContents, vessel: Vessel): number => c.timber + roomFor('timber', c, vessel)
