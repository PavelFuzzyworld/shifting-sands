// Forest regions (Q289): irregular wooded patches of Kenney Mini Forest trees and undergrowth (Q784: no boulders, no ledge post since 2026-11-29) standing on the natural ground, fixed by the seed. Slices A (placement, the ring of solid circles,
// the clearance hooks, ground tint, edge trees), B (the interior, boulders, undergrowth, the thinning hook for the quality ladder) and C (the posts: lookout, ledge, treehouse; their people are src/sim/forestFolk.ts).
// Like the outcrops (outcrops.ts) and the mesas (islands.ts) the props carry their exact height and their own circles and are streamed through `layoutTile` (`forestPropsInTile`); the ground itself is NOT changed
// (so nothing in `heightAt` depends on a forest and the route planner never meets one). Q473: every tree of the edge ring and the interior (not the posts' trees) is FELLABLE: one circle at its trunk, a 'palm' collider (trees.ts): below TUNING.trees.breakSpeed the ring blocks like a wall, a faster ship tears trees down (timber, or a lumber log when the hold is full, logs.ts). Q473 (review): everything that must not be sailed through stays SOLID as 'rock' circles: the boulders, the posts' trees (the lookout's mast, the treehouse's two), the posts' platforms and the foot of their ladders, so a ship that has felled its way in cannot pass through them.
// Pure; imports no terrain write path (terrain.ts does not import this).
//
// Shape: 72 vertices 5 degrees apart at radius R (1 + .18 sin(2t + p1) + .10 sin(3t + p2) + .05 sin(5t + p3)); the outline is the polygon through them (counter-clockwise in x, z), so "inside" is one cross product
// in the vertex's sector and "near" the distance to the 72 edges.
import { biomeWeightsAt, BIOMES } from './biomes.ts'
import { getIslands, islandKeepOut, type IslandProp } from './islands.ts'
import { getOutcrops } from './outcrops.ts'
import { getRifts, riftNear } from './rifts.ts'
import { getRoutes, inLane, laneSegments } from './routes.ts'
import { hashString, mulberry32, stream } from './rng.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'

export type PostKind = 'lookout' | 'ledge' | 'treehouse'
export interface ForestPost {
  id: number
  kind: PostKind
  x: number
  /** Height (m) of the deck the person stands on. */
  y: number
  z: number
  /** Heading (rad, atan2(dx, dz) style): the way the person looks when nothing draws the eye (out over the edge). */
  face: number
}

export interface Forest {
  index: number
  seed: number
  x: number
  z: number
  /** Vertex radii (m), `SIDES` of them 5 degrees apart from angle 0 (the +x axis, towards +z). */
  R: number[]
  rMax: number
  propSeed: number
  posts: ForestPost[]
}

export const SIDES = 72
const STEP = (Math.PI * 2) / SIDES
const TAU = Math.PI * 2

const vx = (f: Pick<Forest, 'x' | 'R'>, k: number): number => f.x + f.R[((k % SIDES) + SIDES) % SIDES]! * Math.cos(k * STEP)
const vz = (f: Pick<Forest, 'z' | 'R'>, k: number): number => f.z + f.R[((k % SIDES) + SIDES) % SIDES]! * Math.sin(k * STEP)
const sectorOf = (f: Pick<Forest, 'x' | 'z'>, x: number, z: number): number => {
  let a = Math.atan2(z - f.z, x - f.x)
  if (a < 0) a += TAU
  return Math.min(SIDES - 1, Math.floor(a / STEP))
}

/** How far (m) the point lies inside the outline's chord in its own sector (negative outside). Exact for the polygon's own edge; near a vertex it is the distance to that chord's line. */
export function forestDepth(f: Forest, x: number, z: number): number {
  const k = sectorOf(f, x, z), x0 = vx(f, k), z0 = vz(f, k), ex = vx(f, k + 1) - x0, ez = vz(f, k + 1) - z0
  return (ex * (z - z0) - ez * (x - x0)) / Math.hypot(ex, ez)
}

