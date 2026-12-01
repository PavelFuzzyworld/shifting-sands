// The player's run (free sailing only): where the ship is and what time it is, kept across a page reload (a coder's change, a refresh) so the game does not
// restart at the home dock at the start time. Pure encode / decode; the storage calls live in src/mapStore.ts.
import { nearby } from './collision.ts'
import { forestNear } from './forests.ts'
import { outcropNear } from './outcrops.ts'
import { riftNear } from './rifts.ts'
import { newShip, type ShipState } from './shipPhysics.ts'
import { getWorld } from './world.ts'
import { forward } from './axes.ts'

export interface RunState {
  x: number
  z: number
  heading: number
  vx: number
  vz: number
  gear: number
  /** The day clock (TUNING.day.startTime counting up: not wrapped). */
  dayTime: number
  /** The camera (Q313b, absent in older saves): yaw relative to the ship's heading, pitch, pole length. */
  camera?: CameraSave
  /** The ship's hull points (Q376 slice 2; absent in older saves = whole). */
  hull?: number
  /** Q597 (Pavel 2026-11-22: "a reload should put me back to riding in the same car"): the boat rides train `train` at its end, having come in on `side`; absent = not riding. */
  ride?: RideSave
  /** Q681: the sand time (s of world time the dunes have drifted for; absent in older saves = 0, the dunes as made). */
  sand?: number
}
export interface RideSave { train: number; side: 1 | -1 }

/** The orbit camera as kept across a reload. `yawRel` = camera yaw minus the ship's heading (so it survives however the heading is stored). */
export interface CameraSave { yawRel: number; pitch: number; distance: number }
const TAU = Math.PI * 2
/** Wraps an angle into (-PI, PI]. */
const wrapPi = (a: number): number => a - TAU * Math.round(a / TAU)

/** The camera to store from the live one: yaw relative to the heading. */
export function cameraToSave(cam: { yaw: number; pitch: number; distance: number }, heading: number): CameraSave {
  return { yawRel: wrapPi(cam.yaw - heading), pitch: cam.pitch, distance: cam.distance }
}
/** The camera to apply from a save: values clamped into the ranges `lim` (the tuning's pitch and distance limits); undefined when there is nothing usable. */
export function cameraFromSave(c: CameraSave | undefined, heading: number, lim: { pitchMin: number; pitchMax: number; distanceMin: number; distanceMax: number }): { yaw: number; pitch: number; distance: number } | undefined {
  if (!c) return undefined
  return { yaw: heading + c.yawRel, pitch: Math.min(lim.pitchMax, Math.max(lim.pitchMin, c.pitch)), distance: Math.min(lim.distanceMax, Math.max(lim.distanceMin, c.distance)) }
}

export const runKey = (seed: number): string => `shifting-sands:run:v1:seed${seed}`

export function encodeRun(s: ShipState, dayTime: number, camera?: CameraSave, hull?: number, ride?: RideSave, sand?: number): string {
  const r = (v: number): number => Math.round(v * 1000) / 1000
  const o: Record<string, unknown> = { v: 1, x: r(s.x), z: r(s.z), heading: r(s.heading), vx: r(s.vx), vz: r(s.vz), gear: s.gear, dayTime: r(dayTime) }
  if (camera && Number.isFinite(camera.yawRel) && Number.isFinite(camera.pitch) && Number.isFinite(camera.distance)) { o.cy = r(camera.yawRel); o.cp = r(camera.pitch); o.cd = r(camera.distance) }
  if (hull !== undefined && Number.isFinite(hull)) o.hull = Math.round(hull)
  if (ride) o.ride = [ride.train, ride.side]
  if (sand !== undefined && Number.isFinite(sand) && sand > 0) o.sand = r(sand)
  return JSON.stringify(o)
}

