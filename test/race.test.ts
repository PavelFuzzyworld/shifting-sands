import { describe, expect, it } from 'vitest'
import { markDir, markPerp, type RaceCourse, type RaceMark } from '../src/sim/raceCourses.ts'
import { armRace, crossing, formatRaceTime, stepRace, type Race, type RaceEvent } from '../src/sim/race.ts'
import { TUNING } from '../src/sim/tuning.ts'

// A made-up course along +x: start gate at x = 0, marks at x = 200 and x = 400 (a bend up to z = 150 for the third), finish at (400, 300). Heading = atan2(dx, dz): +x is pi/2, +z is 0.
const mk = (x: number, z: number, heading: number, kind: RaceMark['kind']): RaceMark => ({ x, z, heading, half: kind === 'mark' ? TUNING.races.markHalf : TUNING.races.gateHalf, kind })
const course: RaceCourse = { vi: 0, relaxed: 0, name: 'test', length: 700, turn: 1, marks: [mk(0, 0, Math.PI / 2, 'start'), mk(200, 0, Math.PI / 2, 'mark'), mk(400, 0, Math.PI / 4, 'mark'), mk(400, 300, 0, 'finish')] }
const W = TUNING.races.wing, H = TUNING.races.markHalf, G = TUNING.races.gateHalf
const dt = 1 / 60
/** Moves a ship along a polyline of (x, z) points in steps of `v` m/s, stepping the race; returns every event. */
function sail(race: Race, pts: readonly [number, number][], v = 15, step = dt): RaceEvent[] {
  const ev: RaceEvent[] = []
  let [x, z] = pts[0]!
  for (let i = 1; i < pts.length && (race.phase as string) !== 'over'; i++) {
    const [tx, tz] = pts[i]!, d = Math.hypot(tx - x, tz - z), n = Math.max(1, Math.ceil(d / (v * step))), sx = (tx - x) / n, sz = (tz - z) / n
    for (let k = 1; k <= n && (race.phase as string) !== 'over'; k++) { ev.push(...stepRace(race, course, { x, z }, { x: x + sx, z: z + sz }, step)); x += sx; z += sz }
    x = tx; z = tz
  }
  return ev
}
const armed = (): Race => armRace(0, 'sailboat')

describe('race: crossing a line', () => {
  it('crosses the right way only, reports where along the segment and how far off the middle', () => {
    const m = course.marks[1]!
    expect(crossing(m, { x: 190, z: 3 }, { x: 210, z: 3 })).toEqual({ f: 0.5, off: expect.closeTo(-3, 9) }) // (the line runs along -z: off is negative on the +z side)
    expect(crossing(m, { x: 210, z: 3 }, { x: 190, z: 3 }), 'the wrong way').toBeUndefined()
    expect(crossing(m, { x: 150, z: 0 }, { x: 190, z: 0 }), 'not across it').toBeUndefined()
    expect(crossing(m, { x: 190, z: 0 }, { x: 200, z: 0 })!.f, 'landing exactly on the line counts, at f = 1').toBe(1)
    expect(crossing(m, { x: 200, z: 0 }, { x: 210, z: 0 }), 'starting on the line is the last step\'s').toBeUndefined()
    const [dx, dz] = markDir(m.heading), [px, pz] = markPerp(m.heading)
    expect([dx, dz]).toEqual([expect.closeTo(1, 9), expect.closeTo(0, 9)]); expect([px, pz]).toEqual([expect.closeTo(0, 9), expect.closeTo(-1, 9)])
  })
})

