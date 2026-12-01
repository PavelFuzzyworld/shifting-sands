// The pirate line (Q518, Pavel 2026-11-20: "a line of patrolling largest pirate ships that goes from the west edge of the world to the south edge of the world, to isolate a rock village
// from the rest of the map", "block all npc boats from going into that region", "a perpetual sand storm here"). PURE DATA of the shipped world (seed 1, the one static world): the line is a fixed
// polyline from the west rim to the south rim through open water, found once with a shortest-path search over `isOpen` (routes.ts, on a 12 m grid: the narrow places leave no more than the island margin to spare) and then written down here; test/pirateLine.test.ts keeps it honest
// (every drivable point of it is open water, it ends on the two rims, the rock village at the south-west corner is on the cut-off side, no other village is). Other seeds have no line.
// The SIDE of the line toward the south-west corner is the CUT-OFF REGION. Three things use it: the line ships (below: pirateLarge bands that patrol a short beat each, src/sim/pirates.ts), the NPC boats (routes.ts `isOpenBoat`
// and the route planner keep out of it), and the perpetual dust storm (src/sim/storms.ts `region`: strength 0 on the line growing to 1 `STORM_EDGE` m inside it). This module imports nothing from the sim (routes.ts imports it).
import type { Leg } from './routes.ts'

/** The only seed with a line (the shipped world). */
export const LINE_SEED = 1
/** The world's half size (m): the rims are x = -HALF (west) and z = +HALF (south). Same as TUNING.world.size / 2 (a test keeps them equal; this module must not import the tuning, which imports the sim). */
export const HALF = 768
/** The line, west rim to south rim: the points are x, z in world metres (north is -z, east +x). Between its corners it is open water (`isOpen` with 4 m taken off its margins: the pirates steer with 6 m off), checked by the test. */
export const LINE_POLY: readonly (readonly [number, number])[] = [[-768, 294], [-582, 294], [-354, 294], [-330, 270], [-306, 270], [-270, 246], [-198, 246], [-162, 282], [-138, 330], [-138, 486], [-90, 534], [-66, 582], [-66, 768]]
/** The line ships (Claude's proposal, pending Pavel): the most metres between two neighbouring beats, each ship's beat (m, the stretch of line it sails to and fro), the gap kept at the two ends of the stretch the ships can sail. */
export const LINE_SHIPS = { spacing: 260, beat: 100, endPad: 40 }
/** Where the PLAYER can still sail (m from the centre): the rim's push starts 50 m inside the edge (TUNING.world.rimPushZone). Beyond it the cliffs shut the line's ends. */
export const DRIVE_LIMIT = HALF - 50
/** Where a pirate can sail (open water, `isOpen`, with 4 m to spare: the rim + 2 x the island margin from the edge, TUNING.world.rimWidth + 2 * TUNING.traffic.islandMargin): the line ships' beats lie inside it. */
export const SHIP_LIMIT = HALF - 90 - 24 - 4
/** NPC boats keep off the region from this far inside the line (so the line itself, where the line ships sail, stays open water for steering). */
export const NPC_BUFFER = 24
/** The storm's soft edge: strength 0 on the line, 1 at this depth (m) inside the region. */
export const STORM_EDGE = 60
/** The band id of the first line ship; ship k is `LINE_BAND_BASE + k` and has `route` -1 - k (no trade route). Above the large band's 1000 and every spawned band's index. */
export const LINE_BAND_BASE = 2000
export const isLineBand = (id: number): boolean => id >= LINE_BAND_BASE
/** A line ship that replaces a beaten one takes its band id + this (so the wreck and the fresh ship have their own ids, and their own fight dice): the id is LINE_BAND_BASE + generation x LINE_GEN + k, k < LINE_GEN. */
export const LINE_GEN = 100
/** The beat (the ship k) of a line band id. */
export const lineK = (id: number): number => (id - LINE_BAND_BASE) % LINE_GEN

