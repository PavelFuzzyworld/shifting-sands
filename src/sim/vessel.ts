// Q374 piece 1 (Pavel, 2026-11-17: "as an earlier piece, just start with the dinghy"): the vessel the player sails, kept with the world. A new game starts in
// the DINGHY (a row boat, slow, one rower) at dusk, out on the sand in sight of the home village's lights; a world saved before this existed keeps the sand SHIP.
// Pure: no engine, no DOM. The storage calls are in src/mapStore.ts; the drawing and wiring are in src/main.ts.
import { nearby, type Collider } from './collision.ts'
import { forestNear } from './forests.ts'
import { outcropNear } from './outcrops.ts'
import { layoutTile } from './props.ts'
import { riftNear } from './rifts.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import type { World } from './world.ts'

export type Vessel = 'dinghy' | 'ship'
export const VESSELS: readonly Vessel[] = ['dinghy', 'ship']
export const vesselKey = (seed: number): string => `shifting-sands:vessel:v1:seed${seed}`
export const encodeVessel = (v: Vessel): string => JSON.stringify([1, v])
/** The saved vessel, or undefined for nothing / unreadable / another version / an unknown name. */
export function decodeVessel(text: string | null | undefined): Vessel | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    return Array.isArray(a) && a[0] === 1 && (a[1] === 'dinghy' || a[1] === 'ship') ? a[1] : undefined
  } catch {
    return undefined
  }
}
/** The `?vessel=` URL override for tests and screenshots (never saved): 'dinghy' or 'ship', anything else is no override. */
export const parseVessel = (v: string | null | undefined): Vessel | undefined => (v === 'dinghy' || v === 'ship' ? v : undefined)

/** The vessel a world starts with: the saved one; else the ship when the world already has a save (a player from before the dinghy keeps theirs), else (a brand-new world) the dinghy. */
export const startVessel = (saved: Vessel | undefined, worldHasSave: boolean): Vessel => saved ?? (worldHasSave ? 'ship' : 'dinghy')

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
