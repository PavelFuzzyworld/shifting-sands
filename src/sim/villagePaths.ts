// Villager paths (Q274 slice 2): where a person walks between two spots of a village. A breadth-first search over a grid in the village's local frame (a across, b toward the gate and the sea),
// then string-pulled to a few straight segments (never across a collider's clearance or the ship's lane). Pure and deterministic; paths are cached per village and spot pair. Piers (kind 'dock' colliders) are walkable, the ship's lane is not.
import type { Collider } from './collision.ts'
import { TUNING } from './tuning.ts'
import type { Village } from './village.ts'
import type { Spot } from './villageSpots.ts'

export interface VillagePath {
  /** World [x, z] points from the first spot to the second. */
  pts: [number, number][]
  length: number
}

/** How close (m) to a collider's edge a person may stand at all (near a start or goal spot, where the clearance ring can be too crowded). */
const HAND = 0.2
/** The ship's lane outside the gate (Q338: the gate dock's lane runs along the wall beyond its quay, whose outer edge is 18.25 m out; local b > front + 18.3, any a): water, nobody walks there. (The pier out of the gate, a = 0, is walkable: it is a dock.) */
const LANE_A0 = -1e6, LANE_A1 = 1e6, LANE_OUT = 18.3
/** Walkers keep this far outside the lane rectangle (so rounding never puts a pose on its edge). */
const LANE_GAP = 0.1

/** Is world point (x, z) in the ship's lane outside the gate (water: nobody stands or walks there)? */
export const inShipLane = (v: Village, x: number, z: number): boolean => {
  const [a, b] = toLocal(v, frame(v), x, z)
  return a > LANE_A0 && a < LANE_A1 && b > v.front + LANE_OUT
}

/** The colliders a walker must keep clear of: everything solid except the dock pieces (people walk on piers) and moving ships. */
export const walkBlockers = (v: Village): Collider[] => v.colliders.filter(c => c.kind !== 'dock' && c.kind !== 'ship')

interface Frame { rx: number; rz: number }
const frame = (v: Village): Frame => ({ rx: -v.harbor[1], rz: v.harbor[0] })
const toLocal = (v: Village, f: Frame, x: number, z: number): [number, number] => {
  const dx = x - v.cx, dz = z - v.cz
  return [dx * f.rx + dz * f.rz, dx * v.harbor[0] + dz * v.harbor[1]]
}
const toWorld = (v: Village, f: Frame, a: number, b: number): [number, number] => [v.cx + a * f.rx + b * v.harbor[0], v.cz + a * f.rz + b * v.harbor[1]]

interface Grid { aMin: number; bMin: number; laneB: number; cell: number; clearance: number; cols: number; rows: number; blocked: Uint8Array; hard: Uint8Array; blockers: Collider[]; paths: Map<string, VillagePath> }
const grids = new WeakMap<Village, Grid>()
const gridOf = (v: Village): Grid => {
  const cell = TUNING.villagers.cell, clearance = TUNING.villagers.clearance
  const g = grids.get(v)
  if (g && g.cell === cell && g.clearance === clearance) return g
  const { aMin: A_MIN, aMax: A_MAX, bMin: B_MIN, bMax: B_MAX } = v.bounds, LANE_B = v.front + LANE_OUT // (the village's own box and lane: the legacy values are -20..20, -16..32 and 18)
  const cols = Math.round((A_MAX - A_MIN) / cell) + 1, rows = Math.round((B_MAX - B_MIN) / cell) + 1
  const blockers = walkBlockers(v), f = frame(v)
  const local = blockers.map(c => ({ c, p: toLocal(v, f, c.x, c.z) }))
  const blocked = new Uint8Array(cols * rows), hard = new Uint8Array(cols * rows) // hard: inside the collider itself (+ a hand's breadth); blocked: inside its clearance ring too
  for (let ib = 0; ib < rows; ib++) for (let ia = 0; ia < cols; ia++) {
    const a = A_MIN + ia * cell, b = B_MIN + ib * cell
    const lane = a >= LANE_A0 - LANE_GAP && a <= LANE_A1 + LANE_GAP && b > LANE_B - LANE_GAP
    let bad = lane, tight = lane
    for (let k = 0; k < local.length && !tight; k++) {
      const { c, p } = local[k]!, d2 = (a - p[0]) ** 2 + (b - p[1]) ** 2, r = c.r + clearance, h = c.r + HAND
      bad = bad || d2 < r * r
      tight = d2 < h * h
    }
    for (let k = 0; k < local.length && !bad; k++) {
      const { c, p } = local[k]!, r = c.r + clearance
      bad = (a - p[0]) ** 2 + (b - p[1]) ** 2 < r * r
    }
    if (bad) blocked[ib * cols + ia] = 1
    if (tight) hard[ib * cols + ia] = 1
  }
  const made: Grid = { aMin: A_MIN, bMin: B_MIN, laneB: LANE_B, cell, clearance, cols, rows, blocked, hard, blockers, paths: new Map() }
  grids.set(v, made)
  return made
}

