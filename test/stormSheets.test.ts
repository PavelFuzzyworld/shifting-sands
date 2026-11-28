import { describe, expect, it } from 'vitest'
import { createSheetField, sheetAlpha, sheetCount, stepSheets } from '../src/sim/stormSheets.ts'
import { stream } from '../src/sim/rng.ts'
import { TUNING } from '../src/sim/tuning.ts'

const K = TUNING.stormLook

describe('storm sheets (Q558 S1: blowing sand streaks)', () => {
  it('start 4-15 m from the camera, within the tuned life, and fly with the wind of THIS frame (a turn never throws one backwards)', () => {
    const r = stream(3, 'sheets'), f = createSheetField(80, 100, 20, -50, r)
    for (let i = 0; i < f.n; i++) {
      const d = Math.hypot(f.x[i]! - 100, f.z[i]! + 50)
      expect(d).toBeGreaterThanOrEqual(K.sheetNear - 1e-3); expect(d).toBeLessThanOrEqual(K.sheetFar + 1e-3)
      expect(f.life[i]!).toBeGreaterThanOrEqual(K.sheetLifeMin); expect(f.life[i]!).toBeLessThanOrEqual(K.sheetLifeMax)
    }
    const x0 = Array.from(f.x), z0 = Array.from(f.z), age0 = Array.from(f.age)
    stepSheets(f, f.n, 0.05, 100, 20, -50, 1, 0, r)
    let moved = 0
    for (let i = 0; i < f.n; i++) { if (f.age[i]! > age0[i]!) { expect(f.x[i]!).toBeGreaterThan(x0[i]!); expect(f.z[i]!).toBeCloseTo(z0[i]!, 4); moved++ } }
    expect(moved).toBeGreaterThan(60)
    // the wind turns round: streaks that were flying +x now fly -x from where they are (no jump back to where they were)
    const xs = Array.from(f.x), ag = Array.from(f.age)
    stepSheets(f, f.n, 0.05, 100, 20, -50, -1, 0, r)
    for (let i = 0; i < f.n; i++) if (f.age[i]! > ag[i]!) expect(Math.abs(f.x[i]! - xs[i]!)).toBeLessThan(K.sheetSpeed * 1.4 * 0.05 + 1e-3)
  })
  it('respawns the dead and the strays near the camera, so the field follows a moving ship', () => {
    const r = stream(5, 'sheets'), f = createSheetField(60, 0, 0, 0, r)
    for (let t = 0; t < 300; t++) stepSheets(f, f.n, 0.05, t * 0.5, 0, 0, 1, 0, r) // the camera runs at 10 m/s along +x
    for (let i = 0; i < f.n; i++) expect(Math.hypot(f.x[i]! - 150, f.z[i]!)).toBeLessThanOrEqual(K.sheetFar + 6 + K.sheetSpeed * 1.4 * 0.05 + 1e-3)
  })
  it('alpha is 0 at birth and death and humps in between; the count follows the strength and the quality scale', () => {
    expect(sheetAlpha(0, 1)).toBe(0); expect(sheetAlpha(1, 1)).toBe(0); expect(sheetAlpha(0.4, 1)).toBeGreaterThan(0.4); expect(sheetAlpha(0.5, 0)).toBe(0)
    expect(sheetCount(160, 0, 1)).toBe(0); expect(sheetCount(160, 0.04, 1)).toBe(0)
    expect(sheetCount(160, 1, 1)).toBe(K.sheets); expect(sheetCount(160, 0.5, 1)).toBe(Math.floor(K.sheets * 0.5))
    expect(sheetCount(160, 1, 0.5)).toBe(Math.floor(K.sheets * 0.5)); expect(sheetCount(10, 1, 1)).toBe(10)
  })
})
