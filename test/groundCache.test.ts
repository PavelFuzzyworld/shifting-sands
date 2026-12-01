// Q828: the height cache of the cannon zones forgets as the sand moves or the scene changes (src/sim/groundCache.ts).
import { describe, expect, it } from 'vitest'
import { createGroundCache } from '../src/sim/groundCache.ts'

describe('the ground cache', () => {
  let t = 0, calls = 0
  const make = () => createGroundCache((_s, x) => { calls++; return x * 0.1 + t }) // (the "ground" rises with the sand time)
  it('interpolates between grid corners and reuses them', () => {
    calls = 0; t = 0
    const c = make()
    expect(c.at(1, 0, 0, 3, 5)).toBeCloseTo(0.3, 9)
    const first = calls
    c.at(1, 0, 0, 3.2, 5.1); expect(calls).toBe(first) // (same cell: nothing sampled)
    expect(c.size()).toBeGreaterThan(0)
  })
  it('a sand time change gives fresh heights, a small one does not', () => {
    t = 0; const c = make(); c.at(1, 0, 0, 4, 4)
    t = 1; expect(c.at(1, 1, 0, 4, 4)).toBeCloseTo(0.4, 9) // (1 s: still the old ones)
    t = 5; expect(c.at(1, 5, 0, 4, 4)).toBeCloseTo(5.4, 9) // (5 s: forgotten, sampled again)
  })
  it('a new seed or terrain generation clears it, and clear() empties it', () => {
    t = 0; calls = 0; const c = make(); c.at(1, 0, 0, 4, 4); const n = calls
    c.at(2, 0, 0, 4, 4); expect(calls).toBe(2 * n)
    c.at(2, 0, 1, 4, 4); expect(calls).toBe(3 * n)
    c.clear(); expect(c.size()).toBe(0)
  })
})
