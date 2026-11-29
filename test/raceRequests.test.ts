// Race requests (Q239; Pavel 2026-11-26): races pay no coins; the Mayor's ladder (Bronze, Silver, Gold) pays 10 / 20 / 35 once each, accept -> win AFTER accepting -> report. The records, the Mayor's rows and the Quests rows.
import { describe, expect, it } from 'vitest'
import { medalName, raceClock, raceText } from '../src/content/races.ts'
import { acceptRequest, anyRaced, bestsText, currentRung, emptyRaceBook, LADDER, mayorKey, payFor, raceInfoFor, raceQuestRows, recordOf, reportRequest, targetsText, withRecord, wonRequests, type RaceBook } from '../src/sim/raceRequests.ts'
import { parRule, raceRule, type Medal } from '../src/sim/raceRule.ts'
import { raceChoices } from '../src/sim/raceVisit.ts'
import { screenChoices, visitHeld, visitSpec, VISIT_HOLD } from '../src/sim/visit.ts'
import { allQuests, questKey, questNextStep, questRows, type QuestWorld } from '../src/sim/quests.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { courseOf } from '../src/sim/raceCourses.ts'
import { earn, emptyPurse } from '../src/sim/purse.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'

const G = mayorKey(1)
const course = { length: 900, turn: 4 }
const win = (b: RaceBook, medal: Medal): RaceBook => wonRequests(withRecord(b, 1, parRule.judge({ course, vessel: 'sailboat', time: parRule.targets(course, 'sailboat').find((t) => t.medal === medal)!.time, voided: false }, b.records[1])), 1, medal)

describe('the Mayor\'s request ladder', () => {
  it('starts with Bronze open; the pay is 10 / 20 / 35 (TUNING.races.requestPay) and every rung is paid once', () => {
    expect(LADDER).toEqual([1, 2, 3]); expect(TUNING.races.requestPay).toEqual([10, 20, 35])
    expect([1, 2, 3].map((m) => payFor(m as Medal))).toEqual([10, 20, 35])
    expect(currentRung(emptyRaceBook(), G, 1)).toEqual({ medal: 1, pay: 10, state: 'open' })
  })
  it('accept, win AFTER accepting, report: Bronze pays 10 and opens Silver; Silver 20; Gold 35; then no rung is left', () => {
    let b = emptyRaceBook(), paid = 0
    for (const medal of [1, 2, 3] as const) {
      expect(currentRung(b, G, 1)).toMatchObject({ medal, state: 'open' })
      b = acceptRequest(b, G, 1)
      expect(currentRung(b, G, 1)).toMatchObject({ medal, state: 'accepted' })
      expect(reportRequest(b, G, 1), 'nothing completes by itself').toBeUndefined()
      b = win(b, medal)
      expect(currentRung(b, G, 1)).toMatchObject({ medal, state: 'won' })
      const r = reportRequest(b, G, 1)!
      expect(r.medal).toBe(medal); paid += r.pay; b = r.book
      expect(reportRequest(b, G, 1), 'paid once').toBeUndefined()
    }
    expect(paid).toBe(65)
    expect(currentRung(b, G, 1)).toBeUndefined()
    expect(acceptRequest(b, G, 1)).toBe(b)
  })
  it('a medal won BEFORE accepting does not count; a better medal than asked still fulfils the accepted rung', () => {
    let b = win(emptyRaceBook(), 3) // Gold with nothing accepted
    expect(currentRung(b, G, 1)).toMatchObject({ medal: 1, state: 'open' }); expect(b.requests).toEqual([])
    b = acceptRequest(b, G, 1)
    expect(currentRung(b, G, 1)).toMatchObject({ state: 'accepted' }) // the earlier Gold is not remembered for it
    b = win(b, 3)
    expect(currentRung(b, G, 1)).toMatchObject({ medal: 1, state: 'won' })
    expect(reportRequest(b, G, 1)!.pay).toBe(10)
  })
  it('a worse medal than the accepted rung leaves it accepted; another course or another giver is not touched', () => {
    let b = acceptRequest(emptyRaceBook(), G, 1); b = win(b, 1); b = reportRequest(b, G, 1)!.book // Bronze paid
    b = acceptRequest(b, G, 1) // Silver accepted
    expect(win(b, 1).requests.find((r) => r.medal === 2)!.state).toBe('accepted')
    expect(wonRequests(b, 2, 3)).toBe(b) // another course
    expect(currentRung(b, mayorKey(2), 2)).toMatchObject({ medal: 1, state: 'open' })
    expect(currentRung(b, 'villager:7', 1)).toMatchObject({ medal: 1, state: 'open' }) // keyed by giver
  })
  it('the coins come through earn with the new race kind (crew cuts apply like any income)', () => {
    const r = earn({ ...emptyPurse(), hires: [{ vi: 0, idx: 0, spot: 0, cut: 20, earned: 0 }] }, 'race', 35, 1)
    expect(r.purse.ledger.at(-1)).toMatchObject({ kind: 'race', gross: 35, kept: 28 })
  })
})

