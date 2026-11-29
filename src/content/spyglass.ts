// THE WORDS ARE IN src/content/text/en/spyglass.yaml (Q776): the spyglass (src/sim/spyglass.ts, src/ui/spyglass.ts) (Q677).
// `{n}` = a number (the zoom, or the distance in metres), `{what}` = the name of the thing in the middle.
import { SKILL_NAMES } from './skills.ts'
import EN from './text/en.gen.ts'

export type GlassTextId = 'touchGlass' | 'touchBack' | 'touchPhoto' | 'zoom' | 'subjPirate' | 'subjPirateSmall' | 'subjPirateMedium' | 'subjPirateLarge' | 'nameLine'
export const GLASS_TEXT: Record<GlassTextId, string> = EN.spyglass
export const glassText = (id: GlassTextId, v: { n?: number; what?: string } = {}): string => GLASS_TEXT[id].replaceAll('{n}', String(v.n ?? 0)).replaceAll('{what}', v.what ?? '')

/** A pirate crew's skills on one line: 'Pilot 3 · Fighter 1 · Engineer 2'. */
export const glassCrewLine = (c: { pilot: number; fighter: number; engineer: number }): string => `${SKILL_NAMES.pilot} ${c.pilot} · ${SKILL_NAMES.fighter} ${c.fighter} · ${SKILL_NAMES.engineer} ${c.engineer}`