/** The saved run, or undefined for nothing / unreadable / another version / non-finite numbers / a position outside the world (half-size `limit`, m). */
export function decodeRun(text: string | null, limit: number): RunState | undefined {
  if (!text) return undefined
  try {
    const o = JSON.parse(text) as Record<string, unknown>
    if (o.v !== 1) return undefined
    const n = (k: string): number | undefined => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : undefined)
    const x = n('x'), z = n('z'), heading = n('heading'), vx = n('vx'), vz = n('vz'), gear = n('gear'), dayTime = n('dayTime')
    if (x === undefined || z === undefined || heading === undefined || vx === undefined || vz === undefined || gear === undefined || dayTime === undefined) return undefined
    if (Math.abs(x) > limit || Math.abs(z) > limit || dayTime < 0 || gear < 0 || gear > 4) return undefined
    const cy = n('cy'), cp = n('cp'), cd = n('cd') // the camera: all three or none (a save from before Q313b has none; garbage is dropped, the run still loads)
    const camera = cy !== undefined && cp !== undefined && cd !== undefined && cd > 0 ? { yawRel: wrapPi(cy), pitch: cp, distance: cd } : undefined
    const hull = n('hull'), rd = o.ride, ride = Array.isArray(rd) && rd.length === 2 && (rd[0] === 0 || rd[0] === 1) && (rd[1] === 1 || rd[1] === -1) ? { train: rd[0] as number, side: rd[1] as 1 | -1 } : undefined // (Q597; garbage is dropped: the run still loads, beside the train)
    const sand = n('sand') // (Q681; garbage or a negative number is dropped: the dunes as made)
    return { x, z, heading, vx, vz, gear: Math.round(gear), dayTime, camera, ...(hull !== undefined && hull >= 0 && hull <= 1000 ? { hull: Math.round(hull) } : {}), ...(ride ? { ride } : {}), ...(sand !== undefined && sand > 0 ? { sand } : {}) }
  } catch {
    return undefined
  }
}

/** A fresh ship put where the run left off. */
export function shipFromRun(r: RunState): ShipState {
  const s = newShip(r.x, r.z, r.heading)
  s.vx = r.vx; s.vz = r.vz; s.gear = r.gear; s.fromGear = r.gear
  return s
}

/** The saved run if the ship may start there: not inside a rift's half-width (an older save, or a run that left off in a crack; the lip itself is fine, the ship bounces off it), and not within `START_MARGIN` m of a rock village or a forest (an old save from before they existed). */
const START_MARGIN = 4
export function usableRun(seed: number, saved: RunState | undefined): RunState | undefined {
  if (!saved) return undefined
  if (riftNear(seed, saved.x, saved.z, 0) || outcropNear(seed, saved.x, saved.z, START_MARGIN) || forestNear(seed, saved.x, saved.z, START_MARGIN)) return undefined
  if (homeDockOverlap(seed, saved)) return undefined
  return saved
}

/**
 * Q821: a run saved parked at the home dock before the home village became a medium lies where the NEW pier or walls stand (the old small village had one dock at a different place): within `HOME_NEAR` m of village 0's dock, a ship whose three hull circles overlap a village collider is dropped,
 * and `freeSailingStart` puts the ship at the new home dock instead. A run at the new village's own moor is clear by design and is kept.
 */
const HOME_NEAR = 40
export function homeDockOverlap(seed: number, r: { x: number; z: number; heading: number }): boolean {
  const w = getWorld(seed), home = w.villages[0]?.village
  if (!home || Math.hypot(r.x - home.dock.x, r.z - home.dock.z) > HOME_NEAR) return false
  const [fx, fz] = forward(r.heading)
  for (const off of [-4, 0, 4]) {
    const cx = r.x + fx * off, cz = r.z + fz * off
    for (const k of nearby(w.hash, cx, cz, 8)) if (Math.hypot(k.x - cx, k.z - cz) < k.r + 2.4) return true
  }
  return false
}

/** Where free sailing (re)starts: the saved run when there is one (a reload, or back from a visit to a test scene, which saves the run it leaves), else the home dock at `startTime`. */
export function freeSailingStart(saved: RunState | undefined, dock: { x: number; z: number; heading: number }, startTime: number): { ship: ShipState; dayTime: number } {
  return saved ? { ship: shipFromRun(saved), dayTime: saved.dayTime } : { ship: newShip(dock.x, dock.z, dock.heading), dayTime: startTime }
}
