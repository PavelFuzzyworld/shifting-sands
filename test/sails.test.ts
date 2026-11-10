import { describe, expect, it } from 'vitest'
import { MAX_BRACE, flagAngle, sailBrace } from '../src/sim/sails.ts'

describe('sails', () => {
  it('are square with the wind dead astern', () => {
    expect(sailBrace(1, 0)).toBeCloseTo(0)
  })
  it('are braced halfway round on a beam wind, toward the side the wind blows to', () => {
    expect(sailBrace(0, 1)).toBeCloseTo(Math.PI / 4)
    expect(sailBrace(0, -1)).toBeCloseTo(-Math.PI / 4)
  })
  it('are braced symmetrically and never past the limit', () => {
    for (let a = -3.1; a <= 3.1; a += 0.1) {
      const b = sailBrace(Math.cos(a), Math.sin(a))
      expect(Math.abs(b)).toBeLessThanOrEqual(MAX_BRACE + 1e-9)
      expect(sailBrace(Math.cos(a), -Math.sin(a))).toBeCloseTo(-b)
    }
  })
  it('the flag streams toward the bow (PI) with a following wind and astern (0) in a head wind', () => {
    expect(Math.abs(flagAngle(1, 0))).toBeCloseTo(Math.PI)
    expect(flagAngle(-1, 0)).toBeCloseTo(0)
    // Wind blowing toward starboard turns the flag toward starboard (model -X side), a positive angle about +Y here.
    expect(flagAngle(0, 1)).toBeCloseTo(Math.PI / 2)
  })
})
