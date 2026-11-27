// What counts as a win (Q239; Pavel 2026-11-26): the ONE module that says what a medal is. `RaceRule` = `targets` (the three medal times of a course for a vessel) and `judge` (the medal and record a finished run earns); `RULES` is the table and `TUNING.races.rule` picks the rule
// (`raceRule()`), so a new rule never touches the rest. The 'par' rule: a course has an IDEAL time for the BASE vessel at Pilot 1 = its sailed length / the vessel's top speed + its corners' total turn x `TUNING.races.turnSec[vessel]` (s per rad, calibrated by test/racePar.test.ts
// with real `stepShip`), and the medals are `medalK` times that (Bronze 1.55, Silver 1.30, Gold 1.10): Gold is just reachable with no crew bonus; a Pilot's skill (speed, acceleration and turning x 1 + 0.08 x (level - 1)) makes it easier because the targets never grow with skill.
// Every vessel races (day or night) with targets of its own, so a T4 at 10 m/s can win Gold as a T2 at 17 m/s can; a medal counts for the COURSE, whichever vessel won it (the record keeps the best time per vessel too). Pure: no engine, no DOM.
import { TUNING } from './tuning.ts'
import { vesselClass, type Vessel } from './vessel.ts'
import type { RaceCourse } from './raceCourses.ts'

/** 0 = no medal, 1 = Bronze, 2 = Silver, 3 = Gold. */
export type Medal = 0 | 1 | 2 | 3
export const MEDAL_IDS = ['none', 'bronze', 'silver', 'gold'] as const

/** What a course remembers: the best medal (whichever vessel won it), the best time (s) per vessel and the finishes. */
export interface CourseRecord { medal: Medal; best: Partial<Record<Vessel, number>>; runs: number }

/** One medal's time: finish at or under `time` (s) to earn it. */
export interface MedalTarget { medal: Medal; time: number }

/** A finished run to judge: the course, the vessel, the time (s) and whether the run was voided (the debug boost or time freeze: no medal, no record). */
export interface RaceRun { course: Pick<RaceCourse, 'length' | 'turn'>; vessel: Vessel; time: number; voided: boolean }

export interface RaceVerdict { medal: Medal; newBest: boolean; record: CourseRecord }

export interface RaceRule {
  id: string
  /** The medal times of `course` for `vessel`, Gold first (Gold, Silver, Bronze: each smaller than the next). */
  targets(course: Pick<RaceCourse, 'length' | 'turn'>, vessel: Vessel): MedalTarget[]
  /** The medal of a finished run (0: none) and the record it leaves; `rec` is not changed. A voided run earns nothing and leaves the record as it was. */
  judge(run: RaceRun, rec?: CourseRecord): RaceVerdict
}

export const emptyRecord = (): CourseRecord => ({ medal: 0, best: {}, runs: 0 })

/** The ideal time (s) of a course for a vessel at Pilot 1: length / the vessel's top speed + the total turn x the vessel's `turnSec`. */
export const idealTime = (course: Pick<RaceCourse, 'length' | 'turn'>, vessel: Vessel): number => course.length / vesselClass(vessel).speed + course.turn * TUNING.races.turnSec[vessel]

/** The par rule: medals at `medalK` x the ideal time. */
export const parRule: RaceRule = {
  id: 'par',
  targets(course, vessel) {
    const ideal = idealTime(course, vessel), K = TUNING.races.medalK
    return ([3, 2, 1] as const).map((medal) => ({ medal, time: ideal * K[medal - 1]! }))
  },
  judge(run, rec) {
    const old = rec ?? emptyRecord()
    if (run.voided || !Number.isFinite(run.time) || run.time < 0) return { medal: 0, newBest: false, record: { medal: old.medal, best: { ...old.best }, runs: old.runs } }
    const won = parRule.targets(run.course, run.vessel).find((t) => run.time <= t.time)?.medal ?? 0 // Gold first: the best medal beaten
    const prev = old.best[run.vessel]
    const newBest = prev === undefined || run.time < prev
    return { medal: won, newBest, record: { medal: Math.max(old.medal, won) as Medal, best: { ...old.best, [run.vessel]: newBest ? run.time : prev }, runs: old.runs + 1 } }
  },
}

export const RULES: Readonly<Record<string, RaceRule>> = { par: parRule }

/** The rule `TUNING.races.rule` picks. */
export const raceRule = (): RaceRule => RULES[TUNING.races.rule]!
