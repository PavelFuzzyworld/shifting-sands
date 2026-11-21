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

describe('first-sighting scenes (Q536)', () => {
  it('a pirate scene fits the cinematic cap, its title fades like the tour title, and Skip ends it', async () => {
    const { newSightScene, stepSightScene, sightPose } = await import('../src/sim/sightScene.ts')
    const s = newSightScene('pirate', 3, 1.2)
    expect(s.length).toBeLessThanOrEqual(TUNING.cine.max)
    expect(titleAlpha(s)).toBe(0)
    s.t = s.length / 2
    expect(titleAlpha(s)).toBe(1)
    const a = sightPose(newSightScene('pirate', 3, 1.2))
    s.t = s.length
    expect(sightPose(s).distance).toBeLessThan(a.distance) // a slow dolly in
    const k = newSightScene('train', 0, 0)
    expect(stepSightScene(k, 1 / 60, false).done).toBe(false)
    expect(stepSightScene(k, 0, true).done).toBe(true)
  })
  it('the camera starts on the bow quarter: it sits in front of a ship heading h (forward = (-sin h, -cos h))', async () => {
    const { newSightScene, sightPose } = await import('../src/sim/sightScene.ts')
    for (const h of [0, 1.1, -2.4]) {
      const p = sightPose(newSightScene('pirate', 1, h)), fx = -Math.sin(h), fz = -Math.cos(h)
      expect(Math.sin(p.yaw) * fx + Math.cos(p.yaw) * fz).toBeGreaterThan(0.6)
    }
  })
  it('a train scene stands farther back than a pirate scene', async () => {
    const { newSightScene, sightPose } = await import('../src/sim/sightScene.ts')
    expect(sightPose(newSightScene('train', 0, 0)).distance).toBeGreaterThan(sightPose(newSightScene('pirate', 0, 0)).distance)
  })
  it('the titles: two lines, the pirate one fixed, the train one named', async () => {
    const { sightTitle } = await import('../src/content/sighting.ts')
    expect(sightTitle('village', 'Saltwick')).toEqual({ head: "You've just discovered", name: 'Saltwick' })
    expect(sightTitle('pirate')).toEqual({ head: "You've just seen", name: 'a pirate ship' })
    expect(sightTitle('train', 'The Silver Express').head).toContain('sand train')
  })
})
