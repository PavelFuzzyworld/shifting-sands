// Q771 (Pavel 2026-11-29): the NAMED pirate ships (Romulus, Little Horn, Ursula): only their ids, which the fight rules (src/sim/fight.ts), the pirates (src/sim/pirates.ts)
// and the words (src/content/pirates.ts) all need. A leaf module: it imports nothing, so nothing can loop. The ships themselves are src/sim/namedPirates.ts.

/** The band id of the first named ship; ship k is `NAMED_BASE + k` and has `route` -100 - k (no trade route; the line ships have -1 - k). Above the large band's 1000 and every spawned band's index, below the line's 2000. */
export const NAMED_BASE = 1100
/** How many named ships there are (Pavel 2026-11-29: three). */
export const NAMED_COUNT = 3
/** The `route` number of named ship k (a line ship's is -1 - k; a route band's is its index, 0 or more). */
export const namedRoute = (k: number): number => -100 - k
export const isNamedBand = (id: number): boolean => Number.isInteger(id) && id >= NAMED_BASE && id < NAMED_BASE + NAMED_COUNT
/** The named ship's number (0..NAMED_COUNT - 1) of a band id (only meaningful for `isNamedBand`). */
export const namedK = (id: number): number => id - NAMED_BASE
/** Is this fight ship id (`pir:<band>`, src/sim/fight.ts pirateShip) a named ship's? A named ship never strikes its colours. */
export const isNamedShipId = (id: string): boolean => { const m = /^pir:(\d+)$/.exec(id); return !!m && isNamedBand(Number(m[1])) }
/** The named ship k's number of a fight ship id, or -1. */
export const namedKOfShip = (id: string): number => { const m = /^pir:(\d+)$/.exec(id); return m && isNamedBand(Number(m[1])) ? namedK(Number(m[1])) : -1 }

// Q794 (Pavel 2026-11-29: after the pirate base falls, "south-west region is the only one with a small and a large pirate ship"): the AFTER-THE-BASE pair, one small and one large pirate ship in the south-west region. Slot 0 = small, slot 1 = large.
// Band ids `AFTER_BASE + 2 * generation + slot` (below the line's 2000, above the named ships' 1100-1102): a sunk or robbed ship's wreck stays and the next generation (the next id) takes its beat after `TUNING.pirates.hulkRespawn` s, out of view.
/** The band id of the first small after-the-base ship (generation 0). */
export const AFTER_BASE = 1200
/** The first id the pirate line uses (src/sim/pirateLine.ts LINE_BAND_BASE; repeated here, this file imports nothing). */
const AFTER_END = 2000
/** How many generations the id range holds per slot (400: never reached in play; a ship that would need one more is not replaced). */
export const AFTER_GENERATIONS = (AFTER_END - AFTER_BASE) / 2
export const isAfterBand = (id: number): boolean => Number.isInteger(id) && id >= AFTER_BASE && id < AFTER_END
/** 0 = the small ship, 1 = the large (only meaningful for `isAfterBand`). */
export const afterSlot = (id: number): number => (id - AFTER_BASE) % 2
export const afterGen = (id: number): number => Math.floor((id - AFTER_BASE) / 2)
export const afterId = (slot: number, gen: number): number => AFTER_BASE + 2 * gen + slot
/** The `route` number of after-the-base slot `slot` (no trade route; named is -100 - k, a line ship -1 - k). */
export const afterRoute = (slot: number): number => -200 - slot

// Q772 S2 (the pirate base's fight seam): the base is ONE more ship in a fight, with this id (src/sim/fight.ts baseShip). Like a named ship it never strikes its colours (Pavel 2026-11-30: no Give up row against it; the only way out is to sail away).
/** The fight ship id of the pirate base (there is one base). */
export const BASE_SHIP_ID = 'base:0'
export const isBaseShipId = (id: string): boolean => id === BASE_SHIP_ID
/** Does this fight ship never strike its colours (no yield, no Hail, no strike when its morale breaks)? A named ship and the pirate base. */
export const neverStrikes = (id: string): boolean => isNamedShipId(id) || isBaseShipId(id)
