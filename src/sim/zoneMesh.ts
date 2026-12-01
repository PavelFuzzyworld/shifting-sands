// Q497 / Q828, the cannons' zones on the sand as LINES, PURE (no engine, no DOM): the vertices, per-vertex alpha and triangles of ONE mesh per ship (src/render/cannonZones.ts turns them into a LittleJS mesh and draws it in one call).
// Q828 (Pavel 2026-11-30: "the red/yellow fields cause a lot of flickering when things are moving ... replace the fill with lines ... at the points where the statistics change"): NO FILL any more. The zone is drawn as thin ribbons lying on the ground,
// each a fixed height above it: a solid outline (the two straight limit lines and the arc at the range, the heavy lines) and the contour lines where the hit chance steps (the arcs where the range factor has fallen to 0.8 and 0.6, and the dashed
// spokes at the bearings where the end-on factor has fallen to 0.9 and 0.8, both mirrored astern), so inside a line the chance is at least that share of its best. The points are in the ship's own frame (x to starboard, z astern, the bow at -z)
// so the drawn mesh turns and moves with the ship exactly; only the ground height is baked in (taken at the pose it was built at, at the line's centre, plus LIFT), which is why `zoneStale` asks for a rebuild after a short way or turn.
import { TUNING } from './tuning.ts'
import { cannonZone, endOnFactor, rangeFactor, wrapAngle } from './fightGeometry.ts'

/** How far (m) the lines float above the ground (the dunes' slope across a ribbon and the drift since the last rebuild stay under it: a line never sinks into the sand); the heavy and the step lines' half widths (m); their alphas; the spoke's dash and gap (m); the nearest the spokes start to the ship (m); the sampling step along a line (m). */
export const LIFT = 0.7, HEAVY = 0.5, STEP_W = 0.3, HEAVY_ALPHA = 0.95, STEP_ALPHA = 0.7, DASH = 3, GAP = 3, SPOKE_FROM = 6, SAMPLE = 2.5
/** The range factor levels the contour arcs are drawn at (the outer limit and the start of the fall-off are always drawn), and the end-on factor levels of the spokes. */
export const RANGE_LEVELS = [0.8, 0.6], END_ON_LEVELS = [0.9, 0.8]
/** A built zone mesh is rebuilt (for the ground heights) after the ship moved this far (m) or turned this far (rad): (the lift and the 2.5 m sampling hide the rest). */
export const MOVE_STEP = 0.5, TURN_STEP = 0.03

export interface ZoneData {
  /** x, y, z per vertex: x / z in the ship's frame (x to starboard, bow at -z), y = the ground height + LIFT in the world. */
  points: number[]
  /** One alpha per vertex (the colour is the caller's). */
  alpha: number[]
  /** Triangles over the points, three per triangle, counter clockwise seen from above (every one faces up). */
  indices: number[]
}
/** `allRound` (Q772 S3b, the pirate base): the zone is the whole disc round the pose (no bow or stern wedge, no limit lines). */
export interface ZonePose { x: number; z: number; heading: number; allRound?: boolean }

/** The radii (m) of the arcs: the start of the fall-off (`near`, where the range factor leaves 1), where it has fallen to each of RANGE_LEVELS, and the range (the outer limit, last). The range factor is linear in between, so these are exact. */
export function rangeBands(): number[] {
  const W = TUNING.battle.cannon
  return [W.near, ...RANGE_LEVELS.map((f) => W.near + (1 - f) / (1 - W.farMul) * (W.max - W.near)), W.max]
}
/** The bearings off the bow (rad, 0..PI, ascending) of the straight lines: the two limits (first and last) and, between, where the end-on factor has fallen to each of END_ON_LEVELS, both ahead (from the bow) and astern. */
export function bearingBands(allRound = false): number[] {
  const Z = cannonZone(), E = TUNING.battle.endOn, lo = allRound ? 0 : Z.minOffBow, hi = allRound ? Math.PI : Math.PI - Z.minOffStern
  const mid = END_ON_LEVELS.map((f) => Math.asin(Math.min(1, Math.max(0, 1 - (1 - f) / E)))).filter((b) => b > lo + 0.02 && b < Math.PI / 2 - 0.02)
  const ahead = mid.sort((a, b) => a - b), astern = ahead.map((b) => Math.PI - b).reverse()
  return allRound ? [] : [lo, ...ahead, ...astern, hi]
}

