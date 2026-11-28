// Q747: what the Skills screen shows (src/sim/skillView.ts): the breakdown of the crew's skills by source, and what a skill does at a level. Pure: it must agree with the rules the game plays by.
import { describe, expect, it } from 'vitest'
import { SKILL_IDS, crewSkills, fighterHailBonus, fighterHitBonus, haggledCut, repairPointPrice, engineerCargo, traderMul, type SkillSet, type SkillSource } from '../src/sim/skills.ts'
import { crewBreakdown, skillEffects, type CrewPerson } from '../src/sim/skillView.ts'
import { skillMuls } from '../src/sim/fight.ts'
import { yieldShareOf } from '../src/sim/purse.ts'
import { tradeRate } from '../src/sim/goods.ts'
import { VESSELS, tierOf, vesselClass } from '../src/sim/vessel.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { SKILL_EFFECT_TEXT, skillEffectText, BREAKDOWN_TEXT } from '../src/content/skills.ts'
import { mulberry32 } from '../src/sim/rng.ts'

const S = (p: number, f: number, t: number, e: number): SkillSet => ({ pilot: p, fighter: f, trader: t, engineer: e })
const P = (who: CrewPerson['who'], name: string, s: SkillSet): CrewPerson => ({ who, name, skills: s })

describe('crewBreakdown', () => {
  it('its value is exactly crewSkills, over random crews and sources (negative bonuses, both clamps)', () => {
    const r = mulberry32(747), pick = (n: number): number => Math.floor(r() * n)
    for (let i = 0; i < 400; i++) {
      const people = Array.from({ length: pick(5) }, (_, j) => P(j === 0 ? 'you' : 'mate', `p${j}`, S(1 + pick(5), 1 + pick(5), 1 + pick(5), 1 + pick(5))))
      const sources: SkillSource[] = Array.from({ length: pick(5) }, (_, j) => ({ source: `s${j}`, skill: SKILL_IDS[pick(4)]!, delta: pick(7) - 3 }))
      const bd = crewBreakdown(people, sources), want = crewSkills(people.map((p) => p.skills), sources)
      for (const k of SKILL_IDS) {
        expect(bd[k].value).toBe(want[k])
        expect(bd[k].bonuses.length).toBe(sources.filter((x) => x.skill === k).length)
        expect(bd[k].people.every((x) => x.counts === (x.level === bd[k].best))).toBe(true)
      }
    }
  })
  it('names who counts: ties keep crew order (you first); nobody working = the base', () => {
    const bd = crewBreakdown([P('you', 'You', S(3, 1, 1, 1)), P('mate', 'Ada', S(3, 2, 1, 1)), P('hire', 'Bo', S(2, 2, 1, 1))])
    expect(bd.pilot.bestBy.map((p) => p.name)).toEqual(['You', 'Ada']); expect(bd.fighter.bestBy.map((p) => p.name)).toEqual(['Ada', 'Bo'])
    expect(bd.pilot.people.map((x) => x.counts)).toEqual([true, true, false])
    const none = crewBreakdown([])
    for (const k of SKILL_IDS) expect(none[k]).toMatchObject({ value: 1, best: 1, bestBy: [], capped: false })
  })
  it('capped: bonuses past the top (or the bottom) are still listed', () => {
    const bd = crewBreakdown([P('you', 'You', S(4, 1, 1, 1))], [{ source: 'Compass', skill: 'pilot', delta: 2, kind: 'equipment' }, { source: 'Curse', skill: 'fighter', delta: -1 }])
    expect(bd.pilot).toMatchObject({ value: 5, best: 4, capped: true }); expect(bd.pilot.bonuses).toEqual([{ source: 'Compass', kind: 'equipment', delta: 2, used: 1 }]) // (+2 at 4: only +1 counts)
    expect(bd.fighter).toMatchObject({ value: 1, capped: false }) // (a bottom clamp is never 'at the top'); expect(bd.trader.capped).toBe(false)
  })
})

describe('wasted bonuses', () => {
  const one = (best: number, deltas: number[]) => crewBreakdown([P('you', 'You', S(best, 1, 1, 1))], deltas.map((delta, i) => ({ source: `s${i}`, skill: 'pilot' as const, delta }))).pilot
  it('two +1 at 4: the first counts, the last is wasted', () => {
    expect(one(4, [1, 1]).bonuses.map((x) => x.used)).toEqual([1, 0]); expect(one(4, [1, 1]).value).toBe(5)
  })
  it('a bonus partly past the top counts in part; at the top none counts; a penalty counts in full', () => {
    expect(one(3, [3]).bonuses[0]!.used).toBe(2); expect(one(5, [1]).bonuses[0]!.used).toBe(0)
    expect(one(5, [1, -1]).bonuses.map((x) => x.used)).toEqual([1, -1]) // (5 + 1 - 1 = 5: they cancel, nothing is past the top)
    expect(one(2, [-1, 1]).bonuses.map((x) => x.used)).toEqual([-1, 1]); expect(one(4, [1]).capped).toBe(false)
  })
  it('a bottom clamp wastes nothing (not marked)', () => { const d = one(1, [-2]); expect(d.value).toBe(1); expect(d.bonuses[0]!.used).toBe(-2); expect(d.capped).toBe(false) })
  it('the used parts add up: best + used = the value (unless a bottom clamp)', () => {
    const r = mulberry32(9), pick = (n: number): number => Math.floor(r() * n)
    for (let i = 0; i < 300; i++) { const d = one(1 + pick(5), Array.from({ length: pick(4) }, () => pick(4))); expect(d.best + d.bonuses.reduce((a, x) => a + x.used, 0)).toBe(d.value) }
  })
})

