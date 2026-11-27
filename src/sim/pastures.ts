// The pastures (Q261): seeded grazing patches on green or flat ground where the herds (src/sim/animals.ts) graze. A pasture is a circle of 6-10 m with a grass level 0..1 (the level lives in the animals' saved state,
// `AnimalSim.grass`): the herd eats it, it regrows slowly, and the view draws 3-6 grass tufts on it scaled by the level so an eaten pasture visibly shrinks. Placement uses its OWN stream (`animals:pastures`),
// so no other layout moves: clear of villages, islands, outcrops, forests, rifts and the rim (`isOpen`), of the stranded camps, of the props' solid colliders and of steep ground. Cached per seed. Pure: no engine, no DOM.
import { biomeWeightsAt } from './biomes.ts'
import { isOpen } from './routes.ts'
import { withoutMarinas } from './marinas.ts'
import { withoutCourses } from './raceCourses.ts' // (Q239: and the race courses, placed after the marinas) // (Q238: the pastures were placed before the marinas and read the props marina-free, whichever is asked first)
import { layoutTile } from './props.ts'
import { placeVillages } from './villagePlacement.ts'
import { strandedSites } from './stranded.ts'
import { stream } from './rng.ts'
import { plainDunes, heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'

export interface Pasture { index: number; x: number; z: number; r: number }
/** One grass tuft of a pasture: its offset from the centre (m), turn, base scale and the model (a name in the catalog). */
export interface Tuft { dx: number; dz: number; yaw: number; scale: number; model: string }

/** The tuft models (all in the catalog already: the pirate kit's grass and the Nature Kit's large grass). */
export const TUFT_MODELS: readonly string[] = ['grass', 'grass-plant', 'nature-grass_large']

/** Ground that is green or flat enough to graze on: the green and flats biome weights together. */
export const grazeWeight = (seed: number, x: number, z: number): number => { const w = biomeWeightsAt(seed, x, z); return w[1]! + w[3]! }
/** How green the ground is (cows keep to it). */
export const greenWeight = (seed: number, x: number, z: number): number => biomeWeightsAt(seed, x, z)[3]!

interface Cached { key: string; list: Pasture[] }
const cache = new Map<number, Cached>()
export const resetPastureCache = (): void => cache.clear()

/** Is the ground at (x, z) plain enough (no big slope within 6 m)? */
const gentle = (seed: number, x: number, z: number): boolean => {
  const h = heightAtRest(seed, x, z) // (Q681: placement reads the ground at rest)
  return Math.abs(heightAtRest(seed, x + 6, z) - h) < 1.2 && Math.abs(heightAtRest(seed, x - 6, z) - h) < 1.2 && Math.abs(heightAtRest(seed, x, z + 6) - h) < 1.2 && Math.abs(heightAtRest(seed, x, z - 6) - h) < 1.2
}

/** Open, grazeable, gentle ground for an animal to stand on (no props check: the callers that need one test the colliders themselves). */
export const standable = (seed: number, x: number, z: number): boolean => !plainDunes() && isOpen(seed, x, z) && grazeWeight(seed, x, z) >= 0.5

/** The pastures of a seed (empty in a plain-dunes scene: no green or flat ground there). */
export function getPastures(seed: number): readonly Pasture[] {
  const A = TUNING.animals, W = TUNING.world
  const key = `${A.pastures}|${A.pastureR.join(',')}|${A.pastureGap}|${W.size}|${plainDunes()}`
  const hit = cache.get(seed)
  if (hit && hit.key === key) return hit.list
  const list: Pasture[] = []
  if (!plainDunes()) {
    const rng = stream(seed, 'animals:pastures')
    const half = W.size / 2 - W.rimWidth - 200
    const centres = placeVillages(seed)
    const camps = strandedSites(seed)
    const T = TUNING.props.tile
    const tiles = new Map<string, readonly { x: number; z: number; r: number }[]>()
    const solids = (x: number, z: number): readonly { x: number; z: number; r: number }[] => {
      const tx = Math.floor(x / T), tz = Math.floor(z / T), k = `${tx},${tz}`
      let t = tiles.get(k)
      if (!t) { t = withoutMarinas(() => withoutCourses(() => layoutTile(seed, tx, tz, centres))).colliders.map((c) => ({ x: c.x, z: c.z, r: c.r })); tiles.set(k, t) }
      return t
    }
    for (let tries = 0; tries < 6000 && list.length < A.pastures; tries++) {
      const x = (rng() * 2 - 1) * half, z = (rng() * 2 - 1) * half, r = A.pastureR[0] + rng() * (A.pastureR[1] - A.pastureR[0])
      if (grazeWeight(seed, x, z) < 0.7 || !isOpen(seed, x, z)) continue
      if (list.some((p) => Math.hypot(p.x - x, p.z - z) < A.pastureGap)) continue
      if (camps.some((c) => Math.hypot(c.x - x, c.z - z) < 40)) continue
      if (!gentle(seed, x, z)) continue
      const near = [solids(x, z), solids(x + T, z), solids(x - T, z), solids(x, z + T), solids(x, z - T)].flat() // (the tile of the patch and its four neighbours: a rock just over a tile line)
      if (near.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + 2)) continue
      list.push({ index: list.length, x, z, r })
    }
  }
  cache.set(seed, { key, list })
  return list
}

/** The grass tufts of pasture `p` (3-6, deterministic from the seed and the pasture). */
export function tuftsOf(seed: number, p: Pasture): Tuft[] {
  const rng = stream(seed, `animals:tufts:${p.index}`)
  const n = 3 + Math.floor(rng() * 4)
  const out: Tuft[] = []
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * p.r * 0.85
    out.push({ dx: Math.cos(a) * d, dz: Math.sin(a) * d, yaw: rng() * Math.PI * 2, scale: 0.7 + rng() * 0.5, model: TUFT_MODELS[Math.floor(rng() * TUFT_MODELS.length)]! })
  }
  return out
}

/** A new grass state: every pasture fully grown. */
export const newPastureState = (n: number): number[] => new Array<number>(n).fill(1)
/** Regrows every pasture by `dt` seconds (the level stays within 0..1). */
export function regrowPastures(levels: number[], dt: number): void {
  const g = TUNING.animals.regrow * dt
  for (let i = 0; i < levels.length; i++) levels[i] = Math.min(1, Math.max(0, levels[i]! + g))
}
/** The scale a tuft is drawn at for a grass level: eaten patches shrink to 35 %. */
export const tuftScale = (base: number, grass: number): number => base * (0.35 + 0.65 * Math.min(1, Math.max(0, grass)))
