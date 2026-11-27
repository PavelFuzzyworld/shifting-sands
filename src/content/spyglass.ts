// PLACEHOLDER TEXT (Q304, Q677): the spyglass (src/sim/spyglass.ts, src/ui/spyglass.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` = a number (the zoom, or the distance in metres), `{what}` = the name of the thing in the middle.
import { SKILL_NAMES } from './skills.ts'

export type GlassTextId = 'touchGlass' | 'touchBack' | 'touchPhoto' | 'zoom' | 'subjPirate' | 'subjPirateSmall' | 'subjPirateMedium' | 'subjPirateLarge' | 'nameLine'
export const GLASS_TEXT: Record<GlassTextId, string> = {
  touchGlass: 'Glass', // the touch button that opens the spyglass
  touchBack: 'Back', // ... and the same button while it is open
  touchPhoto: 'Photo', // the touch button that takes the photo (Q678; only with Harold's camera)
  zoom: '{n}x', // the magnification, at the circle's lower right
  subjPirate: 'a pirate ship',
  subjPirateSmall: 'a small pirate ship', // (Q342, Pavel 2026-11-27: one generic photo entry per pirate size)
  subjPirateMedium: 'a medium pirate ship',
  subjPirateLarge: 'a large pirate ship',
  nameLine: '{what} · {n} m', // the name of what is in the middle, and how far away it is
}
export const glassText = (id: GlassTextId, v: { n?: number; what?: string } = {}): string => GLASS_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{what}', v.what ?? '')

/** A pirate crew's skills on one line: 'Pilot 3 · Fighter 1 · Engineer 2'. */
export const glassCrewLine = (c: { pilot: number; fighter: number; engineer: number }): string => `${SKILL_NAMES.pilot} ${c.pilot} · ${SKILL_NAMES.fighter} ${c.fighter} · ${SKILL_NAMES.engineer} ${c.engineer}`
