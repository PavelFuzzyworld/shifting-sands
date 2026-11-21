// Q536 (Pavel, 2026-11-21: "the introduction animations are good, but let's add to them: for the first time noticing a pirate, 'You've just seen a pirate ship'; for trains, 'You've just discovered sand train ...'"):
// the short letterboxed scene of a FIRST sighting of a pirate ship or a train: one shot of the thing, the camera drifting slowly round it, and its title in big white letters (the title's fade is
// `titleAlpha`, src/sim/arrivalTour.ts, the same as the village tour's). Unlike a village a ship or a train MOVES, so the pose is given the target's position each frame. Pure: no engine.
// src/main.ts (startSight / stepSight_) owns the camera, the letterbox and the queue. The camera sits in direction (sin yaw, cos yaw) from its target (src/sim/dockCamera.ts); a vessel's forward is (-sin h, -cos h).
import { TUNING } from './tuning.ts'

export type SightKind = 'pirate' | 'train'

export interface SightScene {
  kind: SightKind
  /** The pirate's id or the train's index: what the scene follows (main.ts looks its position up each frame). */
  id: number
  t: number
  length: number
  /** The shot: metres above the ground the camera looks at, the yaw it starts at and drifts by (rad), the pitch and the dolly (start -> end distance). */
  up: number; yaw0: number; drift: number; pitch: number; dist0: number; dist1: number
}

/** The scene for `kind` thing `id` heading `heading`: seen from the bow quarter (the thing coming at you), a slow orbit and a slow dolly in. A train is long, so the camera is farther. */
export function newSightScene(kind: SightKind, id: number, heading: number): SightScene {
  const train = kind === 'train', length = Math.min(TUNING.cine.max, TUNING.arrival.sightSeconds)
  return { kind, id, t: 0, length, up: train ? 5 : 4, yaw0: heading + Math.PI + (train ? 0.9 : 0.7), drift: train ? -0.35 : -0.45, pitch: train ? 0.3 : 0.26, dist0: train ? 120 : 44, dist1: train ? 95 : 34 }
}

/** Advances the scene; `skip` ends it at once. */
export function stepSightScene(s: SightScene, dt: number, skip: boolean): { done: boolean } {
  s.t = skip ? s.length : Math.min(s.length, s.t + dt)
  return { done: s.t >= s.length }
}

/** The camera pose now, looking at (x, z) (the thing's place this frame): target height above the ground, yaw, pitch, distance. Half eased, half linear: never still. */
export function sightPose(s: SightScene): { up: number; yaw: number; pitch: number; distance: number } {
  const u = Math.min(1, s.t / s.length), e = u * u * (3 - 2 * u) * 0.5 + u * 0.5
  return { up: s.up, yaw: s.yaw0 + s.drift * e, pitch: s.pitch, distance: s.dist0 + (s.dist1 - s.dist0) * e }
}
