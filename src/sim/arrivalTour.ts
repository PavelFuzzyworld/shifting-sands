// Q375 (Pavel, 2026-11-17: "when arriving at a new village, do a cinematic, where the village is shown from a few angles, and big white letters
// say the village name"): the first arrival at a village plays a short letterboxed scene with the village's name in big white letters.
// Q620 (Pavel, 2026-11-22): every INTRODUCTION scene (this tour, and the first pirate / first train sighting, src/sim/sightScene.ts) has ONE shape,
// the `ShowOff` path below: it starts from the player's own view, the time is frozen and the bars come in ('hold'), the camera flies to the
// thing ('in'), circles it while the title shows ('orbit'), flies back to exactly where it was ('out'); then the time runs again and the bars go.
// Pure: no engine. src/main.ts sets the orbit camera's target and yaw / pitch / distance from `introPose` each frame (the camera's yaw convention:
// the camera sits in direction (sin yaw cos pitch, sin pitch, cos yaw cos pitch) from its pivot, see src/sim/dockCamera.ts) and draws the title
// with `introTitleAlpha`. The whole scene fits TUNING.cine.max.

import { TUNING } from './tuning.ts'

/** A camera pose: what it looks at (world x, y, z: the camera target, the pivot less the engine's pivotOffset) and the pole (yaw, pitch, distance). */
export interface ShowPose { x: number; y: number; z: number; yaw: number; pitch: number; distance: number }

/** How a thing is circled: metres above the ground the camera looks at, the pitch, the distance at the orbit's start and end (a slow dolly), and how far round it goes (turns, 1 = a full circle). */
export interface OrbitSpec { up: number; pitch: number; dist0: number; dist1: number; turn: number }

export type IntroPhase = 'hold' | 'in' | 'orbit' | 'out'

export interface ShowOff {
  /** The player's view when it started: where the camera flies back to. */
  from: ShowPose
  orbit: OrbitSpec
  /** The orbit's start direction (rad): from the thing toward where the player's camera was, so the flight in goes straight at it. */
  yaw0: number
  /** Seconds since the start; the phases' lengths; the whole length. */
  t: number
  hold: number; fly: number; circle: number; back: number
  length: number
  /** Set by a Skip in the flight in or the orbit: the pose the flight back starts from (where the camera was then), and when that flight starts. */
  outFrom?: ShowPose
  outAt?: number
}

const TAU = Math.PI * 2
const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }
/** The shortest signed turn from angle a to angle b. */
const angleTo = (a: number, b: number): number => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d }

/** Blends pose a toward pose b (k 0..1): the target in a straight line, the yaw the short way round, the distance geometrically (a 15 m pole to a 90 m one feels even). */
export function blendShowPose(a: ShowPose, b: ShowPose, k: number): ShowPose {
  return {
    x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k,
    yaw: a.yaw + angleTo(a.yaw, b.yaw) * k, pitch: a.pitch + (b.pitch - a.pitch) * k,
    distance: Math.exp(Math.log(Math.max(0.1, a.distance)) * (1 - k) + Math.log(Math.max(0.1, b.distance)) * k),
  }
}

/** A new introduction scene from the player's view `from` to the thing at (tx, tz), circled as `orbit` says for `circle` seconds (shortened so the whole fits TUNING.cine.max). */
export function newShowOff(from: ShowPose, tx: number, tz: number, orbit: OrbitSpec, circle: number): ShowOff {
  const A = TUNING.arrival, hold = TUNING.dock.barSeconds // (the bars come in while the view holds still)
  const camX = from.x + Math.sin(from.yaw) * Math.cos(from.pitch) * from.distance, camZ = from.z + Math.cos(from.yaw) * Math.cos(from.pitch) * from.distance
  const dx = camX - tx, dz = camZ - tz
  const yaw0 = Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : from.yaw
  const c = Math.max(1, Math.min(circle, TUNING.cine.max - hold - A.flyIn - A.flyOut))
  return { from: { ...from }, orbit: { ...orbit }, yaw0, t: 0, hold, fly: A.flyIn, circle: c, back: A.flyOut, length: hold + A.flyIn + c + A.flyOut }
}

/** The phase now. */
export function introPhase(s: ShowOff): IntroPhase {
  if (s.outAt !== undefined && s.t >= s.outAt) return 'out'
  if (s.t < s.hold) return 'hold'
  if (s.t < s.hold + s.fly) return 'in'
  if (s.t < s.hold + s.fly + s.circle) return 'orbit'
  return 'out'
}

