// Q681 slice 4 (the shifting dunes move): a terrain chunk's ground split into what stays and what drifts, worked out once
// when the chunk is built, so re-meshing it at a later sand time only re-evaluates the sawtooth (no biomes, islands, rifts
// or still zones again). The grid is (n + 1) x (n + 1) samples `step` m apart from (x0, z0): one extra row and column for
// the slope at the far edge (the ground colour's slope term reads the next sample, +step in x and in z). Row-major, row =
// z. Pure: no engine, no DOM; main.ts makeChunk / remeshChunk use it.
import { duneProfile, heightParts, MAX_HEIGHT, plainDunes, sandPhaseAt } from './terrain.ts'
import { edithDip, edithSite, edithWeight, type EdithSite } from './edith.ts'
import { TUNING } from './tuning.ts'

export interface ChunkSand {
  /** Samples per side of the drawn grid (the arrays hold n + 1 per side). */
  n: number
  /** base + gainStill * D(phase0): the part of the height that never moves. */
  stat: Float64Array
  /** gainMove: how much of the moving sawtooth shows there (0 = still ground). */
  gm: Float64Array
  /** phase0: the sawtooth's phase at sand time 0. */
  ph: Float64Array
  /** Any sample drifts at all (gainMove > 1e-4, or Edith's swell reaches it): only these chunks are ever re-meshed. */
  drifts: boolean
  /** Q715: Edith's swell weight per sample (src/sim/edith.ts edithWeight), only on the chunks her bowl reaches, and her site. */
  sw?: Float64Array
  edith?: EdithSite
}

/** The parts of the (n + 1)^2 grid from (x0, z0), `step` m apart. */
export function chunkSand(seed: number, x0: number, z0: number, n: number, step: number): ChunkSand {
  const m = n + 1, stat = new Float64Array(m * m), gm = new Float64Array(m * m), ph = new Float64Array(m * m)
  let drifts = false
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
    const i = r * m + c, p = heightParts(seed, x0 + c * step, z0 + r * step)
    stat[i] = p.base + (p.gainStill > 0 ? p.gainStill * duneProfile(p.phase0) : 0)
    gm[i] = p.gainMove; ph[i] = p.phase0
    if (p.gainMove > 1e-4) drifts = true
  }
  const e = plainDunes() ? undefined : edithSite(seed), R = TUNING.edith.reach, span = n * step
  if (e && e.x > x0 - R && e.x < x0 + span + R && e.z > z0 - R && e.z < z0 + span + R) {
    const sw = new Float64Array(m * m)
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) sw[r * m + c] = edithWeight(Math.hypot(x0 + c * step - e.x, z0 + r * step - e.z))
    return { n, stat, gm, ph, drifts: true, sw, edith: e }
  }
  return { n, stat, gm, ph, drifts }
}

/** The grid's heights at sand time `t` into `out` ((n + 1)^2): exactly terrain.ts heightAtTime there (up to rounding). */
export function sandHeightsInto(s: ChunkSand, t: number, out: Float64Array): Float64Array {
  const dp = sandPhaseAt(t), dip = s.sw && s.edith && t > 0 ? TUNING.edith.depth * edithDip(s.edith, t) : 0
  for (let i = 0; i < out.length; i++) {
    const g = s.gm[i]!, sw = dip > 0 ? s.sw![i]! * dip : 0
    out[i] = Math.min(MAX_HEIGHT, (g > 0 ? s.stat[i]! + g * duneProfile(s.ph[i]! - dp) : s.stat[i]!) - sw)
  }
  return out
}

/** The ground colour's slope term at grid sample (r, c) of heights `h` (as main.ts groundColorAt: the rise to the next sample in x and in z). */
export function slopePen(h: Float64Array, n: number, r: number, c: number): number {
  const m = n + 1, i = r * m + c, y = h[i]!
  return Math.min(0.2, (Math.abs(h[i + 1]! - y) + Math.abs(h[i + m]! - y)) * 0.15)
}