type P2 = readonly [number, number]

export interface Region {
  /** The line (the cut-off region lies on its south-west side). */
  line: readonly P2[]
  /** The line's cumulative length at each point. */
  s: readonly number[]
  length: number
  /** The region's outline: the line, then the south-west corner of the world (closed). */
  polygon: readonly P2[]
  /** The bounding box of the polygon (a quick no). */
  box: { x0: number; z0: number; x1: number; z1: number }
}

function makeRegion(): Region {
  const line = LINE_POLY, s = [0]
  for (let i = 1; i < line.length; i++) s.push(s[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]))
  const polygon: P2[] = [...line, [-HALF, HALF]]
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
  for (const [x, z] of polygon) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z) }
  return { line, s, length: s[s.length - 1]!, polygon, box: { x0, z0, x1, z1 } }
}
const REGION = makeRegion()

/** The cut-off region of a seed (undefined: no line). */
export const cutOffRegion = (seed: number): Region | undefined => (seed === LINE_SEED ? REGION : undefined)

/** The point of the line `s` m from its west end (clamped). */
export function linePoint(r: Region, s: number): [number, number] {
  const out: [number, number] = [0, 0]
  linePointInto(r, s, out)
  return out
}
/** `linePoint` written into `out` (no allocation: the storm wall asks several times per puff, every frame). */
export function linePointInto(r: Region, s: number, out: [number, number]): void {
  const c = Math.max(0, Math.min(r.length, s))
  let i = 1
  while (i < r.s.length - 1 && r.s[i]! < c) i++
  const a = r.line[i - 1]!, b = r.line[i]!, span = r.s[i]! - r.s[i - 1]!, t = span > 0 ? (c - r.s[i - 1]!) / span : 0
  out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t
}

/** The nearest point of the line to (x, z): its distance, its `s` and the point. */
export function nearestOnLine(r: Region, x: number, z: number): { d: number; s: number; x: number; z: number } {
  let best = { d: Infinity, s: 0, x: 0, z: 0 }
  for (let i = 1; i < r.line.length; i++) {
    const a = r.line[i - 1]!, b = r.line[i]!, vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l2)) : 0
    const px = a[0] + vx * t, pz = a[1] + vz * t, d = Math.hypot(x - px, z - pz)
    if (d < best.d) best = { d, s: r.s[i - 1]! + Math.sqrt(l2) * t, x: px, z: pz }
  }
  return best
}

/** The distance (m) from (x, z) to the line, nothing allocated (`nearestOnLine` makes an object per call; the storm hide asks for every prop instance). */
export function lineDistance(r: Region, x: number, z: number): number {
  let best = Infinity
  for (let i = 1; i < r.line.length; i++) {
    const a = r.line[i - 1]!, b = r.line[i]!, vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l2)) : 0
    const dx = x - (a[0] + vx * t), dz = z - (a[1] + vz * t), d2 = dx * dx + dz * dz
    if (d2 < best) best = d2
  }
  return Math.sqrt(best)
}

/** Is (x, z) on the south-west side of the line (inside the region's outline)? */
export function inRegion(r: Region, x: number, z: number): boolean {
  const b = r.box
  if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false
  let inside = false
  const p = r.polygon
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]!, [xj, zj] = p[j]!
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** Q829 (Pavel 2026-11-30: the line ships attack only when the player is "ENTIRELY within the south-west storm", "not just sailing by"): is a hull of bounding radius `hull` m at (x, z) wholly inside the region, i.e. on its side of the line and no nearer to the line than `hull`? */
export function hullInRegion(r: Region, x: number, z: number, hull: number): boolean {
  return inRegion(r, x, z) && (hull <= 0 || lineDistance(r, x, z) >= hull)
}

/** How deep inside the region (x, z) is: metres from the line, positive inside, negative outside. */
export function regionDepth(r: Region, x: number, z: number): number {
  const d = nearestOnLine(r, x, z).d
  return inRegion(r, x, z) ? d : -d
}

