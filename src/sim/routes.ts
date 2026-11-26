// Trade routes (Q213 stage 1, a network since Q259 slice 4): where a ship sails between two villages. Pure and deterministic from the seed; built once per seed and cached.
//
// A route is two legs (out: village A -> B, back: B -> A), each a smooth polyline of points from one berth to the other: the ship leaves its berth
// along the across axis (the way it faces), sails 50 m on to its exit point, follows a planned path to the other village's entry point, and 50 m on
// into the berth (village.ts `berthOf`: it never reverses). The path in between: a search over a grid of TUNING.traffic.cell metres (blocked: every island and
// its margin, the rim, the other villages' flat pad and blend, the badlands; a plain Dijkstra search, cost = length x (1 + 4 badlands + 3 slope)), string-pulled (the longest straight stretches that stay clear) and then
// rounded with two passes of Chaikin corner cutting. If the rounded path would touch an obstacle, the planner retries with more room.
// Lanes are CLEARED, not routed round: `layoutTile` leaves rocks and palms out of a lane (`inLane`).
import { BIOMES, BIOME_COUNT, biomeWeightsAt } from './biomes.ts'
import { getIslands, islandKeepOut, islandReach } from './islands.ts'
import { heightAtRest } from './terrain.ts'
import { riftNear } from './rifts.ts'
import { getOutcrops, outcropNear, withoutOutcrops } from './outcrops.ts'
import { forestNear } from './forests.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { anchorOf, berthOf, type Berth } from './village.ts'
import type { VillageSpec } from './villageSpec.ts'
import { placeVillages } from './villagePlacement.ts'
import { inCutOff } from './pirateLine.ts'

/** A polyline with cumulative lengths: point i is (x[i], z[i]), s[i] metres from the first. */
export interface Leg {
  x: number[]
  z: number[]
  s: number[]
  length: number
}

export interface Route {
  index: number
  /** 'trade' (between berths) or 'liner' (between anchorages 70 m further out; Q240). Liner routes come after all trade routes. */
  kind: 'trade' | 'liner'
  /** Village indices (into `World.villages`): the route starts at `from`. */
  from: number
  to: number
  out: Leg
  back: Leg
  /** The wait at `from` and at `to` as a share (0..1) of TUNING.traffic.waitMin..waitMax: fixed by the seed, scaled by the tuning at use (traffic.ts). */
  wait: [number, number]
  berthFrom: Berth
  berthTo: Berth
}

interface Obstacles {
  seed: number
  /** Circles to keep clear of (an island's reach, or its rock wall if wider), before the margin. */
  islands: { x: number; z: number; r: number }[]
  /** Per village: its centre, the radius of its own area (the walls, piers and berth line: 44 m at the legacy village, more for a bigger one) and its pad's extra radius (Q300). */
  villages: { x: number; z: number; own: number; extra: number }[]
  /** Badlands weight on a BAD_CELL grid (nearest sample). */
  bad: Float32Array
  badN: number
}

const BAD_CELL = 12
const OWN_RADIUS = 44 // round the two villages of a route: walls, towers, pier and the berth line all lie within this
const BAD_LIMIT = 0.5

const frontOf = (p: { spec?: VillageSpec }): number => p.spec?.front ?? 14
const extraOf = (p: { spec?: VillageSpec }): number => p.spec?.padExtra ?? 0

function obstaclesFor(seed: number, places: readonly { cx: number; cz: number; spec?: VillageSpec }[]): Obstacles {
  const half = TUNING.world.size / 2
  const badN = Math.ceil(TUNING.world.size / BAD_CELL)
  const bad = new Float32Array(badN * badN)
  const w = new Array<number>(BIOME_COUNT).fill(0)
  const k = BIOMES.indexOf('badlands')
  for (let j = 0; j < badN; j++)
    for (let i = 0; i < badN; i++) bad[j * badN + i] = biomeWeightsAt(seed, -half + (i + 0.5) * BAD_CELL, -half + (j + 0.5) * BAD_CELL, w)[k]!
  return { seed, islands: getIslands(seed).map((i) => ({ x: i.x, z: i.z, r: Math.max(islandReach(i), islandKeepOut(i)) })), villages: places.map((p) => ({ x: p.cx, z: p.cz, own: OWN_RADIUS + (frontOf(p) - 14) + extraOf(p), extra: extraOf(p) })), bad, badN }
}

const badAt = (o: Obstacles, x: number, z: number): number => {
  const half = TUNING.world.size / 2
  const i = Math.min(o.badN - 1, Math.max(0, Math.floor((x + half) / BAD_CELL))), j = Math.min(o.badN - 1, Math.max(0, Math.floor((z + half) / BAD_CELL)))
  return o.bad[j * o.badN + i]!
}

/** Is (x, z) open water for a route between villages `a` and `b`, with `slack` metres more room than the real limits (the real limits: islands + islandMargin, the rim + 2 x islandMargin, other villages' pad + blend + islandMargin, badlands weight 0.5)? */
function clearAt(o: Obstacles, a: number, b: number, x: number, z: number, slack: number): boolean {
  const T = TUNING.traffic, W = TUNING.world, V = TUNING.village
  if (Math.max(Math.abs(x), Math.abs(z)) > W.size / 2 - W.rimWidth - 2 * T.islandMargin - slack) return false
  for (const i of o.islands) if (Math.hypot(i.x - x, i.z - z) < i.r + T.islandMargin + slack) return false
  if (riftNear(o.seed, x, z, T.islandMargin + slack)) return false // a rift (Q258): the routes go round
  if (inCutOff(o.seed, x, z)) return false // Q518: the pirate line's cut-off region: no trade route enters it
  for (let k = 0; k < o.villages.length; k++) {
    const v = o.villages[k]!, own = k === a || k === b
    if (Math.hypot(v.x - x, v.z - z) < (own ? v.own + Math.min(slack, 10) : V.padRadius + v.extra + V.padBlend + T.islandMargin + slack)) return false
  }
  return badAt(o, x, z) < BAD_LIMIT - 0.01 * slack
}

