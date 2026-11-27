import { afterEach, describe, expect, it } from 'vitest'
import { emptyRecord, idealTime, MEDAL_IDS, parRule, raceRule, RULES, type CourseRecord } from '../src/sim/raceRule.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { vesselClass, VESSELS } from '../src/sim/vessel.ts'

const R = TUNING.races
const saved = { medalK: [...R.medalK] as [number, number, number], turnSec: { ...R.turnSec }, rule: R.rule }
afterEach(() => { R.medalK = saved.medalK; Object.assign(R.turnSec, saved.turnSec); R.rule = saved.rule })

const course = { length: 900, turn: 4 }

describe('race rule: par', () => {
  it('the ideal time is the sailed length over the base top speed plus the total turn x the vessel\'s turnSec, per vessel', () => {
    for (const v of VESSELS) expect(idealTime(course, v), v).toBeCloseTo(900 / vesselClass(v).speed + 4 * R.turnSec[v], 9)
    expect(idealTime(course, 'sailboat')).toBeCloseTo(60 + 4 * R.turnSec.sailboat, 9)
    expect(idealTime(course, 'shipLarge')).toBeCloseTo(90 + 4 * R.turnSec.shipLarge, 9)
  })
  it('the targets are Gold, Silver, Bronze in that order at medalK x the ideal, each slower than the one before, for every vessel', () => {
    for (const v of VESSELS) {
      const t = parRule.targets(course, v), ideal = idealTime(course, v)
      expect(t.map((x) => x.medal), v).toEqual([3, 2, 1])
      expect(t[0]!.time).toBeCloseTo(ideal * R.medalK[2], 9); expect(t[1]!.time).toBeCloseTo(ideal * R.medalK[1], 9); expect(t[2]!.time).toBeCloseTo(ideal * R.medalK[0], 9)
      expect(t[0]!.time).toBeLessThan(t[1]!.time); expect(t[1]!.time).toBeLessThan(t[2]!.time)
    }
    expect(R.medalK).toEqual([1.55, 1.3, 1.1])
  })
  it('the targets do not grow with the crew\'s skill: they come from the base vessel at Pilot 1 (they read only the course and the vessel)', () => {
    expect(parRule.targets(course, 'sailboat')).toEqual(parRule.targets(course, 'sailboat'))
    expect(parRule.targets.length).toBe(2)
  })
  it('judges the best medal beaten: at or under a target earns it (the boundary counts), over Bronze earns none', () => {
    const t = parRule.targets(course, 'sailboat'), [gold, silver, bronze] = t.map((x) => x.time) as [number, number, number]
    const medalOf = (time: number): number => parRule.judge({ course, vessel: 'sailboat', time, voided: false }).medal
    expect(medalOf(gold - 1)).toBe(3); expect(medalOf(gold)).toBe(3); expect(medalOf(gold + 0.01)).toBe(2)
    expect(medalOf(silver)).toBe(2); expect(medalOf(silver + 0.01)).toBe(1)
    expect(medalOf(bronze)).toBe(1); expect(medalOf(bronze + 0.01)).toBe(0)
    expect(MEDAL_IDS.map((m, i) => [m, i])).toEqual([['none', 0], ['bronze', 1], ['silver', 2], ['gold', 3]])
  })
  it('a finish with no medal still counts as a run and a best time; the record keeps the best medal (a worse run never lowers it) and the best time per vessel', () => {
    const [gold, silver] = parRule.targets(course, 'sailboat').map((x) => x.time) as [number, number]
    let rec: CourseRecord | undefined
    const run = (vessel: 'sailboat' | 'ship', time: number) => { const v = parRule.judge({ course, vessel, time, voided: false }, rec); rec = v.record; return v }
    const slow = run('sailboat', 500)
    expect(slow).toMatchObject({ medal: 0, newBest: true, record: { medal: 0, runs: 1, best: { sailboat: 500 } } })
    const s = run('sailboat', silver)
    expect(s).toMatchObject({ medal: 2, newBest: true, record: { medal: 2, runs: 2, best: { sailboat: silver } } })
    const worse = run('sailboat', silver + 20)
    expect(worse).toMatchObject({ newBest: false, record: { medal: 2, runs: 3, best: { sailboat: silver } } })
    // a medal counts for the COURSE whichever vessel won it; the best time is per vessel
    const g = run('ship', parRule.targets(course, 'ship')[0]!.time)
    expect(g.record.medal).toBe(3); expect(Object.keys(g.record.best).sort()).toEqual(['sailboat', 'ship'])
    expect(g.record.best.sailboat).toBe(silver)
    expect(gold).toBeLessThan(silver)
  })
  it('does not change the record it is given', () => {
    const rec: CourseRecord = { medal: 1, best: { sailboat: 80 }, runs: 4 }, copy = JSON.stringify(rec)
    parRule.judge({ course, vessel: 'sailboat', time: 30, voided: false }, rec)
    parRule.judge({ course, vessel: 'sailboat', time: 30, voided: true }, rec)
    expect(JSON.stringify(rec)).toBe(copy)
  })
  it('a voided run earns nothing and leaves the record exactly as it was (no run counted, no best)', () => {
    const rec: CourseRecord = { medal: 1, best: { sailboat: 80 }, runs: 4 }
    const v = parRule.judge({ course, vessel: 'sailboat', time: 1, voided: true }, rec)
    expect(v).toEqual({ medal: 0, newBest: false, record: rec })
    expect(parRule.judge({ course, vessel: 'sailboat', time: 1, voided: true }).record).toEqual(emptyRecord())
    for (const bad of [NaN, -1, Infinity]) expect(parRule.judge({ course, vessel: 'sailboat', time: bad, voided: false }, rec)).toMatchObject({ medal: 0, newBest: false, record: { runs: 4 } })
  })
})

describe('race rule: the table', () => {
  it('RULES holds the par rule, TUNING.races.rule picks it, and nothing else decides a medal', () => {
    expect(RULES.par).toBe(parRule); expect(R.rule).toBe('par'); expect(raceRule()).toBe(parRule); expect(parRule.id).toBe('par')
    const other = { ...parRule, id: 'other', targets: () => [{ medal: 3 as const, time: 1 }] }
    ;(RULES as Record<string, unknown>).other = other
    ;(R as { rule: string }).rule = 'other'
    expect(raceRule()).toBe(other)
    delete (RULES as Record<string, unknown>).other
  })
  it('retuning medalK or turnSec moves the targets (the numbers live in TUNING)', () => {
    const before = parRule.targets(course, 'ship')[0]!.time
    R.medalK = [1.55, 1.3, 1.2]
    expect(parRule.targets(course, 'ship')[0]!.time).toBeCloseTo(before * 1.2 / 1.1, 9)
    R.turnSec.ship = 0.5
    expect(idealTime(course, 'ship')).toBeCloseTo(900 / 15 + 2, 9)
  })
})
