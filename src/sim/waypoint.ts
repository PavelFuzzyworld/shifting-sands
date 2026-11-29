// The waypoint (Pavel 2026-11-14): ONE marked spot the player sets on the world map (the cursor, src/sim/mapCursor.ts) and then sails to. Setting a new one replaces it; setting one within
// REMOVE_R m of the existing one (or the clear action) removes it; sailing within ARRIVE_R m clears it with a toast. Saved per world seed (src/mapStore.ts). It is shown in the world as a light
// column (src/sim/highlights.ts + src/render/highlights.ts), on the minimap and the map as a marker, and as a HUD line ("Waypoint 420 m NE"). Pure: no engine, no DOM.
import { TUNING } from './tuning.ts'
import { waypointHintText } from '../content/mapScreen.ts'

/** `quest` (Q353): set from the Quests menu, the quest step it points at (`questKey`, src/sim/quests.ts); the game clears the waypoint when that step is done. */
export interface Waypoint { x: number; z: number; quest?: string }
/** Setting a waypoint this close to the existing one removes it instead (m). */
export const WAYPOINT_REMOVE_R = 25
/** The ship this close to the waypoint has arrived: it clears itself (m). */
export const WAYPOINT_ARRIVE_R = 30

export type WaypointEvent = 'placed' | 'replaced' | 'removed'

const half = (): number => TUNING.world.size / 2
const rounded = (w: Waypoint): Waypoint => ({ x: Math.round(w.x), z: Math.round(w.z) })

/** The "set waypoint here" action: nothing set -> placed; one set elsewhere -> replaced; one set within WAYPOINT_REMOVE_R of (x, z) -> removed. The point is clamped to the world and rounded to whole metres. */
export function setWaypoint(cur: Waypoint | null, x: number, z: number): { wp: Waypoint | null; event: WaypointEvent } {
  const h = half(), p = rounded({ x: Math.max(-h, Math.min(h, x)), z: Math.max(-h, Math.min(h, z)) })
  if (!cur) return { wp: p, event: 'placed' }
  if (Math.hypot(cur.x - x, cur.z - z) <= WAYPOINT_REMOVE_R) return { wp: null, event: 'removed' }
  return { wp: p, event: 'replaced' }
}

/** The ship is within ARRIVE_R of the waypoint. */
export const waypointReached = (w: Waypoint | null, x: number, z: number): boolean => !!w && Math.hypot(w.x - x, w.z - z) <= WAYPOINT_ARRIVE_R

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
/** The compass point of an offset (dx east, dz south; north is -z as on the maps): 'N', 'NE', ... */
export function compass8(dx: number, dz: number): string {
  const a = Math.atan2(dx, -dz) // 0 = north, clockwise
  return DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]!
}

/** A distance for the HUD: whole metres under 100, tens up to 1 km, then km with one decimal. */
export function formatDistance(m: number): string {
  if (m < 100) return `${Math.round(m)} m`
  if (m < 1000) return `${Math.round(m / 10) * 10} m`
  return `${(m / 1000).toFixed(1)} km`
}

/** The HUD line: `Waypoint 420 m NE`, from the ship's position. */
export const waypointHint = (w: Waypoint, x: number, z: number): string => waypointHintText(formatDistance(Math.hypot(w.x - x, w.z - z)), compass8(w.x - x, w.z - z))

/** The saved waypoint (a per-seed entry; no entry = none set). */
export const waypointKey = (seed: number): string => `shifting-sands:waypoint:v1:seed${seed}`
export const encodeWaypoint = (w: Waypoint): string => JSON.stringify(w.quest ? [1, Math.round(w.x), Math.round(w.z), w.quest] : [1, Math.round(w.x), Math.round(w.z)])
/** A saved waypoint, or undefined for anything missing, malformed, of another version or outside the world. */
export function decodeWaypoint(text: string | null | undefined): Waypoint | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || (a.length !== 3 && a.length !== 4) || a[0] !== 1) return undefined
    const [, x, z, quest] = a as unknown[]
    if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z)) return undefined
    if (Math.abs(x) > half() || Math.abs(z) > half()) return undefined
    return typeof quest === 'string' ? { x, z, quest } : { x, z }
  } catch {
    return undefined
  }
}
