// Rock villages (Q286): terraced outcrops of Kenney Mini Arena blocks and stairs standing on the flat desert, fixed by the seed. Slices A (placement,
// flattened ground, blocks, stairs, colliders) and B (dressing: trees, columns, walls, banners, a statue, floor tiles, rubble); the inhabitants come later.
// Like a mesa (islands.ts) the props carry their exact height and their own circles, and are streamed through `layoutTile` (`outcropPropsInTile`).
// Pure; terrain.ts imports `outcropsInto` from here, and the placement reads the ground WITHOUT outcrops (the `placing` guard).
//
// Geometry: a grid of w x d cells of `cell` metres, rotated by `yaw`; cell (i, j) has `level` blocks stacked (0 = none) and each `rise` m tall. Level = min(tiers, ring + 1), the ring being
// the distance in cells from the edge, so every tier is one cell inset from the one below (a terrace). One staircase of stairs pieces climbs the middle of one side to the top plateau:
// the piece on ring k rises from `k * rise` to `(k + 1) * rise` over its cell (the kit's stairs are 0.5 x 1 x 1 and rise towards -Z, drawn at scale `cell`).
import { biomeWeightsAt, BIOMES } from './biomes.ts'
import { getIslands, islandKeepOut, type IslandProp } from './islands.ts'
import { getRifts, riftNear } from './rifts.ts'
import { getRoutes, inLane, laneSegments } from './routes.ts'
import { hashString, stream } from './rng.ts'
import { heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'

export interface OutcropSpot {
  id: number
  x: number
  y: number
  z: number
  /** Heading (rad, atan2(dx, dz) style like the stranded camps' `face`): the way the person looks (out over the edge for a lookout). */
  face: number
  kind: 'lookout' | 'plaza' | 'stair' | 'door'
}

export interface Outcrop {
  index: number
  x: number
  z: number
  /** The grid's rotation (rad): local +i is the world direction (cos yaw, sin yaw), local +j is (-sin yaw, cos yaw). */
  yaw: number
  /** Cells along local i and j. */
  w: number
  d: number
  /** Metres per cell. */
  cell: number
  /** Number of tiers (the top plateau's level). */
  tiers: number
  /** Blocks stacked per cell, index j * w + i (0..tiers). */
  level: number[]
  /** World height of the flattened ground (m): the bottom of every block. */
  baseY: number
  /** The staircase: its cells (i, j) from the foot up, and `dir`, the way it climbs in local axes (0 = +i, 1 = +j, 2 = -i, 3 = -j). */
  stairs: { i: number; j: number; dir: 0 | 1 | 2 | 3 }[]
  spots: OutcropSpot[]
  propSeed: number
  /** The world seed it belongs to (Q268: the walk graph asks whether a lighthouse stands on it). */
  seed: number
}

const smoothstep = (t: number): number => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c) }
const DIRS: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]

/** While the placement reads the ground, `applyOutcrops` must not look the placement up again (it would recurse). */
let placing = false

/** Runs `fn` with the outcrops' ground flattening off (the route planner's slope grid reads the natural ground, so the routes are the ones planned before the outcrops existed, and the planner never triggers the outcrop placement, which reads the routes). */
export function withoutOutcrops<T>(fn: () => T): T {
  const was = placing
  placing = true
  try { return fn() } finally { placing = was }
}

/** Local (u along i, v along j; metres from the centre) of a world point. */
const toLocal = (o: Outcrop, x: number, z: number): [number, number] => {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z
  return [dx * c + dz * s, -dx * s + dz * c]
}
/** World point of local (u, v). */
const toWorld = (o: Outcrop, u: number, v: number): [number, number] => {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw)
  return [o.x + u * c - v * s, o.z + u * s + v * c]
}
/** Centre of cell (i, j) in local metres. */
const cellU = (o: Outcrop, i: number): number => (i + 0.5 - o.w / 2) * o.cell
const cellV = (o: Outcrop, j: number): number => (j + 0.5 - o.d / 2) * o.cell
/** Radius of the circle that holds the footprint, apron and blend. */
const reachOf = (o: Pick<Outcrop, 'w' | 'd' | 'cell'>): number => Math.hypot(o.w, o.d) * o.cell / 2 + TUNING.outcrops.apron + TUNING.outcrops.blend

/** The ring (cells from the edge) of cell (i, j). */
const ringOf = (w: number, d: number, i: number, j: number): number => Math.min(i, w - 1 - i, j, d - 1 - j)

