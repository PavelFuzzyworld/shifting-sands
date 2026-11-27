// Race requests and records (Q239; Pavel 2026-11-26): races pay NO coins; an NPC pays for a medal. Slice 1: each village with a course has its Mayor's LADDER for that course: Bronze, then Silver, then Gold, ONE rung open at a time, paid once each
// (`TUNING.races.requestPay`). The flow (nothing completes by itself: Q546): ACCEPT at the Mayor (held), win the medal AFTER accepting (a medal won before does not count), then go back and REPORT (held) to be paid and open the next rung.
// Requests are keyed by GIVER ('mayor:<vi>' now; any villager's key later), so another NPC can ask for a medal on a distant course with the same record. `RaceBook` = the course records (the medal and best times, src/sim/raceRule.ts) and the
// requests that have been taken on (an open rung that nobody accepted is not stored). Pure: no engine, no DOM; src/sim/raceSave.ts saves it, src/main.ts runs it.
import { raceText, courseName, raceClock } from '../content/races.ts'
import type { QuestRow } from './quests.ts'
import { emptyRecord, raceRule, type CourseRecord, type Medal, type RaceVerdict } from './raceRule.ts'
import { TUNING } from './tuning.ts'
import { VESSELS, type Vessel } from './vessel.ts'
import type { RaceCourse } from './raceCourses.ts'

/** 'open' is never stored (a rung nobody took); 'accepted' = taken on, the medal not won yet; 'won' = the medal won after accepting, not reported; 'paid' = reported and paid. */
export type RequestState = 'open' | 'accepted' | 'won' | 'paid'
export interface RaceRequest { giver: string; vi: number; medal: Medal; state: Exclude<RequestState, 'open'> }
/** `splits` (Q239 slice 2, optional: older saves have none): per course and vessel the times (s) each mark was taken at in the best run, `[i - 1]` for mark i, the finish last (src/sim/raceSplits.ts). */
export interface RaceBook { records: Record<number, CourseRecord>; requests: RaceRequest[]; splits?: Record<number, Partial<Record<Vessel, number[]>>> }
export const emptyRaceBook = (): RaceBook => ({ records: {}, requests: [] })
export const mayorKey = (vi: number): string => `mayor:${vi}`

/** The rungs' medals, lowest first. */
export const LADDER: readonly Medal[] = [1, 2, 3]
export const payFor = (medal: Medal): number => TUNING.races.requestPay[medal - 1] ?? 0

const find = (b: RaceBook, giver: string, vi: number, medal: Medal): RaceRequest | undefined => b.requests.find((r) => r.giver === giver && r.vi === vi && r.medal === medal)

/** The rung open now for `giver` on course `vi`: the lowest not yet paid, with its state; undefined when every rung is paid. */
export function currentRung(b: RaceBook, giver: string, vi: number): { medal: Medal; pay: number; state: RequestState } | undefined {
  for (const medal of LADDER) {
    const r = find(b, giver, vi, medal)
    if (!r || r.state !== 'paid') return { medal, pay: payFor(medal), state: r ? r.state : 'open' }
  }
  return undefined
}

/** Accepts the open rung (a new book; the same book when there is none or it is not open). */
export function acceptRequest(b: RaceBook, giver: string, vi: number): RaceBook {
  const c = currentRung(b, giver, vi)
  if (!c || c.state !== 'open') return b
  return { ...b, requests: [...b.requests, { giver, vi, medal: c.medal, state: 'accepted' }] }
}

/** A finish with `medal` on course `vi`: every request taken on that course whose medal is at or below it becomes won (a request not yet accepted is not touched: a medal won BEFORE accepting does not count). */
export function wonRequests(b: RaceBook, vi: number, medal: Medal): RaceBook {
  if (!b.requests.some((r) => r.vi === vi && r.state === 'accepted' && r.medal <= medal)) return b
  return { ...b, requests: b.requests.map((r) => (r.vi === vi && r.state === 'accepted' && r.medal <= medal ? { ...r, state: 'won' as const } : r)) }
}

