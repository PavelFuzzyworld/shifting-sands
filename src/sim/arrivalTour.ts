// Q375 (Pavel, 2026-11-17: "when arriving at a new village, do a cinematic, where the village is shown from a few angles, and big white letters
// say the village name"): the first arrival at a village plays a short letterboxed tour: three camera shots of the village, each a slow drift,
// with hard cuts between them, and the village's name in big white letters over it. Pure: no engine. src/main.ts sets the orbit camera's
// target and yaw / pitch / distance from `tourPose` each frame (the camera's yaw convention: the camera sits in direction (sin yaw, cos yaw)
// from its target, see src/sim/dockCamera.ts) and draws the title with `titleAlpha`. The whole tour fits TUNING.cine.max.

import { TUNING } from './tuning.ts'

export interface TourShot {
  /** What the camera looks at (world x, z; y = metres above the ground there). */
  x: number; z: number; up: number
  /** Camera direction from the target at the shot's start (yaw, see above), how far it drifts round over the shot (rad), pitch and distance (start -> end: a slow dolly). */
  yaw: number; drift: number; pitch: number; dist0: number; dist1: number
}

export interface ArrivalTour {
  vi: number
  name: string
  shots: TourShot[]
  /** Seconds per shot, seconds since the start, the whole length. */
  shotLen: number
  t: number
  length: number
}

/** The village's size (metres) the shots are framed by: the larger half-extent of its path grid's box, at least 30. */
export const villageReach = (b: { aMin: number; aMax: number; bMin: number; bMax: number }): number =>
  Math.max(30, (b.aMax - b.aMin) / 2, (b.bMax - b.bMin) / 2)

/** Builds the tour of village `vi`: centre (cx, cz), `harbor` the unit vector out through its gate, `reach` its size (villageReach).
 *  Shot 1: high and wide from the harbor side (the gate and docks in front); shot 2: low from one flank, closer; shot 3: high from the
 *  land side, pulling back. */
export function newArrivalTour(vi: number, name: string, v: { cx: number; cz: number; harbor: readonly [number, number] }, reach: number): ArrivalTour {
  const front = Math.atan2(v.harbor[0], v.harbor[1]) // the yaw that puts the camera out on the harbor side
  const r = reach
  const shots: TourShot[] = [
    { x: v.cx, z: v.cz, up: 4, yaw: front - 0.35, drift: 0.3, pitch: 0.42, dist0: r * 2.5, dist1: r * 2.1 },
    { x: v.cx, z: v.cz, up: 6, yaw: front + Math.PI / 2 + 0.2, drift: 0.25, pitch: 0.16, dist0: r * 1.7, dist1: r * 1.5 },
    { x: v.cx, z: v.cz, up: 2, yaw: front + Math.PI - 0.3, drift: -0.2, pitch: 0.75, dist0: r * 1.8, dist1: r * 2.5 },
  ]
  const length = Math.min(TUNING.cine.max, TUNING.arrival.seconds)
  return { vi, name, shots, shotLen: length / shots.length, t: 0, length }
}

/** Advances the tour; `skip` ends it at once. */
export function stepTour(tour: ArrivalTour, dt: number, skip: boolean): { done: boolean } {
  tour.t = skip ? tour.length : Math.min(tour.length, tour.t + dt)
  return { done: tour.t >= tour.length }
}

/** Which shot is on (index) and how far into it (0..1). */
export function tourShot(tour: ArrivalTour): { i: number; u: number } {
  const i = Math.min(tour.shots.length - 1, Math.floor(tour.t / tour.shotLen))
  return { i, u: Math.min(1, (tour.t - i * tour.shotLen) / tour.shotLen) }
}

/** The camera pose now: target (x, z, up) and yaw / pitch / distance. Eased within a shot; a hard cut between shots. */
export function tourPose(tour: ArrivalTour): { x: number; z: number; up: number; yaw: number; pitch: number; distance: number; cut: boolean } {
  const { i, u } = tourShot(tour)
  const s = tour.shots[i]!
  const e = u * u * (3 - 2 * u) * 0.5 + u * 0.5 // half eased, half linear: it never stands still
  const prev = tour.t - 1 / 60
  const cut = i > 0 && prev >= 0 && Math.floor(prev / tour.shotLen) < i
  return { x: s.x, z: s.z, up: s.up, yaw: s.yaw + s.drift * e, pitch: s.pitch, distance: s.dist0 + (s.dist1 - s.dist0) * e, cut }
}

/** The title's opacity (0..1): fades in over the first second, holds, fades out over the last 0.8 s. */
export function titleAlpha(tour: { t: number; length: number }): number { // (also the first-sighting scenes', Q536)
  const t = tour.t, L = tour.length
  return Math.max(0, Math.min(1, (t - 0.3) / 0.7, (L - t) / 0.8))
}
