// Q497, the cannons' zones on the sand as plain numbers, PURE (no engine, no DOM): the vertices, per-vertex alpha and triangles of ONE mesh per ship (src/render/cannonZones.ts turns them into a LittleJS mesh and draws it in one call). The zone is a smooth gradient fan on each side
// (the fill: brightest broadside and near, fading toward the angle limits and the range) with a crisp outline (the two straight limit lines and the arc at the range); the wedges ahead and astern are empty and nothing lies past the range. The points are in the ship's own frame
// (x to starboard, z astern, the bow at -z) so the drawn mesh turns and moves with the ship exactly; only the ground height is baked in (taken at the pose it was built at), which is why `zoneStale` asks for a rebuild after a short way or turn.
import { TUNING } from './tuning.ts'
import { broadside, cannonZone, rangeFactor, wrapAngle } from './fightGeometry.ts'

/** The fill's radial step (m) and angular step (rad); how far (m) above the ground the fill and the outline float; the outline's half width (m); the ring nearest the ship (m); the outline's alpha. */
export const RING = 6, STEP = 0.075, LIFT = 0.2, OUT_LIFT = 0.3, EDGE = 0.35, INNER = 3, OUT_ALPHA = 0.95
/** A built zone mesh is rebuilt (for the ground heights) after the ship moved this far (m) or turned this far (rad). */
export const MOVE_STEP = 1.5, TURN_STEP = 0.04

export interface ZoneData {
  /** x, y, z per vertex: x / z in the ship's frame (x to starboard, bow at -z), y = the ground height + lift in the world. */
  points: number[]
  /** One alpha per vertex (the colour is the caller's). */
  alpha: number[]
  /** Triangles over the points, three per triangle, counter clockwise seen from above (every one faces up); the fill's first, the outline's after. */
  indices: number[]
}
/** `allRound` (Q772 S3b, the pirate base): the zone is the whole disc round the pose (no bow or stern wedge, no limit lines). */
export interface ZonePose { x: number; z: number; heading: number; allRound?: boolean }

/** Builds the zone of a ship at `pose`; `base` = the fill's strongest alpha (the player's brighter than a pirate's); `ground(x, z)` = the ground height in the world. */
export function buildZone(pose: ZonePose, base: number, ground: (x: number, z: number) => number): ZoneData {
  const Z = cannonZone(), W = TUNING.battle.cannon, lo = pose.allRound ? 0 : Z.minOffBow, hi = pose.allRound ? Math.PI : Math.PI - Z.minOffStern, nA = Math.max(2, Math.ceil((hi - lo) / STEP)), nR = Math.max(2, Math.ceil(Z.range / RING))
  const fx = -Math.sin(pose.heading), fz = -Math.cos(pose.heading), rx = Math.cos(pose.heading), rz = -Math.sin(pose.heading)
  const points: number[] = [], alpha: number[] = [], indices: number[] = []
  /** One triangle, wound counter clockwise seen from above (the engine lights the side it calls the front: wound the other way the zone would be lit from below, dark). */
  const tri = (a: number, b: number, c: number): void => {
    const up = (points[3 * b + 2]! - points[3 * a + 2]!) * (points[3 * c]! - points[3 * a]!) - (points[3 * b]! - points[3 * a]!) * (points[3 * c + 2]! - points[3 * a + 2]!)
    if (up >= 0) indices.push(a, b, c); else indices.push(a, c, b)
  }
  /** A vertex at bearing `th` (+ = starboard) and range `r`, `lift` above the ground; returns its index. */
  const vertex = (th: number, r: number, lift: number, a: number): number => {
    const s = Math.sin(th), c = Math.cos(th), x = pose.x + (fx * c + rx * s) * r, z = pose.z + (fz * c + rz * s) * r
    points.push(s * r, ground(x, z) + lift, -c * r); alpha.push(a)
    return alpha.length - 1
  }
  for (const side of [1, -1]) {
    const at = (i: number, j: number): number => i * (nA + 1) + j, first = alpha.length
    for (let i = 0; i <= nR; i++) {
      const r = INNER + (Z.range - INNER) * i / nR
      for (let j = 0; j <= nA; j++) { const th = side * (lo + (hi - lo) * j / nA); vertex(th, r, LIFT, base * (pose.allRound ? 0.75 : 0.2 + 0.8 * broadside(th)) * (0.3 + 0.7 * rangeFactor(r, W))) }
    }
    for (let i = 0; i < nR; i++) for (let j = 0; j < nA; j++) {
      const a = first + at(i, j), b = first + at(i + 1, j), c = first + at(i + 1, j + 1), d = first + at(i, j + 1)
      tri(a, b, c); tri(a, c, d)
    }
  }
  const quad = (a: number, b: number, c: number, d: number): void => { tri(a, b, c); tri(a, c, d) }
  for (const side of [1, -1]) {
    if (!pose.allRound) for (const th of [side * lo, side * hi]) { // the two straight limit lines, as thin ground-following quads
      const s = Math.sin(th), c = Math.cos(th), nx = c * EDGE, nz = s * EDGE // (the line's sideways step, in the ship's frame)
      const p = (r: number, k: number): number => {
        const lx = s * r + nx * k, lz = -c * r + nz * k, x = pose.x + rx * lx - fx * lz, z = pose.z + rz * lx - fz * lz
        points.push(lx, ground(x, z) + OUT_LIFT, lz); alpha.push(OUT_ALPHA)
        return alpha.length - 1
      }
      for (let i = 0; i < nR; i++) {
        const r0 = INNER + (Z.range - INNER) * i / nR, r1 = INNER + (Z.range - INNER) * (i + 1) / nR
        const a = p(r0, -1), b = p(r1, -1), cc = p(r1, 1), d = p(r0, 1)
        quad(a, b, cc, d)
      }
    }
    for (let j = 0; j < nA; j++) { // the arc at the range
      const t0 = side * (lo + (hi - lo) * j / nA), t1 = side * (lo + (hi - lo) * (j + 1) / nA)
      quad(vertex(t0, Z.range - EDGE, OUT_LIFT, OUT_ALPHA), vertex(t0, Z.range, OUT_LIFT, OUT_ALPHA), vertex(t1, Z.range, OUT_LIFT, OUT_ALPHA), vertex(t1, Z.range - EDGE, OUT_LIFT, OUT_ALPHA))
    }
  }
  return { points, alpha, indices }
}

/** Has the ship moved or turned enough since the zone was built that its ground heights are out of date? (The mesh itself follows the ship's pose every frame.) */
export const zoneStale = (built: ZonePose, now: ZonePose): boolean => !!built.allRound !== !!now.allRound || Math.hypot(now.x - built.x, now.z - built.z) > MOVE_STEP || Math.abs(wrapAngle(now.heading - built.heading)) > TURN_STEP