let openCache: { seed: number; key: string; o: Obstacles } | undefined
let openChecks = 0
/**
 * Is (x, z) open water for a ship on a route between villages `a` and `b`? The same blocked grid the planner searched (islands + margin, the rim, other villages' pad, badlands), cached per seed; the two villages' own area is open (the berths are there). `slack` metres more room
 * (negative: less, for a ship that cuts a corner of the lane). The steering (traffic.ts) asks this of points it is about to sail through.
 */
export function isOpen(seed: number, x: number, z: number, a = -1, b = -1, slack = 0, badlandsOpen = false): boolean {
  if (!openCache || openCache.seed !== seed || (++openChecks & 255) === 0) { // the tuning-panel key check is a JSON.stringify: once in a while is enough (the panel is dev only)
    const key = inputsKey(seed)
    if (!openCache || openCache.key !== key || openCache.seed !== seed) openCache = { seed, key, o: obstaclesFor(seed, placeVillages(seed)) }
  }
  const o = openCache!.o, T = TUNING.traffic, W = TUNING.world, V = TUNING.village
  if (Math.max(Math.abs(x), Math.abs(z)) > W.size / 2 - W.rimWidth - 2 * T.islandMargin - slack) return false
  for (const i of o.islands) if (Math.hypot(i.x - x, i.z - z) < i.r + T.islandMargin + slack) return false
  if (outcropNear(o.seed, x, z, T.islandMargin + slack) || forestNear(o.seed, x, z, T.islandMargin + slack)) return false // a rock village (Q286) or a forest (Q289): steering, skiffs, the ghost and the camps keep off (the planned routes never touched them: placed clear of the lanes)
  if (riftNear(o.seed, x, z, T.islandMargin + slack)) return false // a rift (Q258): the routes go round
  for (let k = 0; k < o.villages.length; k++) {
    if (k === a || k === b) continue
    const v = o.villages[k]!
    if (Math.hypot(v.x - x, v.z - z) < V.padRadius + v.extra + V.padBlend + T.islandMargin + slack) return false
  }
  return badlandsOpen || badAt(o, x, z) < BAD_LIMIT - 0.01 * slack
}

/** Q518 (Pavel, 2026-11-20: "block all npc boats from going into that region"): `isOpen` for a NPC BOAT (traders, skiffs, the ghost, the pirates): also not inside the pirate line's cut-off region (src/sim/pirateLine.ts). Everything else that reads `isOpen` (camps, finds, pastures, animals, trains) is unchanged. */
export const isOpenBoat = (seed: number, x: number, z: number, a = -1, b = -1, slack = 0): boolean => isOpen(seed, x, z, a, b, slack) && !inCutOff(seed, x, z)

export const buildLeg = (xs: number[], zs: number[]): Leg => {
  const s = [0]
  for (let i = 1; i < xs.length; i++) s.push(s[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!))
  return { x: xs, z: zs, s, length: s[s.length - 1]! }
}

/** Chaikin corner cutting that keeps the end points. */
function chaikin(p: [number, number][]): [number, number][] {
  const out: [number, number][] = [p[0]!]
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i]!, [bx, bz] = p[i + 1]!
    out.push([0.75 * ax + 0.25 * bx, 0.75 * az + 0.25 * bz], [0.25 * ax + 0.75 * bx, 0.25 * az + 0.75 * bz])
  }
  out.push(p[p.length - 1]!)
  return out
}

/** A binary min-heap of (priority, cell). */
export class Heap {
  private f: number[] = []
  private c: number[] = []
  get size(): number { return this.c.length }
  push(f: number, c: number): void {
    let i = this.c.length
    this.f.push(f); this.c.push(c)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.f[p]! < this.f[i]! || (this.f[p] === this.f[i] && this.c[p]! <= this.c[i]!)) break
      this.swap(i, p); i = p
    }
  }
  pop(): number {
    const top = this.c[0]!, lf = this.f.pop()!, lc = this.c.pop()!
    if (this.c.length) {
      this.f[0] = lf; this.c[0] = lc
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < this.c.length && (this.f[l]! < this.f[m]! || (this.f[l] === this.f[m] && this.c[l]! < this.c[m]!))) m = l
        if (r < this.c.length && (this.f[r]! < this.f[m]! || (this.f[r] === this.f[m] && this.c[r]! < this.c[m]!))) m = r
        if (m === i) break
        this.swap(i, m); i = m
      }
    }
    return top
  }
  private swap(i: number, j: number): void {
    ;[this.f[i], this.f[j]] = [this.f[j]!, this.f[i]!]
    ;[this.c[i], this.c[j]] = [this.c[j]!, this.c[i]!]
  }
}

interface Grid { n: number; cell: number; half: number; slope: Float32Array }