/** Radius of the outline at angle `a` (rad from +x towards +z): where the ray from the centre meets the chord. */
export function edgeRadius(f: Forest, a: number): number {
  let t = a % TAU
  if (t < 0) t += TAU
  const k = Math.min(SIDES - 1, Math.floor(t / STEP)), p0x = vx(f, k) - f.x, p0z = vz(f, k) - f.z, ex = vx(f, k + 1) - vx(f, k), ez = vz(f, k + 1) - vz(f, k)
  const ux = Math.cos(a), uz = Math.sin(a)
  return (p0x * ez - p0z * ex) / (ux * ez - uz * ex)
}

/** Is (x, z) inside the outline? */
export function insideForest(f: Forest, x: number, z: number): boolean {
  const dx = x - f.x, dz = z - f.z
  return dx * dx + dz * dz <= f.rMax * f.rMax && forestDepth(f, x, z) >= 0
}

const segDist = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez)))
  return Math.hypot(px - ax - ex * t, pz - az - ez * t)
}
/** Metres from (x, z) to the outline (0 inside it). */
export function forestDistance(f: Forest, x: number, z: number): number {
  if (insideForest(f, x, z)) return 0
  let d = Infinity
  for (let k = 0; k < SIDES; k++) d = Math.min(d, segDist(x, z, vx(f, k), vz(f, k), vx(f, k + 1), vz(f, k + 1)))
  return d
}

/** Do the square of half-side `r` round (x, z) and the one of half-side `q` round (ox, oz) touch a common props tile? */
const sharesTile = (x: number, z: number, r: number, ox: number, oz: number, q: number): boolean => {
  const T = TUNING.props.tile, span = (c: number, h: number): [number, number] => [Math.floor((c - h) / T), Math.floor((c + h) / T)]
  const [a0, a1] = span(x, r), [b0, b1] = span(ox, q), [c0, c1] = span(z, r), [d0, d1] = span(oz, q)
  return a0 <= b1 && b0 <= a1 && c0 <= d1 && d0 <= c1
}

