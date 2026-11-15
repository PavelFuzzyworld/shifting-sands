// The pastures (Q261): seeded grazing patches on green or flat ground, clear of everything, with grass that regrows and tufts that shrink as it is eaten.
import { describe, expect, it } from 'vitest'
import { grazeWeight, getPastures, newPastureState, regrowPastures, tuftScale, tuftsOf, TUFT_MODELS } from '../src/sim/pastures.ts'
import { isOpen } from '../src/sim/routes.ts'
import { layoutTile } from '../src/sim/props.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { setTerrainOverride } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'

const SEEDS = [1, 2, 3, 4]

describe('pastures', () => {
  it('are deterministic, at most TUNING.animals.pastures, spaced apart, on open grazeable ground', () => {
    for (const seed of SEEDS) {
      const a = getPastures(seed), A = TUNING.animals
      expect(a.length, `seed ${seed}`).toBeGreaterThan(5)
      expect(a.length).toBeLessThanOrEqual(A.pastures)
      expect(JSON.stringify(getPastures(seed))).toBe(JSON.stringify(a))
      a.forEach((p, i) => {
        expect(p.index).toBe(i)
        expect(p.r).toBeGreaterThanOrEqual(A.pastureR[0]); expect(p.r).toBeLessThanOrEqual(A.pastureR[1])
        expect(isOpen(seed, p.x, p.z), `seed ${seed} pasture ${i}`).toBe(true)
        expect(grazeWeight(seed, p.x, p.z)).toBeGreaterThanOrEqual(0.7)
        for (let j = 0; j < i; j++) expect(Math.hypot(p.x - a[j]!.x, p.z - a[j]!.z)).toBeGreaterThanOrEqual(A.pastureGap)
      })
    }
  })
  it('keep clear of the props\' solid colliders', () => {
    const seed = 1, centres = placeVillages(seed), T = TUNING.props.tile
    for (const p of getPastures(seed)) {
      const t = layoutTile(seed, Math.floor(p.x / T), Math.floor(p.z / T), centres)
      for (const c of t.colliders) expect(Math.hypot(c.x - p.x, c.z - p.z), `pasture ${p.index}`).toBeGreaterThan(c.r + p.r)
    }
  })
  it('a plain-dunes scene has none', () => {
    setTerrainOverride({ biome: 'dunes' })
    try { expect(getPastures(1)).toHaveLength(0) } finally { setTerrainOverride(undefined) }
    expect(getPastures(1).length).toBeGreaterThan(0)
  })
  it('grass starts full, regrows slowly and stays within 0..1', () => {
    const g = newPastureState(3)
    expect(g).toEqual([1, 1, 1])
    g[1] = 0
    regrowPastures(g, 60)
    expect(g[0]).toBe(1)
    expect(g[1]).toBeCloseTo(60 * TUNING.animals.regrow, 6)
    regrowPastures(g, 1e6)
    expect(g).toEqual([1, 1, 1])
    g[0] = -5
    regrowPastures(g, 0)
    expect(g[0]).toBe(0)
  })
  it('tufts: 3-6 per pasture inside it, from the catalog\'s grass models, shrinking to 35 % when eaten', () => {
    for (const p of getPastures(1)) {
      const t = tuftsOf(1, p)
      expect(t.length).toBeGreaterThanOrEqual(3); expect(t.length).toBeLessThanOrEqual(6)
      for (const q of t) { expect(Math.hypot(q.dx, q.dz)).toBeLessThanOrEqual(p.r); expect(TUFT_MODELS).toContain(q.model) }
      expect(tuftsOf(1, p)).toEqual(t)
    }
    expect(tuftScale(1, 1)).toBe(1); expect(tuftScale(1, 0)).toBeCloseTo(0.35, 9); expect(tuftScale(2, 0.5)).toBeCloseTo(2 * 0.675, 9)
  })
})
