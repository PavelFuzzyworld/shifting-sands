// The course line on the maps (Q239 slice 2; Pavel 2026-11-26: "nothing shows until you ask"): only YOUR race, while it is ARMED or RUNNING, is drawn on the world map and the minimap as a gold dashed line through
// start -> marks -> finish, the legs already sailed faint, the NEXT gate emphasised. `raceLine` makes the world-metre dashes and gate points both maps draw (the drawing is src/ui/map.ts / src/ui/minimap.ts). Pure: no engine, no DOM.
import { type RaceCourse, type RaceMarkKind } from './raceCourses.ts'

export type RaceDash = readonly [number, number, number, number]
export interface RaceLineGate { x: number; z: number; kind: RaceMarkKind; /** The gate the race is heading for now (the start gate while armed). */ next: boolean; /** Already passed (the start gate once the race runs). */ done: boolean }
export interface RaceLineView {
  /** Dashes of the legs already sailed (drawn faint). */
  done: readonly RaceDash[]
  /** Dashes from the leg to the next gate on (drawn bold). */
  ahead: readonly RaceDash[]
  gates: readonly RaceLineGate[]
}

/** Dashes `dash` m long every `dash + gap` m along the straight leg (ax, az) -> (bx, bz); the last one is cut at the end. */
export function legDashesStraight(ax: number, az: number, bx: number, bz: number, dash = 16, gap = 14): RaceDash[] {
  const out: RaceDash[] = [], len = Math.hypot(bx - ax, bz - az)
  if (len < 1e-6) return out
  const ux = (bx - ax) / len, uz = (bz - az) / len
  for (let s = 0; s < len; s += dash + gap) { const e = Math.min(len, s + dash); out.push([ax + ux * s, az + uz * s, ax + ux * e, az + uz * e]) }
  return out
}

/** The line to draw for `race` on `course`: undefined with no race, an ended one or one on another course (nothing is drawn). `next` is an index in `course.marks` (0 while armed: the start gate). */
export function raceLine(course: Pick<RaceCourse, 'vi' | 'marks'> | undefined, race: { vi: number; phase: 'armed' | 'running' | 'over'; next: number } | undefined): RaceLineView | undefined {
  if (!course || !race || race.vi !== course.vi || race.phase === 'over' || course.marks.length < 2) return undefined
  const m = course.marks, next = race.phase === 'armed' ? 0 : Math.max(1, Math.min(m.length - 1, race.next)), done: RaceDash[] = [], ahead: RaceDash[] = []
  for (let i = 0; i + 1 < m.length; i++) (i + 1 < next ? done : ahead).push(...legDashesStraight(m[i]!.x, m[i]!.z, m[i + 1]!.x, m[i + 1]!.z)) // (leg i leads to gate i + 1: sailed once that gate is behind the next one)
  return { done, ahead, gates: m.map((g, i) => ({ x: g.x, z: g.z, kind: g.kind, next: i === next, done: i < next })) }
}
