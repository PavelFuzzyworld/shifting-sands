// The bounded world (M2 slice 2): where the villages are, their names, one collision hash and the set of flat pads for all of
// them, and which villages' models are alive near the ship. Pure: no engine, no DOM. The home village stays at TUNING.world.home
// (south of the centre, as in slice 1); the others are placed by seed.
import { BIOMES, BIOME_COUNT, biomeWeightsAt, dominantBiome, type Biome } from './biomes.ts'
import { getIslands, islandKeepOut, resetIslandCache, type Island, type IslandKind } from './islands.ts'
import { placeVillages } from './villagePlacement.ts'
import { getRifts, resetRiftCache, riftColliders, riftNear } from './rifts.ts'
import { getOutcrops, outcropNear, resetOutcropCache } from './outcrops.ts'
import { getLighthouses, resetLighthouseCache } from './lighthouses.ts'
import { edgeRadius, forestNear, getForests, resetForestCache } from './forests.ts'
import { getRoutes, resetRouteCache, type Route } from './routes.ts'
import { buildHash, type Collider, type ColliderHash } from './collision.ts'
import { stream } from './rng.ts'
import type { Pad } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { DOCK_SLOTS, layoutSeed, layoutVillage, type Village } from './village.ts'
import { VILLAGE_NAMES } from '../content/villageNames.ts'
import { applyCondition, batter, conditionFor, TIERS, villageTierFor } from './villageCondition.ts'
import { makeSpec, type SizeClass, type VillageSpec, type WallShape } from './villageSpec.ts'

export { placeVillages }

export interface WorldVillage {
  index: number
  name: string
  village: Village
  /** The biome the village stands in. */
  biome: Biome
}

export interface World {
  seed: number
  villages: WorldVillage[]
  colliders: Collider[]
  hash: ColliderHash
  pads: Pad[]
  /** The islands in the desert (Q215). Empty in the home-only world (`homeWorld`), which only the `village-home` / `night-village` scenes use: they force plain dunes, and under that override neither the ground (`heightAt`) nor the props have islands. */
  islands: readonly Island[]
  /** The trade routes (Q213; built on first use, then cached per seed: src/sim/routes.ts). Empty in the home-only world. */
  readonly routes: readonly Route[]
}

const NAMES = VILLAGE_NAMES

/** Shuffled with the seed: village `i` is NAMES-shuffled[i]. */
export function villageNames(seed: number, count: number): string[] {
  const rng = stream(seed, 'village-names')
  const pool = [...NAMES]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, count)
}

function assemble(seed: number, places: readonly { cx: number; cz: number; harbor: readonly [number, number]; spec?: VillageSpec }[], islands: readonly Island[] = [], rifts = false, routed = true, build: (i: number, p: { cx: number; cz: number; harbor: readonly [number, number]; spec?: VillageSpec }) => Village = (i, p) => { const base = layoutVillage(layoutSeed(seed, i), p.cx, p.cz, p.harbor, dockLevels ? dockLevels(i) : DOCK_SLOTS, p.spec); const v = applyCondition(base, conditionFor(villageTierFor(seed, i), base)); return i === 0 && dockLevels ? batter(v, seed) : v /* (Q773: the home village's storm damage in the game's own start; none in the perfect world, Utopia and the scenes) */ }): World {
  const names = villageNames(seed, places.length)
  const villages = places.map((p, i): WorldVillage => ({
    index: i,
    name: names[i]!,
    // The home village uses the seed itself (so it is the slice-1 village); the others get their own layout seeds.
    village: build(i, p),
    biome: dominantBiome(seed, p.cx, p.cz),
  }))
  const colliders = [...villages.flatMap((v) => v.village.colliders), ...(rifts ? riftColliders(seed) : [])] // the rifts' circles (Q258) are in the full world only
  return {
    seed, villages, colliders, hash: buildHash(colliders), pads: villages.map((v) => ({ x: v.village.cx, z: v.village.cz, extra: v.village.padExtra })), islands,
    get routes() { return routed && places.length > 1 ? getRoutes(seed) : [] }, // the home-only world has no neighbours
  }
}

/** The `village-sizes` scene's world (Q300): eight villages of different size classes and wall shapes on a grid, 180 m apart in two rows (harbors facing +z), for looking at them side by side; no routes, no islands. */
export const SIZES_SAMPLE: readonly (readonly [SizeClass, WallShape, boolean])[] = [['S', 'square', false], ['M', 'hex', false], ['M', 'rect', false], ['L', 'oct', false], ['L', 'ell', false], ['L', 'rect', true], ['XL', 'oct', false], ['XL', 'ell', false]]
export const sizesWorld = (seed: number): World => assemble(seed, SIZES_SAMPLE.map(([size, shape, along], i) => ({ cx: ((i % 4) - 1.5) * 180, cz: i < 4 ? -130 : 150, harbor: [0, 1] as const, spec: makeSpec(size, shape, { along, mirror: false, houseRoll: 0.5 }) })), [], false, false)

