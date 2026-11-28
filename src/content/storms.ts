// PLACEHOLDER TEXT (Q304, Q439): the words of the moving dust storms (src/sim/storms.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{dir}` is filled by `stormText` (a compass word: DIR_WORDS). The logic only ever picks ids.
export type StormTextId = 'coming' | 'here' | 'debugComing' | 'debugHere' | 'debugOff' | 'debugTier'

export const STORM_TEXT: Record<StormTextId, string> = {
  coming: 'A {tier} is coming from the {dir}',
  here: 'A {tier} is upon you',
  debugComing: 'Debug: {tier} coming',
  debugHere: 'Debug: {tier} on top of you',
  debugOff: 'Debug: no dust storms here',
  debugTier: 'Debug: storms from the key are now: {tier}',
}

/** Q558 S5 (Pavel, 2026-11-27: "the warning names the tier"): the four tiers' names as the messages say them ("A haboob is coming from the north-east"). Placeholders: Pavel rewrites. Keyed by src/sim/stormTiers.ts StormTier. */
export const TIER_NAME: Record<'squall' | 'dust' | 'haboob' | 'fury', string> = { squall: 'squall', dust: 'dust storm', haboob: 'haboob', fury: 'Fury' }

/** The 8 compass points (compass8 in src/sim/waypoint.ts) as words. */
export const DIR_WORDS: Record<string, string> = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' }

export const stormText = (id: StormTextId, v: { dir?: string; tier?: 'squall' | 'dust' | 'haboob' | 'fury' } = {}): string => STORM_TEXT[id].replace('{dir}', DIR_WORDS[v.dir ?? ''] ?? v.dir ?? '').replace('{tier}', TIER_NAME[v.tier ?? 'dust'])
