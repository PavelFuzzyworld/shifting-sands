// The prop-tile cache under several callers (Q316 review M3): the runners ask for solids 96 m round themselves every tick, in different places; the cache keeps 56 tiles and used to forget
// tiles the current query had just built. Whatever the order of the queries, the colliders must equal those of a fresh cache.
import { afterEach, describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { setPads } from '../src/sim/terrain.ts'
import { makeTrainCtx, solidsAround } from '../src/sim/trainWorld.ts'

const key = (c: { x: number; z: number; r: number }): string => `${c.x.toFixed(2)},${c.z.toFixed(2)},${c.r.toFixed(2)}`
const ids = (list: { x: number; z: number; r: number }[]): string[] => list.map(key).sort()

describe('prop tile cache', () => {
  afterEach(() => setPads([]))
  it('several callers in different places get the same solids as a fresh cache, however often the tiles are forgotten', () => {
    const w = getWorld(2); setPads(w.pads)
    const shared = makeTrainCtx(w)
    const spots = [-600, 0, 600].flatMap((x) => [-600, 0, 600].map((z) => ({ x, z }))) // (nine places, 16+ tiles each: far more than the 56 the cache keeps)
    let evicted = false, seen = 0
    for (let round = 0; round < 3; round++)
      for (const p of spots) {
        const got = ids(solidsAround(shared, p.x, p.z, 200).slice())
        const want = ids(solidsAround(makeTrainCtx(w), p.x, p.z, 200).slice())
        expect(got).toEqual(want)
        if (shared.tiles.size < seen) evicted = true
        seen = shared.tiles.size
        expect(shared.tiles.size).toBeLessThanOrEqual(80) // (bounded: the cache never grows without limit)
      }
    expect(evicted).toBe(true) // (the test must exercise the eviction)
  })
})