/** Grid of the sailing cost's terrain part: steepness at each cell centre (none near a village: its pad is flat by construction, and the pads must not matter here). */
function gridFor(seed: number, places: readonly { cx: number; cz: number; spec?: VillageSpec }[]): Grid {
  const cell = TUNING.traffic.cell, half = TUNING.world.size / 2, n = Math.ceil(TUNING.world.size / cell)
  const slope = new Float32Array(n * n)
  const near0 = TUNING.village.padRadius + TUNING.village.padBlend + 2 * cell
  withoutOutcrops(() => { // the natural ground: an outcrop (Q286) must not move a route, and placing one reads the routes
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = -half + (i + 0.5) * cell, z = -half + (j + 0.5) * cell
      if (places.some((p) => Math.hypot(p.cx - x, p.cz - z) < near0 + extraOf(p))) continue
      const d = 6
      slope[j * n + i] = Math.min(1, Math.hypot(heightAtRest(seed, x + d, z) - heightAtRest(seed, x - d, z), heightAtRest(seed, x, z + d) - heightAtRest(seed, x, z - d)) / (2 * d))
    }
  })
  return { n, cell, half, slope }
}

const NEIGHBOURS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/** The path of cell centres from the free cells near `from` to those near `to` (Dijkstra over 8 directions, no corner cutting; the grid is only 64 x 64), and its cost, or undefined. */
function search(g: Grid, o: Obstacles, a: number, b: number, slack: number, from: Berth, to: Berth): { pts: [number, number][]; cost: number } | undefined {
  const { n, cell, half } = g
  const cx = (i: number): number => -half + (i + 0.5) * cell
  const free = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) free[j * n + i] = clearAt(o, a, b, cx(i), cx(j), slack) ? 1 : 0
  // The cells that can start / finish the path: free cells 30 m to 96 m from the lead-in point and within about 70 degrees of the berth line's direction (away from the berth at an exit, back along the line at an entry), at the cost of the walk to them: the ship leaves the line and joins it again in a gentle turn. A single nearest cell might lie in a pocket, and a cell right at the point would mean a hairpin. If none qualifies the cone opens up.
  const ring = (p: { x: number; z: number }, dirx: number, dirz: number, cosMin: number, dMin: number): Map<number, number> => {
    const out = new Map<number, number>(), ci = Math.floor((p.x + half) / cell), cj = Math.floor((p.z + half) / cell)
    for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) {
      const i = ci + di, j = cj + dj
      if (i < 0 || j < 0 || i >= n || j >= n || !free[j * n + i]) continue
      const ex = cx(i) - p.x, ez = cx(j) - p.z, d = Math.hypot(ex, ez)
      if (d <= 4 * cell && d >= dMin && ex * dirx + ez * dirz >= cosMin * d) out.set(j * n + i, d)
    }
    return out
  }
  const lx = from.exit.x - from.x, lz = from.exit.z - from.z, ll = Math.hypot(lx, lz) // the berth line at the start: away from the berth
  const tx = to.x - to.entry.x, tz = to.z - to.entry.z, tl = Math.hypot(tx, tz) // at the end: into the berth, so the entry's cone is the opposite way
  let starts = new Map<number, number>(), goals = new Map<number, number>()
  for (const [cosMin, dMin] of [[0.34, 30], [0, 0], [-1, 0]] as const) {
    starts = ring(from.exit, lx / ll, lz / ll, cosMin, dMin)
    if (starts.size) break
  }
  for (const [cosMin, dMin] of [[0.34, 30], [0, 0], [-1, 0]] as const) {
    goals = ring(to.entry, -tx / tl, -tz / tl, cosMin, dMin)
    if (goals.size) break
  }
  if (!starts.size || !goals.size) return undefined
  const cost = new Float64Array(n * n).fill(Infinity), parent = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n)
  const heap = new Heap()
  for (const [c, d] of starts) { cost[c] = d; heap.push(d, c) }
  let goal = -1, best = Infinity
  while (heap.size) {
    const c = heap.pop()
    if (done[c]) continue
    if (cost[c]! >= best) break // nothing left can beat the best finish so far
    done[c] = 1
    const gd = goals.get(c)
    if (gd !== undefined && cost[c]! + gd < best) { best = cost[c]! + gd; goal = c }
    const ci = c % n, cj = Math.floor(c / n)
    for (const [di, dj] of NEIGHBOURS) {
      const i = ci + di, j = cj + dj
      if (i < 0 || j < 0 || i >= n || j >= n || !free[j * n + i]) continue
      if (di !== 0 && dj !== 0 && (!free[cj * n + ci + di] || !free[(cj + dj) * n + ci])) continue // a diagonal step never cuts a blocked corner
      const k = j * n + i
      if (done[k]) continue
      const nc = cost[c]! + Math.hypot(di, dj) * cell * (1 + 4 * badAt(o, cx(i), cx(j)) + 3 * g.slope[k]!)
      if (nc < cost[k]!) { cost[k] = nc; parent[k] = c; heap.push(nc, k) }
    }
  }
  if (goal < 0) return undefined
  const pts: [number, number][] = []
  for (let c = goal; c >= 0; c = parent[c]!) pts.push([cx(c % n), cx(Math.floor(c / n))])
  pts.reverse()
  return { pts, cost: best }
}

/** Is the straight line p -> q clear, sampled every 6 m? */
function lineClear(o: Obstacles, a: number, b: number, p: [number, number], q: [number, number], slack: number): boolean {
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(d / 6))
  for (let i = 1; i < n; i++) if (!clearAt(o, a, b, p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n, slack)) return false
  return true
}

/** Keeps only the vertices the path needs: from each kept vertex the farthest one that can be reached in a straight, clear line. */
function stringPull(o: Obstacles, a: number, b: number, pts: [number, number][], slack: number): [number, number][] {
  const out: [number, number][] = [pts[0]!]
  let i = 0
  while (i < pts.length - 1) {
    let j = pts.length - 1
    while (j > i + 1 && !lineClear(o, a, b, pts[i]!, pts[j]!, slack)) j--
    out.push(pts[j]!)
    i = j
  }
  return out
}

