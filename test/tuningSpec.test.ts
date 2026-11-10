import { describe, expect, it } from 'vitest'
import { TUNE_SPECS, accessor, facadeName } from '../src/dev/tuningSpec.ts'
import { MAX_HEIGHT, heightAt } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('tuning panel spec', () => {
  it('every entry points at a real TUNING value inside its own range', () => {
    const seen = new Set<string>()
    for (const s of TUNE_SPECS) {
      expect(seen.has(s.key), `duplicate ${s.key}`).toBe(false)
      seen.add(s.key)
      const v = accessor(s.key).get()
      if (s.min === undefined) {
        expect(typeof v, s.key).toBe('boolean')
        continue
      }
      expect(typeof v, s.key).toBe('number')
      expect(s.min).toBeLessThan(s.max!)
      expect(v as number, s.key).toBeGreaterThanOrEqual(s.min)
      expect(v as number, s.key).toBeLessThanOrEqual(s.max!)
    }
  })
  it('writes through to TUNING (including one element of a per-gear array)', () => {
    const t = { ship: { gearPower: [0, 1, 2], irons: 0.5 }, camera: {} }
    const a = accessor('ship.gearPower[1]', t)
    a.set(1.7)
    expect(t.ship.gearPower).toEqual([0, 1.7, 2])
    accessor('ship.irons', t).set(0.9)
    expect(t.ship.irons).toBe(0.9)
  })
  it('rejects keys that do not exist', () => {
    expect(() => accessor('ship.nope')).toThrow()
    expect(() => accessor('nothing.x')).toThrow()
  })
  it('names Copy lines so every value is identifiable and unique', () => {
    expect(facadeName('ship.gearPower[1]')).toBe('ship_gearPower_1')
    expect(facadeName('camera.swingDelay')).toBe('camera_swingDelay')
    const names = TUNE_SPECS.map((s) => facadeName(s.key))
    expect(new Set(names).size).toBe(names.length)
    for (const n of names) expect(n).toMatch(/^[A-Za-z_$][\w$]*$/)
  })
  it('the terrain stays finite and inside 0..MAX_HEIGHT with every terrain slider at either end', () => {
    const saved = { ...TUNING.terrain }, savedBiome = { ...TUNING.biome }
    try {
      const specs = TUNE_SPECS.filter((s) => s.group === 'terrain' || (s.group === 'biome' && s.key !== 'biome.blur')) // the blur only moves biome edges (each change rebuilds the weight grid: too slow for 2^n combinations)
      for (let mask = 0; mask < 1 << specs.length; mask++) {
        specs.forEach((s, i) => accessor(s.key).set(mask & (1 << i) ? s.max : s.min))
        for (let i = 0; i < 40; i++) {
          const h = heightAt(3, i * 37.3, i * 91.7)
          expect(Number.isFinite(h)).toBe(true)
          expect(h).toBeGreaterThanOrEqual(0)
          expect(h).toBeLessThanOrEqual(MAX_HEIGHT)
        }
      }
    } finally {
      Object.assign(TUNING.terrain, saved)
      Object.assign(TUNING.biome, savedBiome)
    }
  })
})
