// What a race changes in free sailing (Q239): offers off while running, the quit hold, the HUD line, void and break rules, the finish.
import { describe, expect, it } from 'vitest'
import { raceText } from '../src/content/races.ts'
import { forward, right } from '../src/sim/axes.ts'
import { worldToMini } from '../src/sim/minimapView.ts'
import { armRace, stepRace } from '../src/sim/race.ts'
import { courseOf, markDir } from '../src/sim/raceCourses.ts'
import { finishRun, raceArrowDir, raceGuidePoint, raceBroken, raceHudText, raceOffersOff, raceQuitStep, raceVoids } from '../src/sim/raceFlow.ts'
import { parRule, raceRule } from '../src/sim/raceRule.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { sailCourse } from './raceBot.ts'

const c = courseOf(1, 1)!

describe('offers and the quit hold', () => {
  it('every sailing offer is off only while the race is RUNNING (armed keeps them)', () => {
    expect(raceOffersOff(undefined)).toBe(false)
    const r = armRace(1, 'sailboat')
    expect(raceOffersOff(r)).toBe(false)
    r.phase = 'running'; expect(raceOffersOff(r)).toBe(true)
  })
  it('the quit hold takes TUNING.races.quitHold (1.2 s) of Cross, resets when released and is latched until Cross is let go', () => {
    expect(TUNING.races.quitHold).toBe(1.2)
    let t = 0, done = false, ticks = 0
    while (!done && ticks < 200) { const s = raceQuitStep(t, true, false, 1 / 60); t = s.t; done = s.done; ticks++ }
    expect(ticks).toBe(72); expect(t).toBe(0) // (the hold starts over: one quit per hold)
    expect(raceQuitStep(0.5, false, false, 1 / 60)).toEqual({ t: 0, done: false }) // released early: nothing
    expect(raceQuitStep(0.5, true, true, 1 / 60)).toEqual({ t: 0, done: false }) // a Cross held over from elsewhere
  })
})

describe('the HUD timer, voiding and breaking', () => {
  it('armed: what to do and how far (Pavel\'s play-test: a bare "Start" did not say); running: time, mark and distance; the last target: the finish gate', () => {
    const r = armRace(1, 'sailboat'), k = c.marks.length - 2
    expect(raceHudText(r, c, 151.4)).toBe(raceText('hudStart', { dist: 151.4 }))
    r.phase = 'running'; r.next = 1; r.t = 24.66
    expect(raceHudText(r, c, 80)).toBe(raceText('hudMark', { time: 24.66, n: 1, k, dist: 80 }))
    r.next = k + 1; r.t = 61.2
    expect(raceHudText(r, c, 12.6)).toBe(raceText('hudFinish', { time: 61.2, dist: 12.6 }))
  })
  it('the debug boost or a frozen time voids the run; a plain run is not voided', () => {
    const a = armRace(1, 'sailboat'); raceVoids(a, 0, false); expect(a.voided).toBe(false)
    raceVoids(a, 1, false); expect(a.voided).toBe(true)
    const b = armRace(1, 'sailboat'); raceVoids(b, 0, true); expect(b.voided).toBe(true)
  })
  it('a dock, train, fight, scene or fast travel drops an ARMED race silently and abandons a RUNNING one', () => {
    const r = armRace(1, 'sailboat')
    expect(raceBroken(r, false)).toBeUndefined(); expect(raceBroken(undefined, true)).toBeUndefined()
    expect(raceBroken(r, true)).toBe('silent')
    r.phase = 'running'; expect(raceBroken(r, true)).toBe('abandoned')
  })
})

describe('a finished run', () => {
  it('a bot run of the course is judged by the rule: a medal, a record; a voided run earns nothing and leaves the record', () => {
    const run = sailCourse(1, c, 'sailboat')
    expect(run.finished).toBe(true)
    const race = armRace(1, 'sailboat')
    const v = finishRun(race, c, run.time)
    expect(v.record.runs).toBe(1); expect(v.record.best.sailboat).toBe(run.time)
    expect(v.medal).toBe(parRule.judge({ course: c, vessel: 'sailboat', time: run.time, voided: false }).medal)
    expect(raceRule().id).toBe('par')
    race.voided = true
    const w = finishRun(race, c, run.time, v.record)
    expect(w.medal).toBe(0); expect(w.record).toEqual(v.record)
  })
  it('stepping a flown start gate to the finish with real positions ends the race over (the caller drops it)', () => {
    const r = armRace(1, 'sailboat'), m = c.marks
    let prev = { x: m[0]!.x - Math.sin(m[0]!.heading) * 5, z: m[0]!.z - Math.cos(m[0]!.heading) * 5 }
    const ev: string[] = []
    for (const k of m.keys()) { const now = { x: m[k]!.x + Math.sin(m[k]!.heading) * 5, z: m[k]!.z + Math.cos(m[k]!.heading) * 5 }; ev.push(...stepRace(r, c, prev, now, 1).map((e) => e.k)); prev = now }
    expect(ev).toContain('finished'); expect(r.phase).toBe('over')
  })
})

describe('the HUD arrow (Pavel\'s play-test 2026-11-26: it pointed backwards)', () => {
  // The camera sits behind the ship: its yaw is the ship's heading (autoSwing), and `forward(heading)` is where the bow points.
  it('a mark straight ahead of the bow points up; straight behind points down', () => {
    const h = 0.7, [fx, fz] = forward(h)
    expect(raceArrowDir(0, 0, fx * 100, fz * 100, h)!.y).toBeCloseTo(-1)
    expect(raceArrowDir(0, 0, -fx * 100, -fz * 100, h)!.y).toBeCloseTo(1)
  })
  it('Pavel\'s screenshot: ship (73.9, 374.1) heading -3.216, gate (29, 434) 75 m off: ahead (up), and the minimap shows it ahead too', () => {
    const d = raceArrowDir(73.9, 374.1, 29, 434, -3.2157)!, [mx, my] = worldToMini(29, 434, 73.9, 374.1, -3.2157, 70, 300)
    expect(d.y).toBeLessThan(-0.5)
    expect(Math.sign(d.x)).toBe(Math.sign(mx)) // (the heading-up minimap and the arrow agree on both axes)
    expect(Math.sign(d.y)).toBe(Math.sign(my))
  })
  it('a mark off the right side points right, off the left side points left', () => {
    const h = -1.1, [rx, rz] = right(h)
    expect(raceArrowDir(0, 0, rx * 50, rz * 50, h)!.x).toBeCloseTo(1)
    expect(raceArrowDir(0, 0, -rx * 50, -rz * 50, h)!.x).toBeCloseTo(-1)
  })
  it('the mark under the ship: no arrow', () => { expect(raceArrowDir(5, 5, 5.2, 5.1, 0)).toBeUndefined() })
})

describe('the guide leads round to the approach side (gates review 2026-11-26)', () => {
  it('before the line: the gate itself; level with or past it: a point 40 m before it on the approach side', () => {
    const m = c.marks[0]!, [dx, dz] = markDir(m.heading)
    expect(raceGuidePoint(m, m.x - dx * 100, m.z - dz * 100)).toEqual({ x: m.x, z: m.z })
    const g = raceGuidePoint(m, m.x + dx * 60, m.z + dz * 60)
    expect(g.x).toBeCloseTo(m.x - dx * 40); expect(g.z).toBeCloseTo(m.z - dz * 40)
  })
})
