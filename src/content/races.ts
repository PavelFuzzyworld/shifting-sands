// The race courses' names, the Mayor's race rows, the HUD lines, the notices and the Logbook's Races tab (Q304, Q239).
// THE WORDS ARE IN src/content/text/en/races.yaml (Q776); this file holds the ids, their types and the fill helpers.
// `{course}`, `{medal}`, `{time}`, `{n}`, `{k}`, `{pay}`, `{village}`, `{gold}`, `{silver}`, `{bronze}`, `{vessel}` are filled by `raceText`; `{coin}` is the coin icon. No dev wording, no toast that repeats what is on screen (Pavel).
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'

/** The name of the course at a village (the village's own name goes in). */
export const courseName = (village: string): string => `${village} course`

/** The medals' names, indexed by medal (0 = none, 1 = Bronze, 2 = Silver, 3 = Gold: src/sim/raceRule.ts Medal). */
export const MEDAL_NAMES: readonly string[] = EN.races.medalNames // (four, a test checks: none, Bronze, Silver, Gold)

export type RaceTextId =
  | 'row' | 'rowDesc' | 'rowNote' | 'rowBest' | 'rowNoBest'
  | 'askRow' | 'askDesc' | 'askNote' | 'askAccepted' | 'askAcceptedDesc'
  | 'reportRow' | 'reportDesc' | 'reportNote'
  | 'questWin' | 'questWinNote' | 'questTell' | 'questTellNote'
  | 'split' | 'hudStart' | 'hudMark' | 'hudFinish' | 'quitHint' | 'quitLabel' | 'lostFinish' | 'wrongWay'
  | 'lost' | 'far' | 'abandoned' | 'finished' | 'finishedBest' | 'finishedNone'
  | 'logLine' | 'tab' | 'tabStatus' | 'tabEmpty' | 'tabRowNote' | 'tabRowNoBest'

export const RACE_TEXT: Record<RaceTextId, string> = EN.races.race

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
