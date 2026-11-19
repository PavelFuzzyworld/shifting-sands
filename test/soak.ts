// The slow tier of the tests: SOAK=1 npx vitest run runs the long soaks (many seeds, many minutes of train steering). Without it the same tests run SHORT versions that still
// assert the same things (never stop, never sink in view, never touch anything solid) on fewer seeds and shorter runs. See README "Testing" and decisions.md.
export const SOAK = !!process.env.SOAK && process.env.SOAK !== '0'
/** `full` under SOAK, else `quick`. */
export const tier = <T>(quick: T, full: T): T => (SOAK ? full : quick)
/** How much slower the CI box is allowed to be (`FUZZYWORLD_CI`, set by fw's runner): the TrueNAS runner is a 2011 i7-2700K, about 3x slower than the laptop on these runs (Q443: 8 SOAK tests timed out there and nowhere else). */
export const CI_SLOW = process.env.FUZZYWORLD_CI ? 4 : 1
/** A test's timeout (ms): as written locally, `CI_SLOW` times it in CI. (The default 30 s timeout gets the same factor in vite.config.ts.) */
export const ciTime = (ms: number): number => ms * CI_SLOW