/** Places the forests: random centres and shapes, 500 tries per pass (the `green` biome first, then the fallback biomes for any still missing). Every draw is made whether or not the try is kept. */
export function placeForests(seed: number): Forest[] {
  const K = TUNING.forests, V = TUNING.village, W = TUNING.world
  const rng = stream(seed, 'forests')
  const out: Forest[] = []
  const villages = placeVillages(seed), islands = getIslands(seed), outcrops = getOutcrops(seed), routes = getRoutes(seed)
  getRifts(seed)
  const lim = W.size / 2 - W.rimWidth - 40
  const w4 = [0, 0, 0, 0]
  for (const names of [K.biomes, K.biomesFallback]) {
    const allowed = names.map((b) => BIOMES.indexOf(b as (typeof BIOMES)[number])).filter((k) => k >= 0)
    for (let attempt = 0; attempt < 500 && out.length < K.count; attempt++) {
      const x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim, base = K.radiusMin + rng() * (K.radiusMax - K.radiusMin)
      const p1 = rng() * TAU, p2 = rng() * TAU, p3 = rng() * TAU
      const R: number[] = []
      for (let k = 0; k < SIDES; k++) { const t = k * STEP; R.push(base * (1 + 0.18 * Math.sin(2 * t + p1) + 0.1 * Math.sin(3 * t + p2) + 0.05 * Math.sin(5 * t + p3))) }
      const rMax = Math.max(...R), body = rMax + 4
      if (Math.max(Math.abs(x), Math.abs(z)) + body > lim) continue
      if (villages.some((v) => Math.hypot(v.cx - x, v.cz - z) < V.padRadius + V.padBlend + K.villageClear + body)) continue
      if (Math.hypot(W.homeX - x, W.homeZ - z) < K.homeClear + body) continue
      if (islands.some((i) => Math.hypot(i.x - x, i.z - z) < islandKeepOut(i) + K.islandClear + body)) continue
      if (riftNear(seed, x, z, body + K.riftClear)) continue
      // No forest shares a 192 m props tile with an island's or a rock village's props (their tile budgets are pinned on their own models: islands.test.ts, outcrops.test.ts).
      if (islands.some((i) => sharesTile(x, z, body, i.x, i.z, islandKeepOut(i)))) continue
      if (outcrops.some((o) => sharesTile(x, z, body, o.x, o.z, Math.hypot(o.w, o.d) * o.cell / 2 + 3))) continue
      if (outcrops.some((o) => Math.hypot(o.x - x, o.z - z) < Math.hypot(o.w, o.d) * o.cell / 2 + TUNING.outcrops.apron + TUNING.outcrops.blend + K.outcropClear + body)) continue
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < o.rMax + body + K.spacing || sharesTile(x, z, body, o.x, o.z, o.rMax + 4))) continue
      const segs = laneSegments(routes, x - body, z - body, x + body, z + body, TUNING.traffic.laneHalf + K.laneClear)
      if (segs.length && inLane(segs, x, z, body + K.laneClear)) continue
      // biome and ground: the middle and 8 points at 0.7 of the outline
      let bio = 0, lo = heightAtRest(seed, x, z), hi = lo, n = 1 // (Q681: placement reads the ground at rest)
      biomeWeightsAt(seed, x, z, w4)
      for (const k of allowed) bio += w4[k]!
      for (let s = 0; s < 8; s++) {
        const k = s * (SIDES / 8), px = x + 0.7 * R[k]! * Math.cos(k * STEP), pz = z + 0.7 * R[k]! * Math.sin(k * STEP)
        biomeWeightsAt(seed, px, pz, w4)
        for (const q of allowed) bio += w4[q]!
        const h = heightAtRest(seed, px, pz)
        lo = Math.min(lo, h); hi = Math.max(hi, h); n++
      }
      if (bio / n < K.biomeShare || hi - lo > K.maxRelief) continue
      const f: Forest = { index: out.length, seed, x, z, R, rMax, propSeed: hashString(`forest,${seed},${out.length}`), posts: [] }
      f.posts = postsOf(f)
      out.push(f)
    }
  }
  return out
}

const POST_ORDER: readonly PostKind[] = ['lookout', 'treehouse', 'lookout', 'treehouse'] // (Q784: no 'ledge' any more: it was a stack of rocks, and forests are trees only; the kind stays in the type and in postProps for the test scenes)
/** The deck height (m above the ground) of each kind of post. */
const DECK: Record<PostKind, number> = { lookout: 8, treehouse: 6, ledge: 6.2 }

/** 2-4 posts spread round the forest, 8-20 m in from the edge (so a ship sailing past sees them), the kinds in a seeded order. */
function postsOf(f: Forest): ForestPost[] {
  const K = TUNING.forests, rng = stream(f.propSeed, 'posts')
  const n = K.postsMin + Math.floor(rng() * (K.postsMax - K.postsMin + 1)), base = rng() * TAU, first = Math.floor(rng() * POST_ORDER.length)
  const out: ForestPost[] = []
  for (let i = 0; i < n; i++) {
    const a = base + (i * TAU) / n + (rng() - 0.5) * 0.5, depth = K.postDepthMin + rng() * (K.postDepthMax - K.postDepthMin)
    const r = edgeRadius(f, a) - depth, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r
    const kind = POST_ORDER[(first + i) % POST_ORDER.length]!
    out.push({ id: i, kind, x, y: heightAtRest(f.seed, x, z) + DECK[kind], z, face: Math.atan2(Math.cos(a), Math.sin(a)) })
  }
  return out
}

