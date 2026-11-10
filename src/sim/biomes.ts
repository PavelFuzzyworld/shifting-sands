// Biomes (M2 slice 2): the world is split into dunes / flats / badlands / green by ~14 jittered Voronoi seeds. For speed the
// split is a coarse grid (192 x 192 over the world) of per-biome weights, box-blurred so biome edges blend (TUNING.biome.blur is
// the half-width of the fade in metres); heightAt bilinear-samples it. The grid is built lazily, once per seed (and per blur/size). Pure and deterministic.
import { noise2 } from './noise.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'

export const BIOMES = ['dunes', 'flats', 'badlands', 'green'] as const
export type Biome = (typeof BIOMES)[number]
export const BIOME_COUNT = BIOMES.length
export const GRID = 192
/** Within this many metres of the home village the biome is dunes whatever the seeds say (pad 36 + blend 30, plus room for the biome blur). */
const HOME_DUNES = 130

export interface BiomeSeed { x: number; z: number; biome: Biome }
interface BiomeMap {
  seed: number
  blur: number
  size: number
  step: number
  /** GRID * GRID * BIOME_COUNT weights, row-major (z rows), biome fastest. */
  weights: Float32Array
}

/** The seeds: a jittered 4 x 4 grid with two cells dropped (14 seeds). Biomes: 5 dunes, 3 each of the others, shuffled; the seed nearest the home village is always dunes. */
export function biomeSeeds(seed: number): BiomeSeed[] {
  const rng = stream(seed, 'biomes')
  const half = TUNING.world.size / 2
  const cell = TUNING.world.size / 4
  const pts: { x: number; z: number }[] = []
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      pts.push({ x: -half + (c + 0.5 + (rng() - 0.5) * 0.7) * cell, z: -half + (r + 0.5 + (rng() - 0.5) * 0.7) * cell })
  const home = (p: { x: number; z: number }): number => Math.hypot(p.x - TUNING.world.homeX, p.z - TUNING.world.homeZ)
  for (let drop = 0; drop < 2; drop++) {
    const nearest = pts.reduce((b, p, i) => (home(p) < home(pts[b]!) ? i : b), 0)
    let i = Math.floor(rng() * pts.length)
    if (i === nearest) i = (i + 1) % pts.length
    pts.splice(i, 1)
  }
  const pool: Biome[] = ['dunes', 'dunes', 'dunes', 'dunes', 'dunes', 'flats', 'flats', 'flats', 'badlands', 'badlands', 'badlands', 'green', 'green', 'green']
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  const seeds = pts.map((p, i): BiomeSeed => ({ x: p.x, z: p.z, biome: pool[i]! }))
  const nearest = seeds.reduce((b, p, i) => (home(p) < home(seeds[b]!) ? i : b), 0)
  if (seeds[nearest]!.biome !== 'dunes') {
    const j = seeds.findIndex((s) => s.biome === 'dunes')
    seeds[j]!.biome = seeds[nearest]!.biome
    seeds[nearest]!.biome = 'dunes'
  }
  return seeds
}

/** Box blur of one channel along one axis (edge cells use only the cells that exist, so a channel's sum is kept). */
function blurAxis(src: Float32Array, dst: Float32Array, channel: number, radius: number, alongX: boolean): void {
  const stride = alongX ? BIOME_COUNT : GRID * BIOME_COUNT
  const lineStride = alongX ? GRID * BIOME_COUNT : BIOME_COUNT
  for (let line = 0; line < GRID; line++) {
    const base = line * lineStride + channel
    for (let i = 0; i < GRID; i++) {
      const a = Math.max(0, i - radius), b = Math.min(GRID - 1, i + radius)
      let sum = 0
      for (let k = a; k <= b; k++) sum += src[base + k * stride]!
      dst[base + i * stride] = sum / (b - a + 1)
    }
  }
}

function buildMap(seed: number): BiomeMap {
  const size = TUNING.world.size, blur = TUNING.biome.blur
  const half = size / 2, step = size / (GRID - 1)
  const seeds = biomeSeeds(seed)
  const raw = new Float32Array(GRID * GRID * BIOME_COUNT)
  for (let r = 0; r < GRID; r++)
    for (let c = 0; c < GRID; c++) {
      const x = -half + c * step, z = -half + r * step
      // A wobble on the position so the Voronoi edges are not straight lines.
      const wx = x + (noise2(seed + 301, x / 260, z / 260) - 0.5) * 140
      const wz = z + (noise2(seed + 302, x / 260, z / 260) - 0.5) * 140
      let best = 0, bestD = Infinity
      for (let i = 0; i < seeds.length; i++) {
        const d = (wx - seeds[i]!.x) ** 2 + (wz - seeds[i]!.z) ** 2
        if (d < bestD) { bestD = d; best = i }
      }
      // The home village's ground is always dunes (the village and its start were made for them).
      const biome = Math.hypot(x - TUNING.world.homeX, z - TUNING.world.homeZ) < HOME_DUNES ? 'dunes' : seeds[best]!.biome
      raw[(r * GRID + c) * BIOME_COUNT + BIOMES.indexOf(biome)] = 1
    }
  // Two box blurs along each axis ~ a triangle with half-width about `blur` (so edges fade over roughly twice that).
  const radius = Math.max(1, Math.round(blur / step / 2))
  const a = raw, b = new Float32Array(raw.length)
  for (let ch = 0; ch < BIOME_COUNT; ch++)
    for (let pass = 0; pass < 2; pass++) {
      blurAxis(a, b, ch, radius, true)
      blurAxis(b, a, ch, radius, false)
    }
  return { seed, blur, size, step, weights: a }
}

let cache: BiomeMap | undefined
function mapFor(seed: number): BiomeMap {
  if (!cache || cache.seed !== seed || cache.blur !== TUNING.biome.blur || cache.size !== TUNING.world.size) cache = buildMap(seed)
  return cache
}

/** Writes the four biome weights at (x, z) into `out` (order of BIOMES; they sum to 1) and returns it. Outside the world the edge values hold. */
export function biomeWeightsAt(seed: number, x: number, z: number, out: number[] = [0, 0, 0, 0]): number[] {
  const m = mapFor(seed)
  const half = m.size / 2
  const fx = Math.min(GRID - 1.000001, Math.max(0, (x + half) / m.step)), fz = Math.min(GRID - 1.000001, Math.max(0, (z + half) / m.step))
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz
  const o00 = (iz * GRID + ix) * BIOME_COUNT, o10 = o00 + BIOME_COUNT, o01 = o00 + GRID * BIOME_COUNT, o11 = o01 + BIOME_COUNT
  const w = m.weights
  for (let k = 0; k < BIOME_COUNT; k++)
    out[k] = (w[o00 + k]! * (1 - tx) + w[o10 + k]! * tx) * (1 - tz) + (w[o01 + k]! * (1 - tx) + w[o11 + k]! * tx) * tz
  return out
}

/** The biome with the largest weight at (x, z). */
export function dominantBiome(seed: number, x: number, z: number): Biome {
  const w = biomeWeightsAt(seed, x, z)
  let best = 0
  for (let k = 1; k < BIOME_COUNT; k++) if (w[k]! > w[best]!) best = k
  return BIOMES[best]!
}
