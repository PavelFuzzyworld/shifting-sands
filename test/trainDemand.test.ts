import { describe, expect, it } from 'vitest'
import { pickVillage, runnerDock, villageWhim } from '../src/sim/trains.ts'
import { checkRadius, makeTrainCtx } from '../src/sim/trainWorld.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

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

describe('a village whim finds open ground (Q443)', () => {
  it('seed 2 village 4 faces an island 42 m past the 130 m point: the whim goes further out or round, still within its runner\'s reach', () => {
    const w = getWorld(2)
    setPads(w.pads)
    try {
      const ctx = makeTrainCtx(w), V = w.villages[4]!.village, q = villageWhim(ctx, V, 0, 0, checkRadius())
      expect(q).toBeDefined()
      expect(Math.hypot(q![0] - V.cx - V.harbor[0] * 130, q![1] - V.cz - V.harbor[1] * 130)).toBeGreaterThan(1) // (not the blocked 130 m point)
      const d = runnerDock(2, 4)
      expect(Math.hypot(q![0] - d.x, q![1] - d.z)).toBeLessThan(TUNING.trains.runnerReach)
    } finally { setPads([]) }
  })
})