/** Distance from point (px, pz) to the segment p-q. */
const distSeg = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}
/** Does the straight segment p-q keep its clearance from every blocker? An end already inside a blocker's clearance may only move away from it. */
const segmentClear = (blockers: readonly Collider[], clearance: number, p: [number, number], q: [number, number], lane: (p: [number, number], q: [number, number]) => boolean): boolean => {
  if (lane(p, q)) return false
  for (const c of blockers) {
    const need = c.r + clearance - 1e-6
    const d = distSeg(c.x, c.z, p[0], p[1], q[0], q[1])
    if (d >= need) continue
    if (d >= Math.min(Math.hypot(c.x - p[0], c.z - p[1]), Math.hypot(c.x - q[0], c.z - q[1])) - 1e-6) continue
    return false
  }
  return true
}

/** Does the local segment (a0, b0)-(a1, b1) enter the open lane rectangle (Liang-Barsky clip; the rectangle's edge itself is allowed), the rectangle grown by LANE_GAP? */
const laneHit = (laneB: number, a0: number, b0: number, a1: number, b1: number): boolean => {
  const lo = [LANE_A0 - LANE_GAP + 1e-6, laneB - LANE_GAP + 1e-6], hi = [LANE_A1 + LANE_GAP - 1e-6, 1e9], d = [a1 - a0, b1 - b0], o = [a0, b0]
  let t0 = 0, t1 = 1
  for (let k = 0; k < 2; k++) {
    if (Math.abs(d[k]!) < 1e-12) { if (o[k]! < lo[k]! || o[k]! > hi[k]!) return false; continue }
    let ta = (lo[k]! - o[k]!) / d[k]!, tb = (hi[k]! - o[k]!) / d[k]!
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb)
    if (t0 > t1) return false
  }
  return true
}

const NEIGH: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/** The walk from spot `from` to spot `to`: world points and the length in metres. Falls back to the straight line if the grid finds no way (it should not). */
export function pathBetween(v: Village, from: Spot, to: Spot): VillagePath {
  const g = gridOf(v)
  const key = `${from.id},${to.id}` // the cache lives in the village's grid (a village's identity is its object: two seeds can share a position)
  const hit = g.paths.get(key)
  if (hit) return hit
  const f = frame(v)
  const cellOf = (x: number, z: number): number => {
    const [a, b] = toLocal(v, f, x, z)
    const ia = Math.min(g.cols - 1, Math.max(0, Math.round((a - g.aMin) / g.cell))), ib = Math.min(g.rows - 1, Math.max(0, Math.round((b - g.bMin) / g.cell)))
    return ib * g.cols + ia
  }
  const s = cellOf(from.x, from.z), t = cellOf(to.x, to.z)
  const prev = new Int32Array(g.cols * g.rows).fill(-1)
  const queue = new Int32Array(g.cols * g.rows)
  let head = 0, tail = 0, found = s === t
  queue[tail++] = s; prev[s] = s
  const near = (i: number, j: number): boolean => Math.hypot((i % g.cols) - (j % g.cols), Math.floor(i / g.cols) - Math.floor(j / g.cols)) * g.cell <= 1.2
  // Open: clear of every clearance ring; or, within 1.2 m of the start or goal (the spot may sit in a crowded corner), clear of the colliders themselves.
  const open = (i: number): boolean => g.blocked[i] === 0 || i === s || i === t || (g.hard[i] === 0 && (near(i, s) || near(i, t)))
  while (head < tail && !found) {
    const cur = queue[head++]!, ca = cur % g.cols, cb = (cur - ca) / g.cols
    for (const [da, db] of NEIGH) {
      const na = ca + da, nb = cb + db
      if (na < 0 || nb < 0 || na >= g.cols || nb >= g.rows) continue
      const ni = nb * g.cols + na
      if (prev[ni] !== -1 || !open(ni)) continue
      if (da !== 0 && db !== 0 && (!open(cb * g.cols + na) || !open(nb * g.cols + ca))) continue // no cutting a blocked corner
      prev[ni] = cur; queue[tail++] = ni
      if (ni === t) { found = true; break }
    }
  }
  const raw: [number, number][] = [[from.x, from.z]]
  if (found && s !== t) {
    const cells: number[] = []
    for (let i = t; i !== s; i = prev[i]!) cells.push(i)
    cells.reverse()
    for (const i of cells.slice(0, -1)) { const ia = i % g.cols; raw.push(toWorld(v, f, g.aMin + ia * g.cell, g.bMin + (i - ia) / g.cols * g.cell)) }
  }
  raw.push([to.x, to.z])
  const lane = (p: [number, number], q: [number, number]): boolean => { const [a0, b0] = toLocal(v, f, p[0], p[1]), [a1, b1] = toLocal(v, f, q[0], q[1]); return laneHit(g.laneB, a0, b0, a1, b1) }
  // String pulling: keep a point only where the straight line from the last kept one to the next would hit something.
  const pts: [number, number][] = [raw[0]!]
  let anchor = raw[0]!
  for (let j = 1; j < raw.length - 1; j++) {
    if (!segmentClear(g.blockers, g.clearance, anchor, raw[j + 1]!, lane)) { pts.push(raw[j]!); anchor = raw[j]! }
  }
  pts.push(raw[raw.length - 1]!)
  let length = 0
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])
  const out = { pts, length }
  if (g.paths.size >= 512) g.paths.clear()
  g.paths.set(key, out)
  return out
}
