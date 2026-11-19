// PLACEHOLDER TEXT (Q304, Q439): the words of the moving dust storms (src/sim/storms.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{dir}` is filled by `stormText` (a compass word: DIR_WORDS). The logic only ever picks ids.
export type StormTextId = 'coming' | 'here' | 'debugComing' | 'debugHere' | 'debugOff'

export const STORM_TEXT: Record<StormTextId, string> = {
  coming: 'A dust storm is coming from the {dir}',
  here: 'A dust storm is upon you',
  debugComing: 'Debug: dust storm coming',
  debugHere: 'Debug: dust storm on top of you',
  debugOff: 'Debug: no dust storms here',
}

/** The 8 compass points (compass8 in src/sim/waypoint.ts) as words. */
export const DIR_WORDS: Record<string, string> = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' }

export const stormText = (id: StormTextId, v: { dir?: string } = {}): string => STORM_TEXT[id].replace('{dir}', DIR_WORDS[v.dir ?? ''] ?? v.dir ?? '')