interface ForestSet { key: string; list: Forest[] }
let cache: { seed: number; set: ForestSet } | undefined
let checks = 0
const keyOf = (seed: number): string => JSON.stringify([seed, TUNING.forests, TUNING.outcrops, TUNING.world.size, TUNING.world.rimWidth, TUNING.world.homeX, TUNING.world.homeZ, TUNING.village, TUNING.islands, TUNING.rifts, TUNING.biome, TUNING.terrain, TUNING.traffic.laneHalf, TUNING.traffic.islandMargin, TUNING.props.tile])
function setFor(seed: number): ForestSet {
  // The key is a JSON.stringify: checked once in a while (a tuning change), not on every call.
  if (!cache || cache.seed !== seed || (++checks & 1023) === 0) {
    const key = keyOf(seed)
    if (!cache || cache.seed !== seed || cache.set.key !== key) cache = { seed, set: { key, list: placeForests(seed) } }
  }
  return cache!.set
}
/** Forget the placement (after changing TUNING values it depends on). */
export const resetForestCache = (): void => { cache = undefined; tileCache.clear() }

/** The seed's forests (built once). */
export const getForests = (seed: number): readonly Forest[] => setFor(seed).list

/** The forest holding (x, z) and how far inside its outline the point is (m), or undefined. */
export function forestAt(seed: number, x: number, z: number): { forest: Forest; depth: number } | undefined {
  for (const f of setFor(seed).list) {
    const dx = x - f.x, dz = z - f.z
    if (dx * dx + dz * dz > f.rMax * f.rMax) continue
    const depth = forestDepth(f, x, z)
    if (depth >= 0) return { forest: f, depth }
  }
  return undefined
}

/** Is (x, z) within `margin` metres of a forest (inside it or that close to its outline)? Routes, props and the camps use it. */
export function forestNear(seed: number, x: number, z: number, margin = 0): boolean {
  for (const f of setFor(seed).list) {
    const dx = x - f.x, dz = z - f.z, R = f.rMax + margin
    if (dx * dx + dz * dz > R * R) continue
    if (insideForest(f, x, z)) return true
    if (margin > 0 && forestDistance(f, x, z) < margin) return true
  }
  return false
}

const FLOOR: readonly [number, number, number] = [0.16, 0.27, 0.1] // the forest floor: a dark leaf green
/** Turns a ground colour toward the forest-floor green inside a forest (fading in over the first 6 m). Writes into `c`. */
export function forestTint(seed: number, x: number, z: number, c: { r: number; g: number; b: number }): void {
  const hit = forestAt(seed, x, z)
  if (!hit) return
  const t = Math.min(1, hit.depth / 6), f = t * t * (3 - 2 * t) * 0.85
  c.r += (FLOOR[0] - c.r) * f; c.g += (FLOOR[1] - c.g) * f; c.b += (FLOOR[2] - c.b) * f
}

/** Share (0..1) of the forest floor at (x, z) for the maps' ground colour. */
export function forestWeight(seed: number, x: number, z: number): number {
  const hit = forestAt(seed, x, z)
  if (!hit) return 0
  const t = Math.min(1, hit.depth / 10)
  return t * t * (3 - 2 * t)
}

// ---- the props ----

const FOREST = {
  tree: 'forest/tree', treeHigh: 'forest/tree-high', rocksHigh: 'forest/rocks-high', rocksLow: 'forest/rocks-low', stones: 'forest/stones', grass: 'forest/patch-grass', plant: 'forest/plant',
  platform: 'forest/building-platform', roof: 'forest/building-roof', ladder: 'forest/ladder', bridge: 'forest/bridge', flag: 'forest/flag',
} as const
/** The Mini Forest models the forests draw (the other pack models are copied but unused so far). */
export const FOREST_USED_MODELS: readonly string[] = Object.values(FOREST)

/** Scale of the posts' timber pieces: a person is 0.67 m tall (characters scale 2), so a platform is about 2.6 m wide. */
const PIECE = 2

