// Procedural desert height, S0-spike version: wind-aligned dunes plus low undulation.
// The real biome blending (PLAN 5.1) replaces `heightAt` but keeps this signature.
import { fbm } from './noise.ts'

export const MAX_HEIGHT = 12

/** World height in metres at (x, z) for a seed. Deterministic. */
export function heightAt(seed: number, x: number, z: number, windAngle = 0.5): number {
  const c = Math.cos(windAngle), s = Math.sin(windAngle)
  const u = x * c + z * s
  const v = -x * s + z * c
  const warp = fbm(seed, u / 220, v / 220, 2)
  // Sawtooth-ish profile: gentle windward side, steeper lee.
  const phase = v / 110 + 0.35 * warp
  const f = phase - Math.floor(phase)
  const saw = f < 0.7 ? f / 0.7 : (1 - f) / 0.3
  const dunes = Math.pow(saw, 1.4) * 4.5
  const undulation = fbm(seed + 7, x / 90, z / 90, 3) * 5
  return dunes + undulation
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
