// A race in progress (Q239; Pavel 2026-11-26): the pure state machine that follows a ship round a course (raceCourses.ts). `armRace` makes it 'armed'; crossing the START gate (flying start) makes it 'running' and starts the timer; every mark must be taken in order; crossing the FINISH gate
// after the last mark ends it. A MISSED mark loses the race at once: crossing the NEXT mark's line extended `wing` m outside its opening (heading the right way), or the opening of any LATER mark or the finish; more than `leaveDist` m from the course is lost too. Crossings are tested as the
// SEGMENT from the ship's previous position to its new one (so nothing is skipped at speed), the right way only (the wrong way is ignored), and the time of a crossing is interpolated inside the step. The timer advances only by the world `dt` passed in (0 under a pause, the map or the Logbook).
// Quitting and cancelling (dock, fight, travel) are the caller's: it drops the race and reports `abandoned`. Pure: no engine, no DOM.
import { courseDist, markDir, markPerp, type RaceCourse, type RaceMark } from './raceCourses.ts'
import { TUNING } from './tuning.ts'
import type { Vessel } from './vessel.ts'

/** 'armed' (accepted, the start gate not yet crossed), 'running' (timing), 'over' (finished or lost: `stepRace` ignores it; the caller drops it). */
export type RacePhase = 'armed' | 'running' | 'over'
export interface Race {
  vi: number
  phase: RacePhase
  /** Index in `course.marks` of the next mark to take (1 .. marks.length - 1, the last one the finish); 0 while armed (the start gate). */
  next: number
  /** Seconds of world time since the start gate. */
  t: number
  vessel: Vessel
  /** The time (s) each mark was taken at: splits[i - 1] for mark i. */
  splits: number[]
  /** The debug boost or time freeze was used: the run earns nothing (raceRule.ts). */
  voided: boolean
}

/** What happened in a step. `mark.i` / `lost.mark` are indexes in `course.marks` (mark 1..k, the finish = marks.length - 1). */
export type RaceEvent =
  | { k: 'started' }
  | { k: 'mark'; i: number; t: number }
  | { k: 'finished'; t: number }
  | { k: 'lost'; why: 'missed' | 'far'; mark?: number }
  | { k: 'abandoned'; why: 'quit' | 'dock' | 'fight' | 'travel' }
  /** The ship went through the opening of the gate it is to take (the start gate while armed, else the next mark) the WRONG way: it does not count (Pavel 2026-11-26: "i passed through the finish gate, but the game didn't register it": a gate looks the same from both sides, so the player is told). */
  | { k: 'wrongWay'; mark: number }

export const armRace = (vi: number, vessel: Vessel): Race => ({ vi, phase: 'armed', next: 0, t: 0, vessel, splits: [], voided: false })

/** Where the segment (p -> q) crosses the line of `m` going the right way: the fraction along the segment (0, 1] and the distance (m) from the mark's centre along its line; undefined when it does not cross the line that way. */
export function crossing(m: RaceMark, p: { x: number; z: number }, q: { x: number; z: number }): { f: number; off: number } | undefined {
  const [dx, dz] = markDir(m.heading), [px, pz] = markPerp(m.heading)
  const a = (p.x - m.x) * dx + (p.z - m.z) * dz, b = (q.x - m.x) * dx + (q.z - m.z) * dz // the side of the line each end is on (negative = before it)
  if (!(a < 0 && b >= 0)) return undefined // (the wrong way, or not across it)
  const f = -a / (b - a)
  return { f, off: (p.x + (q.x - p.x) * f - m.x) * px + (p.z + (q.z - p.z) * f - m.z) * pz }
}

/** Did the segment (p -> q) go through the opening of `m` the WRONG way (from its far side to its near side)? */
export function crossedBack(m: RaceMark, p: { x: number; z: number }, q: { x: number; z: number }): boolean {
  const [dx, dz] = markDir(m.heading), [px, pz] = markPerp(m.heading)
  const a = (p.x - m.x) * dx + (p.z - m.z) * dz, b = (q.x - m.x) * dx + (q.z - m.z) * dz
  if (!(a >= 0 && b < 0)) return false
  const f = a / (a - b)
  return Math.abs((p.x + (q.x - p.x) * f - m.x) * px + (p.z + (q.z - p.z) * f - m.z) * pz) <= m.half
}

/** Follows the ship from `prev` to `now` over `dt` s of world time; changes `race` and returns what happened (usually nothing). Once the race is over it does nothing. */
export function stepRace(race: Race, course: RaceCourse, prev: { x: number; z: number }, now: { x: number; z: number }, dt: number): RaceEvent[] {
  const ev: RaceEvent[] = []
  if (race.phase === 'over') return ev
  const R = TUNING.races, step = Math.max(0, dt)
  if (race.phase === 'armed') {
    const c = crossing(course.marks[0]!, prev, now)
    if (c && Math.abs(c.off) <= course.marks[0]!.half) { race.phase = 'running'; race.next = 1; race.t = step * (1 - c.f); ev.push({ k: 'started' }) }
    else if (crossedBack(course.marks[0]!, prev, now)) ev.push({ k: 'wrongWay', mark: 0 })
    return ev
  }
  // running: take the crossings in the order they happen along the segment
  const t0 = race.t
  let from = 0
  for (let guard = 0; guard < course.marks.length && race.phase === 'running'; guard++) {
    let hit: { i: number; f: number; off: number } | undefined
    for (let i = race.next; i < course.marks.length; i++) {
      const c = crossing(course.marks[i]!, prev, now)
      if (!c || c.f <= from) continue
      const m = course.marks[i]!, reach = i === race.next ? m.half + R.wing : m.half // (the next mark's line is longer: its wing; a later mark counts only through its opening)
      if (Math.abs(c.off) <= reach && (!hit || c.f < hit.f)) hit = { i, ...c }
    }
    if (!hit) break
    const m = course.marks[hit.i]!, at = t0 + step * hit.f
    if (hit.i === race.next && Math.abs(hit.off) <= m.half) {
      race.splits.push(at)
      if (hit.i === course.marks.length - 1) { race.t = at; race.phase = 'over'; ev.push({ k: 'mark', i: hit.i, t: at }, { k: 'finished', t: at }) }
      else { race.next++; ev.push({ k: 'mark', i: hit.i, t: at }) }
      from = hit.f
    } else { race.t = at; race.phase = 'over'; ev.push({ k: 'lost', why: 'missed', mark: race.next }) } // outside the opening (in the wing), or a later mark taken first
  }
  if (race.phase === 'running') {
    if (!ev.length && crossedBack(course.marks[race.next]!, prev, now)) ev.push({ k: 'wrongWay', mark: race.next })
    race.t = t0 + step
    if (courseDist(course, now.x, now.z) > R.leaveDist) { race.phase = 'over'; ev.push({ k: 'lost', why: 'far' }) }
  }
  return ev
}

/** "1:02.4": a time in seconds as minutes, seconds and tenths (a tenth rounds down: 59.99 is 0:59.9, never 1:00.0 before it is). */
export function formatRaceTime(s: number): string {
  const t = Math.max(0, Number.isFinite(s) ? s : 0), tenths = Math.floor(t * 10 + 1e-9), m = Math.floor(tenths / 600), r = tenths - m * 600
  return `${m}:${String(Math.floor(r / 10)).padStart(2, '0')}.${r % 10}`
}
