import { describe, expect, it } from 'vitest'
import { fovForSpeed } from '../src/sim/fov.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('field of view', () => {
  it('is fovMin at rest, fovMax at gear 4 top speed, and widens up to fovBoost at ludicrous speed', () => {
    const top = TUNING.ship.vMax[4]!
    expect(fovForSpeed(0)).toBeCloseTo(TUNING.camera.fovMin)
    expect(fovForSpeed(top)).toBeCloseTo(TUNING.camera.fovMax)
    const mid = (top + TUNING.ship.ludicrous.speed) / 2
    expect(fovForSpeed(mid)).toBeGreaterThan(TUNING.camera.fovMax + 1)
    expect(fovForSpeed(mid)).toBeLessThan(TUNING.camera.fovBoost)
    expect(fovForSpeed(TUNING.ship.ludicrous.speed)).toBeCloseTo(TUNING.camera.fovBoost)
    expect(fovForSpeed(500)).toBeCloseTo(TUNING.camera.fovBoost)
  })
})
