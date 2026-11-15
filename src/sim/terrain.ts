// Procedural height. The world is four biomes blended by weight (biomes.ts): dunes (wind-aligned, the original function,
// unchanged), flats (low and gentle), badlands (terraced mesas) and green (soft rolling hills), plus a rim that rises at the
// edge of the bounded world (rim.ts) and flat village pads. A scene can force plain dunes with `biome: 'dunes'` in its override.
import { fbm } from './noise.ts'
import { TUNING } from './tuning.ts'
import { BIOME_COUNT, biomeWeightsAt } from './biomes.ts'
import { rimRise } from './rim.ts'
import { applyIslands } from './islands.ts'
import { applyRifts } from './rifts.ts'
import { applyOutcrops } from './outcrops.ts'

/** The highest the ground gets (m): badlands terraces and the rim. Chunk height maps are normalised by it. */
export const MAX_HEIGHT = 26

export type TerrainTuning = typeof TUNING.terrain
/** A scene's terrain: TUNING.terrain values laid over the real ones, and `biome: 'dunes'` to use the plain dunes everywhere (no biomes, no rim terrain and no rim push: `plainDunes()`). */
export type TerrainOverride = Partial<TerrainTuning> & { biome?: 'dunes' }
let override: TerrainOverride | undefined

/** A test scene's terrain shape (e.g. flat ground) laid over TUNING.terrain without touching it, so the tuning panel's
 *  values and saves stay as they are. Pass undefined to clear it. */
export function setTerrainOverride(o: TerrainOverride | undefined): void {
  override = o && Object.keys(o).length ? o : undefined
}

/** Is a scene's `biome: 'dunes'` override on? Then there are no biomes and no rim (so no rim push either). */
export const plainDunes = (): boolean => override?.biome === 'dunes'

/** A village's flat pad: the ground is TUNING.village.baseHeight within padRadius (+ `extra`, Q300: the big villages' wider pad) of (x, z), blending into the dunes over padBlend. */
export interface Pad { x: number; z: number; extra?: number }
let pads: readonly Pad[] = []

/** The pads in force (the game sets the home village's; test scenes near the origin have none, so their ground is unchanged). */
export function setPads(p: readonly Pad[]): void {
  pads = p
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t)

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const W4: number[] = [0, 0, 0, 0]

/** The original wind-aligned dunes (unchanged). */
function dunesAt(seed: number, x: number, z: number, windAngle: number): number {
  const c = Math.cos(windAngle), s = Math.sin(windAngle)
  const u = x * c + z * s
  const v = -x * s + z * c
  const T = TUNING.terrain
  const t = <K extends keyof TerrainTuning>(k: K): number => (override?.[k] ?? T[k]) as number
  const warp = fbm(seed, u / 220, v / 220, 2)
  // Sawtooth-ish profile: gentle windward side, steeper lee.
  const phase = v / t('duneWavelength') + 0.35 * warp
  const f = phase - Math.floor(phase)
  const saw = f < t('windwardShare') ? f / t('windwardShare') : (1 - f) / (1 - t('windwardShare'))
  const dunes = Math.pow(saw, t('duneSharpness')) * t('duneHeight')
  const undulation = fbm(seed + 7, x / t('undulationScale'), z / t('undulationScale'), 3) * t('undulationHeight')
  return dunes + undulation
}

const flatsAt = (seed: number, x: number, z: number): number =>
  Math.max(0, TUNING.biome.flatsBase + (fbm(seed + 21, x / 110, z / 110, 3) - 0.5) * TUNING.biome.flatsRelief)

/** Terraces: a slow noise is cut into mesaCount flat steps joined by smooth risers. */
function badlandsAt(seed: number, x: number, z: number): number {
  const B = TUNING.biome
  const tt = clamp01((fbm(seed + 31, x / 240, z / 240, 3) - 0.3) / 0.4) * B.mesaCount
  const ft = Math.floor(tt)
  const stepped = ft + smoothstep(clamp01((tt - ft - (1 - B.riserShare)) / B.riserShare))
  return Math.max(0, 0.4 + stepped * B.mesaStep + (fbm(seed + 37, x / 25, z / 25, 2) - 0.5) * 0.6)
}

const greenAt = (seed: number, x: number, z: number): number =>
  Math.max(0, 0.5 + fbm(seed + 41, x / 130, z / 130, 3) * TUNING.biome.hillHeight)

/** World height in metres at (x, z) for a seed. Deterministic. */
export function heightAt(seed: number, x: number, z: number, windAngle = 0.5): number {
  let h: number
  if (plainDunes()) h = dunesAt(seed, x, z, windAngle)
  else {
    const w = biomeWeightsAt(seed, x, z, W4)
    h = 0
    for (let k = 0; k < BIOME_COUNT; k++) {
      const wk = w[k]!
      if (wk < 0.001) continue
      h += wk * (k === 0 ? dunesAt(seed, x, z, windAngle) : k === 1 ? flatsAt(seed, x, z) : k === 2 ? badlandsAt(seed, x, z) : greenAt(seed, x, z))
    }
    h += rimRise(x, z)
    h = applyIslands(seed, x, z, h) // islands (Q215): relief damped, plateau added, before the village pads
    h = applyRifts(seed, x, z, h) // rifts (Q258): the canyons cut below the surface, also before the pads (which keep them away)
    h = applyOutcrops(seed, x, z, h) // rock villages (Q286): the ground flattened to the outcrop's base
  }
  const V = TUNING.village
  for (const p of pads) {
    const d = Math.hypot(x - p.x, z - p.z), pr = V.padRadius + (p.extra ?? 0)
    if (d >= pr + V.padBlend) continue
    const w = d <= pr ? 1 : 1 - smoothstep((d - pr) / V.padBlend)
    h += (V.baseHeight - h) * w
  }
  return Math.min(MAX_HEIGHT, h)
}

/** A height grid of `n`×`n` samples over a square starting at (x0, z0), `step` metres apart. Row 0 is the lowest z. */
export function heightGrid(seed: number, x0: number, z0: number, n: number, step: number): number[][] {
  const rows: number[][] = []
  for (let r = 0; r < n; r++) {
    const row: number[] = []
    for (let c = 0; c < n; c++) row.push(heightAt(seed, x0 + c * step, z0 + r * step))
    rows.push(row)
  }
  return rows
}
