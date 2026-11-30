// The cannons' zones ON THE SAND (Q497, Pavel 2026-11-20): two fan-shaped zones on the ground round a ship, left and right of it, out to the cannons' range; the wedges ahead and astern (inside the bow / stern limits) stay empty. Brighter where the odds are best (broadside),
// fading with the range and toward the limits. Gold for the player, dim red for a pirate (so the player can see where to sit to be out of its guns). The shape is src/sim/zoneMesh.ts (from the one source, src/sim/fightGeometry.ts `cannonZone`, and the one odds shape `broadside` / `rangeFactor`).
// ONE LittleJS mesh per ship (fill and outline together, per-vertex alpha), drawn in one call from render3D.onRenderTransparent with the ship's own matrix, so it follows the ship exactly; the mesh is rebuilt only for the ground heights, after a short way or turn.
import { Color, Mesh, buildMatrix, render3D, vec3 } from 'littlejsengine'
import { buildZone, zoneStale, type ZonePose } from '../sim/zoneMesh.ts'
import { heightAt } from '../sim/terrain.ts'

export interface ZoneShip { /** The ship's id: one mesh each. */ id: string; x: number; z: number; heading: number; /** 'player' gold, else dim red. */ side: 'player' | 'foe'; /** Q772 S3b: the pirate base fires all round: the whole disc. */ allRound?: boolean }
const GOLD = [1, 0.78, 0.2], RED = [0.85, 0.2, 0.15], UP = vec3(0, 1, 0)
interface Built { seed: number; side: ZoneShip['side']; at: ZonePose; mesh: Mesh }
const cache = new Map<string, Built>()

function bake(seed: number, s: ZoneShip): Built {
  const z = buildZone(s, s.side === 'player' ? 0.4 : 0.3, (x, y) => heightAt(seed, x, y)), rgb = s.side === 'player' ? GOLD : RED, points = [], colors = []
  for (let i = 0; i < z.alpha.length; i++) { points.push(vec3(z.points[3 * i]!, z.points[3 * i + 1]!, z.points[3 * i + 2]!)); colors.push(new Color(rgb[0]!, rgb[1]!, rgb[2]!, z.alpha[i]!)) }
  const mesh = new Mesh().addTriangles(points, z.indices, UP, undefined, colors)
  mesh.doubleSided = true // (the outline is one open quad that shows from any side)
  return { seed, side: s.side, at: { x: s.x, z: s.z, heading: s.heading, allRound: s.allRound }, mesh }
}

/**
 * Draws the zones of `ships` (call from render3D.onRenderTransparent): ONE mesh call each, no per-quad work. `seed` = the world's, for the ground height. Each zone is one continuous translucent fan sharing its vertices (per-vertex alpha: the brightest broadside and near the ship, fading
 * smoothly toward the angle limits and the range: no seams, no tiles) with a crisp outline, and nothing beyond the range; the wedges ahead and astern are left empty. A ship's mesh is rebuilt when it moved 1.5 m or turned 0.04 rad (the ground heights in it); between, it just follows the ship.
 */
export function drawCannonZones(seed: number, ships: readonly ZoneShip[]): void {
  for (const s of ships) {
    let b = cache.get(s.id)
    if (!b || b.seed !== seed || b.side !== s.side || zoneStale(b.at, s)) { b?.mesh.dispose(); b = bake(seed, s); cache.set(s.id, b) }
    render3D.drawMesh(b.mesh, buildMatrix(vec3(s.x, 0, s.z), vec3(0, s.heading, 0)))
  }
  for (const [id, b] of cache) if (!ships.some((s) => s.id === id)) { b.mesh.dispose(); cache.delete(id) } // (a ship that is no longer drawn lets go of its mesh)
}