interface Planned { leg: Leg; cost: number }

/** One leg: berth -> exit point -> planned path -> entry point -> berth, smooth, kept clear (tested every 4 m with no slack); undefined if no path exists. The planner asks for extra room (`slack`) in the search and in the string-pulling and tries again with more if the rounded path would still touch something or bend sharper than the limit (MAX_TURN; a liner's own); a trader may get a sharper, much shorter leg instead (Q714, SHARP_TURN / DETOUR). */
function planLeg(g: Grid, o: Obstacles, a: number, b: number, from: Berth, to: Berth, strict?: { rooms: number[]; maxTurn: number; margin: number; relax: number[] }): Planned | undefined {
  let sharp: Planned | undefined // (Q714, traders only: the shortest clear leg whose sharpest bend is over MAX_TURN but within SHARP_TURN)
  const done = (p: Planned | undefined): Planned | undefined => (p && sharp && p.leg.length > DETOUR * sharp.leg.length ? sharp : p)
  for (const room of strict?.rooms ?? [4, 8, 12, 18, 26, 34]) {
    const found = search(g, o, a, b, room, from, to)
    if (!found) continue
    for (const pull of [room - 4, room, room + 8, room + 16]) {
      const mid = stringPull(o, a, b, [[from.exit.x, from.exit.z], ...found.pts, [to.entry.x, to.entry.z]], pull)
      let pts: [number, number][] = [[from.x, from.z], ...mid, [to.x, to.z]]
      for (let pass = 0; pass < 2; pass++) pts = chaikin(pts)
      for (const iters of strict?.relax ?? [0]) {
        const leg = iters ? relaxLeg(buildLeg(pts.map((p) => p[0]), pts.map((p) => p[1])), iters) : buildLeg(pts.map((p) => p[0]), pts.map((p) => p[1]))
        if (!legClear(o, a, b, leg, strict?.margin ?? 0)) continue
        const turn = sharpestTurn(leg)
        if (turn <= (strict?.maxTurn ?? MAX_TURN)) return done({ leg, cost: found.cost })
        if (!strict && turn <= SHARP_TURN && (!sharp || leg.length < sharp.leg.length)) sharp = { leg, cost: found.cost }
      }
    }
  }
  return done(undefined)
}

/** Q714: a trader takes a clear leg that bends up to SHARP_TURN rad/m (over MAX_TURN) when the gentle one the planner finds next is more than DETOUR times longer (never when there is no gentle one: which worlds can be played stays as it was).
 *  The sharp bend is next to a village, where the leg leaves the berth line (most often, 30-40 m out) or turns back onto it (world 1's route 3 back leg, 35 m before the berth): the ship is slow there, speeding up
 *  or braking, and its speed cap before a bend (traffic.ts, 2.5 m/s floor) lets it turn about 0.24 rad/m; it steers by pure pursuit at its own yaw rate, cutting the rest;
 *  before, the roomier search could go far round: world 1's route 3 back leg was 1,686 m for berths 434 m apart. */
const SHARP_TURN = 0.3, DETOUR = 1.5

/** Eases the bends of a leg for a long hull: the leg resampled every 4 m, then `iters` rounds of moving each point halfway to the middle of its neighbours, except the first and last RELAX_FIXED metres (the berth lines stay straight). Needs the caller to check the result is still clear. */
const RELAX_FIXED = 8
function relaxLeg(leg: Leg, iters: number): Leg {
  const n = Math.max(2, Math.ceil(leg.length / 4)) + 1
  const xs: number[] = [], zs: number[] = []
  for (let i = 0; i < n; i++) { const [x, z] = pointAt(leg, i === n - 1 ? leg.length : leg.length * i / (n - 1)); xs.push(x); zs.push(z) }
  xs[0] = leg.x[0]!; zs[0] = leg.z[0]!; xs[n - 1] = leg.x[leg.x.length - 1]!; zs[n - 1] = leg.z[leg.z.length - 1]! // (the ends are the berths, exactly)
  const keep = Math.ceil(RELAX_FIXED / (leg.length / (n - 1)))
  for (let it = 0; it < iters; it++)
    for (let i = keep; i < n - keep; i++) { xs[i] = 0.5 * xs[i]! + 0.25 * (xs[i - 1]! + xs[i + 1]!); zs[i] = 0.5 * zs[i]! + 0.25 * (zs[i - 1]! + zs[i + 1]!) }
  return buildLeg(xs, zs)
}

/** Every point of the leg that is not in a village's own area is clear (real limits, no slack), checked every 4 m. */
function legClear(o: Obstacles, a: number, b: number, leg: Leg, slack = 0): boolean {
  for (let s = 0; s <= leg.length; s += 4) {
    const [x, z] = pointAt(leg, s)
    // the first and last stretches lie in the villages' own area (the berths): only the real obstacles count there
    if (Math.hypot(o.villages[a]!.x - x, o.villages[a]!.z - z) < o.villages[a]!.own + 30 || Math.hypot(o.villages[b]!.x - x, o.villages[b]!.z - z) < o.villages[b]!.own + 30) {
      if (Math.max(Math.abs(x), Math.abs(z)) > TUNING.world.size / 2 - TUNING.world.rimWidth - 2 * TUNING.traffic.islandMargin - slack) return false // (a big village's own area may reach the rim: the rim limit still holds there, Q300)
      continue
    }
    if (!clearAt(o, a, b, x, z, slack)) return false
  }
  return true
}

