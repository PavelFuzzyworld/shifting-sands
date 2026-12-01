// Q834 (Pavel 2026-11-30: thin bright lines across the dunes, the sky showing between neighbouring terrain chunks): neighbouring chunks meshed at sand times on the shared grid meet exactly along their shared edge,
// and every chunk gets a skirt (src/sim/sandMesh.ts) so a residual crack between chunks meshed in different steps never shows the sky.
import { describe, expect, it } from 'vitest'
import { chunkSand, sandHeightsInto, sandQuantum, skirtIndices, skirtRing, snapSand } from '../src/sim/sandMesh.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { sandDriftAt } from '../src/sim/terrain.ts'

const SEED = 5, CHUNK = 96, N = 49, STEP = CHUNK / (N - 1)
const m = N + 1
/** The right-hand edge column of the chunk at (cx, cz) meshed at sand time `t`, and the left-hand edge column of its +x neighbour. */
function edges(cx: number, cz: number, t: number, t2: number): { right: number[]; left: number[] } {
  const a = sandHeightsInto(chunkSand(SEED, cx * CHUNK, cz * CHUNK, N, STEP), t, new Float64Array(m * m))
  const b = sandHeightsInto(chunkSand(SEED, (cx + 1) * CHUNK, cz * CHUNK, N, STEP), t2, new Float64Array(m * m))
  const right: number[] = [], left: number[] = []
  for (let r = 0; r < N; r++) { right.push(a[r * m + N - 1]!); left.push(b[r * m]!) }
  return { right, left }
}

describe('shared sand-time grid', () => {
  it('snapSand lands on a grid one remeshStep of drift apart, and is idempotent', () => {
    const q = sandQuantum()
    expect(sandDriftAt(q)).toBeCloseTo(TUNING.sand.remeshStep, 9)
    for (const t of [0, 0.4, 1.7, 100.123, 5000]) {
      const s = snapSand(t)
      expect(Math.abs(s - t)).toBeLessThanOrEqual(q / 2 + 1e-9)
      expect(snapSand(s)).toBeCloseTo(s, 9)
    }
  })

  it('chunks meshed at times in the same step have identical shared edges (any times that snap alike)', () => {
    const q = sandQuantum(), t = 40 * q, tA = snapSand(t + 0.3 * q), tB = snapSand(t - 0.4 * q)
    expect(tA).toBe(tB)
    for (const [cx, cz] of [[0, 0], [2, 3], [-3, 1]] as const) {
      const { right, left } = edges(cx, cz, tA, tB)
      for (let r = 0; r < N; r++) expect(Math.abs(right[r]! - left[r]!)).toBeLessThan(1e-9)
    }
  })

  it('without the grid, times a step apart leave a crack on the drifting dunes (what the skirt covers); it is bounded by about a step of drift', () => {
    const q = sandQuantum(), t = 40 * q
    let worst = 0
    for (const [cx, cz] of [[0, 0], [2, 3], [-3, 1], [4, -2], [1, 5]] as const) {
      const { right, left } = edges(cx, cz, t, t + q)
      for (let r = 0; r < N; r++) worst = Math.max(worst, Math.abs(right[r]! - left[r]!))
    }
    expect(worst).toBeGreaterThan(0)
    expect(worst).toBeLessThan(0.5)
  })
})

describe('chunk skirts', () => {
  it('the ring visits every edge sample once, in an unbroken loop', () => {
    const ring = skirtRing(N), seen = new Set(ring.map(([r, c]) => `${r},${c}`))
    expect(ring.length).toBe(4 * (N - 1))
    expect(seen.size).toBe(ring.length)
    for (let k = 0; k < N; k++) for (const key of [`0,${k}`, `${N - 1},${k}`, `${k},0`, `${k},${N - 1}`]) expect(seen.has(key), key).toBe(true)
    for (let k = 0; k < ring.length; k++) { // each step moves one sample along an edge, the last returns to the first
      const [r, c] = ring[k]!, [r2, c2] = ring[(k + 1) % ring.length]!
      expect(Math.abs(r - r2) + Math.abs(c - c2)).toBe(1)
    }
  })

  it('has two triangles per edge segment, over valid vertices, every segment covered', () => {
    const len = skirtRing(N).length, idx = skirtIndices(len)
    expect(idx.length).toBe(len * 6)
    expect(Math.max(...idx)).toBe(2 * len - 1)
    expect(Math.min(...idx)).toBe(0)
    for (let k = 0; k < len; k++) { // segment k joins ring samples k and k + 1: its quad uses vertices 2k, 2k + 1 and 2(k + 1) mod, +1
      const quad = new Set(idx.slice(6 * k, 6 * k + 6))
      expect([...quad].sort((p, q) => p - q)).toEqual([2 * k, 2 * k + 1, 2 * ((k + 1) % len), 2 * ((k + 1) % len) + 1].sort((p, q) => p - q))
    }
  })
})
