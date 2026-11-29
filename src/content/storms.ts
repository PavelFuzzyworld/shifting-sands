// THE WORDS ARE IN src/content/text/en/storms.yaml (Q776): the words of the moving dust storms (src/sim/storms.ts) (Q439).
// `{dir}` is filled by `stormText` (a compass word: DIR_WORDS). The logic only ever picks ids.
import EN from './text/en.gen.ts'
export type StormTextId = 'coming' | 'here' | 'debugComing' | 'debugHere' | 'debugOff' | 'debugTier'

export const STORM_TEXT: Record<StormTextId, string> = EN.storms.storm

/** Q558 S5 (Pavel, 2026-11-27: "the warning names the tier"): the four tiers' names as the messages say them ("A haboob is coming from the north-east"). Placeholders: Pavel rewrites. Keyed by src/sim/stormTiers.ts StormTier. */
export const TIER_NAME: Record<'squall' | 'dust' | 'haboob' | 'fury', string> = EN.storms.tierName

/** The 8 compass points (compass8 in src/sim/waypoint.ts) as words. */
export const DIR_WORDS: Record<string, string> = EN.storms.dirWords

export const stormText = (id: StormTextId, v: { dir?: string; tier?: 'squall' | 'dust' | 'haboob' | 'fury' } = {}): string => STORM_TEXT[id].replaceAll('{dir}', DIR_WORDS[v.dir ?? ''] ?? v.dir ?? '').replaceAll('{tier}', TIER_NAME[v.tier ?? 'dust'])