/** The direction of the leg at `s` metres: the chord from 6 m before to 6 m after (clamped to the ends). */
export function directionAt(leg: Leg, s: number): [number, number] {
  const [ax, az] = pointAt(leg, Math.max(0, s - 6)), [bx, bz] = pointAt(leg, Math.min(leg.length, s + 6))
  const d = Math.hypot(bx - ax, bz - az)
  return d > 1e-9 ? [(bx - ax) / d, (bz - az) / d] : [0, 0]
}

/** The sharpest turn of the leg in radians per metre (the direction of `directionAt` sampled every metre). */
export function sharpestTurn(leg: Leg): number {
  let worst = 0, [px, pz] = directionAt(leg, 0)
  for (let s = 1; s <= leg.length; s += 1) {
    const [dx, dz] = directionAt(leg, s)
    worst = Math.max(worst, Math.abs(Math.atan2(px * dz - pz * dx, px * dx + pz * dz)))
    px = dx; pz = dz
  }
  return worst
}

/** The tightest turn a leg may have (rad/m): at cruise speed 8 m/s that is 1.6 rad/s. */
export const MAX_TURN = 0.2

/** The point `s` metres along a leg (clamped). */
export function pointAt(leg: Leg, s: number): [number, number] {
  if (s <= 0) return [leg.x[0]!, leg.z[0]!]
  if (s >= leg.length) return [leg.x[leg.x.length - 1]!, leg.z[leg.z.length - 1]!]
  let lo = 0, hi = leg.s.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (leg.s[m]! <= s) lo = m; else hi = m }
  const span = leg.s[hi]! - leg.s[lo]!, t = span > 1e-9 ? (s - leg.s[lo]!) / span : 0
  return [leg.x[lo]! + (leg.x[hi]! - leg.x[lo]!) * t, leg.z[lo]! + (leg.z[hi]! - leg.z[lo]!) * t]
}

/** The most routes a world gets (Q259 slice 4). */
export const MAX_ROUTES = 8
/** Extra links (beyond the spanning tree) that make loops: the cheapest few. */
const EXTRA_LINKS = 2
/** Candidate pairs: each village with its nearest few by straight distance. */
const NEAREST = 3

/**
 * Routes of a seed's world (Q259 slice 4): candidate pairs are each village's NEAREST nearest neighbours; every pair is planned both ways (a pair with no clear path in
 * either direction is dropped); a minimum spanning tree over the planned pairs by path cost joins the villages those pairs connect (a world can still fall into separate groups), then up to EXTRA_LINKS of the cheapest
 * other pairs make loops; at most MAX_ROUTES. Route 0 is the cheapest one that starts at the home village (village 0), as in stage 1, unless the home village has no route (seed 29: route 0 is then 1-4); the rest follow in the order they were chosen.
 * A route runs from the lower village index to the higher. A village that no pair could reach has no route (seed 29's home village is boxed in); such a world (or one split into groups) is never played: Q623 `worldSeedFor` rerolls it.
 */
export function planRoutes(seed: number): Route[] {
  const places = placeVillages(seed)
  if (places.length < 2) return []
  const berths = places.map((p) => berthOf(p.cx, p.cz, p.harbor, frontOf(p)))
  const o = obstaclesFor(seed, places), g = gridFor(seed, places)
  const pairs = new Set<number>()
  for (let v = 0; v < places.length; v++) {
    const near = places.map((p, k) => ({ k, d: Math.hypot(p.cx - places[v]!.cx, p.cz - places[v]!.cz) })).filter((e) => e.k !== v).sort((p, q) => p.d - q.d || p.k - q.k).slice(0, NEAREST)
    for (const e of near) pairs.add(Math.min(v, e.k) * 1000 + Math.max(v, e.k))
  }
  const planned: { a: number; b: number; out: Planned; back: Planned }[] = []
  for (const key of [...pairs].sort((p, q) => p - q)) {
    const a = Math.floor(key / 1000), b = key % 1000
    const out = planLeg(g, o, a, b, berths[a]!, berths[b]!)
    const back = out && planLeg(g, o, b, a, berths[b]!, berths[a]!)
    if (out && back) planned.push({ a, b, out, back })
  }
  planned.sort((p, q) => p.out.cost - q.out.cost || p.a - q.a || p.b - q.b)
  const group = places.map((_, i) => i)
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)))
  const chosen: typeof planned = [], extra: typeof planned = []
  for (const c of planned) {
    const ga = find(c.a), gb = find(c.b)
    if (ga !== gb) { group[ga] = gb; chosen.push(c) } else extra.push(c)
  }
  const extras = extra.slice(0, EXTRA_LINKS)
  // A village none of whose nearest pairs could be planned is tried against every other village, nearest first, until one works.
  const tried = new Set(pairs) // (pairs that failed are not planned again)
  for (let v = 0; v < places.length; v++) {
    if (chosen.some((c) => c.a === v || c.b === v)) continue
    const others = places.map((p, k) => ({ k, d: Math.hypot(p.cx - places[v]!.cx, p.cz - places[v]!.cz) })).filter((e) => e.k !== v && !tried.has(Math.min(v, e.k) * 1000 + Math.max(v, e.k))).sort((p, q) => p.d - q.d || p.k - q.k)
    for (const e of others) {
      const a = Math.min(v, e.k), b = Math.max(v, e.k)
      const out = planLeg(g, o, a, b, berths[a]!, berths[b]!), back = out && planLeg(g, o, b, a, berths[b]!, berths[a]!)
      if (out && back) { chosen.push({ a, b, out, back }); break }
    }
  }
  chosen.push(...extras) // (after the fallback routes, so the cap drops a loop before it drops a village's only route)
  const home = chosen.findIndex((c) => c.a === 0)
  if (home > 0) chosen.unshift(...chosen.splice(home, 1))
  const trade = chosen.slice(0, MAX_ROUTES).map((c, index): Route => {
    const rng = stream(seed, `route:${index}`)
    return { index, kind: 'trade', from: c.a, to: c.b, out: c.out.leg, back: c.back.leg, wait: [rng(), rng()] as [number, number], berthFrom: berths[c.a]!, berthTo: berths[c.b]! }
  })
  for (const [a, b] of linerPairs(villageSizes(seed, trade, places.length))) {
    const liner = linerRoute(seed, places, o, g, a, b, trade.length)
    if (liner) return [...trade, liner]
  }
  return trade
}

