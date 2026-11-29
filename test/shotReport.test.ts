// Pavel 2026-11-20: a landed shot told in numbers (src/sim/shotReport.ts): the part's points before / after in the fight's `landed` event, one report per volley, the words, the log's packed numbers.
import { describe, expect, it } from 'vitest'
import { act, newDuel, shipOf, stepFight, type Fight, type FightEvent, type Poses } from '../src/sim/fight.ts'
import { decodeEventLog, encodeEventLog, eventLine, eventRows, groupLines, type LogEvent } from '../src/sim/eventLog.ts'
import { EFFECT_BITS, GROUP_ITEMS_MAX, OUTCOME_ONGOING, VOLLEY_WINDOW, groupAddAct, groupAddShot, newGroup, packGroup, unpackGroup, type FightGroup, actText, addLanded, newVolleys, packReport, reportOfShot, shotText, takeVolleys, unpackReport, mergeReports, type ShotReport } from '../src/sim/shotReport.ts'
import type { Shot } from '../src/sim/fightRules.ts'
import { shotWords as W } from '../src/content/battle.ts'

const side: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
type PartName = 'hull' | 'sails' | 'gun' | 'crew'
/** Fires at `part` until one ball hits (different seeds) and returns the landed event with the target's points before / after. */
function landed(part: PartName, want: { hit: boolean }): { e: Extract<FightEvent, { kind: 'landed' }>; f: Fight } {
  for (let seed = 1; seed < 400; seed++) {
    const f = newDuel(seed, 'pirateMedium', 'ship')
    act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part }, side)
    if (f.flying[0]!.hit !== want.hit) continue
    for (let t = 0; t < 4; t += 0.05) for (const e of stepFight(f, 0.05, side)) if (e.kind === 'landed') return { e, f }
  }
  throw new Error('no such shot')
}
const rep = (o: Partial<ShotReport> = {}): ShotReport => ({ by: 'you', part: 'hull', balls: 1, hits: 1, crits: 0, before: 10, after: 7, effects: 0, moraleLost: 0, ...o })

describe('the landed event carries the numbers', () => {
  it('a hull hit: points before and after, morale lost', () => {
    const { e, f } = landed('hull', { hit: true }), t = shipOf(f, 'pir:0')!.stats
    expect(e.before).toBe(10); expect(e.after).toBe(t.hull); expect(e.before - e.after).toBe(e.shot.damage); expect(e.moraleLost).toBe(1)
    const r = reportOfShot(e.shot, 'you', e.before, e.after, e.moraleLost)
    const fill = (lead: 'leadYou' | 'leadYouCrit') => W('youHit', { lead: W(lead), part: W('partHull'), d: e.shot.damage, a: 10, b: t.hull })
    expect([fill('leadYou'), fill('leadYouCrit')]).toContain(shotText(r))
  })
  it('a sail hit: the sails\' points drop; a crew hit: one crew, morale', () => {
    const s = landed('sails', { hit: true }); expect(s.e.before - s.e.after).toBeGreaterThan(0); expect(shotText(reportOfShot(s.e.shot, 'you', s.e.before, s.e.after, s.e.moraleLost))).toBe(W('youHit', { lead: W('leadYou'), part: W('partSails'), d: 1, a: 4, b: 3 }))
    const c = landed('crew', { hit: true }); expect([c.e.before, c.e.after, c.e.moraleLost]).toEqual([3, 2, 2]); expect(shotText(reportOfShot(c.e.shot, 'you', 3, 2, 2))).toBe(W('youHit', { lead: W('leadYou'), part: W('partCrew'), d: 1, a: 3, b: 2 }) + W('moraleLost', { m: 2 }))
    const g = landed('gun', { hit: true }); expect([g.e.before, g.e.after]).toEqual([2, 1]); expect(shotText(reportOfShot(g.e.shot, 'you', 2, 1, 0))).toBe(W('youHit', { lead: W('leadYou'), part: W('partGun'), d: 1, a: 2, b: 1 }))
  })
  it('a miss changes nothing', () => {
    const m = landed('hull', { hit: false }); expect(m.e.before).toBe(m.e.after); expect(shotText(reportOfShot(m.e.shot, 'you', m.e.before, m.e.after, 0))).toBe(W('youMiss', { part: W('partHull') }))
  })
})

