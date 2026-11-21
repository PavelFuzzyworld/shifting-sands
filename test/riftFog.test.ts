// Q563: the rift fog's mesh numbers (src/sim/riftFog.ts).
import { describe, expect, it } from 'vitest'
import { getRifts } from '../src/sim/rifts.ts'
import { buildRiftFog, wallShareAt } from '../src/sim/riftFog.ts'
import { TUNING } from '../src/sim/tuning.ts'

const K = TUNING.rifts
const GROUND = 3
const flatFloor = (): number => GROUND // (the ground at the centre line: the floor)
const rift = getRifts(1)[0]!
const d = buildRiftFog(rift, flatFloor), n = d.alpha.length

describe('the rift fog', () => {
  it('has a point, an alpha and a uv per vertex, and whole triangles over valid vertices', () => {
    expect(n).toBeGreaterThan(100)
    expect(d.points).toHaveLength(3 * n); expect(d.uv).toHaveLength(2 * n)
    expect(d.indices.length % 3).toBe(0); expect(d.indices.length).toBeGreaterThan(0)
    expect(Math.max(...d.indices)).toBeLessThan(n); expect(Math.min(...d.indices)).toBeGreaterThanOrEqual(0)
    expect(d.indices.length / 3).toBeLessThan(6000) // (cheap enough for a phone)
  })
  it('has the tuned layers, the top `fogTop` below the lip and each `fogStep` lower', () => {
    expect(d.layerDepth).toHaveLength(K.fogLayers)
    expect(d.layerDepth[0]).toBeCloseTo(K.fogTop); expect(d.layerDepth[1]! - d.layerDepth[0]!).toBeCloseTo(K.fogStep)
    const lip = GROUND + K.depth, ys = new Set(Array.from({ length: n }, (_, i) => d.points[3 * i + 1]!.toFixed(2)))
    for (const D of d.layerDepth) expect(ys.has((lip - D).toFixed(2))).toBe(true)
    for (const y of ys) { expect(+y).toBeLessThanOrEqual(lip - K.fogTop + 0.01); expect(+y).toBeGreaterThan(GROUND) } // below the lip, above the floor
  })
  it('keeps every vertex within the rift (at most 1.2 half-widths from some centre point)', () => {
    for (let i = 0; i < n; i++) {
      const x = d.points[3 * i]!, z = d.points[3 * i + 2]!
      let ok = false
      for (let j = 0; j < rift.x.length && !ok; j++) ok = Math.hypot(x - rift.x[j]!, z - rift.z[j]!) <= rift.hw[j]! * 1.2 + 0.01
      expect(ok).toBe(true)
    }
  })
  it('is narrower as it goes down: the wall profile', () => {
    expect(wallShareAt(0)).toBeCloseTo(1); expect(wallShareAt(1)).toBeCloseTo(K.floorShare)
    expect(wallShareAt(0.5)).toBeGreaterThan(wallShareAt(0.8))
  })
  it('is denser deeper, and fades at the rims and toward the pinched ends', () => {
    expect(Math.max(...d.alpha)).toBeLessThanOrEqual(K.fogAlpha * K.fogDeep + 1e-9); expect(Math.min(...d.alpha)).toBeGreaterThanOrEqual(0)
    expect(d.alpha[1]!).toBeLessThan(Math.max(...d.alpha)) // (the first point is the pinched tip)
    expect(d.alpha[0]!).toBeCloseTo(d.alpha[1]! * K.fogEdge) // (the rim keeps fogEdge of the middle)
  })
  it('winds every triangle counter clockwise seen from above', () => {
    for (let t = 0; t < d.indices.length; t += 3) {
      const [a, b, c] = [d.indices[t]!, d.indices[t + 1]!, d.indices[t + 2]!], P = d.points
      expect((P[3 * b + 2]! - P[3 * a + 2]!) * (P[3 * c]! - P[3 * a]!) - (P[3 * b]! - P[3 * a]!) * (P[3 * c + 2]! - P[3 * a + 2]!)).toBeGreaterThanOrEqual(0)
    }
  })
})
