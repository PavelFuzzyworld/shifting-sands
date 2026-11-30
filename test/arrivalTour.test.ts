import { describe, expect, it } from 'vitest'
import { blendShowPose, introPhase, introPose, introTitleAlpha, newArrivalTour, newShowOff, stepIntro, titleAlpha, villageReach, type ShowPose } from '../src/sim/arrivalTour.ts'
import { TUNING } from '../src/sim/tuning.ts'

const v = { cx: 100, cz: -40 }
/** The player's view: looking at a ship at (0, 0) from the south (+z), a 15 m pole. */
const from: ShowPose = { x: 0, y: 2, z: 0, yaw: 0, pitch: 0.4, distance: 15 }
const run = (s: ReturnType<typeof newShowOff>, tx = 100, tz = -40, ty = 3): { phases: string[]; poses: ShowPose[] } => {
  const phases: string[] = [], poses: ShowPose[] = []
  do { const ph = introPhase(s); if (phases[phases.length - 1] !== ph) phases.push(ph); poses.push(introPose(s, tx, ty, tz)) } while (!stepIntro(s, 1 / 60, false).done)
  poses.push(introPose(s, tx, ty, tz))
  return { phases, poses }
}
const camAt = (p: ShowPose): [number, number, number] => [p.x + Math.sin(p.yaw) * Math.cos(p.pitch) * p.distance, p.y + Math.sin(p.pitch) * p.distance, p.z + Math.cos(p.yaw) * Math.cos(p.pitch) * p.distance]

describe('introduction scenes: one shape (Q620)', () => {
  it('holds the player view, flies to the thing, circles it, flies back: in that order, within the cinematic cap', () => {
    const s = newArrivalTour(2, 'Saltwick', v, 40, from).show
    expect(s.length).toBeLessThanOrEqual(TUNING.cine.max + 1e-9)
    expect(run(s).phases).toEqual(['hold', 'in', 'orbit', 'out'])
  })
  it('starts AND ends exactly at the player view (no cut either way)', () => {
    const s = newArrivalTour(0, 'A', v, 40, from).show
    const { poses } = run(s)
    expect(poses[0]).toEqual(from)
    const last = poses[poses.length - 1]!
    for (const k of ['x', 'y', 'z', 'pitch', 'distance'] as const) expect(last[k]).toBeCloseTo(from[k], 6)
    expect(Math.cos(last.yaw - from.yaw)).toBeCloseTo(1, 6)
  })
  it('the camera moves smoothly: no frame jumps (the flights and the orbit join without a cut)', () => {
    const s = newArrivalTour(0, 'A', v, 40, from).show
    const { poses } = run(s)
    let worst = 0
    for (let i = 1; i < poses.length; i++) { const a = camAt(poses[i - 1]!), b = camAt(poses[i]!); worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])) }
    expect(worst).toBeLessThan(6) // metres a frame at the flight's fastest (the village is 108 m away, the pole grows 15 -> 92 m in 1.3 s; a cut would be ~100)
  })
  it('circles the thing: the orbit looks at it, goes round by the turn asked, from the side the player came from', () => {
    const s = newArrivalTour(0, 'A', v, 40, from).show
    s.t = s.hold + s.fly
    const a = introPose(s, 100, 3, -40)
    expect([a.x, a.z]).toEqual([100, -40])
    const cam = camAt(from), toCam = Math.atan2(cam[0] - 100, cam[2] + 40)
    expect(Math.cos(a.yaw - toCam)).toBeCloseTo(1, 6) // the flight in goes straight at it
    s.t = s.hold + s.fly + s.circle - 1e-9
    expect(introPose(s, 100, 3, -40).yaw - a.yaw).toBeCloseTo(TUNING.arrival.villageTurn * Math.PI * 2, 3)
  })
  it('the title shows during the orbit only', () => {
    const s = newArrivalTour(0, 'A', v, 40, from).show
    expect(introTitleAlpha(s)).toBe(0)
    s.t = s.hold + s.fly / 2; expect(introTitleAlpha(s)).toBe(0)
    s.t = s.hold + s.fly + s.circle / 2; expect(introTitleAlpha(s)).toBe(1)
    s.t = s.length - s.back / 2; expect(introTitleAlpha(s)).toBe(0)
  })
  it('Skip in the hold ends at once; Skip in the orbit flies back from where the camera is; a second Skip ends it', () => {
    const a = newArrivalTour(0, 'A', v, 40, from).show
    expect(stepIntro(a, 1 / 60, true, introPose(a, 100, 3, -40)).done).toBe(true)
    const s = newArrivalTour(0, 'A', v, 40, from).show
    s.t = s.hold + s.fly + 1
    const here = introPose(s, 100, 3, -40)
    expect(stepIntro(s, 1 / 60, true, here).done).toBe(false)
    expect(introPhase(s)).toBe('out')
    const after = introPose(s, 100, 3, -40)
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'distance'] as const) expect(after[k]).toBeCloseTo(here[k], 6) // (no jump at the Skip)
    expect(introTitleAlpha(s)).toBe(0)
    expect(s.length - s.t).toBeCloseTo(TUNING.arrival.flyOut, 6)
    expect(stepIntro(s, 1 / 60, true, introPose(s, 100, 3, -40)).done).toBe(true)
  })
  it('Skip in the flight in (mid-arc) flies back from right there, with no jump, and lands on the player view', () => {
    const s = newArrivalTour(0, 'A', v, 40, from).show
    s.t = s.hold + s.fly * 0.5
    const here = introPose(s, 100, 3, -40)
    expect(here.y).toBeGreaterThan(5) // (the arc is up)
    expect(stepIntro(s, 1 / 60, true, here).done).toBe(false)
    const after = introPose(s, 100, 3, -40)
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'distance'] as const) expect(after[k]).toBeCloseTo(here[k], 6)
    while (!stepIntro(s, 1 / 60, false).done) { /* fly back */ }
    const end = introPose(s, 100, 3, -40)
    for (const k of ['x', 'y', 'z', 'pitch', 'distance'] as const) expect(end[k]).toBeCloseTo(from[k], 6)
  })
  it('a long circling is shortened to fit the cap; the yaw blends the short way round', () => {
    const s = newShowOff(from, 50, 50, { up: 2, pitch: 0.3, dist0: 40, dist1: 30, turn: 0.5 }, 60)
    expect(s.length).toBeCloseTo(TUNING.cine.max, 6)
    const b = blendShowPose({ ...from, yaw: 3.0 }, { ...from, yaw: -3.0 }, 0.5)
    expect(Math.abs(Math.abs(b.yaw) - Math.PI)).toBeLessThan(0.01) // through PI, not through 0
  })
  it('the old title fade still works for any length', () => {
    expect(titleAlpha({ t: 0, length: 4 })).toBe(0)
    expect(titleAlpha({ t: 2, length: 4 })).toBe(1)
    expect(titleAlpha({ t: 4, length: 4 })).toBe(0)
  })
  it('the framing grows with the village', () => {
    expect(villageReach({ aMin: -10, aMax: 10, bMin: -5, bMax: 5 })).toBe(30)
    expect(villageReach({ aMin: -60, aMax: 60, bMin: -5, bMax: 5 })).toBe(60)
    expect(newArrivalTour(0, 'A', v, 60, from).show.orbit.dist0).toBeGreaterThan(newArrivalTour(0, 'A', v, 30, from).show.orbit.dist0)
  })
})