describe('the words', () => {
  it('each side, miss, hit, heavy hit, volley, sail gone, fire', () => {
    const hull = W('partHull'), sails = W('partSails'), lead = W('leadYou'), crit = W('leadYouCrit'), them = W('leadThem')
    expect(shotText(rep({ hits: 0, after: 10 }))).toBe(W('youMiss', { part: hull }))
    expect(shotText(rep({ by: 'them', hits: 0, part: 'sails', after: 10 }))).toBe(W('themMiss', { part: sails }))
    expect(shotText(rep({ balls: 3, hits: 0, after: 10 }))).toBe(W('youMissMany', { n: 3, part: hull }))
    expect(shotText(rep({ by: 'them', balls: 2, hits: 0, after: 10 }))).toBe(W('themMissMany', { n: 2, part: hull }))
    expect(shotText(rep())).toBe(W('youHit', { lead, part: hull, d: 3, a: 10, b: 7 }))
    expect(shotText(rep({ crits: 1, before: 7, after: 2 }))).toBe(W('youHit', { lead: crit, part: hull, d: 5, a: 7, b: 2 }))
    expect(shotText(rep({ by: 'them', before: 12, after: 9 }))).toBe(W('themHit', { lead: them, part: hull, hard: '', d: 3, a: 12, b: 9 }))
    expect(shotText(rep({ by: 'them', crits: 1, before: 12, after: 7 }))).toBe(W('themHit', { lead: W('leadThemCrit'), part: hull, hard: W('hardTail'), d: 5, a: 12, b: 7 }))
    expect(shotText(rep({ balls: 3, hits: 2, before: 10, after: 5 }))).toBe(W('youHitMany', { lead, h: 2, n: 3, part: hull, d: 5, a: 10, b: 5 }))
    expect(shotText(rep({ part: 'sails', before: 2, after: 0, effects: EFFECT_BITS.sailLost }))).toBe(W('youHit', { lead, part: sails, d: 2, a: 2, b: 0 }) + W('sailGone'))
    expect(shotText(rep({ before: 2, after: 0, effects: EFFECT_BITS.fire }))).toBe(W('youHit', { lead, part: hull, d: 2, a: 2, b: 0 }) + W('fire'))
    expect(shotText(rep({ part: 'gun', before: 0, after: 0 }))).toBe(W('youNoEffect', { part: W('partGun') }))
  })
  it('Patch, Brace and Hail', () => {
    expect(actText('patchYou', { a: 9, b: 11 })).toBe(W('youPatch', { d: 2, a: 9, b: 11 }))
    expect(actText('braceYou')).toBe(W('youBrace')); expect(actText('themBrace' as never)).toBeTruthy()
    expect(actText('hailRefused', { pct: 34 })).toBe(W('hailRefused', { pct: 34 })); expect(actText('hailWon', { pct: 34 })).toBe(W('hailWon', { pct: 34 }))
  })
})

describe('a volley is one report', () => {
  const shot = (hit: boolean, crit = false): Shot => ({ from: 'you:0', to: 'pir:0', weapon: 'cannons', ammo: 'round', mount: 'port', part: 'hull', gun: 0, facing: 'port', chance: 50, hit, crit, damage: 2, firedAt: 0, landsAt: 0 })
  it('balls landing within the window merge: first before, last after, hits and crits added', () => {
    const m = mergeReports(reportOfShot(shot(true), 'you', 10, 8, 1), reportOfShot(shot(true, true), 'you', 8, 4, 1))
    expect(m).toMatchObject({ balls: 2, hits: 2, crits: 1, before: 10, after: 4, moraleLost: 2 })
  })
  it('the buffer hands a volley out once its window has passed, keeps other targets / parts apart, and forces at the end', () => {
    const b = newVolleys()
    addLanded(b, 'a', reportOfShot(shot(true), 'you', 10, 8, 1), 1); addLanded(b, 'a', reportOfShot(shot(false), 'you', 8, 8, 0), 1.3); addLanded(b, 'b', rep(), 1.4)
    expect(takeVolleys(b, 1 + VOLLEY_WINDOW)).toEqual([])
    const out = takeVolleys(b, 1 + VOLLEY_WINDOW + 0.01)
    expect(out).toHaveLength(1); expect(out[0]).toMatchObject({ balls: 2, hits: 1, before: 10, after: 8 })
    expect(takeVolleys(b, 1.5, true)).toHaveLength(1); expect(takeVolleys(b, 99, true)).toEqual([])
    addLanded(b, 'a', rep(), 1); addLanded(b, 'a', rep(), 5)
    expect(takeVolleys(b, 6, true)).toHaveLength(2) // (a later ball of the same key is a new volley)
  })
})

describe('the log', () => {
  it('a report packs into the log numbers and back', () => {
    for (const r of [rep(), rep({ by: 'them', part: 'crew', balls: 3, hits: 2, crits: 1, before: 3, after: 1, effects: EFFECT_BITS.crewOverboard, moraleLost: 4 }), rep({ part: 'sails', before: 2, after: 0, effects: EFFECT_BITS.sailLost | EFFECT_BITS.sailTorn }), rep({ hits: 0, after: 10 })]) {
      const p = packReport(r)
      expect(p.n).toBeGreaterThanOrEqual(0); expect(Number.isInteger(p.n) && Number.isInteger(p.of)).toBe(true)
      expect(unpackReport(r.by, p.n, p.of)).toEqual(r)
    }
  })
  it('old saves (the old kinds) still decode; a save without a battle group\'s details is read as before', () => {
    expect(decodeEventLog('[1,[0,1],[1,1],[8,1,3,0,-1],[12,1]]', 2)).toEqual([{ kind: 'found', v: 1 }, { kind: 'boarded', v: 1 }, { kind: 'pirateSighted', v: 1, n: 3, of: 0 }, { kind: 'timberSold', v: 1 }]) // (the first thirteen kinds keep their indices)
  })
})