describe('records', () => {
  it('withRecord keeps the verdict\'s record per course; anyRaced is true after a finish only', () => {
    let b = emptyRaceBook()
    expect(anyRaced(b)).toBe(false); expect(recordOf(b, 1)).toEqual({ medal: 0, best: {}, runs: 0 })
    b = win(b, 2)
    expect(anyRaced(b)).toBe(true); expect(recordOf(b, 1).medal).toBe(2); expect(recordOf(b, 2).runs).toBe(0)
  })
  it('bestsText lists the vessels raced', () => {
    expect(bestsText({ medal: 2, runs: 2, best: { sailboat: 62.3, ship: 58.1 } }, (v) => v)).toBe('sailboat 1:02.3 · ship 0:58.1')
  })
})

describe('the Mayor\'s rows', () => {
  const c = courseOf(1, 1)!
  const info = (b: RaceBook) => raceInfoFor(b, c, 'Saltwick', 'sailboat')
  const village = (b: RaceBook, extra: Partial<VillageInfo> = {}): VillageInfo => ({ name: 'Saltwick', slot: 0, slots: 1, people: 3, lost: 0, home: 0, trading: false, aboardHere: 0, moreDocks: true, race: info(b), ...extra })
  it('seed 1 village 1 has a course; its info carries the three targets for the vessel, the medal and the best time', () => {
    expect(c).toBeDefined()
    const i = info(emptyRaceBook())
    expect(i.course).toBe('Saltwick course'); expect(i.vessel).toBe('sailboat'); expect(i.medal).toBe(0); expect(i.best).toBeUndefined()
    expect(i.targets.map((t) => t.medal)).toEqual([3, 2, 1]); expect(i.targets).toEqual(raceRule().targets(c, 'sailboat'))
    expect(targetsText(i.targets)).toBe(raceText('rowNote', { gold: raceClock(i.targets.find((t) => t.medal === 3)!.time), silver: raceClock(i.targets.find((t) => t.medal === 2)!.time), bronze: raceClock(i.targets.find((t) => t.medal === 1)!.time) }))
  })
  it('the Mayor screen: the race row after the timber row and before the news; then the request (open: held accept), accepted (greyed), won (held report); all HELD', () => {
    let b = emptyRaceBook()
    const ids = (): string[] => screenChoices('mayor', village(b)).map((r) => r.id)
    expect(ids()).toEqual(['task', 'race', 'raceAsk', 'news', 'back'])
    const ask = screenChoices('mayor', village(b)).find((r) => r.id === 'raceAsk')!
    expect(ask.enabled).toBe(true); expect(ask.label).toBe(raceText('askRow', { medal: 1 })); expect(ask.note).toContain('10')
    b = acceptRequest(b, G, 1)
    const acc = screenChoices('mayor', village(b)).find((r) => r.id === 'raceAsk')!
    expect(acc.enabled).toBe(false)
    b = win(b, 1)
    expect(ids()).toEqual(['task', 'race', 'raceReport', 'news', 'back'])
    const rep = screenChoices('mayor', village(b)).find((r) => r.id === 'raceReport')!
    expect(rep.enabled).toBe(true); expect(rep.label).toBe(raceText('reportRow', { medal: 1 })); expect(rep.note).toContain('10')
    for (const id of ['race', 'raceAsk', 'raceReport']) { expect(VISIT_HOLD.has(id), id).toBe(true); expect(visitHeld(id)).toBe(true) }
    const spec = visitSpec('mayor', village(b)); expect(spec.rows.filter((r) => r.id.startsWith('race')).every((r) => r.choose === 'hold')).toBe(true)
  })
  it('the race row\'s description has the best (or says none yet); no rows in the shout form, at a village without a course or a houseboat village', () => {
    const rows = raceChoices(info(emptyRaceBook()))
    expect(rows[0]!.desc).toContain(raceText('rowNoBest')); expect(rows[0]!.label).toBe(raceText('row', { course: 'Saltwick course' }))
    const b = win(emptyRaceBook(), 2)
    expect(raceChoices(raceInfoFor(b, c, 'Saltwick', 'sailboat'))[0]!.desc).toContain(medalName(2))
    expect(screenChoices('mayor', village(emptyRaceBook(), { shout: true })).map((r) => r.id)).not.toContain('race')
    expect(raceChoices(undefined)).toEqual([])
    expect(screenChoices('mayor', village(emptyRaceBook(), { race: undefined })).map((r) => r.id)).toEqual(['task', 'news', 'back'])
  })
  it('the Mayor\'s mayor screen never overflows the six rows of a village screen', () => {
    expect(screenChoices('mayor', village(emptyRaceBook())).length).toBeLessThanOrEqual(6)
  })
})

