// Which race pieces stand in the world (Pavel 2026-11-26, gates redesign: "let's not add the start gate to the world by default. player has to first talk to the mayor and ask to race. after that, the start for that particular race now appears in the world"): NOTHING stands without a race. While a race is ARMED (the Mayor's
// Race row) its course's START gate (the checkered gate-finish model) stands with a standing arrow before it, pointing at it along the way a ship passes; once it RUNS only the NEXT target stands: a plain gate for a mark, the checkered gate for the finish, each gone when passed. When the race ends (finished, lost, quit, cancelled)
// nothing is left. A gate is upright on the sand and faces `markDir(heading)`; nothing spins, floats or resizes; nothing is solid (the pieces exist only for your own race). Pure: no engine, no DOM; src/render/raceGates.ts draws the list.
import { ARROW_MODEL, FINISH_MODEL, GATE_MODEL, markDir, type RaceCourse } from './raceCourses.ts'
import { TUNING } from './tuning.ts'

/** One standing piece: a stable `key`, its model, where it stands (x, z), the yaw (rad) that turns the model's +Z to the way a ship passes, and its scale. */
export interface RacePiece { key: string; model: string; x: number; z: number; yaw: number; scale: number }
export interface RaceGateRace { vi: number; phase: 'armed' | 'running' | 'over'; next: number }

/** The pieces to stand now for the race in progress on `course` (none without a race, with an ended one, or on another course). */
export function racePieces(course: RaceCourse | undefined, race: RaceGateRace | undefined, preview = false): RacePiece[] {
  const G = TUNING.races.gate
  if (!course || !race || race.vi !== course.vi || race.phase === 'over') return []
  if (preview && race.phase === 'armed') { // (the course fly-over, src/sim/courseTour.ts: EVERY gate stands while it plays, the start's arrow too; after it, only the start again)
    const last = course.marks.length - 1
    return [...racePieces(course, race), ...course.marks.slice(1).map((m, k) => ({ key: `preview:${course.vi}:${k + 1}`, model: k + 1 === last ? FINISH_MODEL : GATE_MODEL, x: m.x, z: m.z, yaw: m.heading, scale: G.scale }))]
  }
  if (race.phase === 'running') {
    const m = course.marks[race.next]
    return m ? [{ key: `next:${course.vi}:${race.next}`, model: race.next === course.marks.length - 1 ? FINISH_MODEL : GATE_MODEL, x: m.x, z: m.z, yaw: m.heading, scale: G.scale }] : []
  }
  const m = course.marks[0]!, [dx, dz] = markDir(m.heading)
  return [
    { key: `start:${course.vi}`, model: FINISH_MODEL, x: m.x, z: m.z, yaw: m.heading, scale: G.scale },
    { key: `arrow:${course.vi}`, model: ARROW_MODEL, x: m.x - dx * G.arrowBefore, z: m.z - dz * G.arrowBefore, yaw: m.heading, scale: G.arrowScale },
  ]
}