/** How many village pairs are tried for the liner. */
const LINER_TRIES = 15
/** The pairs (a < b) a liner is tried between, best first: the two largest villages (`largestTwo`), and if their anchorage or path is blocked, the next pairs by combined size (ties: lower indices), at most LINER_TRIES. */
export function linerPairs(sizes: readonly number[]): [number, number][] {
  const pairs: { a: number; b: number; size: number }[] = []
  for (let a = 0; a < sizes.length; a++) for (let b = a + 1; b < sizes.length; b++) pairs.push({ a, b, size: sizes[a]! + sizes[b]! })
  const [x, y] = largestTwo(sizes)
  const first = x !== undefined && y !== undefined ? [Math.min(x, y), Math.max(x, y)] as [number, number] : undefined
  const rest = pairs.filter((p) => !first || p.a !== first[0] || p.b !== first[1]).sort((p, q) => q.size - p.size || p.a - q.a || p.b - q.b).map((p): [number, number] => [p.a, p.b])
  return (first ? [first, ...rest] : rest).slice(0, LINER_TRIES)
}

/**
 * Village sizes (Q240): each village's house count plus the number of trade routes that touch it. Liner routes in `routes` are ignored. `count` defaults to the number of villages of the seed.
 * The houses come from each village's spec (Q300; the home village's is the layout stream's replayed count: no village is built).
 */
export function villageSizes(seed: number, routes: readonly Route[], count = placeVillages(seed).length): number[] {
  const places = placeVillages(seed), sizes = Array.from({ length: count }, (_, i) => places[i]?.spec.houses ?? 0)
  for (const r of routes) if (r.kind === 'trade') { sizes[r.from]!++; sizes[r.to]!++ }
  return sizes
}

/** The indices of the two largest villages (ties go to the lower index), largest first; empty if there are fewer than two. */
export function largestTwo(sizes: readonly number[]): number[] {
  return sizes.map((size, i) => ({ size, i })).sort((p, q) => q.size - p.size || p.i - q.i).slice(0, 2).map((e) => e.i)
}

/** What a liner path must satisfy, tighter than a trader's where the world allows: search rooms from 12 m (a trader starts at 4), a finished leg with 2 m of slack on every limit, and bends no sharper than 0.15 rad/m (traders 0.2, or up to 0.3 where that saves a long detour: Q714) after relaxing (`relaxLeg`). A limit of 0.1 planned only 90% of seeds, and slower (up to 620 ms). */
const LINER_PLAN = { rooms: [12, 18, 26, 34], maxTurn: 0.15, margin: 2, relax: [0, 30, 100, 300, 800] }

/** Anchorage distances tried beyond the berth (m): TUNING.liners.anchorOut first; a village whose anchorage (or its 50 m lead points) lies in an island's keep-out gets a nearer one (about a fifth of the anchorages at 70 m are blocked). */
const anchorOuts = (): number[] => [TUNING.liners.anchorOut, TUNING.liners.anchorOut * 0.7, TUNING.liners.anchorOut * 0.4]

function linerRoute(seed: number, places: readonly { cx: number; cz: number; harbor: readonly [number, number]; spec?: VillageSpec }[], o: Obstacles, g: Grid, a: number, b: number, index: number): Route | undefined {
  const anchor = (k: number): Berth | undefined => anchorOuts().map((d) => anchorOf(places[k]!.cx, places[k]!.cz, places[k]!.harbor, d, frontOf(places[k]!))).find((p) => [p, p.entry, p.exit].every((q) => clearAt(o, k, k, q.x, q.z, LINER_PLAN.margin))) // (no need to search from a blocked anchorage)
  const from = anchor(a), to = anchor(b)
  if (!from || !to) return undefined
  const out = planLeg(g, o, a, b, from, to, LINER_PLAN)
  const back = out && planLeg(g, o, b, a, to, from, LINER_PLAN)
  if (!out || !back) return undefined
  const rng = stream(seed, `route:${index}`)
  return { index, kind: 'liner', from: a, to: b, out: out.leg, back: back.leg, wait: [rng(), rng()], berthFrom: from, berthTo: to }
}

/** The liner route between villages `a` < `b` (the anchorages `anchorOf`, 70 m beyond the berths), numbered `index` (after the trade routes), or undefined if no gentle, roomy path exists. Builds its own obstacle grids: `planRoutes` plans its liner with the ones it already has. */
export function planLinerRoute(seed: number, a: number, b: number, index = 0): Route | undefined {
  const places = placeVillages(seed)
  if (a >= b || b >= places.length) return undefined
  return linerRoute(seed, places, obstaclesFor(seed, places), gridFor(seed, places), a, b, index)
}

