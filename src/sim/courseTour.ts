// Q239 (Pavel 2026-11-27, the races' "later" bits: "a fly-over of the course on accepting"): the first time a course's race is armed (the Mayor's Race row, after the undocking),
// a short letterboxed scene flies the camera over the whole course, so the player sees where the gates are before sailing it. It has the one shape of the introduction scenes
// (src/sim/arrivalTour.ts `ShowOff`: from the player's view, the time frozen, the bars in, the flight there, the flight back to exactly where it was, Skip flies back from where it is),
// only its middle part is not a circle round a thing but a glide along the course: from the approach arrow through the start gate, every mark in order, to just past the finish,
// the camera high behind the way a racer sails, the course's name in big white letters. While it plays every gate of the course stands (src/sim/raceGateSet.ts `preview`).
// Pure: no engine. src/main.ts owns the camera, the bars, the title and the gates.
import { flight, newShowOff, introPhase, type ShowOff, type ShowPose } from './arrivalTour.ts'
import { markDir, type RaceCourse } from './raceCourses.ts'
import { TUNING } from './tuning.ts'

export interface CourseTour {
  vi: number
  name: string
  /** The glide's path: the arrow's place before the start gate, the marks, a point past the finish (x, z); `cum[i]` = metres along it to point i. */
  path: [number, number][]
  cum: number[]
  /** The scene's clock and phases (its `circle` is the glide). */
  show: ShowOff
}

const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }

/** The glide's path for `course`: from `lead` m before the start gate (where its arrow stands) through every mark to `lead` m past the finish. */
export function coursePath(course: Pick<RaceCourse, 'marks'>): { path: [number, number][]; cum: number[] } {
  const lead = TUNING.races.tour.lead, m = course.marks, a = m[0]!, z = m[m.length - 1]!, [ax, az] = markDir(a.heading), [zx, zz] = markDir(z.heading)
  const path: [number, number][] = [[a.x - ax * lead, a.z - az * lead], ...m.map((q): [number, number] => [q.x, q.z]), [z.x + zx * lead, z.z + zz * lead]]
  const cum = [0]
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]))
  return { path, cum }
}

/** The point `s` m along the path (clamped to its ends). */
export function pathAt(path: readonly (readonly [number, number])[], cum: readonly number[], s: number): [number, number] {
  const L = cum[cum.length - 1]!
  const d = Math.max(0, Math.min(L, s))
  let i = 1
  while (i < cum.length - 1 && cum[i]! < d) i++
  const seg = cum[i]! - cum[i - 1]!, f = seg > 1e-9 ? (d - cum[i - 1]!) / seg : 0, p = path[i - 1]!, q = path[i]!
  return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]
}

/** A new course tour of `course` (its `name` in the title) from the player's view `from`. The glide gets what TUNING.cine.max leaves after the bars and the two flights. */
export function newCourseTour(course: RaceCourse, from: ShowPose): CourseTour {
  const { path, cum } = coursePath(course), [sx, sz] = path[0]!
  const show = newShowOff(from, sx, sz, { up: 0, pitch: 0, dist0: 0, dist1: 0, turn: 0 }, TUNING.cine.max) // (the longest glide that fits: newShowOff shortens it to the cap)
  return { vi: course.vi, name: course.name, path, cum, show }
}

/** The camera on the glide at u (0..1): it looks at the point eased along the path, from high behind the way the course goes there (the direction over a window of the path either side, so it turns smoothly at the marks). `groundAt` = the sand's height. */
export function glidePose(t: CourseTour, u: number, groundAt: (x: number, z: number) => number): ShowPose {
  const K = TUNING.races.tour, L = t.cum[t.cum.length - 1]!, s = smooth(u) * L
  const [x, z] = pathAt(t.path, t.cum, s), [x0, z0] = pathAt(t.path, t.cum, s - K.window), [x1, z1] = pathAt(t.path, t.cum, s + K.window)
  const dx = x1 - x0, dz = z1 - z0
  const yaw = Math.hypot(dx, dz) > 1e-6 ? Math.atan2(-dx, -dz) : t.show.yaw0 // (the camera sits at +(sin yaw, cos yaw) from what it looks at: behind = against the way)
  return { x, y: groundAt(x, z) + K.up, z, yaw, pitch: K.pitch, distance: K.distance }
}

/** The camera pose now: still at the start, the flight to the glide's start, the glide, the flight back (from where a Skip left it). */
export function courseTourPose(t: CourseTour, groundAt: (x: number, z: number) => number): ShowPose {
  const s = t.show, ph = introPhase(s)
  if (ph === 'hold') return { ...s.from }
  if (ph === 'in') return flight(s.from, glidePose(t, 0, groundAt), (s.t - s.hold) / s.fly)
  if (ph === 'orbit') return glidePose(t, (s.t - s.hold - s.fly) / s.circle, groundAt)
  const at = s.outAt ?? s.hold + s.fly + s.circle, start = s.outFrom ?? glidePose(t, 1, groundAt)
  return flight(start, s.from, (s.t - at) / Math.max(1e-6, s.length - at))
}
