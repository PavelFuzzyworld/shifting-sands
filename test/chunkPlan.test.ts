import { describe, expect, it } from 'vitest'
import { planChunks } from '../src/sim/chunkPlan.ts'

const CH = 96, SIZE = 1536, VIEW = 3
const ship = { x: -600, z: 0, solid: true } // (chunk -7)
const far = { x: 600, z: 0, solid: false }

describe('planChunks', () => {
  it('one solid anchor: the 7x7 square round it, nothing held back, as the old loop', () => {
    const p = planChunks(new Set<string>(), [ship], VIEW, CH, SIZE)
    expect(p.make).toHaveLength(49)
    expect(p.make.every((m) => m.solid)).toBe(true)
    expect(p.make[0]).toMatchObject({ cx: -7, cz: 0 }) // nearest first
    expect(p.drop).toEqual([])
  })
  it('the union of two discs: the ship\'s chunks first (solid), then the far ones', () => {
    const p = planChunks(new Set<string>(), [ship, far], VIEW, CH, SIZE)
    expect(p.make).toHaveLength(98)
    const firstFar = p.make.findIndex((m) => !m.solid)
    expect(firstFar).toBe(49)
    expect(p.make.slice(firstFar).every((m) => !m.solid)).toBe(true)
    expect(p.make[firstFar]).toMatchObject({ cx: 6, cz: 0 }) // the far anchor's own chunk first
  })
  it('overlapping discs make each chunk once', () => {
    const p = planChunks(new Set<string>(), [ship, { x: -600 + 96, z: 0, solid: false }], VIEW, CH, SIZE)
    expect(new Set(p.make.map((m) => m.key)).size).toBe(p.make.length)
    expect(p.make).toHaveLength(56)
  })
  it('chunks beyond view + 1 of EVERY anchor are dropped; those near either are kept', () => {
    const have = new Set(['-7,0', '6,0', '9,0', '10,0', '11,0', '-3,0', '-2,0'])
    const p = planChunks(have, [ship, far], VIEW, CH, SIZE)
    expect(p.drop.sort()).toEqual(['-2,0', '11,0']) // (-3 = view + 1 of the ship, 10 = view + 1 of the far one)
    expect(p.make.map((m) => m.key)).not.toContain('-7,0')
  })
  it('without the far anchor its chunks fall out (beyond the ship\'s view + 1)', () => {
    const have = new Set(['6,0', '7,1'])
    expect(planChunks(have, [ship], VIEW, CH, SIZE).drop.sort()).toEqual(['6,0', '7,1'])
  })
  it('chunks well outside the bounded world are not made', () => {
    const p = planChunks(new Set<string>(), [{ x: SIZE / 2 + 300, z: 0, solid: true }], VIEW, CH, SIZE)
    expect(p.make.every((m) => m.cx * CH <= SIZE / 2 + CH)).toBe(true)
    expect(p.make.length).toBeLessThan(49)
  })
})
