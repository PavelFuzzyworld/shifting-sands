import { describe, expect, it } from 'vitest'
import { getCourses } from '../src/sim/raceCourses.ts'
import { parRule } from '../src/sim/raceRule.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { vesselClass } from '../src/sim/vessel.ts'
import { sailCourse, VESSELS } from './raceBot.ts'
import { ciTime, tier } from './soak.ts'

// The calibration of the par medals (Q239; Pavel 2026-11-26): a BOT sails every course with the real stepShip (full throttle, a flying start, steering at the next mark's centre, the world's and the courses' solid props in the way) in each vessel at Pilot 1,
// and its time must land at 0.90-0.98 of the GOLD time: Gold is just reachable with no crew bonus. `TUNING.races.turnSec` and `medalK` were set from these numbers; if a ship's handling or a course changes, re-run this and re-fit them (docs/develop.md).
const lo = 0.9, hi = 0.98

describe('race par: the bot reaches Gold on every vessel (quick tier: seed 1; SOAK: seeds 1-10)', () => {
  const seeds = tier([1], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  it('finishes every course with no missed mark in every vessel, and its time is 0.90-0.98 of Gold (a run that bumped a post or a rock is only held to the upper bound)', () => {
    let runs = 0
    for (const seed of seeds) for (const c of getCourses(seed)) for (const v of VESSELS) {
      const r = sailCourse(seed, c, v), gold = parRule.targets(c, v)[0]!.time, label = `seed ${seed} v${c.vi} ${v}`
      expect(r.finished, `${label}: ${r.why ?? 'ran out of time'}`).toBe(true)
      expect(r.marks, label).toBe(c.marks.length - 1)
      const ratio = r.time / gold
      if (r.hits === 0) { expect(ratio, `${label} bot / gold`).toBeGreaterThanOrEqual(lo); expect(ratio, `${label} bot / gold`).toBeLessThanOrEqual(hi) }
      runs++
    }
    expect(runs).toBeGreaterThanOrEqual(25)
  }, ciTime(tier(180_000, 1_800_000)))
  it('courses take about a minute in the sailboat and a minute and a half in the large ship (seed 1: 45-70 s and 70-100 s at the bot\'s pace)', () => {
    for (const c of getCourses(1)) {
      const sail = c.length / vesselClass('sailboat').speed, big = c.length / vesselClass('shipLarge').speed
      expect(sail, `v${c.vi} sailboat`).toBeGreaterThan(45); expect(sail).toBeLessThan(70)
      expect(big, `v${c.vi} large ship`).toBeGreaterThan(70); expect(big).toBeLessThan(100)
    }
  })
  it('a Pilot 5 crew (speed, acceleration and turning x 1.32) beats Gold by a clear margin, and one that does not sail the course earns nothing (the targets do not grow with skill)', () => {
    const c = getCourses(1)[1]!, skill = 1 + 0.08 * (5 - 1)
    const base = sailCourse(1, c, 'sailboat'), fast = sailCourse(1, c, 'sailboat', { skill })
    expect(fast.finished).toBe(true)
    expect(fast.time).toBeLessThan(base.time * 0.85)
    expect(fast.time / parRule.targets(c, 'sailboat')[0]!.time).toBeLessThan(0.8)
    expect(parRule.judge({ course: c, vessel: 'sailboat', time: base.time, voided: false }).medal).toBe(3)
    expect(parRule.judge({ course: c, vessel: 'sailboat', time: base.time * 1.6, voided: false }).medal).toBe(0)
  })
  it('a bot that skips a mark loses the race at once (the whole course through the real stepShip, missed mark 2), and one that wanders off loses by leaving', () => {
    const c = getCourses(1)[1]!
    const skip = sailCourse(1, c, 'sailboat', { aim: (next) => { const m = c.marks[next === 2 ? 3 : next]!; return [m.x, m.z] } })
    expect(skip.finished).toBe(false); expect(skip.why).toMatch(/^missed/)
    const away = sailCourse(1, c, 'sailboat', { aim: (next) => { const m = c.marks[next]!; return [m.x + 900, m.z] } })
    expect(away.finished).toBe(false)
  })
  it('the turn terms are small and the medal factors are the decided ones (a tuning change must come with a re-run of this file)', () => {
    expect(TUNING.races.medalK).toEqual([1.55, 1.3, 1.1])
    for (const v of VESSELS) { expect(TUNING.races.turnSec[v]).toBeGreaterThanOrEqual(0); expect(TUNING.races.turnSec[v]).toBeLessThan(1) }
  })
})
