// PLACEHOLDER TEXT (Q304, Q239): the race courses' names, the Mayor's race rows, the HUD lines, the notices and the Logbook's Races tab. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{course}`, `{medal}`, `{time}`, `{n}`, `{k}`, `{pay}`, `{village}`, `{gold}`, `{silver}`, `{bronze}`, `{vessel}` are filled by `raceText`; `{coin}` is the coin icon. No dev wording, no toast that repeats what is on screen (Pavel).
import { withCoin } from './money.ts'

/** The name of the course at a village (the village's own name goes in). */
export const courseName = (village: string): string => `${village} course`

/** The medals' names, indexed by medal (0 = none, 1 = Bronze, 2 = Silver, 3 = Gold: src/sim/raceRule.ts Medal). */
export const MEDAL_NAMES = ['No medal', 'Bronze', 'Silver', 'Gold'] as const

export type RaceTextId =
  | 'row' | 'rowDesc' | 'rowNote' | 'rowBest' | 'rowNoBest'
  | 'askRow' | 'askDesc' | 'askNote' | 'askAccepted' | 'askAcceptedDesc'
  | 'reportRow' | 'reportDesc' | 'reportNote'
  | 'questWin' | 'questWinNote' | 'questTell' | 'questTellNote'
  | 'split' | 'hudStart' | 'hudMark' | 'hudFinish' | 'quitHint' | 'quitLabel' | 'lostFinish' | 'wrongWay'
  | 'lost' | 'far' | 'abandoned' | 'finished' | 'finishedBest' | 'finishedNone'
  | 'logLine' | 'tab' | 'tabStatus' | 'tabEmpty' | 'tabRowNote' | 'tabRowNoBest'

export const RACE_TEXT: Record<RaceTextId, string> = {
  row: 'Race the {course}',
  rowDesc: 'Sail the course for a medal: pass the start gate, then every mark in order, then the finish gate. The timer starts at the start gate. You can quit by holding the interact button.',
  rowNote: 'Gold {gold} · Silver {silver} · Bronze {bronze}',
  rowBest: 'Your best: {medal}, {time}', // the description's second sentence
  rowNoBest: 'You have not finished it yet.',
  askRow: 'Request: {medal} on the course',
  askDesc: 'The Mayor asks you to win {medal} on the {course}. Accept first, then race: a medal won before you accept does not count.',
  askNote: 'Pays {pay} {coin}',
  askAccepted: 'Request: {medal} on the course',
  askAcceptedDesc: 'You have taken this request. Win {medal} on the {course}, then come back and say so.',
  reportRow: 'I won {medal} on the course',
  reportDesc: 'Tell the Mayor you won {medal} on the {course}.',
  reportNote: 'Pays {pay} {coin}',
  questWin: 'Win {medal} on the {course}',
  questWinNote: 'For the Mayor of {village}: pass the start gate to begin',
  questTell: 'Tell the Mayor about your {medal}',
  questTellNote: 'The Mayor of {village} pays when you say so',
  split: 'Mark {n} of {k}: {time}', // (slice 2: the split line under the timer; the difference to your best run follows it, coloured: src/sim/raceSplits.ts)
  hudStart: 'Sail through the start gate · {dist}',
  hudMark: '{time} · Mark {n} of {k} · {dist}',
  hudFinish: '{time} · Finish gate · {dist}',
  quitHint: 'Hold to quit the race',
  quitLabel: 'Quit',
  lost: 'Missed mark {n} of {k}: race lost',
  lostFinish: 'Missed the finish gate: race lost',
  wrongWay: 'Wrong way through the gate: it does not count',
  far: 'Left the course: race lost',
  abandoned: 'Race abandoned',
  finished: '{time}: {medal}!',
  finishedBest: '{time}: {medal}, a new best!',
  finishedNone: '{time}: no medal',
  logLine: 'Raced the {village} course: {medal}, {time}',
  tab: 'Races',
  tabStatus: 'Choose a course to put the waypoint on its start gate',
  tabEmpty: 'No race finished yet',
  tabRowNote: '{medal} · {bests}',
  tabRowNoBest: 'no medal yet',
}

export interface RaceTextArgs { course?: string; medal?: number | string; time?: number | string; n?: number; k?: number; pay?: number; village?: string; gold?: string; silver?: string; bronze?: string; bests?: string; /** The distance to the next gate or mark, metres. */ dist?: number }

/** The medal's name (a number is an index of MEDAL_NAMES). */
export const medalName = (m: number | string | undefined): string => (typeof m === 'string' ? m : MEDAL_NAMES[Math.max(0, Math.min(3, Math.floor(m ?? 0)))]!)
/** "1:02.4" (the same rule as src/sim/race.ts formatRaceTime, kept here so the content has no sim import). */
export function raceClock(s: number): string {
  const t = Math.max(0, Number.isFinite(s) ? s : 0), tenths = Math.floor(t * 10 + 1e-9), m = Math.floor(tenths / 600), r = tenths - m * 600
  return `${m}:${String(Math.floor(r / 10)).padStart(2, '0')}.${r % 10}`
}

export function raceText(id: RaceTextId, v: RaceTextArgs = {}): string {
  const time = typeof v.time === 'number' ? raceClock(v.time) : (v.time ?? '')
  return withCoin(RACE_TEXT[id])
    .replaceAll('{course}', v.course ?? 'course').replaceAll('{medal}', medalName(v.medal)).replaceAll('{time}', time)
    .replaceAll('{n}', String(v.n ?? 0)).replaceAll('{k}', String(v.k ?? 0)).replaceAll('{pay}', String(v.pay ?? 0))
    .replaceAll('{village}', v.village ?? 'a village').replaceAll('{gold}', v.gold ?? '').replaceAll('{silver}', v.silver ?? '').replaceAll('{bronze}', v.bronze ?? '').replaceAll('{bests}', v.bests ?? '').replaceAll('{dist}', `${Math.round(v.dist ?? 0)} m`)
}
