// Highlights (Pavel's backlog Q297, first user: the waypoint, 2026-11-14): a generic list of things the player should be able to find from far away, each drawn in the world as a column of
// light (src/render/highlights.ts). A highlight is {id, x, z, kind, colour}; the KIND decides the look (height, width, strength). Later users: villages, rock formations, ships. The column is
// NOT time dependent (a constant glow; any animation uses the renderer's private timer, never the day clock). Pure: no engine, no DOM.
import type { Waypoint } from './waypoint.ts'

/** What is highlighted. Only 'waypoint' has a user so far; the others have a look ready (Q297). */
export type HighlightKind = 'waypoint' | 'village' | 'rock' | 'ship'
export interface Highlight {
  id: string
  x: number
  z: number
  kind: HighlightKind
  /** RGB 0..1 of the glow. */
  colour: readonly [number, number, number]
}

export interface HighlightStyle {
  colour: readonly [number, number, number]
  /** Column height above the ground (m). */
  height: number
  /** Width of the wide faint ribbon at the foot (m); the bright core is 0.3 of it. */
  width: number
  /** Overall brightness 0..1. */
  strength: number
}
/** The look of each kind: the waypoint is a tall cyan-green column (distinct from the yellow lighthouse beam). */
export const HIGHLIGHT_STYLE: Record<HighlightKind, HighlightStyle> = {
  waypoint: { colour: [0.25, 1, 0.8], height: 200, width: 9, strength: 1 },
  village: { colour: [1, 0.7, 0.3], height: 120, width: 6, strength: 0.8 },
  rock: { colour: [1, 0.55, 0.4], height: 120, width: 6, strength: 0.8 },
  ship: { colour: [0.5, 0.75, 1], height: 90, width: 4, strength: 0.8 },
}

/** What is highlighted now: the waypoint (when set). Later: found villages, rock formations, ships. */
export function buildHighlights(src: { waypoint?: Waypoint | null }): Highlight[] {
  const out: Highlight[] = []
  if (src.waypoint) out.push({ id: 'waypoint', x: src.waypoint.x, z: src.waypoint.z, kind: 'waypoint', colour: HIGHLIGHT_STYLE.waypoint.colour })
  return out
}

/** Which drawings a highlight at `distance` gets: the world column up to the fog's END (the fog eats it progressively from `fogStart`), and the far beacon on the sky sphere from `fogStart` on, fading IN across the fog band so one takes over smoothly from the other (`far` 0..1). */
export function highlightBlend(distance: number, fogStart: number, fogEnd: number): { column: boolean; far: number } {
  const band = Math.max(1, fogEnd - fogStart)
  return { column: distance < fogEnd, far: Math.max(0, Math.min(1, (distance - fogStart) / band)) }
}

/** The far beacon stays at full strength to `full` m, fades to nothing at `none` m (the world is 1536 m across: nothing in it is farther than 2200 m). */
export const FAR_FULL = 1800, FAR_NONE = 4000
export const farFade = (distance: number): number => Math.max(0, Math.min(1, (FAR_NONE - distance) / (FAR_NONE - FAR_FULL)))

/** Dust dims the far beacon like the lighthouse beacons (`dim` = TUNING.dust.beaconDim, `dust` 0..1). */
export const dustDim = (dust: number, dim: number): number => 1 - dim * Math.max(0, Math.min(1, dust))