/** Everything the plan reads: a change in any of it means a new plan. */
const inputsKey = (seed: number): string => JSON.stringify([seed, TUNING.world, TUNING.village, TUNING.islands, TUNING.rifts, TUNING.biome, TUNING.terrain, TUNING.traffic.cell, TUNING.traffic.islandMargin, TUNING.liners.anchorOut])
let cache: { seed: number; size: number; key: string; routes: Route[] } | undefined
/** How many times routes have been planned (for tests). */
export let planCount = 0
/** The seed's routes, built once (see `resetRouteCache`). */
export function getRoutes(seed: number): readonly Route[] {
  if (!cache || cache.seed !== seed || cache.size !== TUNING.world.size) { planCount++; cache = { seed, size: TUNING.world.size, key: inputsKey(seed), routes: planRoutes(seed) } }
  return cache.routes
}
/** Forget the routes if what they were planned from has changed (the seed, the world, villages, islands, biomes, terrain or grid tuning); an unchanged world keeps its plan, so a rebuild with the same inputs does not replan. */
export const resetRouteCache = (): void => { if (cache && cache.key !== inputsKey(cache.seed)) cache = undefined }

/** Q623: how well the trade routes join `villages` villages: how many villages have no trade route, and into how many groups the routes split them (1 = every village reachable from every other). Liners carry nobody, so they do not count. */
export function routeLinks(villages: number, routes: readonly Route[]): { unrouted: number; groups: number } {
  const g = [...Array(villages).keys()]
  const find = (i: number): number => (g[i] === i ? i : (g[i] = find(g[i]!)))
  const routed = new Set<number>()
  for (const r of routes) if (r.kind === 'trade') { routed.add(r.from); routed.add(r.to); g[find(r.from)] = find(r.to) }
  return { unrouted: villages - routed.size, groups: new Set(g.map((_, i) => find(i))).size }
}

/** Q623 (Pavel, 2026-11-22: "reject/reroll worlds that don't fit our tests, such as 'all villages are reachable' and 'all villages are reachable from all other villages'"): a world passes when every village has a
 *  trade route and the routes join all the villages into one group. */
export const worldFits = (seed: number, reached: (seed: number) => boolean = outcropsReached): boolean => { // (`reached`: Q625's check, replaceable so a test can pin that it is wired in: no seed of 1-100 fails it)
  const l = routeLinks(placeVillages(seed).length, getRoutes(seed))
  return l.unrouted === 0 && l.groups === 1 && reached(seed)
}

/** Q625: metres per cell of the coarse flood fill below (the world is 128 x 128 cells; it must stay fast, it runs for every seed tried). */
export const FILL_CELL = 12
/** Q625: the radius (m) round a berth's exit point where the fill may start. */
const START_R = 48

/** Q625: a flood fill (4-neighbour) over a square grid of `n` x `n` cells of `cell` metres, the grid centred on the origin: from the `starts` points over every cell where `open(x, z)` is true (a start's own cell counts as open
 *  even when `open` says no: a berth lies inside its village's blocked area); returns, per `targets` point, whether a reached cell lies within `tol` metres of it. Pure: a test feeds it a synthetic `open`. */
export function floodReach(open: (x: number, z: number) => boolean, n: number, cell: number, starts: readonly (readonly [number, number])[], targets: readonly (readonly [number, number])[], tol: number): boolean[] {
  const g = floodGrid(open, n, cell, starts)
  return targets.map(([x, z]) => reachedAt(g, x, z, tol))
}

/** Q238: the flood's result, kept for several questions: the reached cells (`seen`, row by row) of an `n` x `n` grid of `cell` m centred on the origin. */
export interface FloodGrid { seen: Uint8Array; n: number; cell: number }

/** Q625 / Q238: the flood fill of `floodReach`, returning the reached cells (ask `reachedAt`). */
export function floodGrid(open: (x: number, z: number) => boolean, n: number, cell: number, starts: readonly (readonly [number, number])[]): FloodGrid {
  const half = (n * cell) / 2, seen = new Uint8Array(n * n), stack: number[] = []
  const at = (v: number): number => Math.floor((v + half) / cell)
  const push = (i: number, j: number): void => { if (i >= 0 && j >= 0 && i < n && j < n && !seen[j * n + i]) { seen[j * n + i] = 1; stack.push(j * n + i) } }
  for (const [x, z] of starts) push(at(x), at(z))
  while (stack.length) {
    const c = stack.pop()!, i = c % n, j = (c - i) / n
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const a = i + di, b = j + dj
      if (a < 0 || b < 0 || a >= n || b >= n || seen[b * n + a]) continue
      if (open(-half + (a + 0.5) * cell, -half + (b + 0.5) * cell)) push(a, b)
    }
  }
  return { seen, n, cell }
}

/** Does a reached cell of `g` lie within `tol` metres of (x, z)? */
export function reachedAt(g: FloodGrid, x: number, z: number, tol: number): boolean {
  const { seen, n, cell } = g, half = (n * cell) / 2, at = (v: number): number => Math.floor((v + half) / cell)
  const ci = at(x), cj = at(z), r = Math.ceil(tol / cell)
  for (let j = cj - r; j <= cj + r; j++)
    for (let i = ci - r; i <= ci + r; i++)
      if (i >= 0 && j >= 0 && i < n && j < n && seen[j * n + i] && Math.hypot(-half + (i + 0.5) * cell - x, -half + (j + 0.5) * cell - z) <= tol) return true
  return false
}

