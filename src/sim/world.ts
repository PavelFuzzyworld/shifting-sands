// The bounded world (M2 slice 2): where the villages are, their names, one collision hash and the set of flat pads for all of
// them, and which villages' models are alive near the ship. Pure: no engine, no DOM. The home village stays at TUNING.world.home
// (south of the centre, as in slice 1); the others are placed by seed.
import { BIOMES, BIOME_COUNT, biomeWeightsAt, dominantBiome, type Biome } from './biomes.ts'
import { getIslands, resetIslandCache, type Island, type IslandKind } from './islands.ts'
import { placeVillages } from './villagePlacement.ts'
import { getRifts, resetRiftCache, riftColliders, riftNear } from './rifts.ts'
import { getRoutes, resetRouteCache, type Route } from './routes.ts'
import { buildHash, type Collider, type ColliderHash } from './collision.ts'
import { stream } from './rng.ts'
import type { Pad } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { layoutSeed, layoutVillage, type Village } from './village.ts'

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

const NAMES = [
  'Sandhaven', 'Dry Wells', 'Ember Quay', 'Saltwick', 'Mirage Landing', 'Duneport', 'Cinder Cove',
  "Wyrm's Rest", 'Hollow Anchor', 'Rusthaven', "Gale's End", 'Sunken Keel', 'Palm Reach', 'Whisper Dock',
] as const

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

function assemble(seed: number, places: ReturnType<typeof placeVillages>, islands: readonly Island[] = [], rifts = false): World {
  const names = villageNames(seed, places.length)
  const villages = places.map((p, i): WorldVillage => ({
    index: i,
    name: names[i]!,
    // The home village uses the seed itself (so it is the slice-1 village); the others get their own layout seeds.
    village: layoutVillage(layoutSeed(seed, i), p.cx, p.cz, p.harbor),
    biome: dominantBiome(seed, p.cx, p.cz),
  }))
  const colliders = [...villages.flatMap((v) => v.village.colliders), ...(rifts ? riftColliders(seed) : [])] // the rifts' circles (Q258) are in the full world only
  return {
    seed, villages, colliders, hash: buildHash(colliders), pads: villages.map((v) => ({ x: v.village.cx, z: v.village.cz })), islands,
    get routes() { return places.length > 1 ? getRoutes(seed) : [] }, // the home-only world has no neighbours
  }
}

/** The whole world's villages, collision hash and pads. */
export const buildWorld = (seed: number): World => assemble(seed, placeVillages(seed), getIslands(seed), true)

/** Only the home village (the `village-home` scene keeps the slice-1 situation). */
export const homeWorld = (seed: number): World => assemble(seed, placeVillages(seed).slice(0, 1))

let cached: World | undefined
/** The world for a seed, built once (scenes ask for start positions); call `resetWorldCache` after changing TUNING values it depends on. */
export function getWorld(seed: number): World {
  if (!cached || cached.seed !== seed) cached = buildWorld(seed)
  return cached
}
export const resetWorldCache = (): void => { cached = undefined; resetIslandCache(); resetRiftCache(); resetRouteCache() }

/** Which villages should have their models alive: those within `load` metres of the ship, plus those already alive until they are beyond `release` metres. */
export function activeVillages(prev: ReadonlySet<number>, x: number, z: number, centres: readonly { cx: number; cz: number }[], load = TUNING.world.loadRange, release = TUNING.world.releaseRange): Set<number> {
  const out = new Set<number>()
  centres.forEach((c, i) => {
    const d = Math.hypot(c.cx - x, c.cz - z)
    if (d < load || (prev.has(i) && d < release)) out.add(i)
  })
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