/** The `village-condition` scene's world (Q301): ONE city (an XL octagon) built four times from the same layout, in the four tiers ruined, degraded, restored, ultimate side by side (180 m apart, harbors facing +z). No routes, no islands. */
export const conditionWorld = (seed: number): World => {
  const spec = makeSpec('XL', 'oct', { along: false, mirror: false, houseRoll: 0.5 })
  return assemble(seed, TIERS.map((_, i) => ({ cx: (i - 1.5) * 180, cz: 0, harbor: [0, 1] as const, spec })), [], false, false, (i, p) => {
    const base = layoutVillage(layoutSeed(seed, 1), p.cx, p.cz, p.harbor, DOCK_SLOTS, p.spec)
    return applyCondition(base, conditionFor(TIERS[i]!, base))
  })
}

/** The whole world's villages, collision hash and pads. */
export const buildWorld = (seed: number): World => assemble(seed, placeVillages(seed), getIslands(seed), true)

/** Q773: the whole world as the game's own start shows it: every village built as in the perfect world, the home village with its one dock and the storm damage (`batter`). For the `new-game` scene, whose Mayor talks about that damage. */
export const batteredWorld = (seed: number): World => assemble(seed, placeVillages(seed), getIslands(seed), true, true, (i, p) => {
  const base = layoutVillage(layoutSeed(seed, i), p.cx, p.cz, p.harbor, i === 0 ? 1 : DOCK_SLOTS, p.spec), v = applyCondition(base, conditionFor(villageTierFor(seed, i), base))
  return i === 0 ? batter(v, seed) : v
})

/** Only the home village (the `village-home` scene keeps the slice-1 situation). */
export const homeWorld = (seed: number): World => assemble(seed, placeVillages(seed).slice(0, 1))

/** Q338: the built-dock count of each village of the world `buildWorld` / `getWorld` build (the game's dock progression), or undefined for the perfect world (every dock built: tests, test scenes). Set with `setDockLevels`. */
let dockLevels: ((vi: number) => number) | undefined
let dockLevelsSig = ''
/** Sets the dock progression the next world is built with (`sig` names the state, so the cache is dropped only when it changes). Undefined: the perfect world. */
export function setDockLevels(levels: ((vi: number) => number) | undefined, sig = ''): void {
  const next = levels ? sig : ''
  if (next !== dockLevelsSig || !levels !== !dockLevels) cached = undefined
  dockLevels = levels; dockLevelsSig = next
}

let cached: World | undefined
/** The world for a seed, built once (scenes ask for start positions); call `resetWorldCache` after changing TUNING values it depends on. */
export function getWorld(seed: number): World {
  if (!cached || cached.seed !== seed) cached = buildWorld(seed)
  return cached
}
export const resetWorldCache = (): void => { cached = undefined; resetIslandCache(); resetRiftCache(); resetOutcropCache(); resetLighthouseCache(); resetForestCache(); resetRouteCache() }

/** Which villages should have their models alive: those within `load` metres of the ship, plus those already alive until they are beyond `release` metres. */
export function activeVillages(prev: ReadonlySet<number>, x: number, z: number, centres: readonly { cx: number; cz: number }[], load = TUNING.world.loadRange, release = TUNING.world.releaseRange): Set<number> {
  return activeVillagesAt(prev, [{ x, z, solid: true }], centres, load, release)
}

/** Q818 (Pavel 2026-11-30: "rendering isn't tied to the player vessel, but rather to the camera"): the same for several anchors (the ship, and a far view anchor): a village is alive when it is within `load` of any anchor, and stays alive until it is beyond `release` of every one. A village that only a NON-solid (far) anchor wants is started at most `maxNewFar` per call (a village's models are the heaviest thing to build: one a frame), nearest first; those the ship wants are never held back. So up to two village discs can be alive at once. */
export function activeVillagesAt(prev: ReadonlySet<number>, anchors: readonly { x: number; z: number; solid: boolean }[], centres: readonly { cx: number; cz: number }[], load = TUNING.world.loadRange, release = TUNING.world.releaseRange, maxNewFar = Infinity): Set<number> {
  const out = new Set<number>()
  const far: { i: number; d: number }[] = []
  centres.forEach((c, i) => {
    let dAny = Infinity, dSolid = Infinity
    for (const a of anchors) { const d = Math.hypot(c.cx - a.x, c.cz - a.z); if (d < dAny) dAny = d; if (a.solid && d < dSolid) dSolid = d }
    if (prev.has(i) ? dAny < release : false) out.add(i)
    else if (dSolid < load) out.add(i)
    else if (dAny < load) far.push({ i, d: dAny })
  })
  far.sort((p, q) => p.d - q.d)
  for (const f of far.slice(0, maxNewFar)) out.add(f.i)
  return out
}

