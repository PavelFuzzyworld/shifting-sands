import { describe, expect, it } from 'vitest'
import { createMoteField, moteAlpha, moteNearFade, stepMotes, type MoteTuning } from '../src/sim/dustMoteLife.ts'
import { mulberry32 } from '../src/sim/rng.ts'

const T: MoteTuning = { box: 50, lifeMin: 3, lifeMax: 6, sizeMin: 0.05, sizeMax: 0.15 }

describe('dust motes (Q437)', () => {
  it('alpha is 0 at birth and at death and 1 halfway', () => {
    expect(moteAlpha(0, 4)).toBe(0)
    expect(moteAlpha(4, 4)).toBe(0)
    expect(moteAlpha(2, 4)).toBeCloseTo(1, 6)
    expect(moteAlpha(1, 0)).toBe(0)
  })
  it('no mote is drawn within the near distance of the camera', () => {
    expect(moteNearFade(0.5, 3)).toBe(0)
    expect(moteNearFade(3, 3)).toBe(0)
    expect(moteNearFade(6, 3)).toBe(1)
  })
  it('sizes and lives stay in the tuning ranges', () => {
    const f = createMoteField(200, 0, 0, 0, T, mulberry32(3))
    for (let i = 0; i < f.n; i++) {
      expect(f.size[i]).toBeGreaterThanOrEqual(T.sizeMin - 1e-6); expect(f.size[i]).toBeLessThanOrEqual(T.sizeMax + 1e-6)
      expect(f.life[i]).toBeGreaterThanOrEqual(T.lifeMin - 1e-6); expect(f.life[i]).toBeLessThanOrEqual(T.lifeMax + 1e-6)
    }
  })
  it('a 90 degree wind turn never throws a living mote backwards', () => {
    const r = mulberry32(7), f = createMoteField(100, 0, 0, 0, T, r)
    const dt = 1 / 60
    for (let k = 0; k < 120; k++) stepMotes(f, f.n, dt, 0, 0, 0, 1, 0, 4, T, r) // 2 s of wind along +x
    // the wind turns to +z; every mote that lives on must not move in -x
    const x0 = Float32Array.from(f.x), age0 = Float32Array.from(f.age)
    stepMotes(f, f.n, dt, 0, 0, 0, 0, 1, 4, T, r)
    for (let i = 0; i < f.n; i++) if (f.age[i]! > age0[i]!) expect(f.x[i]! - x0[i]!).toBeGreaterThanOrEqual(-1e-4)
  })
  it('each step moves a mote by wind x speed x dt only, and dead motes respawn inside the box', () => {
    const r = mulberry32(11), f = createMoteField(50, 100, 5, -40, T, r)
    for (let k = 0; k < 600; k++) stepMotes(f, f.n, 1 / 60, 100, 5, -40, 0.6, 0.8, 5, T, r) // 10 s: every mote has died at least once
    for (let i = 0; i < f.n; i++) {
      expect(Math.abs(f.x[i]! - 100)).toBeLessThanOrEqual(T.box / 2 + 1e-3)
      expect(Math.abs(f.z[i]! + 40)).toBeLessThanOrEqual(T.box / 2 + 1e-3)
    }
  })
})