/** Places the outcrops: 1000 tries of a random centre, grid, tier count and turn, until `count` are accepted. */
export function placeOutcrops(seed: number): Outcrop[] {
  const K = TUNING.outcrops, V = TUNING.village, W = TUNING.world
  const rng = stream(seed, 'outcrops')
  const out: Outcrop[] = []
  placing = true
  try {
    const villages = placeVillages(seed), islands = getIslands(seed), routes = getRoutes(seed)
    getRifts(seed)
    const allowed = K.biomes.map((b) => BIOMES.indexOf(b as (typeof BIOMES)[number])).filter((k) => k >= 0)
    const lim = W.size / 2 - W.rimWidth - 40
    const w4 = [0, 0, 0, 0]
    for (let attempt = 0; attempt < 1000 && out.length < K.count; attempt++) {
      // every draw is made whether or not the try is kept
      const x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim, yaw = rng() * Math.PI * 2
      const w = K.gridMin + Math.floor(rng() * (K.gridMax - K.gridMin + 1)), d = K.gridMin + Math.floor(rng() * (K.gridMax - K.gridMin + 1))
      const tiersWanted = K.tiersMin + Math.floor(rng() * (K.tiersMax - K.tiersMin + 1)), dir = Math.floor(rng() * 4) as 0 | 1 | 2 | 3
      const tiers = Math.min(tiersWanted, Math.floor(Math.min(w, d) / 2))
      const body = Math.hypot(w, d) * K.cell / 2 + K.apron + K.blend // footprint, apron and blend
      if (Math.max(Math.abs(x), Math.abs(z)) + body > lim) continue
      if (villages.some((v) => Math.hypot(v.cx - x, v.cz - z) < V.padRadius + V.padBlend + K.villageClear + body)) continue
      if (Math.hypot(W.homeX - x, W.homeZ - z) < K.homeClear + body) continue
      if (islands.some((i) => Math.hypot(i.x - x, i.z - z) < islandKeepOut(i) + K.islandClear + body)) continue
      if (riftNear(seed, x, z, body + K.riftClear)) continue
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < K.spacing + reachOf(o) + body)) continue
      const segs = laneSegments(routes, x - body, z - body, x + body, z + body, TUNING.traffic.laneHalf + K.laneClear)
      if (segs.length && inLane(segs, x, z, body + K.laneClear)) continue
      // biome and ground: the footprint's corners, edge midpoints and middle
      const hw = w * K.cell / 2, hd = d * K.cell / 2, c = Math.cos(yaw), s = Math.sin(yaw)
      let bio = 0, lo = Infinity, hi = -Infinity, sum = 0, n = 0
      for (const [fu, fv] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const px = x + fu * hw * c - fv * hd * s, pz = z + fu * hw * s + fv * hd * c
        biomeWeightsAt(seed, px, pz, w4)
        for (const k of allowed) bio += w4[k]!
        const h = heightAtRest(seed, px, pz) // (Q681: the layout reads the ground at rest)
        lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++
      }
      if (bio / n < K.biomeShare || hi - lo > K.maxRelief) continue
      const level: number[] = []
      for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) level.push(Math.min(tiers, ringOf(w, d, i, j) + 1))
      const im = Math.floor(w / 2), jm = Math.floor(d / 2)
      const stairs: Outcrop['stairs'] = []
      for (let k = 0; k < tiers; k++) stairs.push(dir === 0 ? { i: k, j: jm, dir } : dir === 2 ? { i: w - 1 - k, j: jm, dir } : dir === 1 ? { i: im, j: k, dir } : { i: im, j: d - 1 - k, dir })
      const o: Outcrop = { index: out.length, x, z, yaw, w, d, cell: K.cell, tiers, level, baseY: sum / n, stairs, spots: [], propSeed: hashString(`outcrop,${seed},${out.length}`), seed }
      o.spots = spotsOf(o)
      out.push(o)
    }
  } finally { placing = false }
  return out
}

interface OutcropSet { key: string; list: Outcrop[] }
let cache: { seed: number; set: OutcropSet } | undefined
let checks = 0
const keyOf = (seed: number): string => JSON.stringify([seed, TUNING.outcrops, TUNING.world.size, TUNING.world.rimWidth, TUNING.world.homeX, TUNING.world.homeZ, TUNING.village, TUNING.islands, TUNING.rifts, TUNING.biome, TUNING.terrain, TUNING.traffic.laneHalf, TUNING.traffic.islandMargin, TUNING.props.tile])
function setFor(seed: number): OutcropSet {
  // The key is a JSON.stringify: checked once in a while (a tuning change), not on every heightAt call.
  if (!cache || cache.seed !== seed || (++checks & 1023) === 0) {
    const key = keyOf(seed)
    if (!cache || cache.seed !== seed || cache.set.key !== key) cache = { seed, set: { key, list: placeOutcrops(seed) } }
  }
  return cache!.set
}
/** Forget the placement (after changing TUNING values it depends on). */
export const resetOutcropCache = (): void => { cache = undefined; tileCache.clear() }

