// The prop-tile cache under several callers (Q316 review M3): the runners ask for solids 96 m round themselves every tick, in different places; the cache keeps 56 tiles and used to forget
// tiles the current query had just built. Whatever the order of the queries, the colliders must equal those of a fresh cache.
import { afterEach, describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { makeTrainCtx, solidsAround, solidsNear } from '../src/sim/trainWorld.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { Collider } from '../src/sim/collision.ts'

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

// Q722: the runners judge a buried rock by the sand AT THE ROCK (like the traders and skiffs). Judged at the query point, a rock lower on a dune's slope than the runner counted as buried, so the
// arc sweep's list left it out and the runner steered at it (only the push-out caught it). And a rock that comes out of the sand under a runner stays ignored until the hull is clear (ignoreBuried).
describe('buried rocks for the runners', () => {
  afterEach(() => setPads([]))
  const w = getWorld(1)
  const M = TUNING.collision.buriedMargin
  const g = (x: number, z: number): number => heightAt(w.seed, x, z)
  /** A rock standing clear of the sand at itself, with a point within 30 m whose sand would bury it (a dune's slope). */
  function slopeRock(ctx: ReturnType<typeof makeTrainCtx>): { c: Collider; px: number; pz: number } {
    for (let x = -900; x <= 900; x += 150)
      for (let z = -900; z <= 900; z += 150)
        for (const c of solidsNear(ctx, x, z, 75) as Collider[]) {
          if (c.top === undefined || g(c.x, c.z) > c.top + M) continue
          for (let a = 0; a < 16; a++) {
            const px = c.x + Math.cos(a * Math.PI / 8) * (c.r + 12), pz = c.z + Math.sin(a * Math.PI / 8) * (c.r + 12)
            if (g(px, pz) > c.top + M) return { c, px, pz }
          }
        }
    throw new Error('no rock on a slope found')
  }
  const has = (list: Collider[], c: Collider): boolean => list.some((o) => o.x === c.x && o.z === c.z && o.r === c.r)

  it('a rock clear of the sand at itself is solid even where the sand at the asking point would bury it', () => {
    setPads(w.pads)
    const ctx = makeTrainCtx(w), { c, px, pz } = slopeRock(ctx)
    expect(has(solidsAround(ctx, px, pz, 40), c)).toBe(true)
  })

  it('a rock remembered as buried under the hull stays ignored while the hull overlaps it, and counts again once clear', () => {
    setPads(w.pads)
    const ctx = makeTrainCtx(w), { c, px, pz } = slopeRock(ctx)
    const mem = { overBuried: new Map([[`${c.x},${c.z},${c.r}`, c]]) }
    expect(has(solidsAround(ctx, c.x, c.z, 40, undefined, false, mem, 3), c)).toBe(false) // (on it: ignored)
    expect(has(solidsAround(ctx, px, pz, 40, undefined, false, mem, 3), c)).toBe(true) // (clear of it: solid, and forgotten)
    expect(mem.overBuried.size).toBe(0)
  })
})