/** Every prop of one forest (the edge ring with its circles, the interior, the posts). Deterministic from the forest alone; `keep` thins the interior trees (see TUNING.forests.interiorKeep). */
export function forestProps(f: Forest, keep = TUNING.forests.interiorKeep): IslandProp[] {
  const K = TUNING.forests, out: IslandProp[] = []
  const rng = stream(f.propSeed, 'forest-props')
  const ground = (x: number, z: number): number => heightAtRest(f.seed, x, z) // (Q681: forests never stand on drifting ground, test/sandDrift.test.ts, so the rest ground is also the floor and the live ground there)
  const low = (x: number, z: number, q: number): number => Math.min(ground(x, z), ground(x + q, z), ground(x - q, z), ground(x, z + q), ground(x, z - q))
  const put = (model: string, x: number, z: number, y: number, yaw: number, scale: number): IslandProp => {
    const p: IslandProp = { model, kind: 'forest', x, z, yaw, scale, y }
    out.push(p)
    return p
  }
  /** A tree stands with its foot sunk 0.1 m into the lowest ground round the trunk. */
  const tree = (x: number, z: number, high: boolean, scale: number, yaw: number): IslandProp => put(high ? FOREST.treeHigh : FOREST.tree, x, z, low(x, z, 0.4) - 0.1, yaw, scale)
  /** Q473: a tree of the edge ring or the interior can be felled: one solid circle at its trunk (a 'palm' collider that a fast ship tears down), no group. The posts' trees stay as they are. */
  const fellable = (t: IslandProp): IslandProp => { t.circles = [{ x: t.x, z: t.z, r: K.trunkR }]; t.fellable = true; return t }
  /** Q473: a solid that stays: one 'rock' circle at the prop (r = 0.45 of the model's wider side x scale, `r` given for a trunk), as high as the model; small ones do not pull the camera in. */
  const solid = (p: IslandProp, r?: number, top?: number): IslandProp => {
    const fp = MODEL_FOOTPRINTS[p.model]!, k = p.scale ?? 1
    p.circles = [{ x: p.x, z: p.z, r: r ?? 0.45 * Math.max(fp.size[0], fp.size[2]) * k }]
    p.top = top ?? (p.y ?? 0) + fp.max[1] * k
    p.occludes = false
    return p
  }
  /** A boulder: rocks-high is centred on its origin (-0.5..0.5), the others stand on it; sunk a little into the lowest ground under it. */
  const boulder = (x: number, z: number, scale: number, pick: number, yaw: number): IslandProp => {
    const g = low(x, z, Math.min(2, scale * 0.3))
    return solid(pick < 0.45 ? put(FOREST.rocksHigh, x, z, g + 0.35 * scale, yaw, scale) : pick < 0.8 ? put(FOREST.rocksLow, x, z, g - 0.1 * scale, yaw, scale) : put(FOREST.stones, x, z, g - 0.05 * scale, yaw, scale))
  }
  // THE EDGE: a slot every edgeStep metres along the outline (the leftover carries over the vertices). Each slot has a tree 2 m inside the outline carrying one circle 3 m inside it (so the ring's circles reach 1 m beyond the outline), and sometimes a boulder beside it.
  let carry = 0
  for (let k = 0; k < SIDES; k++) {
    const x0 = vx(f, k), z0 = vz(f, k), ex = vx(f, k + 1) - x0, ez = vz(f, k + 1) - z0, len = Math.hypot(ex, ez), tx = ex / len, tz = ez / len, nx = tz, nz = -tx // outward normal (counter-clockwise outline)
    let s = carry
    for (; s < len; s += K.edgeStep) {
      const cx = x0 + tx * s, cz = z0 + tz * s
      const a = rng(), b = rng(), c = rng(), d = rng(), e = rng()
      const t = fellable(tree(cx - nx * 2, cz - nz * 2, a < 0.3, 3.5 + b * 1.5, c * TAU))
      t.top = ground(cx, cz) + K.canopy; t.occludes = true // (the camera is pulled in below the canopy, as with the old ring)
      if (d < K.edgeBoulders) {
        const sc = 3 + e * 4, off = 0.45 * sc // the boulder's outer side stays about on the outline: the ship stops at the circles, 1 m beyond it
        boulder(cx - nx * off + tx * (K.edgeStep / 2), cz - nz * off + tz * (K.edgeStep / 2), sc, rng(), rng() * TAU)
      }
    }
    carry = s - len // (the first slot of the next edge: what overshot this one)
  }
  // THE INTERIOR: a jittered grid of trees, `treeSpacing` m a cell, none in the edge band or a post's clearing; a share are boulders, a share have undergrowth.
  const s = K.treeSpacing, r0 = f.rMax + s
  let counter = 0
  for (let i = Math.floor((f.x - r0) / s); i <= Math.floor((f.x + r0) / s); i++)
    for (let j = Math.floor((f.z - r0) / s); j <= Math.floor((f.z + r0) / s); j++) {
      const rc = mulberry32(hashString(`${f.propSeed},${i},${j}`))
      const u = rc(), v = rc(), kind = rc(), sc = rc(), yaw = rc() * TAU, high = rc(), under = rc(), ux = rc(), uz = rc(), pick = rc(), upick = rc()
      const x = (i + 0.5 + (u - 0.5) * 0.8) * s, z = (j + 0.5 + (v - 0.5) * 0.8) * s
      if (forestDepth(f, x, z) < K.edgeBand || (x - f.x) ** 2 + (z - f.z) ** 2 > f.rMax * f.rMax) continue
      if (f.posts.some((p) => Math.hypot(p.x - x, p.z - z) < K.clearing)) continue
      if (kind < K.interiorBoulders) boulder(x, z, 4 + sc * 4, pick, yaw)
      else if (counter++ % Math.max(1, Math.round(keep)) === 0) fellable(tree(x, z, high < 0.4, 4 + sc * 2, yaw))
      if (under < K.undergrowth) {
        const gx = x + (ux - 0.5) * s * 0.8, gz = z + (uz - 0.5) * s * 0.8
        if (forestDepth(f, gx, gz) >= K.edgeBand && !f.posts.some((p) => Math.hypot(p.x - gx, p.z - gz) < K.clearing))
          upick < 0.7 ? put(FOREST.plant, gx, gz, low(gx, gz, 0.5) - 0.02, yaw, 3 + sc * 2) : put(FOREST.grass, gx, gz, low(gx, gz, 0.8) + 0.02, yaw, 3 + sc * 2)
      }
    }
  // THE POSTS.
  const postTree = (x: number, z: number, high: boolean, scale: number, yaw: number): IslandProp => solid(tree(x, z, high, scale, yaw), K.trunkR, undefined) // (the post's own trees are solid, not fellable)
  for (const p of f.posts) postProps(p, put, ground, postTree, boulder, solid)
  return out
}