describe('race: the flow', () => {
  it('arms, starts on crossing the start gate (flying start: the timer starts there), takes the marks in order and finishes', () => {
    const r = armed()
    expect(r).toMatchObject({ phase: 'armed', next: 0, t: 0, splits: [], voided: false, vessel: 'sailboat' })
    expect(sail(r, [[-100, 0], [-1, 0]]), 'before the gate: nothing').toEqual([])
    expect(r.t).toBe(0)
    const ev = sail(r, [[-1, 0], [400, 0], [400, 300]])
    expect(ev.map((e) => e.k)).toEqual(['started', 'mark', 'mark', 'mark', 'finished'])
    expect(r.phase).toBe('over')
    const fin = ev.at(-1) as { k: 'finished'; t: number }
    expect(fin.t).toBeCloseTo(r.t, 9)
    expect(r.splits).toHaveLength(3)
    expect(r.splits[0]!).toBeGreaterThan(0); expect(r.splits[1]!).toBeGreaterThan(r.splits[0]!); expect(r.splits[2]!).toBeGreaterThan(r.splits[1]!)
    expect(ev.filter((e) => e.k === 'mark').map((e) => (e as { i: number }).i)).toEqual([1, 2, 3])
    // 700 m from the start gate to the finish gate at 15 m/s
    expect(fin.t).toBeCloseTo(700 / 15, 1)
    expect(stepRace(r, course, { x: 0, z: 0 }, { x: 500, z: 0 }, dt), 'nothing after the end').toEqual([])
  })
  it('the time of a crossing is interpolated inside the step, so a coarse step times as a fine one', () => {
    const fine = armed(), coarse = armed()
    sail(fine, [[-30, 0], [405, 0], [405, 300]], 15, 1 / 120) // (legs of whole 15 m steps: 705 m from the start gate at 15 m/s = 47 s)
    sail(coarse, [[-30, 0], [405, 0], [405, 300]], 15, 1) // (a whole second a step: 15 m a call)
    expect(fine.phase).toBe('over'); expect(coarse.phase).toBe('over')
    expect(fine.t).toBeCloseTo(47, 2); expect(coarse.t).toBeCloseTo(47, 2)
    const r = armed()
    const ev = stepRace(r, course, { x: -1, z: 0 }, { x: 1, z: 0 }, 1) // a whole second for 2 m: the gate is crossed half way, so half a second is left
    expect(ev).toEqual([{ k: 'started' }]); expect(r.t).toBeCloseTo(0.5, 9)
  })
  it('a huge step does not skip a gate or a mark (a ship at 90 m/s with a coarse step crosses by segment)', () => {
    const r = armed()
    expect(stepRace(r, course, { x: -40, z: 0 }, { x: 60, z: 0 }, 1)).toEqual([{ k: 'started' }])
    const ev = stepRace(r, course, { x: 190, z: 0 }, { x: 210, z: 0 }, 1)
    expect(ev).toEqual([{ k: 'mark', i: 1, t: expect.any(Number) }])
    expect(r.next).toBe(2)
  })
  it('two marks in one step are both taken, in order (a very long segment)', () => {
    const r = armed(); r.phase = 'running'; r.next = 1
    const c2: RaceCourse = { ...course, marks: [course.marks[0]!, mk(50, 0, Math.PI / 2, 'mark'), mk(100, 0, Math.PI / 2, 'mark'), mk(150, 0, Math.PI / 2, 'finish')] }
    const ev = stepRace(r, c2, { x: 10, z: 0 }, { x: 160, z: 0 }, 3)
    expect(ev.map((e) => e.k)).toEqual(['mark', 'mark', 'mark', 'finished'])
    const t = ev.filter((e) => e.k === 'mark').map((e) => (e as { t: number }).t)
    expect(t[0]!).toBeLessThan(t[1]!); expect(t[1]!).toBeLessThan(t[2]!)
    expect(r.t).toBeCloseTo(3 * 140 / 150, 9)
  })
  it('the start gate counts only inside its opening and the right way', () => {
    const r = armed()
    expect(stepRace(r, course, { x: -5, z: G + 5 }, { x: 5, z: G + 5 }, dt), 'past the opening').toEqual([])
    expect(stepRace(r, course, { x: 5, z: 0 }, { x: -5, z: 0 }, dt), 'the wrong way is reported, not counted').toEqual([{ k: 'wrongWay', mark: 0 }])
    expect(r.phase).toBe('armed')
    expect(stepRace(r, course, { x: -5, z: G - 1 }, { x: 5, z: G - 1 }, dt)).toEqual([{ k: 'started' }])
    expect(r.phase).toBe('running'); expect(r.next).toBe(1)
  })
})

