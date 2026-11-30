// Q536 (Pavel, 2026-11-21: "the introduction animations are good, but let's add to them: for the first time noticing a pirate, 'You've just seen a pirate ship'; for trains, 'You've just discovered sand train ...'"):
// the short letterboxed scene of a FIRST sighting of a pirate ship or a train, with its title in big white letters. Q620 (Pavel, 2026-11-22): the same shape as the village tour (`ShowOff`,
// src/sim/arrivalTour.ts): from the player's view, time frozen, the camera flies to the thing, circles it, flies back. The time is frozen, so the thing stands still, but main.ts still looks
// its place up each frame (and ends the scene when it is gone). Pure: no engine. src/main.ts (startSight / stepSight_) owns the camera, the letterbox and the queue.
import { newShowOff, type OrbitSpec, type ShowOff, type ShowPose } from './arrivalTour.ts'
import { TUNING } from './tuning.ts'

/** Q768: 'storm' = the perpetual south-west storm lifting once both lighthouses are lit (its place is a point on the pirate line; `id` unused). */
/** Q772 S1: 'base' = the pirate base seen for the first time (its middle; `id` unused). */
export type SightKind = 'pirate' | 'train' | 'storm' | 'named' | 'base'

export interface SightScene {
  kind: SightKind
  /** The pirate's id (a named ship's band id too, Q771: the title is its name) or the train's index: what the scene follows (main.ts looks its position up each frame). */
  id: number
  show: ShowOff
}

/** How a `kind` thing is circled: a train is long, so the camera stands farther back. */
export const sightOrbit = (kind: SightKind): OrbitSpec => (kind === 'storm'
  ? { up: 30, pitch: 0.3, dist0: 170, dist1: 150, turn: 0.12 } // (high and far back, a short sweep that stays on the player's side of the line: the wall is drawn only from outside the region)
  : kind === 'base'
  ? { up: 16, pitch: 0.24, dist0: 120, dist1: 96, turn: TUNING.arrival.sightTurn } // (the keep is 27 m tall and the wall 28 m across: far enough back to see it whole)
  : kind === 'train'
  ? { up: 5, pitch: 0.3, dist0: 120, dist1: 95, turn: TUNING.arrival.sightTurn }
  : { up: 4, pitch: 0.26, dist0: 44, dist1: 34, turn: TUNING.arrival.sightTurn })

/** The scene for `kind` thing `id` at (x, z), from the player's view `from`. */
export function newSightScene(kind: SightKind, id: number, x: number, z: number, from: ShowPose): SightScene {
  return { kind, id, show: newShowOff(from, x, z, sightOrbit(kind), TUNING.arrival.sightSeconds) }
}
