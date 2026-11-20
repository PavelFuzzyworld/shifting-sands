// Q374 / Q403 / Q475: the vessel the player sails, kept with the world. Every game sails the SAILBOAT (the shipped boat-sail-a at scale 2: carries travellers, no cannons, cannot fight);
// a new game starts DOCKED at the home village in it (Q475 supersedes Q374 piece 1's dinghy start and Q383's start storm). A world saved with the old sand SHIP or the dinghy is moved to the sailboat
// (migratedFrom: the ship). The dinghy and the sand ship stay in the code for the scenes and `?vessel=` (a Standoff needs the ship).
// Pure: no engine, no DOM. The storage calls are in src/mapStore.ts; the drawing and wiring are in src/main.ts.
import { CIVILIANS, DINGHY_CREW, PLAYER_CREW, type CrewMember } from './crew.ts'
import type { CrewPose, HullKind } from './hulls.ts'
import { JOIN_SPOTS } from './stranded.ts'
import { TUNING } from './tuning.ts'

export type Vessel = 'dinghy' | 'sailboat' | 'ship'
export const VESSELS: readonly Vessel[] = ['dinghy', 'sailboat', 'ship']
export const vesselKey = (seed: number): string => `shifting-sands:vessel:v1:seed${seed}`
export const encodeVessel = (v: Vessel): string => JSON.stringify([1, v])
const isVessel = (v: unknown): v is Vessel => v === 'dinghy' || v === 'sailboat' || v === 'ship'
/** The saved vessel, or undefined for nothing / unreadable / another version / an unknown name. */
export function decodeVessel(text: string | null | undefined): Vessel | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    return Array.isArray(a) && a[0] === 1 && isVessel(a[1]) ? a[1] : undefined
  } catch {
    return undefined
  }
}
/** The `?vessel=` URL override for tests and screenshots (never saved): 'dinghy', 'sailboat' or 'ship', anything else is no override. */
export const parseVessel = (v: string | null | undefined): Vessel | undefined => (isVessel(v) ? v : undefined)

/** The vessel a world starts with (Q403, Q475): always the SAILBOAT. The saved sand ship (or a world with a save from before the dinghy), a saved dinghy, and a brand-new world all sail it; `saved` and `worldHasSave` stay in the signature for the callers. */
export const startVessel = (_saved: Vessel | undefined, _worldHasSave: boolean): Vessel => 'sailboat'
/** Does `startVessel` move this player from the sand ship to the sailboat (the old crew then stay behind; main.ts clears them)? */
export const migratedFrom = (saved: Vessel | undefined, worldHasSave: boolean): boolean => saved === 'ship' || (saved === undefined && worldHasSave)

/** A spot where someone stands or sits on the vessel (ship-local metres like the hull table: bow +, side + = starboard, up = the feet / seat above the keel; `yaw` turns from facing the bow). */
export interface Spot { bow: number; side: number; up: number; yaw: number; pose: CrewPose }

/** What a vessel is (Q403): its numbers (from TUNING), what it carries and where people stand. `work` = working spots (the captain's and the hires': 1 / 2 / 3), `seats` = places for travellers, `cargo` = how many travellers it carries (seats; the shared hold, src/sim/hold.ts, limits them and the timber too), `guns` = it can fight (cannons, Standoffs, pirates' notice), `logo` = it has a sail to mark. */
export interface VesselClass {
  id: Vessel
  speed: number
  accel: number
  turn: number
  sink: number
  cameraDistance: number
  /** The hull-table entry the fleet view draws (the dinghy is the row boat, the sailboat is its own hull); the sand ship is its own model. */
  hull?: HullKind
  work: number
  seats: number
  cargo: number
  guns: boolean
  logo: boolean
  /** The crew standing on it by default (the captain first). A hire fills the next working spot (Q403 phase 6). */
  crew: readonly CrewMember[]
  /** The working spots after the captain's (where a hire stands); the sand ship's are its other two crew. */
  hireSpots: readonly Spot[]
  /** Where travellers stand or sit, in the order they come aboard. */
  joinSpots: readonly Spot[]
}

/** The sailboat's spots (boat-sail-a at scale 2: ship-local metres; the boat is 7.5 m long, the deck about 1.7 m up, the mast at bow +1.15). Guesses tuned from the debug screenshots. */
const SAILBOAT_CAPTAIN: Spot = { bow: -3.0, side: 0, up: 1.7, yaw: 0, pose: 'drive' }
const SAILBOAT_HIRE: Spot = { bow: -1.5, side: 0.55, up: 1.75, yaw: 0, pose: 'work' }
const SAILBOAT_SEATS: readonly Spot[] = [
  { bow: -0.2, side: 0.6, up: 1.75, yaw: 0, pose: 'sit' },
  { bow: -0.2, side: -0.6, up: 1.75, yaw: 0, pose: 'sit' },
  { bow: 2.2, side: 0.45, up: 1.8, yaw: 0, pose: 'sit' },
  { bow: 2.2, side: -0.45, up: 1.8, yaw: 0, pose: 'sit' },
]
const asMember = (s: Spot, index: number, model: string): CrewMember => ({ index, model, bow: s.bow, side: s.side, up: s.up, yaw: s.yaw, pose: s.pose })

/** The class of a vessel (read from TUNING at the call). */
export function vesselClass(v: Vessel): VesselClass {
  if (v === 'dinghy') { const D = TUNING.dinghy; return { id: v, speed: D.speed, accel: D.accel, turn: D.turn, sink: 0.2, cameraDistance: D.cameraDistance, hull: 'row', work: 1, seats: 0, cargo: 0, guns: false, logo: false, crew: DINGHY_CREW, hireSpots: [], joinSpots: [] } }
  if (v === 'sailboat') { const B = TUNING.sailboat; return { id: v, speed: B.speed, accel: B.accel, turn: B.turn, sink: B.sink, cameraDistance: B.cameraDistance, hull: 'sailboat', work: 2, seats: SAILBOAT_SEATS.length, cargo: SAILBOAT_SEATS.length, guns: false, logo: true, crew: [asMember(SAILBOAT_CAPTAIN, 0, CIVILIANS[2]!)], hireSpots: [SAILBOAT_HIRE], joinSpots: SAILBOAT_SEATS } }
  const T = TUNING.ship
  return { id: v, speed: T.motorSpeed[T.motorSpeed.length - 1]!, accel: T.throttleAccel, turn: T.turnRate, sink: T.sink, cameraDistance: TUNING.camera.distance, work: PLAYER_CREW.length, seats: JOIN_SPOTS.length, cargo: JOIN_SPOTS.length, guns: true, logo: true, crew: PLAYER_CREW, hireSpots: PLAYER_CREW.slice(1).map((m) => ({ bow: m.bow, side: m.side, up: m.up, yaw: m.yaw, pose: m.pose })), joinSpots: JOIN_SPOTS }
}