describe('skillEffects', () => {
  const by = (id: string, es: ReturnType<typeof skillEffects>) => es.find((e) => e.id === id)
  it('every number is what the gameplay functions give, at every level on every vessel', () => {
    for (const vessel of VESSELS) for (let lv = 2; lv <= 5; lv++) {
      const ctx = { vessel }, m = skillMuls(S(lv, lv, lv, lv))
      const p = skillEffects('pilot', lv, ctx)
      expect(by('pilotSpeed', p)!.v.top).toBeCloseTo(vesselClass(vessel).speed * m.speed, 1); expect(by('pilotSpeed', p)!.v.pct).toBeCloseTo((m.speed - 1) * 100, 1)
      const f = skillEffects('fighter', lv, ctx), armed = vessel !== 'dinghy' && tierOf(vessel).gunsPerSide > 0
      if (!armed) { expect(f.map((e) => e.id)).toEqual(['fighterNoGuns']); continue }
      expect(by('fighterHit', f)!.v).toEqual({ hit: fighterHitBonus(lv), hail: fighterHailBonus(lv) })
      expect(by('fighterYield', f)!.v.pct).toBeCloseTo(yieldShareOf(lv) * 100, 1)
      expect(!!by('fighterReload', f)).toBe(armed)
      if (armed) { expect(by('fighterReload', f)!.v.s).toBeCloseTo(tierOf(vessel).reload * m.reload, 1); expect(by('fighterReload', f)!.v.pct).toBeCloseTo((1 - m.reload) * 100, 1) }
      const t = skillEffects('trader', lv, ctx)
      expect(by('traderIncome', t)!.v.pct).toBeCloseTo((traderMul({ trader: lv }) - 1) * 100, 1)
      expect(by('traderTrade', t)!.v.pts).toBeCloseTo((tradeRate(500, lv) - tradeRate(500, 1)) * 100, 1)
      expect(by('traderHaggle', t)!.v.n).toBe(haggledCut(20, 1) - haggledCut(20, lv))
      const e = skillEffects('engineer', lv, ctx)
      expect(by('engineerRepair', e)!.v).toEqual({ price: repairPointPrice(TUNING.money.repairPoint, { engineer: lv }), base: TUNING.money.repairPoint })
      expect(by('engineerCool', e)!.v.pct).toBeCloseTo((1 - m.cool) * 100, 1)
      expect(!!by('engineerCargo', e)).toBe(engineerCargo({ engineer: lv }) > 0); expect(!!by('engineerCargoAt', e)).toBe(engineerCargo({ engineer: lv }) === 0)
    }
  })
  it('level 1 is one "no bonus yet" line; at most three lines otherwise; no placeholder is left in any text', () => {
    for (const k of SKILL_IDS) { expect(skillEffects(k, 1, { vessel: 'ship' }).map((e) => e.id)).toEqual([`${k}None`]) }
    for (const vessel of VESSELS) for (const k of SKILL_IDS) for (let lv = 1; lv <= 5; lv++) {
      const es = skillEffects(k, lv, { vessel }); expect(es.length).toBeLessThanOrEqual(3)
      for (const e of es) { const t = skillEffectText(e); expect(t).not.toMatch(/[{}]/); expect(t).not.toMatch(/Q\d{3}/); expect(t).not.toContain('NaN') }
    }
    for (const t of [...Object.values(SKILL_EFFECT_TEXT), ...Object.values(BREAKDOWN_TEXT)]) expect(t).not.toMatch(/Q\d{3}/)
  })
  it('no guns, no Fighter lines: the sailboat and the dinghy get one honest line, at any level', () => {
    for (const vessel of ['sailboat', 'dinghy'] as const) for (let lv = 1; lv <= 5; lv++) expect(skillEffects('fighter', lv, { vessel }).map((e) => e.id)).toEqual(['fighterNoGuns'])
    expect(skillEffects('fighter', 1, { vessel: 'shipSmall' }).map((e) => e.id)).toEqual(['fighterNone'])
  })
})
