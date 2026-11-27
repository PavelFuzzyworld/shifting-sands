// Highlights (Pavel's backlog Q297, first user: the waypoint, 2026-11-14): a generic list of things the player should be able to find from far away, each drawn in the world as a column of
// light (src/render/highlights.ts). A highlight is {id, x, z, kind, colour}; the KIND decides the look (height, width, strength). Later users: villages, rock formations, ships. The column is
// NOT time dependent (a constant glow; any animation uses the renderer's private timer, never the day clock). Pure: no engine, no DOM.
import type { Waypoint } from './waypoint.ts'
import type { ColliderHash } from './collision.ts'
import { sightHidden } from './lighthouses.ts'

/** What is highlighted. Only 'waypoint' has a user so far; the others have a look ready (Q297). */
export type HighlightKind = 'waypoint' | 'village' | 'rock' | 'ship' | 'raceMark'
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
  raceMark: { colour: [1, 0.82, 0.2], height: 70, width: 5, strength: 0.9 }, // Q239: the next mark of a race in progress (gold; the player's own waypoint is left alone)
}

/** What is highlighted now: the waypoint (when set). Later: found villages, rock formations, ships. */
export function buildHighlights(src: { waypoint?: Waypoint | null; /** Q239: the next mark (or gate) of the race in progress. */ raceMark?: { x: number; z: number } | null }): Highlight[] {
  const out: Highlight[] = []
  if (src.waypoint) out.push({ id: 'waypoint', x: src.waypoint.x, z: src.waypoint.z, kind: 'waypoint', colour: HIGHLIGHT_STYLE.waypoint.colour })
  if (src.raceMark) out.push({ id: 'raceMark', x: src.raceMark.x, z: src.raceMark.z, kind: 'raceMark', colour: HIGHLIGHT_STYLE.raceMark.colour })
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

/** How many halvings the far beacon's line of sight makes between a hidden and a seen height (200 m / 2^7: about 1.6 m). */
export const SIGHT_HALVINGS = 7
/** The foot is tried this far up (m): a ray ending on the sand grazes the ground's 0.5 m band. */
export const SIGHT_FOOT = 2
/**
 * The far beacon is drawn on the sky sphere, which depth cannot hide, so a line of sight decides (Pavel 2026-11-25: the waypoint showed through a village between it and the ship; the lighthouses' technique).
 * Returns the lowest share (0..1) of the column's height seen from the camera, or undefined when even the top is hidden. What hides a beam (the ground, walls, rocks; `sightHidden`: the ground, mesas and,
 * with `hash`, village walls, houses, towers and big rocks) only ever hides it from the bottom up, so: the foot seen = all of it (one march, the usual case); the top hidden = none; else halve the gap
 * SIGHT_HALVINGS times. Everything drawn counts, however far: past the fog's end a mesa is still drawn as a flat fog-coloured shape against the sky. Pure.
 */
export function beamVisibleFrom(seed: number, cx: number, cy: number, cz: number, h: { x: number; z: number }, foot: number, height: number, hash?: ColliderHash): number | undefined {
  const hidden = (y: number): boolean => sightHidden(seed, cx, cy, cz, { x: h.x, y: foot + y, z: h.z }, hash)
  if (!hidden(SIGHT_FOOT)) return 0
  if (hidden(height)) return undefined
  let lo = SIGHT_FOOT, hi = height // lo hidden, hi seen
  for (let i = 0; i < SIGHT_HALVINGS; i++) { const mid = (lo + hi) / 2; if (hidden(mid)) lo = mid; else hi = mid }
  return hi / height
}
