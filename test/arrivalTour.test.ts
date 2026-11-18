import { describe, expect, it } from 'vitest'
import { newArrivalTour, stepTour, titleAlpha, tourPose, tourShot, villageReach } from '../src/sim/arrivalTour.ts'
import { TUNING } from '../src/sim/tuning.ts'

const v = { cx: 100, cz: -40, harbor: [0, 1] as const }

describe('first-arrival village tour (Q375)', () => {
  it('fits the cinematic cap and shows three shots in order, with cuts between them', () => {
    const t = newArrivalTour(2, 'Saltwick', v, 40)
    expect(t.length).toBeLessThanOrEqual(TUNING.cine.max)
    const seen: number[] = []
    let cuts = 0
    while (!stepTour(t, 1 / 60, false).done) { const s = tourShot(t).i; if (seen[seen.length - 1] !== s) seen.push(s); if (tourPose(t).cut) cuts++ }
    expect(seen).toEqual([0, 1, 2])
    expect(cuts).toBe(2)
  })
  it('the first shot looks from the harbor side (camera direction = harbor)', () => {
    const p = tourPose(newArrivalTour(0, 'A', v, 40))
    expect(Math.cos(p.yaw)).toBeGreaterThan(0.8) // (sin yaw, cos yaw) points along harbor (0, 1)
    expect(p.x).toBe(100)
  })
  it('the title fades in and out, full in the middle', () => {
    const t = newArrivalTour(0, 'A', v, 40)
    expect(titleAlpha(t)).toBe(0)
    t.t = t.length / 2
    expect(titleAlpha(t)).toBe(1)
    stepTour(t, 0, true)
    expect(titleAlpha(t)).toBe(0)
  })
  it('the framing grows with the village', () => {
    expect(villageReach({ aMin: -10, aMax: 10, bMin: -5, bMax: 5 })).toBe(30)
    expect(villageReach({ aMin: -60, aMax: 60, bMin: -5, bMax: 5 })).toBe(60)
    expect(newArrivalTour(0, 'A', v, 60).shots[0]!.dist0).toBeGreaterThan(newArrivalTour(0, 'A', v, 30).shots[0]!.dist0)
  })
})
