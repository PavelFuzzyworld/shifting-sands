// Q563: the white fog that fills a rift, as plain numbers, PURE (no engine, no DOM): ONE mesh per rift (src/render/riftFog.ts draws it). `TUNING.rifts.fogLayers` horizontal ribbons along the centre line, stacked from `fogTop` m below the lip down toward
// the floor. Each is as wide as the wall at its own height (the ground's profile in rifts.ts `riftCarve`: the wall at share f of the depth lies at t = floorShare + (1 - floorShare) * (1 - f)^(1 / wallPower) half-widths), pushed a hair into the wall
// so no dark sliver shows; across a ribbon three vertices (rim, middle, rim) so the rim fades (`fogEdge`). Deeper layers are denser, and every layer thins out where the canyon pinches and becomes a shallow crack.
import { crackDepth, type Rift } from './rifts.ts'
import { TUNING } from './tuning.ts'

export interface FogData {
  /** x, y, z per vertex, in the world. */
  points: number[]
  /** One alpha per vertex, 0..1 (the colour is the caller's). */
  alpha: number[]
  /** u, v per vertex: u across the canyon in metres / fogTile (not scrolled), v along it in metres / fogTile. Layers are offset from each other. */
  uv: number[]
  /** Triangles, three per triangle, counter clockwise seen from above. */
  indices: number[]
  /** The depth below the lip (m) of each layer. */
  layerDepth: number[]
}

const smooth = (t: number): number => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c) }
/** The half-width share (of the rift's half-width) at which the wall reaches `f` of the depth (f = 0 at the lip, 1 at the floor). */
export function wallShareAt(f: number): number {
  const K = TUNING.rifts
  return K.floorShare + (1 - K.floorShare) * (1 - Math.min(1, Math.max(0, f))) ** (1 / K.wallPower)
}

/** Builds the fog of `rift`; `ground(x, z)` = the ground height in the world (the lip's level is that plus the carved depth at the centre). */
export function buildRiftFog(rift: Rift, ground: (x: number, z: number) => number): FogData {
  const K = TUNING.rifts, n = rift.x.length, L = Math.max(1, Math.round(K.fogLayers)), tile = K.fogTile
  const points: number[] = [], alpha: number[] = [], uv: number[] = [], indices: number[] = [], layerDepth: number[] = []
  // The normal across the centre line at each point (from its neighbours), and the lip's level.
  const nx: number[] = [], nz: number[] = [], lip: number[] = []
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = rift.x[b]! - rift.x[a]!, dz = rift.z[b]! - rift.z[a]!, len = Math.hypot(dx, dz) || 1
    nx.push(-dz / len); nz.push(dx / len)
    lip.push(ground(rift.x[i]!, rift.z[i]!) + crackDepth(rift.hw[i]!))
  }
  for (let k = 0; k < L; k++) {
    const D = K.fogTop + k * K.fogStep, dense = K.fogAlpha * (1 + (K.fogDeep - 1) * (L > 1 ? k / (L - 1) : 0))
    layerDepth.push(D)
    let prev = -1 // the previous point's first vertex, -1 while no ribbon is running
    for (let i = 0; i < n; i++) {
      const hw = rift.hw[i]!, depth = crackDepth(hw), f = D / depth
      if (hw < 0.5 || f >= 1) { prev = -1; continue } // (a pinched tip or a crack too shallow to hold this layer)
      const w = Math.min(hw * 1.2, hw * wallShareAt(f) + 0.4), y = lip[i]! - D
      // thin toward the ends: the alpha follows how far the floor lies below this layer, and how wide the canyon is.
      const a = dense * smooth((depth - D) / 3) * smooth((hw - 1) / 6), cx = rift.x[i]!, cz = rift.z[i]!, s = rift.s[i]! / tile, o = k * 0.37
      const base = alpha.length
      for (const side of [-1, 0, 1]) {
        points.push(cx + nx[i]! * w * side, y, cz + nz[i]! * w * side)
        alpha.push(side === 0 ? a : a * K.fogEdge)
        uv.push(side * w / tile + o, s + o * 1.7)
      }
      if (prev >= 0) {
        for (const c of [0, 1]) {
          const p0 = prev + c, p1 = prev + c + 1, q0 = base + c, q1 = base + c + 1
          for (const t of [[p0, p1, q1], [p0, q1, q0]] as const) {
            const up = (points[3 * t[1] + 2]! - points[3 * t[0] + 2]!) * (points[3 * t[2]]! - points[3 * t[0]]!) - (points[3 * t[1]]! - points[3 * t[0]]!) * (points[3 * t[2] + 2]! - points[3 * t[0] + 2]!)
            if (up >= 0) indices.push(t[0], t[1], t[2]); else indices.push(t[0], t[2], t[1])
          }
        }
      }
      prev = base
    }
  }
  return { points, alpha, uv, indices, layerDepth }
}