/** The pieces of a post. `face` points out over the edge (atan2(dx, dz)): out = (sin face, cos face). */
function postProps(p: ForestPost, put: (model: string, x: number, z: number, y: number, yaw: number, scale: number) => IslandProp, ground: (x: number, z: number) => number, tree: (x: number, z: number, high: boolean, scale: number, yaw: number) => IslandProp, boulder: (x: number, z: number, scale: number, pick: number, yaw: number) => IslandProp, solid: (p: IslandProp, r?: number, top?: number) => IslandProp): void {
  const ox = Math.sin(p.face), oz = Math.cos(p.face), tx = -oz, tz = ox // out, and along the edge
  const g = ground(p.x, p.z), yawOut = Math.atan2(ox, oz) // a model's +Z (its front) then points out
  const yawAlong = Math.atan2(-tz, tx) // a model's +X points along the edge
  const ladder = (lx: number, lz: number, base: number, top: number): void => { for (let y = base; y < top - 1e-6; y += PIECE) { const l = put(FOREST.ladder, lx, lz, y, yawOut, PIECE); if (y === base) solid(l, 0.6, base + 2.5) } }
  if (p.kind === 'lookout') {
    // a tall tree as the mast, a platform 8 m up beside it with a roof and a flag, a ladder up its front
    tree(p.x - tx * 1.9, p.z - tz * 1.9, true, 7, p.face)
    solid(put(FOREST.platform, p.x, p.z, p.y - 0.5 * PIECE, yawOut, PIECE), 1.1, p.y)
    put(FOREST.roof, p.x, p.z, p.y, yawOut, PIECE)
    put(FOREST.flag, p.x + tx * 1.1, p.z + tz * 1.1, p.y + 1.05 * PIECE, yawOut, PIECE)
    ladder(p.x + ox * 1.3, p.z + oz * 1.3, g, p.y - 0.5 * PIECE)
  } else if (p.kind === 'treehouse') {
    // two platforms 6 m up, joined by a bridge along the edge, a tree behind each, a ladder to the first and a roof on the second
    const gap = 5.2, bx = p.x + tx * gap, bz = p.z + tz * gap
    tree(p.x - ox * 1.9, p.z - oz * 1.9, true, 6, p.face)
    tree(bx - ox * 1.9, bz - oz * 1.9, false, 6, p.face + 1)
    solid(put(FOREST.platform, p.x, p.z, p.y - 0.5 * PIECE, yawOut, PIECE), 1.1, p.y)
    solid(put(FOREST.platform, bx, bz, p.y - 0.5 * PIECE, yawOut, PIECE), 1.1, p.y)
    put(FOREST.bridge, p.x + tx * gap / 2, p.z + tz * gap / 2, p.y - 0.47 * 2.5, yawAlong, 2.5)
    put(FOREST.roof, bx, bz, p.y, yawOut, PIECE)
    ladder(p.x + ox * 1.3, p.z + oz * 1.3, g, p.y - 0.5 * PIECE)
  } else {
    // a ledge: three rocks stacked, the person on the top one (the boulders' tops are rounded: the deck height is a little below the stack's top)
    boulder(p.x, p.z, 5, 0.1, p.face)
    boulder(p.x + ox * 0.7, p.z + oz * 0.7, 3.6, 0.1, p.face + 1)
    boulder(p.x + ox * 1.2, p.z + oz * 1.2, 2.4, 0.1, p.face + 2)
    boulder(p.x - ox * 3.5 + tx * 2, p.z - oz * 3.5 + tz * 2, 3, 0.9, p.face)
  }
}

/** Forest props by tile key, built once per seed and tuning. */
const tileCache = new Map<string, Map<string, IslandProp[]>>()
/** The forests' props whose tile is (tx, tz). */
export function forestPropsInTile(seed: number, tx: number, tz: number): readonly IslandProp[] {
  const set = setFor(seed)
  if (!set.list.length) return []
  let m = tileCache.get(set.key)
  if (!m) {
    tileCache.clear()
    m = new Map()
    const T = TUNING.props.tile
    for (const f of set.list) for (const p of forestProps(f)) {
      const k = `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`
      const l = m.get(k)
      if (l) l.push(p)
      else m.set(k, [p])
    }
    tileCache.set(set.key, m)
  }
  return m.get(`${tx},${tz}`) ?? []
}

/** The interior-thinning hook for the quality ladder (Q294): keep every `k`-th interior tree (1 = all; the edge ring, boulders, undergrowth and posts always stay). The change reaches tiles built after it (the cache is rebuilt; live tiles keep what they have until they are released). */
export function setForestInteriorKeep(k: number): void {
  TUNING.forests.interiorKeep = Math.max(1, Math.round(k))
  tileCache.clear()
}