/** Reports the won rung: it becomes paid and the pay comes back (the caller earns the coins); undefined when no rung is won. */
export function reportRequest(b: RaceBook, giver: string, vi: number): { book: RaceBook; pay: number; medal: Medal } | undefined {
  const c = currentRung(b, giver, vi)
  if (!c || c.state !== 'won') return undefined
  return { book: { ...b, requests: b.requests.map((r) => (r.giver === giver && r.vi === vi && r.medal === c.medal ? { ...r, state: 'paid' as const } : r)) }, pay: c.pay, medal: c.medal }
}

/** The records after a judged run (the verdict's record replaces the course's). */
export const withRecord = (b: RaceBook, vi: number, v: RaceVerdict): RaceBook => ({ ...b, records: { ...b.records, [vi]: v.record } })
export const recordOf = (b: RaceBook, vi: number): CourseRecord => b.records[vi] ?? emptyRecord()
/** Has any course been finished (the Logbook's Races tab shows from then on)? */
export const anyRaced = (b: RaceBook): boolean => Object.values(b.records).some((r) => r.runs > 0)

/** What the Mayor's screen shows for the course at a village (src/sim/villageMenu.ts VillageInfo.race): the course's name, the medal targets for the vessel sailed now (Gold, Silver, Bronze in seconds), your best medal and best time with it, and the Mayor's open rung. */
export interface RaceInfo {
  course: string
  vessel: Vessel
  targets: readonly { medal: Medal; time: number }[]
  medal: Medal
  best?: number
  request?: { medal: Medal; pay: number; state: RequestState }
}
export function raceInfoFor(b: RaceBook, course: RaceCourse, villageName: string, vessel: Vessel): RaceInfo {
  const rec = recordOf(b, course.vi), best = rec.best[vessel], req = currentRung(b, mayorKey(course.vi), course.vi)
  return { course: courseName(villageName), vessel, targets: raceRule().targets(course, vessel), medal: rec.medal, ...(best !== undefined ? { best } : {}), ...(req ? { request: req } : {}) }
}

/** The three targets as text for the Mayor row's note ("Gold 0:50.2 · Silver 0:58.1 · Bronze 1:08.0"). */
export function targetsText(targets: RaceInfo['targets']): string {
  const at = (m: Medal): string => raceClock(targets.find((t) => t.medal === m)?.time ?? 0)
  return raceText('rowNote', { gold: at(3), silver: at(2), bronze: at(1) })
}

/** The Quests tab rows of the accepted and won requests (QuestWorld.extra): the open one points at the course's start gate, the won one at the village; both are `race` quests (src/sim/quests.ts). `courses` = each course's village name, start gate and village centre. */
export function raceQuestRows(b: RaceBook, courses: readonly { vi: number; name: string; gate: { x: number; z: number }; village: { x: number; z: number } }[]): QuestRow[] {
  const out: QuestRow[] = []
  for (const r of b.requests) {
    const c = courses.find((x) => x.vi === r.vi)
    if (!c || r.state === 'paid') continue
    if (r.state === 'accepted') out.push({ id: `race:win:${r.giver}:${r.medal}`, kind: 'race', label: raceText('questWin', { medal: r.medal, course: courseName(c.name) }), note: raceText('questWinNote', { village: c.name }), enabled: true, target: { x: c.gate.x, z: c.gate.z }, village: c.name, what: courseName(c.name) })
    else out.push({ id: `race:tell:${r.giver}:${r.medal}`, kind: 'race', label: raceText('questTell', { medal: r.medal }), note: raceText('questTellNote', { village: c.name }), enabled: true, target: { x: c.village.x, z: c.village.z }, village: c.name, what: c.name })
  }
  return out
}

/** The vessels' record bests as "Sailboat 1:02.3 · Sand ship 0:58.1" for the Logbook (`name` = a vessel's display name). */
export const bestsText = (rec: CourseRecord, name: (v: Vessel) => string): string => VESSELS.filter((v) => rec.best[v] !== undefined).map((v) => `${name(v)} ${raceClock(rec.best[v]!)}`).join(' · ')