describe('first-sighting scenes (Q536, Q620)', () => {
  it('a pirate or train scene has the same shape and fits the cap; a train stands farther back', async () => {
    const { newSightScene } = await import('../src/sim/sightScene.ts')
    const p = newSightScene('pirate', 3, 60, 20, from), k = newSightScene('train', 0, 60, 20, from)
    expect(p.show.length).toBeLessThanOrEqual(TUNING.cine.max + 1e-9)
    expect(run(p.show, 60, 20).phases).toEqual(['hold', 'in', 'orbit', 'out'])
    expect(k.show.orbit.dist0).toBeGreaterThan(p.show.orbit.dist0)
    const s = newSightScene('storm', 0, 60, 20, from) // (Q768: the storm lift, high and far back, within the cinematic cap)
    expect(s.show.length).toBeLessThanOrEqual(TUNING.cine.max + 1e-9); expect(run(s.show, 60, 20).phases).toEqual(['hold', 'in', 'orbit', 'out']); expect(s.show.orbit.dist0).toBeGreaterThan(k.show.orbit.dist0)
  })
  it('the titles: two lines, the pirate one fixed, the train one named', async () => {
    const { sightTitle, SIGHT_TEXT } = await import('../src/content/sighting.ts')
    expect(sightTitle('village', 'Saltwick')).toEqual({ head: SIGHT_TEXT.villageHead, name: 'Saltwick' })
    expect(sightTitle('pirate')).toEqual({ head: SIGHT_TEXT.pirateHead, name: SIGHT_TEXT.pirateName })
    expect(sightTitle('train', 'The Silver Express').head).toBe(SIGHT_TEXT.trainHead)
    expect(sightTitle('storm')).toEqual({ head: SIGHT_TEXT.stormHead, name: SIGHT_TEXT.stormName }) // (Q768)
  })
})
