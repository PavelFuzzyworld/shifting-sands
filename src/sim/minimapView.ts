// The minimap's maths (Q212): the range modes and how they cycle, the world <-> disc transforms, the rotation (heading up by default, north up as a setting),
// the rim point of "N", where the disc goes on a desktop screen (top left, Q328), and the rule for when the cached snapshot must be redrawn. Pure: the drawing is src/ui/minimap.ts,
// the touch placement is src/input/touch.ts (touchMinimapRect).
// Orientation as in the world map: north is -z (up on a north-up disc), east is +x; a ship with heading psi faces (-sin psi, -cos psi).
import { TUNING } from './tuning.ts'
import { hudLayout } from './hudLayout.ts'

export type MinimapMode = 'off' | 'near' | 'mid' | 'far'
export const MINIMAP_MODES: readonly MinimapMode[] = ['off', 'near', 'mid', 'far']
export const DEFAULT_MINIMAP_MODE: MinimapMode = 'mid'

/** Keyboard V (and the pause-menu row; the pad's D-pad right until Q346): near -> mid -> far -> off -> near. */
export const nextMinimapMode = (m: MinimapMode): MinimapMode => (m === 'near' ? 'mid' : m === 'mid' ? 'far' : m === 'far' ? 'off' : 'near')
/** Touch tap on the disc: near -> mid -> far -> near (never off; the pause menu switches it off). */
export const nextTapMode = (m: MinimapMode): MinimapMode => (m === 'near' ? 'mid' : m === 'mid' ? 'far' : 'near')
/** Pause menu value row: off, near, mid, far, wrapping; `dir` -1 or +1. */
export const stepMinimapMode = (m: MinimapMode, dir: number): MinimapMode => MINIMAP_MODES[(MINIMAP_MODES.indexOf(m) + Math.sign(dir) + MINIMAP_MODES.length) % MINIMAP_MODES.length]!
/** Anything that is not one of the four words (old saves, garbage) gives the default. */
export const parseMinimapMode = (v: unknown): MinimapMode => (MINIMAP_MODES.includes(v as MinimapMode) ? (v as MinimapMode) : DEFAULT_MINIMAP_MODE)

/** Metres from the centre to the rim (0 = off). */
export const rangeOf = (m: MinimapMode): number => (m === 'off' ? 0 : TUNING.minimap.ranges[m])

/** The angle (rad) the north-up world is turned clockwise on screen: the heading puts the bow straight up (canvas rotate(a): (x, y) -> (x cos a - y sin a, x sin a + y cos a); the forward vector (-sin h, -cos h) lands on (0, -1) when a = h). North up: 0. */
export const rotationOf = (heading: number, northUp: boolean): number => (northUp ? 0 : heading)

/** World point -> offset (px) from the disc's centre, for a disc showing `range` m out to its radius `R` px, centred on the player (px, pz), turned by `theta`. */
export function worldToMini(x: number, z: number, px: number, pz: number, theta: number, R: number, range: number): [number, number] {
  const s = R / range, dx = (x - px) * s, dz = (z - pz) * s, c = Math.cos(theta), n = Math.sin(theta)
  return [dx * c - dz * n, dx * n + dz * c]
}
/** The inverse of worldToMini. */
export function miniToWorld(mx: number, my: number, px: number, pz: number, theta: number, R: number, range: number): [number, number] {
  const s = range / R, c = Math.cos(theta), n = Math.sin(theta)
  return [px + (mx * c + my * n) * s, pz + (-mx * n + my * c) * s]
}
/** Where north is on the rim: the centre (cx, cy) plus the rim direction of world (0, -1) after the rotation `theta`. */
export const rimPoint = (cx: number, cy: number, R: number, theta: number): [number, number] => [cx + Math.sin(theta) * R, cy - Math.cos(theta) * R]

export interface MinimapRect { cx: number; cy: number; r: number }
/** Desktop (Q328): the disc at the top left, radius 0.13 H up to 100 x k px (150 px at 1080 p; at least 70); with the debug text on it moves to the top right. A wrapper over src/sim/hudLayout.ts. */
export const desktopMinimapRect = (W: number, H: number, debug = false): MinimapRect => hudLayout(W, H, { debug }).minimap

/** Q275: the position readout's two lines: where the ship is (whole metres, x east and z south as in the world map) and the seed, e.g. `x -194  z 164` and `seed 32`. */
/** A place as the player reads it (Pavel, 2026-11-18: "rename x/z ... more colloquial ... only positive numbers"): metres EAST and NORTH of the world's south-west corner,
 *  so both run 0 .. world size and grow the way the map reads (east = right, north = up; world z grows southward). "E 1150  N 820". */
export function placeText(x: number, z: number): string {
  const half = TUNING.world.size / 2, e = Math.max(0, Math.round(x + half)), n = Math.max(0, Math.round(half - z))
  return `E ${e}  N ${n}`
}
export const positionLine = (x: number, z: number): string => placeText(x, z) // (2026-11-21, Pavel: the range and the seed are no longer written on the minimap)

/** What the cached snapshot was drawn for. */
export interface SnapshotKey { range: number; fog: number; found: number; x: number; z: number; t: number }
/** True when the snapshot (a north-up picture centred on the ship at the time it was drawn) must be redrawn: none yet; the range or the found villages changed (at once); or the refresh interval has passed AND the explored cells changed or the ship moved more than 0.15 R px since (the live frame offsets the picture by the ship's movement, so it only needs to catch up). */
export function needsSnapshot(prev: SnapshotKey | undefined, cur: SnapshotKey): boolean {
  if (!prev || prev.range !== cur.range || prev.found !== cur.found) return true
  if (cur.t - prev.t < 1 / TUNING.minimap.refreshHz) return false
  return prev.fog !== cur.fog || Math.hypot(cur.x - prev.x, cur.z - prev.z) > 0.15 * cur.range
}

/** Q-stranded: whether a minimap point (px from the disc centre, from worldToMini) lies inside the disc, `margin` px short of the rim (stranded sailors are not pointed at on the rim). */
export function insideDisc(mx: number, my: number, r: number, margin = 8): boolean {
  return Math.hypot(mx, my) < r - margin
}

/** How strongly the ghost's minimap mark shows, 0..1: the ghost's own alpha (0..TUNING.ghost.alpha) as a share of its top alpha; 0 (no mark) where the ship view hides it too (alpha <= 0.002). */
export const ghostMarkStrength = (alpha: number): number => (alpha <= 0.002 ? 0 : Math.min(1, alpha / TUNING.ghost.alpha))
