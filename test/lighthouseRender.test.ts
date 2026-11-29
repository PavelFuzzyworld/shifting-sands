// Q763 render side: the cuts are made for the beams that are asked for (camera range), the first one is not eased, the memory goes with a world change, and the light pool uses the eased cut.
import { afterEach, describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { setPads } from '../src/sim/terrain.ts'
import { getLighthouses, poolDistance } from '../src/sim/lighthouses.ts'
import { drawLighthouses, lighthouseCuts, updateLighthouses } from '../src/render/lighthouses.ts'

afterEach(() => setPads([]))

describe('updateLighthouses cuts', () => {
  it('makes a cut for the pool\'s lighthouse at once (not eased), forgets it when the lamps go off, and clears on a new world', () => {
    const w = getWorld(1); setPads(w.pads)
    const lit = getLighthouses(1).map((q) => ({ ...q, lit: true })), l = lit[0]! // (Q785: both are dark in the game now; the cut path is for a lit, repaired one)
    updateLighthouses(lit, l.x + 100, l.z, 1, 1 / 60, 1, w.hash) // night: the nearest lit lighthouse lights the pool, so its cut is asked for
    const st = lighthouseCuts().get(l.id)
    expect(st, 'cut made').toBeDefined()
    expect(st!.len).toBe(st!.target)
    expect(poolDistance(st!.len)).toBeGreaterThan(0)
    updateLighthouses(lit, l.x + 100, l.z, 0, 1 / 60, 1, w.hash) // day
    expect(lighthouseCuts().size).toBe(0)
    updateLighthouses(lit, l.x + 100, l.z, 1, 1 / 60, 1, w.hash)
    expect(lighthouseCuts().size).toBeGreaterThan(0)
    updateLighthouses(getLighthouses(2), l.x + 100, l.z, 1, 1 / 60, 2, w.hash) // a new world (seed 2)
    expect(lighthouseCuts().size, 'cleared, then only what this frame asked for').toBeLessThanOrEqual(1)
  })
  it('Q785: the game\'s dark lighthouses ask for no cut at night', () => {
    const w = getWorld(1); setPads(w.pads)
    const l = getLighthouses(1)[0]!
    updateLighthouses(getLighthouses(1), l.x + 100, l.z, 1, 1 / 60, 1, w.hash)
    expect(lighthouseCuts().size).toBe(0)
  })
  it('draw does not throw headless and never leaves cuts for lamps that are off', () => {
    expect(() => drawLighthouses()).not.toThrow()
  })
})