/** Builds the zone's lines for a ship at `pose`; `base` = the alpha scale (the player's brighter than a pirate's); `ground(x, z)` = the ground height in the world. */
export function buildZone(pose: ZonePose, base: number, ground: (x: number, z: number) => number): ZoneData {
  const Z = cannonZone(), lo = pose.allRound ? 0 : Z.minOffBow, hi = pose.allRound ? Math.PI : Math.PI - Z.minOffStern, radii = rangeBands(), bearings = bearingBands(pose.allRound)
  const fx = -Math.sin(pose.heading), fz = -Math.cos(pose.heading), rx = Math.cos(pose.heading), rz = -Math.sin(pose.heading)
  const points: number[] = [], alpha: number[] = [], indices: number[] = []
  const k = Math.min(1, base / 0.4) // (the player's alpha scale is 0.4: full; a pirate's 0.3: a little dimmer)
  /** One triangle, wound counter clockwise seen from above (the engine lights the side it calls the front). */
  const tri = (a: number, b: number, c: number): void => {
    const up = (points[3 * b + 2]! - points[3 * a + 2]!) * (points[3 * c]! - points[3 * a]!) - (points[3 * b]! - points[3 * a]!) * (points[3 * c + 2]! - points[3 * a + 2]!)
    if (up >= 0) indices.push(a, b, c); else indices.push(a, c, b)
  }
  /** A ribbon `hw` half wide along the polyline `line` (ship-frame x, z pairs), floating LIFT above the ground at each centre point. */
  const ribbon = (line: ReadonlyArray<readonly [number, number]>, hw: number, a: number): void => {
    let prev = -1
    for (let i = 0; i < line.length; i++) {
      const [px, pz] = line[i]!, [ax, az] = line[Math.max(0, i - 1)]!, [bx, bz] = line[Math.min(line.length - 1, i + 1)]!, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1, nx = -dz / len * hw, nz = dx / len * hw
      const h = ground(pose.x + rx * px - fx * pz, pose.z + rz * px - fz * pz) + LIFT, first = alpha.length
      points.push(px + nx, h, pz + nz, px - nx, h, pz - nz); alpha.push(a, a)
      if (prev >= 0) { tri(prev, prev + 1, first + 1); tri(prev, first + 1, first) }
      prev = first
    }
  }
  /** The arc at range `r` between bearings `t0` and `t1` (rad off the bow, + = starboard). */
  const arc = (r: number, t0: number, t1: number, hw: number, a: number): void => {
    const n = Math.max(2, Math.ceil(Math.abs(t1 - t0) * r / SAMPLE)), line: Array<[number, number]> = []
    for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n; line.push([Math.sin(t) * r, -Math.cos(t) * r]) }
    ribbon(line, hw, a)
  }
  /** The straight line at bearing `t` from range `r0` to `r1`, solid or dashed. */
  const spoke = (t: number, r0: number, r1: number, hw: number, a: number, dashed: boolean): void => {
    const s = Math.sin(t), c = Math.cos(t), seg = (u0: number, u1: number): void => {
      const n = Math.max(1, Math.ceil((u1 - u0) / SAMPLE)), line: Array<[number, number]> = []
      for (let i = 0; i <= n; i++) { const r = u0 + (u1 - u0) * i / n; line.push([s * r, -c * r]) }
      ribbon(line, hw, a)
    }
    if (!dashed) { seg(r0, r1); return }
    for (let u = r0; u < r1 - 0.5; u += DASH + GAP) seg(u, Math.min(r1, u + DASH))
  }
  const outer = radii[radii.length - 1]!
  for (const side of [1, -1]) {
    arc(outer, side * lo, side * hi, HEAVY, HEAVY_ALPHA * k) // the range: the heavy outer limit
    for (const r of radii.slice(0, -1)) arc(r, side * lo, side * hi, STEP_W, STEP_ALPHA * k) // where the range factor steps
    if (pose.allRound) continue
    bearings.forEach((b, i) => { // the limits (heavy) and the end-on steps (dashed)
      const limit = i === 0 || i === bearings.length - 1
      spoke(side * b, SPOKE_FROM, outer, limit ? HEAVY : STEP_W, (limit ? HEAVY_ALPHA : STEP_ALPHA) * k, !limit)
    })
  }
  return { points, alpha, indices }
}

/** The hit chance share the lines stand for: at range `r` the range factor, at `bearing` the end-on factor (used to check the bands against the odds). */
export const bandFactor = (r: number, bearing: number): number => rangeFactor(r, TUNING.battle.cannon) * endOnFactor(bearing)

/** Has the ship moved or turned enough since the zone was built that its ground heights are out of date? (The mesh itself follows the ship's pose every frame.) */
export const zoneStale = (built: ZonePose, now: ZonePose): boolean => !!built.allRound !== !!now.allRound || Math.hypot(now.x - built.x, now.z - built.z) > MOVE_STEP || Math.abs(wrapAngle(now.heading - built.heading)) > TURN_STEP
