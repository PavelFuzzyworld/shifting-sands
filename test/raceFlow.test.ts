// What a race changes in free sailing (Q239): offers off while running, the quit hold, the HUD line, void and break rules, the finish.
import { describe, expect, it } from 'vitest'
import { armRace, stepRace } from '../src/sim/race.ts'
import { courseOf } from '../src/sim/raceCourses.ts'
import { finishRun, raceBroken, raceHudText, raceOffersOff, raceQuitStep, raceVoids } from '../src/sim/raceFlow.ts'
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
    expect(raceHudText(r, c, 151.4)).toBe('Sail through the start gate · 151 m')
    r.phase = 'running'; r.next = 1; r.t = 24.66
    expect(raceHudText(r, c, 80)).toBe(`0:24.6 · Mark 1 of ${k} · 80 m`)
    r.next = k + 1; r.t = 61.2
    expect(raceHudText(r, c, 12.6)).toBe('1:01.2 · Finish gate · 13 m')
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
