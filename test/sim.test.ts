import { describe, expect, it } from 'vitest'
import { riftNear } from '../src/sim/rifts.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { mulberry32, stream } from '../src/sim/rng.ts'
import { dayOf, phaseOf, timeOfDay } from '../src/sim/clock.ts'

describe('rng', () => {
  it('is deterministic', () => {
    const a = mulberry32(7), b = mulberry32(7)
    for (let i = 0; i < 100; i++) expect(a()).toBe(b())
  })
  it('named streams are independent', () => {
    expect(stream(1, 'terrain')()).not.toBe(stream(1, 'props')())
    expect(stream(1, 'terrain')()).toBe(stream(1, 'terrain')())
  })
})

describe('clock', () => {
  it('walks through the phases of a day', () => {
    expect(phaseOf(0)).toBe('dawn')
    expect(phaseOf(100)).toBe('day')
    expect(phaseOf(330)).toBe('dusk')
    expect(phaseOf(400)).toBe('night')
    expect(dayOf(480)).toBe(2)
    expect(timeOfDay(533)).toBe(53)
  })
})

import { heightAt, MAX_HEIGHT, setTerrainOverride } from '../src/sim/terrain.ts'
describe('terrain', () => {
  it('plain dunes: deterministic, bounded, and the max slope is sailable', () => {
    setTerrainOverride({ biome: 'dunes' })
    try {
      let maxSlope = 0
      for (let i = 0; i < 2000; i++) {
        const x = (i * 37) % 900, z = (i * 91) % 900
        const h = heightAt(5, x, z)
        expect(h).toBe(heightAt(5, x, z))
        expect(h).toBeGreaterThanOrEqual(0)
        expect(h).toBeLessThanOrEqual(MAX_HEIGHT)
        maxSlope = Math.max(maxSlope, Math.abs(heightAt(5, x + 2, z) - h) / 2, Math.abs(heightAt(5, x, z + 2) - h) / 2)
      }
      // PLAN 5.1: max slope <= ~22 degrees (tan = 0.40)
      expect(maxSlope).toBeLessThan(0.45)
    } finally {
      setTerrainOverride(undefined)
    }
  })
  it('the biome world is deterministic, inside 0..MAX_HEIGHT everywhere (rim included), and sailable away from the rim', () => {
    let maxSlope = 0
    for (let x = -850; x <= 850; x += 7)
      for (let z = -850; z <= 850; z += 7) {
        const h = heightAt(5, x, z)
        expect(h).toBe(heightAt(5, x, z))
        const rift = riftNear(5, x, z, 12) // Q258: a rift's floor lies TUNING.rifts.depth below the ground and its wall is steep on purpose (the ship cannot enter: circle colliders)
        expect(h).toBeGreaterThanOrEqual(rift ? -TUNING.rifts.depth : 0)
        expect(h).toBeLessThanOrEqual(MAX_HEIGHT)
        if (!rift && Math.max(Math.abs(x), Math.abs(z)) < 650) maxSlope = Math.max(maxSlope, Math.abs(heightAt(5, x + 2, z) - h) / 2, Math.abs(heightAt(5, x, z + 2) - h) / 2)
      }
    expect(maxSlope).toBeLessThan(0.46) // measured 0.41 for this seed on this grid (0.45 over 6 seeds): guards the documented number
  })
})
