// Q374 piece 1 (Pavel, 2026-11-17: "as an earlier piece, just start with the dinghy"): the vessel the player sails, kept with the world. A new game starts in
// the DINGHY (a row boat, slow, one rower) at dusk, out on the sand in sight of the home village's lights. Q403: the home village's vessel is the SAILBOAT (the shipped boat-sail-a at scale 2:
// carries travellers, no cannons, cannot fight); a world saved with the old sand SHIP is moved to the sailboat (migratedFrom). The sand ship stays in the code for the scenes and `?vessel=ship` (a Standoff needs it).
// Pure: no engine, no DOM. The storage calls are in src/mapStore.ts; the drawing and wiring are in src/main.ts.
import { nearby, type Collider } from './collision.ts'
import { CIVILIANS, DINGHY_CREW, PLAYER_CREW, type CrewMember } from './crew.ts'
import { forestNear } from './forests.ts'
import type { CrewPose, HullKind } from './hulls.ts'
import { outcropNear } from './outcrops.ts'
import { layoutTile } from './props.ts'
import { riftNear } from './rifts.ts'
import { JOIN_SPOTS } from './stranded.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import type { World } from './world.ts'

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

/** The vessel a world starts with (Q403): the saved one; the old sand ship (saved, or a world with a save from before the dinghy) becomes the SAILBOAT; else (a brand-new world) the dinghy. */
export const startVessel = (saved: Vessel | undefined, worldHasSave: boolean): Vessel => (saved === 'ship' || (saved === undefined && worldHasSave) ? 'sailboat' : saved ?? 'dinghy')
/** Does `startVessel` move this player from the sand ship to the sailboat (the old crew then stay behind; main.ts clears them)? */
export const migratedFrom = (saved: Vessel | undefined, worldHasSave: boolean): boolean => saved === 'ship' || (saved === undefined && worldHasSave)

/** A spot where someone stands or sits on the vessel (ship-local metres like the hull table: bow +, side + = starboard, up = the feet / seat above the keel; `yaw` turns from facing the bow). */
export interface Spot { bow: number; side: number; up: number; yaw: number; pose: CrewPose }

/** What a vessel is (Q403): its numbers (from TUNING), what it carries and where people stand. `work` = working spots (the captain's and the hires': 1 / 2 / 3), `seats` = places for travellers, `cargo` = how many travellers it carries, `timberMax` = timber it can load, `guns` = it can fight (cannons, Standoffs, pirates' notice), `logo` = it has a sail to mark. */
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
  timberMax: number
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
  if (v === 'dinghy') { const D = TUNING.dinghy; return { id: v, speed: D.speed, accel: D.accel, turn: D.turn, sink: 0.2, cameraDistance: D.cameraDistance, hull: 'row', work: 1, seats: 0, cargo: 0, timberMax: 0, guns: false, logo: false, crew: DINGHY_CREW, hireSpots: [], joinSpots: [] } }
  if (v === 'sailboat') { const B = TUNING.sailboat; return { id: v, speed: B.speed, accel: B.accel, turn: B.turn, sink: B.sink, cameraDistance: B.cameraDistance, hull: 'sailboat', work: 2, seats: SAILBOAT_SEATS.length, cargo: SAILBOAT_SEATS.length, timberMax: 2, guns: false, logo: true, crew: [asMember(SAILBOAT_CAPTAIN, 0, CIVILIANS[2]!)], hireSpots: [SAILBOAT_HIRE], joinSpots: SAILBOAT_SEATS } }
  const T = TUNING.ship
  return { id: v, speed: T.motorSpeed[T.motorSpeed.length - 1]!, accel: T.throttleAccel, turn: T.turnRate, sink: T.sink, cameraDistance: TUNING.camera.distance, work: PLAYER_CREW.length, seats: JOIN_SPOTS.length, cargo: JOIN_SPOTS.length, timberMax: 2, guns: true, logo: true, crew: PLAYER_CREW, hireSpots: PLAYER_CREW.slice(1).map((m) => ({ bow: m.bow, side: m.side, up: m.up, yaw: m.yaw, pose: m.pose })), joinSpots: JOIN_SPOTS }
}
/** Do the village's lights show over the dunes from (x, z)? The line from the camera's height there to a lamp above the village's centre stays above the ground between (TUNING.dinghy.eyeHeight / lampHeight). */
export function villageInSight(seed: number, x: number, z: number, cx: number, cz: number): boolean {
  const D = TUNING.dinghy, y0 = heightAt(seed, x, z) + D.eyeHeight, lampY = heightAt(seed, cx, cz) + D.lampHeight, len = Math.hypot(cx - x, cz - z)
  for (let d = 6; d < len - 20; d += 6) { const t = d / len; if (y0 + (lampY - y0) * t < heightAt(seed, x + (cx - x) * t, z + (cz - z) * t) + 0.5) return false }
  return true
}

/** The new game's start: `startDist` m from the home village's centre, on open sand clear of every collider (rocks, palms, forests, islands, rifts, the rim) with the village's lights in sight over the dunes (when any such place exists), facing the village (forward(psi) = (-sin psi, -cos psi) points at it). The side the village's gate faces is tried first, then turned aside in steps. */
export function dinghyStart(world: World): { x: number; z: number; heading: number } {
  const v = world.villages[0]!.village, D = TUNING.dinghy, lim = TUNING.world.size / 2 - TUNING.world.rimWidth - 60
  const centres = world.villages.map((w) => ({ cx: w.village.cx, cz: w.village.cz }))
  const a0 = Math.atan2(-Math.cos(v.dock.heading), -Math.sin(v.dock.heading)) // the dock's forward (-sin h, -cos h) as an angle from the village
  const tileSize = TUNING.props.tile
  const solids = (x: number, z: number, r: number): Collider[] => {
    const out: Collider[] = []
    for (let tx = Math.floor((x - r) / tileSize); tx <= Math.floor((x + r) / tileSize); tx++)
      for (let tz = Math.floor((z - r) / tileSize); tz <= Math.floor((z + r) / tileSize); tz++) out.push(...layoutTile(world.seed, tx, tz, centres).colliders)
    return out.filter((c) => Math.hypot(c.x - x, c.z - z) < r + c.r)
  }
  const free = (x: number, z: number): boolean => {
    if (Math.max(Math.abs(x), Math.abs(z)) > lim) return false
    const m = D.clear
    if (nearby(world.hash, x, z, m).some((c) => Math.hypot(c.x - x, c.z - z) < m + c.r)) return false
    if (riftNear(world.seed, x, z, m + 10) || outcropNear(world.seed, x, z, m + 10) || forestNear(world.seed, x, z, m + 10)) return false
    if (world.islands.some((i) => Math.hypot(i.x - x, i.z - z) < i.radius + 40)) return false
    return solids(x, z, m).length === 0
  }
  const sees = (x: number, z: number): boolean => villageInSight(world.seed, x, z, v.cx, v.cz)
  for (const seen of [true, false]) for (const da of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.6, -1.6, 2, -2, 2.5, -2.5, Math.PI]) {
    for (const dd of [0, -40, 40, -80, 80]) {
      const a = a0 + da, d = D.startDist + dd, x = v.cx + Math.cos(a) * d, z = v.cz + Math.sin(a) * d
      if (free(x, z) && (!seen || sees(x, z))) return { x, z, heading: Math.atan2(v.cx - x, v.cz - z) + Math.PI } // facing the village: forward = (-sin psi, -cos psi) = (dx, dz)/|.|
    }
  }
  throw new Error('no clear start for the dinghy')
}
