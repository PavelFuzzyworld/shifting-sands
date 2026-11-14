// The player's run (free sailing only): where the ship is and what time it is, kept across a page reload (a coder's change, a refresh) so the game does not
// restart at the home dock at the start time. Pure encode / decode; the storage calls live in src/mapStore.ts.
import { forestNear } from './forests.ts'
import { outcropNear } from './outcrops.ts'
import { riftNear } from './rifts.ts'
import { newShip, type ShipState } from './shipPhysics.ts'

export interface RunState {
  x: number
  z: number
  heading: number
  vx: number
  vz: number
  gear: number
  /** The day clock (TUNING.day.startTime counting up: not wrapped). */
  dayTime: number
}

export const runKey = (seed: number): string => `shifting-sands:run:v1:seed${seed}`

export function encodeRun(s: ShipState, dayTime: number): string {
  const r = (v: number): number => Math.round(v * 1000) / 1000
  return JSON.stringify({ v: 1, x: r(s.x), z: r(s.z), heading: r(s.heading), vx: r(s.vx), vz: r(s.vz), gear: s.gear, dayTime: r(dayTime) })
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
    return { x, z, heading, vx, vz, gear: Math.round(gear), dayTime }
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
  return saved
}

/** Where free sailing (re)starts: the saved run when there is one (a reload, or back from a visit to a test scene, which saves the run it leaves), else the home dock at `startTime`. */
export function freeSailingStart(saved: RunState | undefined, dock: { x: number; z: number; heading: number }, startTime: number): { ship: ShipState; dayTime: number } {
  return saved ? { ship: shipFromRun(saved), dayTime: saved.dayTime } : { ship: newShip(dock.x, dock.z, dock.heading), dayTime: startTime }
}
