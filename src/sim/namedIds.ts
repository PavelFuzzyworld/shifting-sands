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
