// Villager spots (Q274 slice 0): the named places in a village where people sleep, work, wait, sit or trade. Types only; the
// village layout builds the spots, the dressing adds more, the villager schedules (src/sim/villagers.ts) pick among them.
import type { Collider } from './collision.ts'
import type { Placed } from './village.ts'

export type SpotKind = 'door' | 'stall' | 'customer' | 'cargo' | 'pierEnd' | 'bench' | 'plaza' | 'gate' | 'shore'

export interface Spot {
  /** Index in `Village.spots` (unique within a village). */
  id: number
  kind: SpotKind
  /** World position; y is the ground height there (the pad, or the pier top for 'pierEnd'). */
  x: number
  z: number
  y: number
  /** Engine rotY (rad) of a character facing the spot's direction: atan2(dx, dz) of the world facing vector. */
  face: number
  /** For a 'door': the index of its house. */
  house?: number
}

/** What the dressing sees of the village so far (all in the village's local frame via `at(a, b)` -> world [x, z]). */
export interface DressCtx {
  seed: number
  at: (a: number, b: number) => [number, number]
  y0: number
  pierTop: number
  alongA: number
  alongB: number
  /** Local (a, b) of each house. */
  housePos: readonly [number, number][]
  /** The unused house slots (local a, b): room for stalls. */
  freeSlots: readonly [number, number][]
  /** Every collider the village has so far. */
  colliders: readonly Collider[]
}

export interface Dressing {
  placements: Placed[]
  colliders: Collider[]
  lanterns: { x: number; y: number; z: number }[]
  spots: Spot[]
}

/** Engine rotY of a character facing world direction (dx, dz). */
export const faceOf = (dx: number, dz: number): number => Math.atan2(dx, dz)