describe('Quests tab rows', () => {
  const gate = { x: 100, z: 200 }, vil = { x: 900, z: 900 }, courses = [{ vi: 1, name: 'Saltwick', gate, village: vil }]
  const world = (extra: QuestWorld['extra']): QuestWorld => ({ villages: [{ name: 'A', x: 0, z: 0, found: true, docks: 1 }, { name: 'Saltwick', x: vil.x, z: vil.z, found: true, docks: 1 }], tasks: [], timber: 0, timberCap: 2, rescue: [], camps: [], ship: { x: 0, z: 0 }, waypoint: null, extra })
  it('accepted: "Win Bronze on the Saltwick course" with the start gate as its waypoint; won: "Tell the Mayor ..." with the village; paid: none', () => {
    let b = acceptRequest(emptyRaceBook(), G, 1)
    let rows = raceQuestRows(b, courses)
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ kind: 'race', id: `race:win:${G}:1`, target: gate, enabled: true })
    expect(rows[0]!.label).toBe('Win Bronze on the Saltwick course')
    b = win(b, 1)
    rows = raceQuestRows(b, courses)
    expect(rows[0]).toMatchObject({ id: `race:tell:${G}:1`, target: vil }); expect(rows[0]!.label).toBe(raceText('questTell', { medal: 1 }))
    expect(raceQuestRows(reportRequest(b, G, 1)!.book, courses)).toEqual([])
    expect(raceQuestRows(b, [])).toEqual([])
  })
  it('they list in the Quests tab with the other jobs, and the waypoint moves on to the village once the medal is won (questNextStep)', () => {
    let b = acceptRequest(emptyRaceBook(), G, 1)
    const q1 = world(raceQuestRows(b, courses)), r1 = allQuests(q1).find((r) => r.kind === 'race')!
    expect(questRows(q1).rows.map((r) => r.id)).toContain(r1.id)
    b = win(b, 1)
    const q2 = world(raceQuestRows(b, courses)), next = questNextStep(q2, questKey(r1))
    expect(next?.id).toBe(`race:tell:${G}:1`); expect(next?.target).toEqual(vil)
    expect(questNextStep(world(raceQuestRows(emptyRaceBook(), courses)), questKey(r1))).toBeUndefined()
  })
})

describe('the Logbook\'s Races tab', () => {
  it('one row per raced course (best medal, the best time per vessel), a press row `course:<village>`; an empty tab says so; no medal yet is said', async () => {
    const { racesRows, raceCourseOfRow, BOOK_RACE_ROW, bookTabName } = await import('../src/sim/book.ts')
    const rows = racesRows([{ vi: 1, course: 'Saltwick course', medal: 2, bests: 'Sailboat 1:02.3' }, { vi: 3, course: 'Gale course', medal: 0, bests: 'Dinghy 2:00.0' }])
    expect(rows.map((r) => r.id)).toEqual(['course:1', 'course:3']); expect(rows.every((r) => r.enabled)).toBe(true)
    expect(rows[0]).toMatchObject({ label: 'Saltwick course', note: raceText('tabRowNote', { medal: 2, bests: 'Sailboat 1:02.3' }) }); expect(rows[1]!.note).toBe(`${raceText('tabRowNoBest')} · Dinghy 2:00.0`)
    expect(raceCourseOfRow('course:3')).toBe(3); expect(raceCourseOfRow('village:3')).toBeUndefined(); expect(BOOK_RACE_ROW.test('course:12')).toBe(true)
    expect(racesRows([]).map((r) => r.id)).toEqual(['empty']); expect(racesRows([])[0]!.enabled).toBe(false)
    expect(bookTabName('races').length).toBeGreaterThan(0) // (the words are Pavel's, Q776)
  })
})
