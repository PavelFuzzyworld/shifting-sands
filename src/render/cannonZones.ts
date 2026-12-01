// The cannons' zones ON THE SAND (Q497, Pavel 2026-11-20; Q828, Pavel 2026-11-30: lines instead of the flooded fields, which flickered): round each ship, left and right of it, out to the cannons' range, an outline (the two straight limit lines and the arc at the range, heavy) and the contour
// lines where the hit chance steps (thin arcs and dashed spokes), gold for the player, dim red for a pirate (so the player can see where to sit to be out of its guns). The shape is src/sim/zoneMesh.ts (from the one source, src/sim/fightGeometry.ts `cannonZone`, `rangeFactor` and `endOnFactor`).
// ONE LittleJS mesh per ship, drawn in one call from render3D.onRenderTransparent with the ship's own matrix, so it follows the ship exactly; the mesh is rebuilt only for the ground heights, after a short way or turn.
import { Color, Mesh, buildMatrix, render3D, vec3 } from 'littlejsengine'
import { buildZone, zoneStale, type ZonePose } from '../sim/zoneMesh.ts'
import { heightAt, sandTime, terrainGeneration } from '../sim/terrain.ts'
import { createGroundCache } from '../sim/groundCache.ts'

export interface ZoneShip { /** The ship's id: one mesh each. */ id: string; x: number; z: number; heading: number; /** 'player' gold, else dim red. */ side: 'player' | 'foe'; /** Q772 S3b: the pirate base fires all round: the whole disc. */ allRound?: boolean }
/** A mesh is rebuilt when the sand time has moved this many seconds since it was built (the dunes drift). */
const SAND_AGE = 2
const GOLD = [1, 0.78, 0.2], RED = [0.85, 0.2, 0.15], UP = vec3(0, 1, 0)
interface Built { seed: number; sand: number; gen: number; side: ZoneShip['side']; at: ZonePose; mesh: Mesh }
const cache = new Map<string, Built>()

/** Heights on a 2 m grid, bilinear, forgotten as the sand moves or the scene changes (src/sim/groundCache.ts). */
const ground = createGroundCache((seed, x, z) => heightAt(seed, x, z))
const groundAt = (seed: number, x: number, z: number): number => ground.at(seed, sandTime(), terrainGeneration(), x, z)

function bake(seed: number, s: ZoneShip): Built {
  const z = buildZone(s, s.side === 'player' ? 0.4 : 0.3, (x, y) => groundAt(seed, x, y)), rgb = s.side === 'player' ? GOLD : RED, points = [], colors = []
  for (let i = 0; i < z.alpha.length; i++) { points.push(vec3(z.points[3 * i]!, z.points[3 * i + 1]!, z.points[3 * i + 2]!)); colors.push(new Color(rgb[0]!, rgb[1]!, rgb[2]!, z.alpha[i]!)) }
  const mesh = new Mesh().addTriangles(points, z.indices, UP, undefined, colors)
  mesh.doubleSided = true // (a ribbon is an open quad that shows from any side)
  return { seed, sand: sandTime(), gen: terrainGeneration(), side: s.side, at: { x: s.x, z: s.z, heading: s.heading, allRound: s.allRound }, mesh }
}

/**
 * Draws the zones of `ships` (call from render3D.onRenderTransparent): ONE mesh call each, no per-quad work. `seed` = the world's, for the ground height. Lines only, no fill (Q828: a flat translucent field cut into the dunes and flickered as the ships moved): the ribbons float 0.7 m above the ground,
 * and nothing lies beyond the range; the wedges ahead and astern are left empty. A ship's mesh is rebuilt when it moved 0.5 m, turned 0.03 rad or the sand moved 2 s (the ground heights in it); between, it just follows the ship.
 */
export function drawCannonZones(seed: number, ships: readonly ZoneShip[]): void {
  let rebuilt = false // (at most ONE rebuild of a stale mesh a frame: the other follows its ship with the old heights for a frame)
  const sand = sandTime(), gen = terrainGeneration()
  for (const s of ships) {
    let b = cache.get(s.id)
    const changed = !b || b.seed !== seed || b.side !== s.side || b.gen !== gen
    if (changed || (!rebuilt && (zoneStale(b!.at, s) || Math.abs(sand - b!.sand) > SAND_AGE))) { b?.mesh.dispose(); b = bake(seed, s); cache.set(s.id, b); rebuilt = true }
    render3D.drawMesh(b!.mesh, buildMatrix(vec3(s.x, 0, s.z), vec3(0, s.heading, 0)))
  }
  for (const [id, b] of cache) if (!ships.some((s) => s.id === id)) { b.mesh.dispose(); cache.delete(id) } // (a ship that is no longer drawn lets go of its mesh)
}
/** Lets go of every zone mesh and the height grid (call when the fight ends or the zones are not shown: drawCannonZones is not called then). */
export function clearCannonZones(): void {
  for (const b of cache.values()) b.mesh.dispose()
  cache.clear(); ground.clear()
}