/** A start deep inside `biome` for a test scene: the place where a ring of 8 points 90 m round it has the highest minimum weight (so the biome lasts a while in every direction), well inside the rim, clear of every village; ties go to the one nearest the world centre, facing it. */
export function biomeSpot(world: World, biome: Biome): { x: number; z: number; heading: number } {
  const half = TUNING.world.size / 2 - 250
  const k = BIOMES.indexOf(biome)
  let best: { x: number; z: number; score: number } | undefined
  const w = new Array<number>(BIOME_COUNT).fill(0)
  const at = (x: number, z: number): number => biomeWeightsAt(world.seed, x, z, w)[k]!
  for (let x = -half; x <= half; x += 32)
    for (let z = -half; z <= half; z += 32) {
      if (world.villages.some((v) => Math.hypot(v.village.cx - x, v.village.cz - z) < 200)) continue
      let ring = at(x, z)
      for (let a = 0; a < 8; a++) ring = Math.min(ring, at(x + Math.cos(a * Math.PI / 4) * 90, z + Math.sin(a * Math.PI / 4) * 90))
      const score = Math.round(ring * 100) / 100 - Math.hypot(x, z) / 100000
      if (!best || score > best.score) best = { x, z, score }
    }
  if (!best) throw new Error(`no spot in ${biome}`)
  const heading = Math.hypot(best.x, best.z) > 1 ? Math.atan2(best.x, best.z) : 0 // facing the centre: forward(ψ) = (-sin ψ, -cos ψ)
  return { x: best.x, z: best.z, heading }
}

/** The rim scene's start: 240 m inside the edge at +z, clear of the villages, facing the edge. */
export function rimSpot(world: World): { x: number; z: number; heading: number } {
  const z = TUNING.world.size / 2 - 240
  let bestX = 0, bestD = -1
  for (let x = -600; x <= 600; x += 50) {
    const d = Math.min(...world.villages.map((v) => Math.hypot(v.village.cx - x, v.village.cz - z)))
    if (d > bestD) { bestD = d; bestX = x }
  }
  return { x: bestX, z, heading: Math.PI } // facing +z
}

/** A start for the island scenes: up to 70 m beyond the edge of the first island of `kind`, on its approach side (the middle of a rock island's first gap, so the ship sails in through it), facing the island's centre. If that point would lie in the rim ramp the start is pulled in toward the island until it is inside it. */
export function islandSpot(world: World, kind: IslandKind): { x: number; z: number; heading: number } {
  const isl = world.islands.find((i) => i.kind === kind)
  if (!isl) throw new Error(`no ${kind} island`)
  const dx = Math.cos(isl.approach), dz = Math.sin(isl.approach)
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth
  let d = isl.radius + 70
  while (d > isl.radius + 5 && Math.max(Math.abs(isl.x + dx * d), Math.abs(isl.z + dz * d)) > lim) d -= 2
  return { x: isl.x + dx * d, z: isl.z + dz * d, heading: Math.atan2(dx, dz) } // forward(psi) = (-sin psi, -cos psi) must point at (-dx, -dz)
}

/** A start for the rift scene (Q258): 45 m from the lip of the first rift's widest point, on the side where the way is clear (the sides of the centre line first), facing that point. */
export function riftSpot(world: World): { x: number; z: number; heading: number } {
  const r = getRifts(world.seed)[0]
  if (!r) throw new Error('no rift')
  const i = r.hw.indexOf(Math.max(...r.hw)), hw = r.hw[i]!
  const j0 = Math.max(0, i - 1), j1 = Math.min(r.x.length - 1, i + 1)
  const tx = r.x[j1]! - r.x[j0]!, tz = r.z[j1]! - r.z[j0]!, tl = Math.hypot(tx, tz) || 1
  const base = Math.atan2(tx / tl, -tz / tl) // the left normal's angle (atan2(z, x) of (-tz, tx))
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth
  for (const a of [Math.atan2(tx / tl, -tz / tl), Math.atan2(-tx / tl, tz / tl), ...[1, 2, 3, 4, 5, 6, 7].map((k) => base + k * Math.PI / 4)]) {
    const dx = Math.cos(a), dz = Math.sin(a), x = r.x[i]! + dx * (hw + 45), z = r.z[i]! + dz * (hw + 45)
    if (Math.max(Math.abs(x), Math.abs(z)) > lim - 10 || riftNear(world.seed, x, z, 20)) continue
    return { x, z, heading: Math.atan2(dx, dz) }
  }
  throw new Error('no clear approach to the rift')
}

