import { describe, expect, it } from 'vitest'
import { BOOM_IRONS, MAX_BOOM, MAX_BRACE, boomAngle, flagAngle, sailBrace } from '../src/sim/sails.ts'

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

  describe('fore-and-aft sails (Q416)', () => {
    it('lie along the centre line and flap with the wind from ahead', () => {
      expect(boomAngle(-1, 0)).toEqual({ angle: 0, irons: true })
      expect(boomAngle(-1, Math.tan(BOOM_IRONS) * 0.9).irons).toBe(true)
    })
    it('swing out to the side the wind blows to, about 45 degrees on a beam wind', () => {
      expect(boomAngle(0, 1).angle).toBeCloseTo(Math.PI / 4)
      expect(boomAngle(0, -1).angle).toBeCloseTo(-Math.PI / 4)
    })
    it('run far out with the wind astern, keeping the side they had', () => {
      expect(boomAngle(1, 0, -0.5).angle).toBeCloseTo(-MAX_BOOM)
      expect(boomAngle(1, 0, 0.5).angle).toBeCloseTo(MAX_BOOM)
      expect(boomAngle(1, 0.05, -0.5).angle).toBeCloseTo(-MAX_BOOM)
    })
    it('swing further out the further the wind comes from astern', () => {
      let last = 0
      for (let a = 0.7; a < Math.PI; a += 0.2) { const b = boomAngle(-Math.cos(a), Math.sin(a)).angle; expect(b).toBeGreaterThanOrEqual(last); last = b }
    })
  })
})
