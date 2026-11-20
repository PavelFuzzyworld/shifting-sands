// Crews (Q274 slice 1): the little people on the vessels. For a vessel (hull kind + id + world seed) `crewOf` lists who is aboard: which character model, where (ship-local metres,
// from the hull table's `crew`), which pose; `crewAnimation` is the pure clip a member plays at time t (deterministic from the key and the time: no random state), `crewPlacement` is
// the member's world position and rotation (follows the vessel's heading, pitch and roll, same math as the lanterns: shipLanterns.ts shipPoint). The player's ship has its own fixed crew of three.
// Pure: no engine, no DOM; the view is src/render/characters.ts.
import { HULLS, type CrewPose, type HullKind } from './hulls.ts'
import { shipPoint, type ShipPose } from './shipLanterns.ts'

/** Catalog-style names of the character models (public/assets/models/chars/<name>.glb): the civilians; the worker and the knight are for the deck hands and the player's crew. */
export const CIVILIANS: readonly string[] = ['chars/character-male-a', 'chars/character-male-b', 'chars/character-male-c', 'chars/character-male-d', 'chars/character-male-e', 'chars/character-male-f', 'chars/character-female-a', 'chars/character-female-b', 'chars/character-female-c', 'chars/character-female-d']
export const WORKER = 'chars/character-worker'
export const KNIGHT = 'chars/character-knight'
export const SWORD = 'chars/weapon-sword'
/** Q483: the guards' spear (Mini Characters weapon-spear, CC0): held upright with a flame at its tip, a fire torch. */
export const SPEAR = 'chars/weapon-spear'
/** What the villagers carry in the hand (Q292): the garden's pumpkin and carrot (src/sim/gardens.ts `harvestModel`) and the crate the docker loads onto a berthed ship. Loaded by the character view, hung on the arm. */
export const HELD_MODELS: readonly string[] = ['nature-crop_pumpkin', 'nature-crop_carrot', 'crate', 'tool-shovel']
/** Every character model file the game loads (characters, then the sword and the held things). */
export const CHARACTER_FILES: readonly string[] = [...CIVILIANS, WORKER, KNIGHT, SWORD, SPEAR, ...HELD_MODELS]

export interface CrewMember {
  /** Index in the vessel's crew list (with the vessel's key it keys the member's timing and look). */
  index: number
  model: string
  bow: number
  side: number
  up: number
  /** Turn from facing the bow (rad). */
  yaw: number
  pose: CrewPose
  /** The player's sword-bearer: holds the sword and swings it when the ship is hit. */
  sword?: boolean
}

const hashOf = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  h ^= h >>> 13
  return h >>> 0
}
/** A number in [0, 1) that depends only on the key. */
export const unit = (key: string): number => hashOf(key) / 4294967296

/** The crew of a vessel: its hull's `crew` spots, one member each with a character picked from the key (deck hands of the cargo ships and tugs are workers). Deterministic. */
export function crewOf(hull: HullKind, id: number | string, seed: number): CrewMember[] {
  const h = HULLS[hull]
  const workers = hull === 'cargoA' || hull === 'cargoB' || hull === 'tug' || hull === 'tow'
  return h.crew.map((c, index) => {
    const pick = hashOf(`crew:${seed}:${id}:${index}`)
    const model = workers && c.pose === 'work' ? WORKER : CIVILIANS[pick % CIVILIANS.length]!
    return { index, model, bow: c.bow, side: c.side, up: c.up, yaw: c.yaw ?? 0, pose: c.pose }
  })
}

/** The player's three: the helmsman at the starboard side of the stern castle, the sword-bearer to port of him, a deck hand at the castle's front edge (ship-medium, ship-local metres: the castle floor is 3.5 m up from bow -5.2 to -2.4 and 1.7 m each side, the mainmast stands at bow -4.0 and the stern lantern on the centre line at -5.0, so they keep to the sides; all three show from the camera behind the ship). */
export const PLAYER_CREW: readonly CrewMember[] = [
  { index: 0, model: CIVILIANS[2]!, bow: -4.7, side: 1.05, up: 3.5, yaw: 0, pose: 'drive' },
  { index: 1, model: WORKER, bow: -2.9, side: 0.4, up: 3.5, yaw: 0, pose: 'work' },
  { index: 2, model: KNIGHT, bow: -4.7, side: -1.05, up: 3.5, yaw: 0, pose: 'idle', sword: true },
]

