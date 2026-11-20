// Villager spots (Q274 slice 0): the named places in a village where people sleep, work, wait, sit or trade. The village
// layout builds the spots, the dressing adds more, the villager schedules (src/sim/villagers.ts) pick among them. Also the
// raised platforms every village structure stands on (Q290: `platformAt`).
import type { Collider } from './collision.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import type { Placed } from './village.ts'
import type { VillageSpec } from './villageSpec.ts'

export type SpotKind = 'door' | 'stall' | 'customer' | 'cargo' | 'pierEnd' | 'bench' | 'plaza' | 'gate' | 'shore' | 'mat' | 'plot'

/** A raised platform's deck (Q290): walkers rise onto it at its edge (`groundAt`, villagers.ts). Its half sizes are along the model's own axes (the platform is turned by `yaw`), `y` is the deck top. */
export interface Deck {
  x: number
  z: number
  yaw: number
  hx: number
  hz: number
  y: number
}

/** The Kenney pirate kit's structure-platform: a raised deck on legs (the deck top is at 0.7 m of its 0.928 m box; its rail rises to 0.928). Its footprint at scale 1 is 2.5 x 2.513 m. */
export const PLATFORM_MODEL = 'structure-platform'
export const DECK_TOP = 0.7
const PLATFORM_HALF_X = 1.25, PLATFORM_HALF_Z = 1.2565
/** Scale per structure: the platform's half sizes cover the structure's footprint plus a margin (a house's door spot lies on the deck). */
export const HOUSE_SCALE = 1.4 // 3.5 m square under a 2.5 m house, set 0.3 m toward its door (a porch): the deck edge is 2.05 m from the house centre on the door side (0.3 + 1.75) and 1.45 m at the back
export const STALL_SCALE = 1.56 // 3.9 m square under the 3.5 m awning (its keeper stands on the deck)

/** Q486: the torch on a spear (Mini Characters `weapon-spear`, CC0) stuck upright in the ground, a deck or a stall's floor: its scale, its height (m) and the fire point that puts the flame (0.4 m over the point) on its tip. The quay's, the stalls' and the garden gate's lights are such torches. */
export const SPEAR_MODEL = 'chars/weapon-spear'
export const SPEAR_SCALE = 3
export const spearHeight = (): number => (MODEL_FOOTPRINTS[SPEAR_MODEL]?.size[1] ?? 0.6) * SPEAR_SCALE
export const spearFirePoint = (floor: number): number => floor + spearHeight() - 0.3

/** The corner tower's stack from the bottom (the middles may be plain or windowed: both are 2 m; Q483): the height of the whole is where the pennant goes. */
export const CORNER_STACK: readonly string[] = ['tower-base', 'tower-middle', 'tower-middle', 'tower-middle', 'tower-top']

/** The unit local direction from the middle of a village's corners out through corner `i` (the way its tower looks out; the pennant and the guard stand toward it). */
export function cornerOut(corners: readonly (readonly [number, number])[], i: number): [number, number] {
  const n = corners.length || 1, ma = corners.reduce((s, c) => s + c[0], 0) / n, mb = corners.reduce((s, c) => s + c[1], 0) / n
  const c = corners[i] ?? [0, 0], da = c[0] - ma, db = c[1] - mb, d = Math.hypot(da, db) || 1
  return [da / d, db / d]
}

/** Local frame point to world [x, z]. */
export type AtFn = (a: number, b: number) => [number, number]

/** The platform under a structure at local (a, b), turned by `yaw` like the structure, its base on the pad at y0: the placement (the village appends it to its placements) and its deck. */
export function platformAt(at: AtFn, a: number, b: number, scale: number, yaw: number, y0: number): { placement: Placed; deck: Deck } {
  const [x, z] = at(a, b)
  const hx = PLATFORM_HALF_X * scale, hz = PLATFORM_HALF_Z * scale
  return { placement: { model: PLATFORM_MODEL, x, y: y0, z, yaw, scale }, deck: { x, z, yaw, hx, hz, y: y0 + DECK_TOP * scale } }
}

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
  /** For a 'plot' (Q292): the index of its cell in the village's garden. */
  plot?: number
}

/** What the dressing sees of the village so far (all in the village's local frame via `at(a, b)` -> world [x, z]). */
export interface DressCtx {
  seed: number
  /** The village's spec (Q300): its corner towers (pennants), plaza, stall cap, front and wall polygon. */
  spec: VillageSpec
  at: (a: number, b: number) => [number, number]
  y0: number
  pierTop: number
  alongA: number
  alongB: number
  /** Local (a, b) of each house. */
  housePos: readonly [number, number][]
  /** How many floor mats the dressing lays (Q291): the people the houses' beds do not take. */
  mats: number
  /** The unused house slots (local a, b): room for stalls. */
  freeSlots: readonly [number, number][]
  /** The garden fence's circles (Q303): a stall whose keeper or customer place would lie against them is skipped. */
  gardenFence?: readonly { x: number; z: number; r: number }[]
  /** Every collider the village has so far. */
  colliders: readonly Collider[]
  /** The decks of the houses and stalls (the dressing's own stalls come on top). */
  decks: readonly Deck[]
}

export interface Dressing {
  placements: Placed[]
  colliders: Collider[]
  lanterns: { x: number; y: number; z: number }[]
  spots: Spot[]
  /** The market stalls' platforms (Q290). */
  decks: Deck[]
  /** The floor mats round the camp fire (Q291): where, the yaw of the model (its long axis, model Z, runs along (sin yaw, cos yaw)) and the index in `spots` of the mat's 'mat' spot. */
  mats: { x: number; y: number; z: number; yaw: number; spot: number }[]
}

/** Engine rotY of a character facing world direction (dx, dz). */
export const faceOf = (dx: number, dz: number): number => Math.atan2(dx, dz)
