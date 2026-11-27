// What a race changes in free sailing (Q239; Pavel 2026-11-26): the small pure decisions src/main.ts glues to the world, so they can be tested without the engine.
//   - While a race is RUNNING every sailing interact offer is off and Cross means one thing: hold TUNING.races.quitHold s to quit (`raceOffersOff`, `raceQuitStep`); while it is only ARMED the offers stay (taking one cancels the race silently: `raceBroken`),
//     and with no other offer showing the same hold quits it.
//   - The HUD timer's text (`raceHudText`), the debug boost or a frozen time voids a run (`raceVoids`), the finish's medal and what to record (`finishRun`).
// Pure: no engine, no DOM.
import { raceText } from '../content/races.ts'
import type { Race } from './race.ts'
import { markDir, type RaceCourse, type RaceMark } from './raceCourses.ts'
import { raceRule, type RaceVerdict, type CourseRecord } from './raceRule.ts'
import { TUNING } from './tuning.ts'
import { forward } from './axes.ts'

/** Every sailing interact offer is off, and Cross means "quit": a race is running. */
export const raceOffersOff = (race: Race | undefined): boolean => race?.phase === 'running'

/** The HUD timer's line: 'Start' while armed, else '0:24.6 · Mark 3 of 6' (the last target is the finish gate: '0:58.0 · Finish'). `next` is an index in `course.marks`: 1..K are the marks (K = marks.length - 2), K + 1 the finish. */
export function raceHudText(race: Race, course: Pick<RaceCourse, 'marks'>, /** The distance (m) from the ship to the next gate or mark (Pavel's play-test 2026-11-26: a bare "Start" did not say what to do or where). */ dist = 0): string {
  if (race.phase === 'armed') return raceText('hudStart', { dist })
  const k = course.marks.length - 2
  return race.next > k ? raceText('hudFinish', { time: race.t, dist }) : raceText('hudMark', { time: race.t, n: race.next, k, dist })
}

/** One tick of the quit hold: the time held (s) grows while `down` (and no `latch`: a Cross still held from elsewhere must be released first), resets otherwise; `done` when `TUNING.races.quitHold` is reached (the hold then starts over: one quit per hold). */
export function raceQuitStep(t: number, down: boolean, latch: boolean, dt: number): { t: number; done: boolean } {
  if (!down || latch) return { t: 0, done: false }
  const n = t + dt
  return n >= TUNING.races.quitHold ? { t: 0, done: true } : { t: n, done: false }
}

/** The debug boost or a frozen time voids the run (dev only: it records nothing and earns nothing). */
export function raceVoids(race: Race, boost: number, frozen: boolean): void { if (race.phase !== 'over' && (boost > 0 || frozen)) race.voided = true }

/** Something has taken the ship away from the race (a dock, a train lock, a fight, a scene, a blackout, fast travel): an ARMED race is dropped silently, a RUNNING one is abandoned ('Race abandoned'). `busy` = any of those is in progress. */
export function raceBroken(race: Race | undefined, busy: boolean): 'silent' | 'abandoned' | undefined {
  if (!race || !busy) return undefined
  return race.phase === 'armed' ? 'silent' : race.phase === 'running' ? 'abandoned' : undefined
}

/** A finished run: the rule's verdict on the time and the record to keep (`rec` = the course's record before). A voided run earns nothing and leaves the record as it was. */
export function finishRun(race: Race, course: RaceCourse, time: number, rec?: CourseRecord): RaceVerdict {
  return raceRule().judge({ course, vessel: race.vessel, time, voided: race.voided }, rec)
}

/** The HUD arrow's direction on screen (x right, y DOWN, unit length) from the ship at (sx, sz) to the next gate / mark at (mx, mz), for the orbit camera's `yaw` (Pavel's play-test 2026-11-26).
 *  The eye sits at +(sin yaw, cos yaw) from the ship and `forward` (src/sim/axes.ts) is (-sin, -cos), so the view looks along forward(yaw); its right side is (-fz, fx) (as the debug wind arrow's). Undefined when the mark is under the ship. */
export function raceArrowDir(sx: number, sz: number, mx: number, mz: number, yaw: number): { x: number; y: number } | undefined {
  const vx = mx - sx, vz = mz - sz, len = Math.hypot(vx, vz)
  if (len < 1) return undefined
  const [fx, fz] = forward(yaw), ahead = (vx * fx + vz * fz) / len, side = (vx * -fz + vz * fx) / len, n = Math.hypot(side, ahead) || 1
  return { x: side / n, y: -ahead / n }
}

/** Where the HUD arrow, its distance and the minimap flag lead (review of the gates redesign, 2026-11-26): the next gate itself, unless the ship is level with or PAST its line (on the far side, where
 *  sailing straight at it would take it through backwards: 'Wrong way'): then a point `lead` m before the gate on its approach side, so the guide brings the ship round to pass it the right way. */
export function raceGuidePoint(m: Pick<RaceMark, 'x' | 'z' | 'heading'>, sx: number, sz: number, lead = 40): { x: number; z: number } {
  const [dx, dz] = markDir(m.heading), along = (sx - m.x) * dx + (sz - m.z) * dz
  return along > -2 ? { x: m.x - dx * lead, z: m.z - dz * lead } : { x: m.x, z: m.z }
}
