import { describe, expect, it } from 'vitest'
import { pickVillage } from '../src/sim/trains.ts'

describe('trains favour under-served villages (Q331 b)', () => {
  it('without demand the pick is uniform, as before', () => {
    expect([0.1, 0.3, 0.6, 0.9].map((u) => pickVillage(u, 4, []))).toEqual([0, 1, 2, 3])
  })
  it('a village with people waiting is picked more often', () => {
    const n = 5, demand = [0, 0, 6, 0, 0], hits = new Array(n).fill(0)
    for (let i = 0; i < 1000; i++) hits[pickVillage((i + 0.5) / 1000, n, demand, 0.5)]++
    expect(hits[2]).toBeGreaterThan(400) // weight 4 of 8
    expect(hits[0]).toBeGreaterThan(100) // the others still get trains
  })
})