/** Q497: the models of the player's crew by index: the three fixed crew, then the large ship's fourth (a deck hand). Scattered crew (src/sim/scatter.ts) and the names keep these looks on every ship. */
export const LARGE_CREW_MODEL = CIVILIANS[6]!
export const CREW_MODELS: readonly string[] = [...PLAYER_CREW.map((m) => m.model), LARGE_CREW_MODEL]

/** The player in the dinghy (Q374): one rower, sitting where the row boat's hull table puts its crew (the helmsman's character, so the player looks the same in either vessel). */
export const DINGHY_CREW: readonly CrewMember[] = HULLS.row.crew.slice(0, 1).map((c, index) => ({ index, model: CIVILIANS[2]!, bow: c.bow, side: c.side, up: c.up, yaw: c.yaw ?? 0, pose: c.pose }))

/** The clips a vessel's crew can play (all exist in every character glb). Villagers also use 'walk', and stranded travellers (src/sim/stranded.ts) use 'jump' and 'walk'; both exist in every glb too but are not part of this validated list. */
export const CREW_CLIPS: readonly string[] = ['idle', 'sit', 'drive', 'interact-right', 'pick-up', 'emote-yes', 'holding-right', 'attack-melee-right']

export interface CrewClip { name: string; loop: boolean }

/** Seconds in one cycle of the action timer, and how long the actions last in it (interact-right is 0.67 s long, pick-up 0.33 s, emote-yes 0.67 s: each is played as whole loops). */
const CYCLE = 11
const ACTIONS: Record<'work' | 'fish' | 'chat', readonly { from: number; len: number; clip: string }[]> = {
  work: [{ from: 0, len: 2.0, clip: 'interact-right' }, { from: 4.5, len: 1.0, clip: 'pick-up' }, { from: 7.5, len: 1.35, clip: 'interact-right' }],
  fish: [{ from: 0, len: 1.35, clip: 'interact-right' }],
  chat: [{ from: 0, len: 1.35, clip: 'emote-yes' }],
}

/** The clip member `m` of vessel `id` plays at time `t` (seconds; `swinging`: the sword-bearer is mid swing): seated poses hold; the others stand idle and, on a timer that differs per member, do their action. */
export function crewAnimation(m: CrewMember, id: number | string, t: number, swinging = false): CrewClip {
  if (m.sword && swinging) return { name: 'attack-melee-right', loop: false }
  switch (m.pose) {
    case 'sit': return { name: 'sit', loop: true }
    case 'drive': return { name: 'drive', loop: true }
    case 'idle': return { name: m.sword ? 'holding-right' : 'idle', loop: true }
    default: return actionClip(m.pose, `anim:${id}:${m.index}`, t)
  }
}

/** The clip of a worker, fisher or chatter at time `t`: the cycle of standing idle and doing the action, offset per `key` so people are out of step. Pure. */
export function actionClip(kind: 'work' | 'fish' | 'chat', key: string, t: number): CrewClip {
  const phase = (((t + unit(key) * CYCLE) % CYCLE) + CYCLE) % CYCLE
  for (const a of ACTIONS[kind]) if (phase >= a.from && phase < a.from + a.len) return { name: a.clip, loop: true }
  return { name: 'idle', loop: true }
}

export interface CrewPlacement { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number }

/**
 * Where a member is in the world and how it is turned (engine Euler angles, like the hull: rotation3D = (rotX, rotY, rotZ)). The position is the ship's rigid transform of the local spot
 * (shipPoint). The rotation is the ship's tilt turned by the member's own yaw: the engine's Euler order is Ry * Rx * Rz, so for the small pitch and roll of a boat
 * ship * Ry(yaw) = Ry(heading + PI + yaw) with the tilt (-pitch about X, roll about Z) rotated by -yaw.
 */
export function crewPlacement(p: ShipPose, m: Pick<CrewMember, 'bow' | 'side' | 'up' | 'yaw'>): CrewPlacement {
  const pos = shipPoint(p, m.bow, m.side, m.up), c = Math.cos(m.yaw), s = Math.sin(m.yaw)
  return { x: pos.x, y: pos.y, z: pos.z, rotX: -p.pitch * c - p.roll * s, rotY: p.heading + Math.PI + m.yaw, rotZ: -p.pitch * s + p.roll * c }
}
