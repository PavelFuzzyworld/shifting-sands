// The bounded world (M2 slice 2): where the villages are, their names, one collision hash and the set of flat pads for all of
// them, and which villages' models are alive near the ship. Pure: no engine, no DOM. The home village stays at TUNING.world.home
// (south of the centre, as in slice 1); the others are placed by seed.
import { BIOMES, BIOME_COUNT, biomeWeightsAt, dominantBiome, type Biome } from './biomes.ts'
import { buildHash, type Collider, type ColliderHash } from './collision.ts'
import { stream } from './rng.ts'
import type { Pad } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { HOME, layoutVillage, type Village } from './village.ts'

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

/** Badlands terraces (up to 17 m) would leave a village's flat 4 m pad in a pit or on a cliff: no village where badlands weigh in anywhere within the pad and its blend plus the biome fade. */
function nearBadlands(seed: number, cx: number, cz: number): boolean {
  const reach = TUNING.village.padRadius + TUNING.village.padBlend + TUNING.biome.blur
  const k = BIOMES.indexOf('badlands')
  const w = new Array<number>(BIOME_COUNT).fill(0)
  for (const r of [0, reach / 2, reach])
    for (let a = 0; a < (r === 0 ? 1 : 12); a++)
      if (biomeWeightsAt(seed, cx + Math.cos(a * Math.PI / 6) * r, cz + Math.sin(a * Math.PI / 6) * r, w)[k]! > 0.02) return true
  return false
}

/** Village centres and harbor directions: home first (fixed), then 4-5 more at least villageSpacing apart, villageMargin inside the edge and clear of the badlands. Harbors face the world centre (open ground, away from the rim), turned a little by the seed. */
export function placeVillages(seed: number): { cx: number; cz: number; harbor: readonly [number, number] }[] {
  const W = TUNING.world
  const rng = stream(seed, 'villages')
  const lim = W.size / 2 - W.villageMargin
  const want = W.villageCountMin + Math.floor(rng() * (W.villageCountMax - W.villageCountMin + 1))
  const pts: { cx: number; cz: number; harbor: readonly [number, number] }[] = [{ cx: HOME.cx, cz: HOME.cz, harbor: HOME.harbor }]
  for (let attempt = 0; attempt < 5000 && pts.length < want; attempt++) {
    const cx = (rng() * 2 - 1) * lim, cz = (rng() * 2 - 1) * lim
    if (pts.some((p) => Math.hypot(p.cx - cx, p.cz - cz) < W.villageSpacing)) continue
    if (nearBadlands(seed, cx, cz)) continue
    const d = Math.hypot(cx, cz)
    const a = d > 60 ? Math.atan2(-cz, -cx) + (rng() - 0.5) : rng() * Math.PI * 2
    pts.push({ cx, cz, harbor: [Math.cos(a), Math.sin(a)] })
  }
  return pts
}

function assemble(seed: number, places: ReturnType<typeof placeVillages>): World {
  const names = villageNames(seed, places.length)
  const villages = places.map((p, i): WorldVillage => ({
    index: i,
    name: names[i]!,
    // The home village uses the seed itself (so it is the slice-1 village); the others get their own layout seeds.
    village: i === 0 ? layoutVillage(seed, p.cx, p.cz, p.harbor) : layoutVillage((Math.imul(seed, 31) + i * 7919) >>> 0, p.cx, p.cz, p.harbor),
    biome: dominantBiome(seed, p.cx, p.cz),
  }))
  const colliders = villages.flatMap((v) => v.village.colliders)
  return { seed, villages, colliders, hash: buildHash(colliders), pads: villages.map((v) => ({ x: v.village.cx, z: v.village.cz })) }
}

/** The whole world's villages, collision hash and pads. */
export const buildWorld = (seed: number): World => assemble(seed, placeVillages(seed))

/** Only the home village (the `village-home` scene keeps the slice-1 situation). */
export const homeWorld = (seed: number): World => assemble(seed, placeVillages(seed).slice(0, 1))

let cached: World | undefined
/** The world for a seed, built once (scenes ask for start positions); call `resetWorldCache` after changing TUNING values it depends on. */
export function getWorld(seed: number): World {
  if (!cached || cached.seed !== seed) cached = buildWorld(seed)
  return cached
}
export const resetWorldCache = (): void => { cached = undefined }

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
