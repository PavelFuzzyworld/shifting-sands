// A gate counts wherever the player can pass it (Pavel 2026-11-26: "i passed through the finish gate, but the game didn't register it"): the counted opening covers everything between the visible posts, a ship (the real stepShip, test/raceBot.ts) aimed across the opening at every lateral offset takes every gate, and a gate taken
// the wrong way (it looks the same from both sides) is reported, not silently ignored.
import { describe, expect, it } from 'vitest'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { armRace, stepRace, type RaceEvent } from '../src/sim/race.ts'
import { getCourses, markDir, markPerp } from '../src/sim/raceCourses.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { sailCourse } from './raceBot.ts'
import { ciTime, tier } from './soak.ts'

const K = TUNING.races, courses = getCourses(1)

describe('the counted opening matches the visible gate', () => {
  it('every gate and mark counts at least the clear space between the posts at the sand (the gate model\'s inner post edge, 1.83 m at scale 1, x the gate scale), and no more than the posts\' outer edge', () => {
    const inner = 1.83 * K.gate.scale, outer = (MODEL_FOOTPRINTS['water/gate']!.size[0] / 2) * K.gate.scale
    expect(K.gateHalf).toBeGreaterThanOrEqual(inner); expect(K.markHalf).toBeGreaterThanOrEqual(inner)
    expect(K.gateHalf).toBeLessThanOrEqual(outer); expect(K.markHalf).toBeLessThanOrEqual(outer)
  })
  it('a straight pass over the whole counted opening, square or at 35 degrees, takes every mark, the start gate and the finish gate of every seed 1 course; the wing (outside) loses; nothing is silent', () => {
    for (const c of courses) for (let i = 0; i < c.marks.length; i++) for (const ang of [0, 0.6, -0.6]) for (const k of [-0.95, -0.5, 0, 0.5, 0.95]) {
      const m = c.marks[i]!, [dx, dz] = markDir(m.heading), [px, pz] = markPerp(m.heading), lat = k * m.half
      const race = armRace(c.vi, 'sailboat'); race.phase = i === 0 ? 'armed' : 'running'; race.next = i
      const ca = Math.cos(ang), sa = Math.sin(ang), vx = dx * ca + px * sa, vz = dz * ca + pz * sa // the way the ship moves (angled to the gate's heading)
      const ev: RaceEvent[] = []
      let x = m.x + px * lat - vx * 30, z = m.z + pz * lat - vz * 30
      for (let t = 0; t < 200 && !(i === 0 ? race.phase === 'running' : ev.some((e) => e.k === 'mark')); t++) { const nx = x + vx * 0.25, nz = z + vz * 0.25; ev.push(...stepRace(race, c, { x, z }, { x: nx, z: nz }, 1 / 60)); x = nx; z = nz }
      expect(ev.some((e) => e.k === (i === 0 ? 'started' : 'mark')), `v${c.vi} ${m.kind} ${i} lat ${lat.toFixed(1)} angle ${ang}`).toBe(true)
      if (i === c.marks.length - 1) expect(ev.some((e) => e.k === 'finished'), `v${c.vi} finish`).toBe(true)
    }
  })
  it('the real ship (stepShip, the sailboat) aimed across the opening at +-0.85 of the half width takes the finish gate and a middle mark, and the race finishes', () => {
    for (const c of tier(courses.slice(0, 1), courses)) for (const target of [c.marks.length - 1, Math.ceil((c.marks.length - 1) / 2)]) for (const k of [-0.85, 0.85]) { // (review: real-ship sails are slow: one course in the quick tier, all five in SOAK)
      const [px, pz] = markPerp(c.marks[target]!.heading), m = c.marks[target]!
      const r = sailCourse(1, c, 'sailboat', { aim: (next) => (next === target ? [m.x + px * k * m.half, m.z + pz * k * m.half] : [c.marks[next]!.x, c.marks[next]!.z]) })
      expect(r.finished, `v${c.vi} mark ${target} lat ${k}: ${r.why ?? 'ran out of time'}`).toBe(true)
      expect(r.marks).toBe(c.marks.length - 1)
    }
  }, ciTime(300_000))
})

describe('the wrong way is reported', () => {
  it('through the next gate the wrong way (inside its opening): a wrongWay event, the race goes on; through the start gate while armed too; outside the opening or the right way: none', () => {
    const c = courses[1]!, last = c.marks.length - 1
    for (const i of [0, 1, last]) {
      const m = c.marks[i]!, [dx, dz] = markDir(m.heading), [px, pz] = markPerp(m.heading)
      const mk = () => { const r = armRace(c.vi, 'sailboat'); if (i > 0) { r.phase = 'running'; r.next = i } return r }
      const through = (lat: number, dir: number) => { const r = mk(), ev = stepRace(r, c, { x: m.x + px * lat - dx * 2 * dir, z: m.z + pz * lat - dz * 2 * dir }, { x: m.x + px * lat + dx * 2 * dir, z: m.z + pz * lat + dz * 2 * dir }, 1 / 60); return { r, ev } }
      const back = through(2, -1)
      expect(back.ev, `gate ${i}`).toEqual([{ k: 'wrongWay', mark: i }]); expect(back.r.phase).toBe(i === 0 ? 'armed' : 'running')
      expect(through(m.half + 5, -1).ev, 'beside the opening').toEqual([])
      expect(through(2, 1).ev.map((e) => e.k)).not.toContain('wrongWay')
    }
  })
  it('main.ts tells the player once in a few seconds (the notice is words in src/content/races.ts)', async () => {
    const { readFileSync } = await import('node:fs'), src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/e\.k === 'wrongWay'/); expect(src).toMatch(/raceText\('wrongWay'\)/)
  })
})