/** The seed's outcrops (built once). */
export const getOutcrops = (seed: number): readonly Outcrop[] => setFor(seed).list

/** Weight 0..1 of the flattened ground at (x, z): 1 over the footprint and its apron, easing to 0 over `blend` m. */
function weightOf(o: Outcrop, x: number, z: number): number {
  const K = TUNING.outcrops, R = reachOf(o)
  const dx = x - o.x, dz = z - o.z
  if (dx * dx + dz * dz > R * R) return 0
  const [u, v] = toLocal(o, x, z)
  const ex = Math.abs(u) - (o.w * o.cell / 2 + K.apron), ez = Math.abs(v) - (o.d * o.cell / 2 + K.apron)
  const dist = Math.hypot(Math.max(ex, 0), Math.max(ez, 0))
  return dist <= 0 ? 1 : dist >= K.blend ? 0 : 1 - smoothstep(dist / K.blend)
}

/** Q681: the ground's parts at (x, z) with any outcrop's flat base eased in (the dunes' gain scaled down alike); `still` raises the still weight as the islands do. */
export function outcropsInto(seed: number, x: number, z: number, p: { base: number; gain: number; still: number }, still: boolean): void {
  if (placing) return
  for (const o of setFor(seed).list) {
    const w = weightOf(o, x, z)
    if (w <= 0) continue
    p.base += (o.baseY - p.base) * w
    p.gain *= 1 - w
    if (still) p.still = Math.max(p.still, smoothstep(Math.min(1, w / 0.25)))
  }
}

/** The ground height `h` at (x, z) with any outcrop's flat base eased in (the base part of `outcropsInto`; tests). */
export function applyOutcrops(seed: number, x: number, z: number, h: number): number {
  const p = { base: h, gain: 0, still: 0 }
  outcropsInto(seed, x, z, p, false)
  return p.base
}

/** Share (0..1) of the outcrop ground at (x, z), for the map and ground tint. */
export function outcropWeight(seed: number, x: number, z: number): number {
  let best = 0
  for (const o of setFor(seed).list) best = Math.max(best, weightOf(o, x, z))
  return best
}

/** Is (x, z) within `margin` metres of an outcrop's footprint? Routes, props and the saved run (usableRun, 4 m) use it. */
export function outcropNear(seed: number, x: number, z: number, margin = 0): boolean {
  for (const o of setFor(seed).list) {
    const R = Math.hypot(o.w, o.d) * o.cell / 2 + margin
    if ((x - o.x) ** 2 + (z - o.z) ** 2 > R * R) continue
    const [u, v] = toLocal(o, x, z)
    if (Math.hypot(Math.max(Math.abs(u) - o.w * o.cell / 2, 0), Math.max(Math.abs(v) - o.d * o.cell / 2, 0)) < margin + 1e-9 && (Math.abs(u) <= o.w * o.cell / 2 + margin && Math.abs(v) <= o.d * o.cell / 2 + margin)) return true
  }
  return false
}

const stairAt = (o: Outcrop, i: number, j: number): Outcrop['stairs'][number] | undefined => o.stairs.find((s) => s.i === i && s.j === j)

/** The walkable height at a world point: the top of the cell's blocks, along a stair cell the ramp (rising `rise` over its cell), `baseY` off the footprint. */
export function outcropGround(o: Outcrop, x: number, z: number): number {
  const K = TUNING.outcrops
  const [u, v] = toLocal(o, x, z)
  const fi = u / o.cell + o.w / 2, fj = v / o.cell + o.d / 2
  const i = Math.floor(fi), j = Math.floor(fj)
  if (i < 0 || j < 0 || i >= o.w || j >= o.d) return o.baseY
  const L = o.level[j * o.w + i]!
  const st = stairAt(o, i, j)
  if (!st) return o.baseY + L * K.rise
  const t = st.dir === 0 ? fi - i : st.dir === 2 ? 1 - (fi - i) : st.dir === 1 ? fj - j : 1 - (fj - j)
  return o.baseY + (L - 1) * K.rise + t * K.rise
}