/** Q625 (Pavel, 2026-11-23: "the world check counts ROCK villages: a world passes only if every rock village can be REACHED by sailing", "sure" to the pirate line counting as crossable, "yes" to the reroll): can a ship sail from the villages' berths to the foot of
 *  every rock village's staircase (Q286 outcrop, no dock, no trade route)? A flood fill over open water (`isOpen` with `badlandsOpen`: islands, rifts, forests, other outcrops, other villages and the rim keep it out; badlands do NOT: the trade planner avoids them for its lanes, but a ship sails over them, and Q286 puts rock villages there on purpose; the pirate line's cut-off region is NOT a wall,
 *  `isOpen` is the not-NPC-boat test) from every berth's exit point; a staircase foot counts as reached when a reached cell lies within the margin + 1.5 cells of its door spot.
 *  An APPROXIMATION (review): a reached cell 30 m off may lie round a footprint corner or across a thin forest / rift edge, and a start within START_R of an exit may sit in a pocket across a thin obstacle; both can only give a false PASS, never a needless reroll: a guard, not an exact proof. */
export function outcropsReached(seed: number, open: (x: number, z: number) => boolean = (x, z) => isOpen(seed, x, z, -1, -1, 0, true)): boolean {
  const outs = getOutcrops(seed)
  if (!outs.length) return true
  return floodReach(open, Math.ceil(TUNING.world.size / FILL_CELL), FILL_CELL, berthStarts(seed), outcropDoors(seed), TUNING.traffic.islandMargin + 1.5 * FILL_CELL).every(Boolean)
}

/** Q625: the fill's start cells: round each berth's exit point (within START_R) the cells open for the village's OWN area (isOpen's a = its index: the exit may lie inside its own pad's blend, which blocks every other village's ships); from there the fill needs plain open ground, so a village is no bridge between its two sides. */
export function berthStarts(seed: number): [number, number][] {
  const starts: [number, number][] = []
  placeVillages(seed).forEach((p, k) => {
    const b = berthOf(p.cx, p.cz, p.harbor, p.spec.front)
    for (let dz = -START_R; dz <= START_R; dz += FILL_CELL)
      for (let dx = -START_R; dx <= START_R; dx += FILL_CELL) if (Math.hypot(dx, dz) <= START_R && isOpen(seed, b.exit.x + dx, b.exit.z + dz, k, -1, 0, true)) starts.push([b.exit.x + dx, b.exit.z + dz])
  })
  return starts
}

/** Q625: the foot of each rock village's staircase (its 'door' spot, on the flat apron), in outcrop order. */
export const outcropDoors = (seed: number): [number, number][] => getOutcrops(seed).map((o) => { const d = o.spots.find((sp) => sp.kind === 'door')!; return [d.x, d.z] })

/** The k-th reroll of world `base` (k 0 = the world itself). A large odd step, so a reroll never lands near another small seed (the terrain adds small offsets to the seed). */
export const rerollSeed = (base: number, k: number): number => (base + k * 1_000_003) >>> 0
/** How many rerolls are tried before giving up (about 38 % of raw worlds fail, so 20 all failing is about 4e-9). */
export const REROLL_MAX = 20
const fitted = new Map<number, number>()
/** Q623: the seed the game really builds for world `base`: `base` itself when it fits (`worldFits`), else its first reroll that does (and with none in REROLL_MAX tries, `base`). A fitting world maps to
 *  itself, so `?seed=` with a rerolled seed opens the same world. Remembered per base (each try plans the routes, ~160 ms). */
export function worldSeedFor(base: number): number {
  const known = fitted.get(base)
  if (known !== undefined) return known
  let seed = base >>> 0
  for (let k = 0; k < REROLL_MAX; k++) { const s = rerollSeed(base, k); if (worldFits(s)) { seed = s; break } }
  fitted.set(base, seed)
  return seed
}

/** Segments (flat ax, az, bx, bz) of every route leg that come within `pad` metres of the box x0..x1, z0..z1: the coarse lookup `layoutTile` uses for lane clearing. */
export function laneSegments(routes: readonly Route[], x0: number, z0: number, x1: number, z1: number, pad: number): number[] {
  const out: number[] = []
  for (const r of routes)
    for (const leg of [r.out, r.back])
      for (let i = 0; i + 1 < leg.x.length; i++) {
        const ax = leg.x[i]!, az = leg.z[i]!, bx = leg.x[i + 1]!, bz = leg.z[i + 1]!
        if (Math.max(ax, bx) < x0 - pad || Math.min(ax, bx) > x1 + pad || Math.max(az, bz) < z0 - pad || Math.min(az, bz) > z1 + pad) continue
        out.push(ax, az, bx, bz)
      }
  return out
}

/** Is a prop of radius `r` at (x, z) within laneHalf + r of one of the segments (from `laneSegments`)? */
export function inLane(segs: readonly number[], x: number, z: number, r: number): boolean {
  const reach = TUNING.traffic.laneHalf + r
  for (let i = 0; i < segs.length; i += 4) {
    const ax = segs[i]!, az = segs[i + 1]!, dx = segs[i + 2]! - ax, dz = segs[i + 3]! - az
    const l2 = dx * dx + dz * dz
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
    if (Math.hypot(ax + dx * t - x, az + dz * t - z) < reach) return true
  }
  return false
}

/** Dashes along a leg for the world map and later the minimap: [ax, az, bx, bz] every `dash` metres, alternating drawn and not. */
export function legDashes(leg: Leg, dash = 12): [number, number, number, number][] {
  const out: [number, number, number, number][] = []
  for (let s = 0; s < leg.length; s += 2 * dash) {
    const [ax, az] = pointAt(leg, s), [bx, bz] = pointAt(leg, Math.min(leg.length, s + dash))
    out.push([ax, az, bx, bz])
  }
  return out
}
