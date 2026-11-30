// Q771 (Pavel 2026-11-29: the named ships "attack any ship that comes close to the pirate base"): where the pirates' BASE will stand (Q772 builds it here) and how far its guard reaches. PURE DATA of the shipped world (seed 1,
// like the pirate line): the base lies in the south-west region the line shuts off (src/sim/pirateLine.ts), among the three named ships' haunts (src/sim/namedPirates.ts); a seed with no region has no base. A named ship hunts a vessel
// (armed or not: the sailboat too) only while the vessel is within `TUNING.named.guard` m of the site (`nearBase`); outside it a named ship starts no fight.
import { LINE_SEED } from './pirateLine.ts'
import { TUNING } from './tuning.ts'

/** The base's site on seed 1: the middle of the three named haunts, (-357, 478) (the haunts: (-264, 614), (-256, 462), (-552, 358)); a test keeps it inside the region and the guard wide enough to cover every haunt's beat. */
export const BASE_SITE: { readonly x: number; readonly z: number } = { x: -357, z: 478 }

/** The base's site for a seed (undefined: no south-west region, no base). */
export const baseSite = (seed: number): { x: number; z: number } | undefined => (seed === LINE_SEED ? { ...BASE_SITE } : undefined)
/** Is (x, z) within the base's guard radius? False for a seed with no base. */
export function nearBase(seed: number, x: number, z: number, radius: number = TUNING.named.guard): boolean {
  const b = baseSite(seed)
  return !!b && Math.hypot(x - b.x, z - b.z) <= radius
}