/** The top of cell (i, j) (flat cells only; a stair cell gives its high edge). */
const topOf = (o: Outcrop, i: number, j: number): number => o.baseY + o.level[j * o.w + i]! * TUNING.outcrops.rise

/** Spots for the people of slice C: the stairs' cells, the foot of the stairs on the ground, the plateau (plaza cells and a lookout at each plateau corner facing out). */
function spotsOf(o: Outcrop): OutcropSpot[] {
  const out: OutcropSpot[] = []
  const add = (u: number, v: number, kind: OutcropSpot['kind'], faceLocal: number): void => {
    const [x, z] = toWorld(o, u, v)
    // face: atan2(dx, dz) of the world direction of the local angle `faceLocal` (atan2(v, u) in local axes)
    const wx = Math.cos(faceLocal + o.yaw), wz = Math.sin(faceLocal + o.yaw)
    out.push({ id: out.length, x, y: outcropGround(o, x, z), z, face: Math.atan2(wx, wz), kind })
  }
  const dirAngle = (dir: number): number => Math.atan2(DIRS[dir]![1], DIRS[dir]![0])
  const T = o.tiers, st0 = o.stairs[0]!, dir = st0.dir, dv = DIRS[dir]!
  for (const s of o.stairs) add(cellU(o, s.i), cellV(o, s.j), 'stair', dirAngle(dir))
  add(cellU(o, st0.i) - dv[0] * (o.cell / 2 + 1.5), cellV(o, st0.j) - dv[1] * (o.cell / 2 + 1.5), 'door', dirAngle(dir)) // on the flat apron at the foot, facing up the stairs
  const x0 = T - 1, x1 = o.w - T, z0 = T - 1, z1 = o.d - T // the plateau's cells
  for (const [i, j, fl] of [[x0, z0, Math.atan2(-1, -1)], [x1, z0, Math.atan2(-1, 1)], [x0, z1, Math.atan2(1, -1)], [x1, z1, Math.atan2(1, 1)]] as const) {
    if (stairAt(o, i, j)) continue
    add(cellU(o, i) + Math.cos(fl) * o.cell * 0.25, cellV(o, j) + Math.sin(fl) * o.cell * 0.25, 'lookout', fl)
  }
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) if (!stairAt(o, i, j) && (i + j) % 2 === 0 && !(i === x0 || i === x1) ) add(cellU(o, i), cellV(o, j), 'plaza', 0)
  return out
}

const ARENA = { block: 'arena/block', stairs: 'arena/stairs', column: 'arena/column', columnDamaged: 'arena/column-damaged', wall: 'arena/wall', banner: 'arena/banner', statue: 'arena/statue', tree: 'arena/tree', floor: 'arena/floor-detail', bricks: 'arena/bricks' } as const
/** The Mini Arena models the outcrops draw. */
export const OUTCROP_MODELS: readonly string[] = Object.values(ARENA)

/** Piece yaw turning the model's +X (or, for `towards`, its high edge at -Z) to a world direction. */
const yawX = (dx: number, dz: number): number => Math.atan2(-dz, dx)
const yawHighEdge = (dx: number, dz: number): number => Math.atan2(-dx, -dz)