describe('race: missing a mark loses the race at once', () => {
  const running = (): Race => { const r = armed(); stepRace(r, course, { x: -1, z: 0 }, { x: 1, z: 0 }, dt); return r }
  it('crossing the next mark\'s line outside its opening but within the wing is lost (missed mark 1, the timer stops there)', () => {
    for (const off of [H + 1, H + W - 1, -(H + 1), -(H + W - 1)]) {
      const r = running()
      const ev = stepRace(r, course, { x: 195, z: off }, { x: 205, z: off }, 0.5)
      expect(ev, `off ${off}`).toEqual([{ k: 'lost', why: 'missed', mark: 1 }])
      expect(r.phase).toBe('over'); expect(r.t).toBeCloseTo(0.25 + (dt * (1 - 0)) * 0, 1) // (the crossing is half way through the 0.5 s step)
    }
  })
  it('crossing the line far outside the wing is nothing (a ship passing wide of the mark is not "missing" it: it is out of the course when it goes too far)', () => {
    const r = running()
    expect(stepRace(r, course, { x: 195, z: H + W + 5 }, { x: 205, z: H + W + 5 }, dt)).toEqual([])
    expect(r.phase).toBe('running')
  })
  it('crossing the opening of a LATER mark or the finish first is lost, whatever the next mark', () => {
    const r = running()
    expect(stepRace(r, course, { x: 395, z: 1 }, { x: 405, z: 1 }, dt), 'mark 2 before mark 1').toEqual([{ k: 'lost', why: 'missed', mark: 1 }])
    const r2 = running()
    expect(stepRace(r2, course, { x: 395, z: 295 }, { x: 405, z: 305 }, dt), 'the finish before mark 1').toEqual([{ k: 'lost', why: 'missed', mark: 1 }])
    const r3 = running(); r3.next = 2
    expect(stepRace(r3, course, { x: 395, z: 295 }, { x: 405, z: 305 }, dt), 'the finish before mark 2').toEqual([{ k: 'lost', why: 'missed', mark: 2 }])
  })
  it('a later mark\'s WING is not a miss (only its opening: its line outside the opening is ignored)', () => {
    const r = running()
    expect(stepRace(r, course, { x: 395, z: H + 20 }, { x: 405, z: H + 20 }, dt)).toEqual([])
    expect(r.phase).toBe('running')
  })
  it('the wrong way is ignored: back across a mark you have taken, or across the next one from beyond it', () => {
    const r = running()
    sail(r, [[1, 0], [210, 0]])
    expect(r.next).toBe(2)
    expect(stepRace(r, course, { x: 210, z: 0 }, { x: 190, z: 0 }, dt), 'back over mark 1').toEqual([])
    expect(stepRace(r, course, { x: 410, z: 400 }, { x: 410, z: 100 }, dt), 'down over the finish the wrong way').toEqual([])
    expect(r.phase).toBe('running')
  })
  it('going more than leaveDist from the course is lost (far); the distance is measured to the whole course, not to the next mark', () => {
    const r = running(), L = TUNING.races.leaveDist
    expect(stepRace(r, course, { x: 100, z: L - 5 }, { x: 100, z: L - 1 }, dt)).toEqual([])
    expect(stepRace(r, course, { x: 100, z: L - 1 }, { x: 100, z: L + 1 }, dt)).toEqual([{ k: 'lost', why: 'far' }])
    expect(r.phase).toBe('over')
    const near = running()
    expect(stepRace(near, course, { x: 395, z: 100 }, { x: 395, z: 101 }, dt), 'along a later leg: not far').toEqual([])
  })
  it('while armed, being far is not a loss, and a lost race stays lost', () => {
    const r = armed()
    expect(stepRace(r, course, { x: 5000, z: 5000 }, { x: 5001, z: 5000 }, dt)).toEqual([])
    expect(r.phase).toBe('armed')
    const lost = running(); stepRace(lost, course, { x: 195, z: 20 }, { x: 205, z: 20 }, dt)
    expect(stepRace(lost, course, { x: 195, z: 0 }, { x: 205, z: 0 }, dt)).toEqual([])
  })
})

describe('race: the clock', () => {
  it('advances only by the world dt passed in: dt 0 (a pause, the map, the Logbook) freezes it, even while the ship moves', () => {
    const r = armed()
    stepRace(r, course, { x: -1, z: 0 }, { x: 1, z: 0 }, dt)
    const t0 = r.t
    for (let i = 0; i < 100; i++) stepRace(r, course, { x: 10 + i, z: 0 }, { x: 11 + i, z: 0 }, 0)
    expect(r.t).toBe(t0)
    stepRace(r, course, { x: 110, z: 0 }, { x: 111, z: 0 }, 0.25)
    expect(r.t).toBeCloseTo(t0 + 0.25, 9)
    stepRace(r, course, { x: 111, z: 0 }, { x: 112, z: 0 }, -5) // (a negative dt never runs the clock back)
    expect(r.t).toBeCloseTo(t0 + 0.25, 9)
  })
  it('does not depend on the ship stopping: a ship that stands still (prev = now) still ages the clock', () => {
    const r = armed(); stepRace(r, course, { x: -1, z: 0 }, { x: 1, z: 0 }, 0)
    for (let i = 0; i < 60; i++) stepRace(r, course, { x: 50, z: 0 }, { x: 50, z: 0 }, dt)
    expect(r.t).toBeCloseTo(1, 6)
  })
  it('the voided flag is carried (the caller sets it; the step never clears it)', () => {
    const r = armed(); r.voided = true
    sail(r, [[-1, 0], [400, 0], [400, 300]])
    expect(r.phase).toBe('over'); expect(r.voided).toBe(true)
  })
})

describe('formatRaceTime', () => {
  it('writes m:ss.t, a tenth rounding down, and copes with junk', () => {
    expect(formatRaceTime(0)).toBe('0:00.0'); expect(formatRaceTime(62.46)).toBe('1:02.4'); expect(formatRaceTime(59.99)).toBe('0:59.9'); expect(formatRaceTime(600)).toBe('10:00.0'); expect(formatRaceTime(3723.4)).toBe('62:03.4')
    expect(formatRaceTime(-3)).toBe('0:00.0'); expect(formatRaceTime(NaN)).toBe('0:00.0'); expect(formatRaceTime(Infinity)).toBe('0:00.0')
  })
})