/** The orbit's pose at u (0..1 of the orbit) round the thing at (tx, ty, tz); ty = the ground there (the orbit's `up` is added). Eased in and out: it settles at both ends. */
function orbitPose(s: ShowOff, u: number, tx: number, ty: number, tz: number): ShowPose {
  const e = smooth(u), o = s.orbit
  return { x: tx, y: ty + o.up, z: tz, yaw: s.yaw0 + o.turn * TAU * e, pitch: o.pitch, distance: o.dist0 + (o.dist1 - o.dist0) * e }
}

/** The camera pose now, the thing at (tx, tz) with the ground ty under it. */
export function introPose(s: ShowOff, tx: number, ty: number, tz: number): ShowPose {
  const ph = introPhase(s)
  if (ph === 'hold') return { ...s.from }
  if (ph === 'in') return flight(s.from, orbitPose(s, 0, tx, ty, tz), (s.t - s.hold) / s.fly)
  if (ph === 'orbit') return orbitPose(s, (s.t - s.hold - s.fly) / s.circle, tx, ty, tz)
  const at = s.outAt ?? s.hold + s.fly + s.circle, start = s.outFrom ?? orbitPose(s, 1, tx, ty, tz)
  return flight(start, s.from, (s.t - at) / Math.max(1e-6, s.length - at))
}

/** A flight from a to b at u (0..1), eased, rising in an arc over the middle (TUNING.arrival.flyArc x the ground covered) so it passes over the dunes instead of skimming them. */
export function flight(a: ShowPose, b: ShowPose, u: number): ShowPose {
  const k = smooth(u), p = blendShowPose(a, b, k)
  p.y += TUNING.arrival.flyArc * Math.hypot(b.x - a.x, b.z - a.z) * 4 * k * (1 - k)
  return p
}

/** Advances the scene `dt` s. Skip: while the view still holds, it ends at once (the camera never left); in the flight in or the orbit, the camera flies back from where it is now
 *  (`now`, the pose shown this frame); in the flight back, it ends at once. */
export function stepIntro(s: ShowOff, dt: number, skip: boolean, now?: ShowPose): { done: boolean } {
  if (skip) {
    const ph = introPhase(s)
    if (ph === 'hold' || ph === 'out' || !now) s.t = s.length
    else { s.outFrom = { ...now }; s.outAt = s.t; s.length = s.t + s.back }
  } else s.t = Math.min(s.length, s.t + dt)
  return { done: s.t >= s.length }
}

/** The title's opacity (0..1) over the orbit only: it fades in after the flight in, holds, fades out before the flight back (titleAlpha over the orbit's time); none after a Skip. */
export function introTitleAlpha(s: ShowOff): number {
  if (s.outAt !== undefined) return 0
  return titleAlpha({ t: s.t - s.hold - s.fly, length: s.circle })
}

export interface ArrivalTour {
  vi: number
  name: string
  show: ShowOff
}

/** The village's size (metres) the shots are framed by: the larger half-extent of its path grid's box, at least 30. */
export const villageReach = (b: { aMin: number; aMax: number; bMin: number; bMax: number }): number =>
  Math.max(30, (b.aMax - b.aMin) / 2, (b.bMax - b.bMin) / 2)

/** How village `vi` is circled: from high up, far enough to see the whole village (`reach`, villageReach), dollying in a little. */
export const villageOrbit = (reach: number): OrbitSpec => ({ up: 4, pitch: 0.45, dist0: reach * 2.3, dist1: reach * 1.9, turn: TUNING.arrival.villageTurn })

/** Builds the tour of village `vi` (its centre cx, cz; `reach` its size) from the player's view `from`. */
export function newArrivalTour(vi: number, name: string, v: { cx: number; cz: number }, reach: number, from: ShowPose): ArrivalTour {
  return { vi, name, show: newShowOff(from, v.cx, v.cz, villageOrbit(reach), TUNING.arrival.villageSeconds) }
}

/** The title's opacity (0..1): fades in over the first second, holds, fades out over the last 0.8 s. */
export function titleAlpha(tour: { t: number; length: number }): number {
  const t = tour.t, L = tour.length
  return Math.max(0, Math.min(1, (t - 0.3) / 0.7, (L - t) / 0.8))
}