/** Every prop of one outcrop (blocks, stairs, the colliders on the bottom-tier blocks, and the dressing). Deterministic from the outcrop alone. */
export function outcropProps(o: Outcrop): IslandProp[] {
  const K = TUNING.outcrops, s = o.cell
  const rng = stream(o.propSeed, 'outcrop-props')
  const out: IslandProp[] = []
  const group = hashString(`outcrop-group,${o.propSeed}`)
  const lvl = (i: number, j: number): number => (i < 0 || j < 0 || i >= o.w || j >= o.d ? 0 : o.level[j * o.w + i]!)
  const T = o.tiers
  const put = (model: string, u: number, v: number, y: number, yaw: number, scale: number, role?: IslandProp['role']): IslandProp => {
    const [x, z] = toWorld(o, u, v)
    const p: IslandProp = { model, kind: 'arena', x, z, yaw, scale, y }
    if (role) p.role = role
    out.push(p)
    return p
  }
  const axis = new Set(o.stairs.map((q) => q.j * o.w + q.i))
  // THE BODY: per cell the blocks that show (the top, and any tier with air beside it), the stairs piece on the staircase's cells.
  for (let j = 0; j < o.d; j++)
    for (let i = 0; i < o.w; i++) {
      const L = lvl(i, j), st = stairAt(o, i, j), u = cellU(o, i), v = cellV(o, j)
      const ring0 = ringOf(o.w, o.d, i, j) === 0
      let first: IslandProp | undefined // the bottom block (every bottom-ring cell has air beside it, so tier 1 is always drawn): it carries the cell's circles
      for (let t = 1; t <= L; t++) {
        const exposed = t === L || lvl(i - 1, j) < t || lvl(i + 1, j) < t || lvl(i, j - 1) < t || lvl(i, j + 1) < t
        if (!exposed) continue
        const y = o.baseY + (t - 1) * K.rise
        let p: IslandProp
        if (st && t === L) { const hv = DIRS[st.dir]!, [wx, wz] = [hv[0] * Math.cos(o.yaw) - hv[1] * Math.sin(o.yaw), hv[0] * Math.sin(o.yaw) + hv[1] * Math.cos(o.yaw)]; p = put(ARENA.stairs, u, v, y, yawHighEdge(wx, wz), s, 'tier') }
        else p = put(ARENA.block, u, v, y, -o.yaw + Math.floor(rng() * 4) * Math.PI / 2, s, 'cliff') // (a block is symmetric: its turn is for the look of the texture)
        if (t === 1) first = p
      }
      if (ring0 && first) {
        // The circles along the outer faces: r = half a cell, two per face, at the cell's middle so each reaches exactly the face (one group, so the ship slides along the wall).
        const circles: { x: number; z: number; r: number }[] = []
        const sides: [boolean, number, number][] = [[i === 0, -1, 0], [i === o.w - 1, 1, 0], [j === 0, 0, -1], [j === o.d - 1, 0, 1]]
        for (const [exposed, nu, nv] of sides) if (exposed)
          for (const k of [-1, 1]) { const [cx, cz] = toWorld(o, u - nv * k * s / 4, v + nu * k * s / 4); circles.push({ x: cx, z: cz, r: s / 2 }) }
        first.circles = circles; first.top = o.baseY + L * K.rise; first.group = group
      }
    }
  // THE DRESSING (slice B). Plateau: the cells at level T.
  const x0 = T - 1, x1 = o.w - T, z0 = T - 1, z1 = o.d - T
  const onPlateau = (i: number, j: number): boolean => i >= x0 && i <= x1 && j >= z0 && j <= z1
  const topY = o.baseY + T * K.rise
  // Plateau items keep clear of the stairs' cells and of each other: the statue at the cell farthest from the stairs, columns at the corners and banners (the weapon rack stays out: one model less in the tile, see the budget test).
  const dir0 = o.stairs[0]!.dir
  const pi = dir0 === 0 ? x1 : dir0 === 2 ? x0 : Math.floor((x0 + x1) / 2), pj = dir0 === 1 ? z1 : dir0 === 3 ? z0 : Math.floor((z0 + z1) / 2)
  const items: { u: number; v: number; r: number }[] = []
  const plate = (model: string, u: number, v: number, yaw: number, scale: number, r: number): void => {
    const ii = Math.floor(u / s + o.w / 2), jj = Math.floor(v / s + o.d / 2)
    if (axis.has(jj * o.w + ii) || items.some((q) => Math.hypot(q.u - u, q.v - v) < q.r + r)) return
    items.push({ u, v, r })
    put(model, u, v, topY, yaw, scale)
  }
  plate(ARENA.statue, cellU(o, pi), cellV(o, pj), -o.yaw + rng() * 0.3, 3, 1.1)
  const hu = (x1 - x0 + 1) * s / 2 - 0.8, hv = (z1 - z0 + 1) * s / 2 - 0.8
  const cu = (cellU(o, x0) + cellU(o, x1)) / 2, cv = (cellV(o, z0) + cellV(o, z1)) / 2
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) plate(rng() < 0.3 ? ARENA.columnDamaged : ARENA.column, cu + a * hu, cv + b * hv, rng() * Math.PI * 2, 3, 0.9)
  // two banners take the first free spot of their list (a small plateau has little room)
  const spots: readonly (readonly [number, number])[] = [[0.5, -1], [-0.5, 1], [0, -1], [0, 1], [1, 0], [-1, 0], [0.5, 1], [-0.5, -1]]
  for (let k = 0; k < 2; k++) for (const [a, b] of spots) { const n = items.length; plate(ARENA.banner, cu + a * hu, cv + b * hv, -o.yaw + rng() * 6.3, 3, 0.9); if (items.length > n) break }
  // floor tiles on the plateau (every other cell that is not the stairs)
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) if (!axis.has(j * o.w + i) && (i + j) % 2 === 1) put(ARENA.floor, cellU(o, i), cellV(o, j), topY, -o.yaw + Math.floor(rng() * 4) * Math.PI / 2, s)
  // low walls (2 m pieces, two per cell side) along the plateau's outer edge, except beside the stairs
  for (let j = z0; j <= z1; j++)
    for (let i = x0; i <= x1; i++) {
      if (axis.has(j * o.w + i)) continue
      const sides: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
      for (const [nu, nv] of sides) {
        if (lvl(i + nu, j + nv) >= T || axis.has((j + nv) * o.w + (i + nu))) continue
        const wallU = cellU(o, i) + nu * (s / 2 - 0.35), wallV = cellV(o, j) + nv * (s / 2 - 0.35)
        const alongU = -nv, alongV = nu // along the edge in local axes
        for (const k of [-1, 1]) {
          const [wx, wz] = [alongU * Math.cos(o.yaw) - alongV * Math.sin(o.yaw), alongU * Math.sin(o.yaw) + alongV * Math.cos(o.yaw)]
          put(ARENA.wall, wallU + alongU * k * s / 4, wallV + alongV * k * s / 4, topY, yawX(wx, wz), 2, 'wall')
        }
      }
    }
  // trees on the terraces in clusters (the cells that are neither the plateau nor the stairs): a seed cell and its neighbours
  const taken = new Set<number>()
  const free: number[] = []
  for (let j = 0; j < o.d; j++) for (let i = 0; i < o.w; i++) if (!onPlateau(i, j) && !axis.has(j * o.w + i)) free.push(j * o.w + i)
  const clusters = Math.max(1, Math.round(free.length / 12))
  for (let c = 0; c < clusters && free.length; c++) {
    const seedCell = free[Math.floor(rng() * free.length)]!, si = seedCell % o.w, sj = Math.floor(seedCell / o.w)
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const i = si + di, j = sj + dj, k = j * o.w + i
      if (i < 0 || j < 0 || i >= o.w || j >= o.d || !free.includes(k) || taken.has(k)) continue
      if (di !== 0 || dj !== 0) if (rng() < 0.45) continue
      taken.add(k)
      put(ARENA.tree, cellU(o, i) + (rng() - 0.5) * 1.2, cellV(o, j) + (rng() - 0.5) * 1.2, topOf(o, i, j), rng() * Math.PI * 2, 3 + rng() * 0.6)
    }
  }
  // a few broken columns on the terraces, and rubble on the flat apron at the foot (outside the circles' faces)
  for (const k of free) if (!taken.has(k) && rng() < 0.12) { const i = k % o.w, j = Math.floor(k / o.w); taken.add(k); put(ARENA.columnDamaged, cellU(o, i) + (rng() - 0.5) * 1.6, cellV(o, j) + (rng() - 0.5) * 1.6, topOf(o, i, j), rng() * Math.PI * 2, 2.5) }
  const hw = o.w * s / 2, hd = o.d * s / 2
  const foot = o.stairs[0]!, fu = cellU(o, foot.i), fv = cellV(o, foot.j)
  for (let n = 0; n < 8; n++) {
    const side = Math.floor(rng() * 4), t = (rng() * 2 - 1) * 0.9, out1 = 1 + rng() * 1.2
    const u = side === 0 ? -hw - out1 : side === 1 ? hw + out1 : t * hw, v = side === 2 ? -hd - out1 : side === 3 ? hd + out1 : t * hd
    if (Math.hypot(u - fu, v - fv) < s * 1.6 + 2) continue // the way to the stairs stays clear
    put(ARENA.bricks, u, v, o.baseY, rng() * Math.PI * 2, 1.5 + rng())
  }
  return out
}

/** Outcrop props by tile key, built once per seed and tuning. */
const tileCache = new Map<string, Map<string, IslandProp[]>>()
export function outcropPropsInTile(seed: number, tx: number, tz: number): readonly IslandProp[] {
  const set = setFor(seed)
  let m = tileCache.get(set.key)
  if (!m) {
    tileCache.clear()
    m = new Map()
    const T = TUNING.props.tile
    for (const o of set.list) for (const p of outcropProps(o)) {
      const k = `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`
      const l = m.get(k)
      if (l) l.push(p)
      else m.set(k, [p])
    }
    tileCache.set(set.key, m)
  }
  return m.get(`${tx},${tz}`) ?? []
}