describe('a fight is ONE log entry (a battle group)', () => {
  const names = ['Home', 'Sandhaven']
  const mk = (): FightGroup => { const g = newGroup(10, 12); groupAddShot(g, rep({ balls: 3, hits: 2, before: 10, after: 5 })); groupAddShot(g, rep({ by: 'them', before: 12, after: 9 })); groupAddAct(g, 'patchYou', 9011); groupAddAct(g, 'hailRefused', 34); g.theirHull = 5; g.yourHull = 11; return g }
  it('the totals count every ball; the group packs into numbers and back', () => {
    const g = mk()
    expect([g.youBalls, g.youHits, g.themBalls, g.themHits]).toEqual([3, 2, 1, 1])
    expect(unpackGroup(packGroup(g))).toEqual(g)
    expect(unpackGroup([1, 2])).toBeUndefined(); expect(unpackGroup([...packGroup(g), 1])).toBeUndefined(); expect(unpackGroup([...packGroup(newGroup(1, 1)), 9, 0, 0])).toBeUndefined()
  })
  it('only the last GROUP_ITEMS_MAX items are kept, the totals are not', () => {
    const g = newGroup(10, 12)
    for (let i = 0; i < GROUP_ITEMS_MAX + 10; i++) groupAddShot(g, rep({ before: 100 - i, after: 99 - i }))
    expect(g.items).toHaveLength(GROUP_ITEMS_MAX); expect(g.youBalls).toBe(GROUP_ITEMS_MAX + 10)
    expect(packGroup(g).length).toBe(9 + 3 * GROUP_ITEMS_MAX)
    expect(unpackReport('you', g.items[0]!.n, g.items[0]!.of).before).toBe(100 - 10)
  })
  it('saves, loads and reads: the collapsed line, then the totals and every item inside', () => {
    const g = mk(); g.outcome = 0
    const e: LogEvent = { kind: 'fight', v: 1, n: 0, d: packGroup(g) }, log: LogEvent[] = [{ kind: 'found', v: 1 }, e]
    expect(decodeEventLog(encodeEventLog(log), 2)).toEqual(log)
    expect(eventLine(e, names)).toBe(W('fightGroup', { village: 'Sandhaven', outcome: W('out0') }))
    expect(eventLine({ ...e, n: OUTCOME_ONGOING }, names)).toBe(W('fightGroup', { village: 'Sandhaven', outcome: W('fightOngoing') }))
    expect(groupLines(e)).toEqual([W('groupBalls', { yh: 2, yn: 3, th: 1, tn: 1 }), W('groupHulls', { ta: 10, tb: 5, ya: 12, yb: 11 }), W('youHitMany', { lead: W('leadYou'), h: 2, n: 3, part: W('partHull'), d: 5, a: 10, b: 5 }), W('themHit', { lead: W('leadThem'), part: W('partHull'), hard: '', d: 3, a: 12, b: 9 }), W('youPatch', { d: 2, a: 9, b: 11 }), W('hailRefused', { pct: 34 })])
    expect(decodeEventLog('[1,[13,1,0,-1,-1,[1,2]]]', 2)).toEqual([]) // (a group with broken numbers is dropped)
    expect(decodeEventLog('[1,[13,1,0]]', 2)).toEqual([])
    expect(decodeEventLog('[1,[0,1,-1,-1,-1,[1,2]]]', 2)).toEqual([{ kind: 'found', v: 1 }]) // (details on a kind that has none are not kept)
  })
  it('the Log rows: one row for the whole fight; opening shows its lines under it, closing hides them', () => {
    const g = mk(), log: LogEvent[] = [{ kind: 'found', v: 1 }, { kind: 'fight', v: 1, n: 0, d: packGroup(g) }, { kind: 'dockBuilt', v: 1 }]
    const closed = eventRows(log, names)
    expect(closed.rows.map((r) => r.kind)).toEqual(['entry', 'group', 'entry'])
    expect(closed.rows[1]!.label).toBe('+ ' + W('fightGroup', { village: 'Sandhaven', outcome: W('out0') }))
    const opened = eventRows(log, names, 1)
    expect(opened.rows.map((r) => r.kind)).toEqual(['entry', 'group', 'child', 'child', 'child', 'child', 'child', 'child', 'entry'])
    expect(opened.rows[1]!.label).toBe('- ' + W('fightGroup', { village: 'Sandhaven', outcome: W('out0') })); expect(opened.rows[2]!.label.trim()).toBe(W('groupBalls', { yh: 2, yn: 3, th: 1, tn: 1 }))
  })
})