/** A start for the outcrop scene (Q286): 55 m from the foot of the first outcrop's staircase, on the side it climbs from, facing the outcrop; the nearest of the four sides' mid-points that is clear if that one is not. */
export function outcropSpot(world: World): { x: number; z: number; heading: number } {
  const o = getOutcrops(world.seed)[0]
  if (!o) throw new Error('no outcrop')
  const st = o.stairs[0]!, dirs: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth
  const order = [st.dir, (st.dir + 1) & 3, (st.dir + 3) & 3, (st.dir + 2) & 3]
  for (const k of order) {
    const [lu, lv] = dirs[k]!, c = Math.cos(o.yaw), s = Math.sin(o.yaw)
    const dx = -(lu * c - lv * s), dz = -(lu * s + lv * c) // away from the outcrop on side k: local direction -(lu, lv) points to the side where that stair axis starts
    const half = (k & 1 ? o.d : o.w) * o.cell / 2
    const x = o.x + dx * (half + 55), z = o.z + dz * (half + 55)
    if (Math.max(Math.abs(x), Math.abs(z)) > lim - 10) continue
    return { x, z, heading: Math.atan2(dx, dz) } // forward(psi) = (-sin psi, -cos psi) must point at (-dx, -dz): psi = atan2(dx, dz)
  }
  throw new Error('no clear approach to the outcrop')
}

/** A start for the forest scenes (Q289): `standoff` m (55 default, the `forest` scene) outside the first forest's edge, on the side of its first post (so the post is the thing in front of you), facing the forest's middle; the angle is turned aside in steps if the way is not clear. */
export function forestSpot(world: World, standoff = 55): { x: number; z: number; heading: number } {
  const f = getForests(world.seed)[0]
  if (!f) throw new Error('no forest')
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth, a0 = Math.atan2(f.posts[0]!.z - f.z, f.posts[0]!.x - f.x)
  for (const da of [0, 0.15, -0.15, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5, 2, -2, 3]) {
    const a = a0 + da, r = edgeRadius(f, a) + standoff, dx = Math.cos(a), dz = Math.sin(a), x = f.x + dx * r, z = f.z + dz * r
    if (Math.max(Math.abs(x), Math.abs(z)) > lim - 10 || forestNear(world.seed, x, z, standoff * 0.6)) continue
    return { x, z, heading: Math.atan2(dx, dz) } // forward(psi) = (-sin psi, -cos psi) must point at (-dx, -dz): psi = atan2(dx, dz)
  }
  throw new Error('no clear approach to the forest')
}

/** A start for the lighthouse scenes (Q268): `standoff` m (140 for `lighthouse`, 900 for `lighthouse-far`) from the first lighthouse, facing it, on the side of the island's approach (a mesa or spires island) or the stairs' foot (an outcrop); never on the island's own plateau or ramp, and turned aside in steps if the way is not clear. */
export function lighthouseSpot(world: World, standoff = 140): { x: number; z: number; heading: number } {
  const l = getLighthouses(world.seed)[0]
  if (!l) throw new Error('no lighthouse')
  const isl = l.source !== 'outcrop' ? getIslands(world.seed)[l.ref]! : undefined
  const o = l.source === 'outcrop' ? getOutcrops(world.seed)[l.ref]! : undefined
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth
  const r = Math.max(standoff, isl ? isl.radius + isl.blend + 40 : 0)
  const dv: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const a0 = isl ? isl.approach : o ? (() => { const [lu, lv] = dv[o.stairs[0]!.dir]!, c = Math.cos(o.yaw), sn = Math.sin(o.yaw); return Math.atan2(-(lu * sn + lv * c), -(lu * c - lv * sn)) })() : 0 // the side the stairs start on
  for (const da of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5, 2, -2, 3]) {
    const a = a0 + da, dx = Math.cos(a), dz = Math.sin(a), x = l.x + dx * r, z = l.z + dz * r
    if (Math.max(Math.abs(x), Math.abs(z)) > lim - 10 || riftNear(world.seed, x, z, 30) || outcropNear(world.seed, x, z, 20) || forestNear(world.seed, x, z, 30)) continue
    if (getIslands(world.seed).some((i) => Math.hypot(i.x - x, i.z - z) < islandKeepOut(i) + 20)) continue
    return { x, z, heading: Math.atan2(dx, dz) } // forward(psi) = (-sin psi, -cos psi) must point at (-dx, -dz): psi = atan2(dx, dz)
  }
  throw new Error('no clear approach to the lighthouse')
}
