// The slow tier of the tests: SOAK=1 npx vitest run runs the long soaks (many seeds, many minutes of train steering). Without it the same tests run SHORT versions that still
// assert the same things (never stop, never sink in view, never touch anything solid) on fewer seeds and shorter runs. See README "Testing" and decisions.md.
export const SOAK = !!process.env.SOAK && process.env.SOAK !== '0'
/** `full` under SOAK, else `quick`. */
export const tier = <T>(quick: T, full: T): T => (SOAK ? full : quick)
