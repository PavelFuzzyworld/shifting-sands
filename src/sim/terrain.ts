// Procedural desert height, S0-spike version: wind-aligned dunes plus low undulation.
// The real biome blending (PLAN 5.1) replaces `heightAt` but keeps this signature.
import { fbm } from './noise.ts'
import { TUNING } from './tuning.ts'

export const MAX_HEIGHT = 12

export type TerrainTuning = typeof TUNING.terrain
let override: Partial<TerrainTuning> | undefined

/** A test scene's terrain shape (e.g. flat ground) laid over TUNING.terrain without touching it, so the tuning panel's
 *  values and saves stay as they are. Pass undefined to clear it. */
export function setTerrainOverride(o: Partial<TerrainTuning> | undefined): void {
  override = o && Object.keys(o).length ? o : undefined
}

/** World height in metres at (x, z) for a seed. Deterministic. */
export function heightAt(seed: number, x: number, z: number, windAngle = 0.5): number {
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
  return Math.min(MAX_HEIGHT, dunes + undulation)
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