/** The NPC boats' ban (routes.ts `isOpenBoat`): inside the region, `NPC_BUFFER` m past the line. */
export const inCutOff = (seed: number, x: number, z: number): boolean => {
  const r = cutOffRegion(seed)
  return !!r && regionDepth(r, x, z) > NPC_BUFFER
}

/** The perpetual storm's strength 0..1 at (x, z): 0 on or outside the line, 1 from `STORM_EDGE` m inside. */
export function regionStormStrength(r: Region, x: number, z: number): number {
  if (!inRegion(r, x, z)) return 0
  const t = Math.min(1, nearestOnLine(r, x, z).d / STORM_EDGE)
  return t * t * (3 - 2 * t)
}

// ---------- the line ships ----------

export interface LineShip {
  /** 0-based (the band is LINE_BAND_BASE + k). */
  k: number
  /** Metres from the west end of the line to the middle of its beat. */
  at: number
  /** Its beat as a leg (a polyline of the line), `LINE_SHIPS.beat` m long. */
  leg: Leg
}

/** The drivable stretch of the line, [a, b] metres from its west end (between the two rims' push zones for the player: `DRIVE_LIMIT`; for the ships: `SHIP_LIMIT`). */
export function drivableRange(r: Region = REGION, limit = DRIVE_LIMIT): [number, number] {
  let a = 0, b = r.length
  for (let s = 0; s <= r.length; s += 1) { const [x, z] = linePoint(r, s); if (Math.abs(x) <= limit && Math.abs(z) <= limit) { a = s; break } }
  for (let s = r.length; s >= 0; s -= 1) { const [x, z] = linePoint(r, s); if (Math.abs(x) <= limit && Math.abs(z) <= limit) { b = s; break } }
  return [a, b]
}

function sliceLeg(r: Region, a: number, b: number): Leg {
  const xs: number[] = [], zs: number[] = [], pa = linePoint(r, a)
  xs.push(pa[0]); zs.push(pa[1])
  for (let i = 1; i < r.line.length - 1; i++) if (r.s[i]! > a && r.s[i]! < b) { xs.push(r.line[i]![0]); zs.push(r.line[i]![1]) }
  const pb = linePoint(r, b)
  xs.push(pb[0]); zs.push(pb[1])
  const s = [0]
  for (let i = 1; i < xs.length; i++) s.push(s[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!))
  return { x: xs, z: zs, s, length: s[s.length - 1]! }
}

const cache = new Map<number, readonly LineShip[]>()
/**
 * The line's ships: N beats spread along the stretch the ships can sail, the first and last whole beat `endPad` / 10 m inside its ends, N the fewest that keep neighbouring beat centres at most `spacing` m apart. A point of the line
 * is then never farther than spacing / 2 + beat / 2 (about 150 m with the numbers above: 5 ships 203 m apart on the line's 1,155 m) from the nearest ship wherever the ships are in their beats, inside the pirates' notice range (`TUNING.pirates.detect`, 190). [] for a seed with no line.
 */
export function lineShips(seed: number): readonly LineShip[] {
  const r = cutOffRegion(seed)
  if (!r) return []
  let out = cache.get(seed)
  if (!out) {
    const K = LINE_SHIPS, [a, b] = drivableRange(r, SHIP_LIMIT), first = a + K.beat / 2 + K.endPad / 10, last = b - K.beat / 2 - K.endPad / 10
    const n = Math.max(2, Math.ceil((last - first) / K.spacing) + 1), list: LineShip[] = []
    for (let k = 0; k < n; k++) { const at = first + ((last - first) * k) / (n - 1); list.push({ k, at, leg: sliceLeg(r, at - K.beat / 2, at + K.beat / 2) }) }
    out = list
    cache.set(seed, out)
  }
  return out
}
