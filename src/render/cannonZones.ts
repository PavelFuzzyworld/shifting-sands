// The cannons' zones ON THE SAND (Q497, Pavel 2026-11-20): two fan-shaped zones on the ground round a ship, left and right of it, out to the cannons' range; the wedges ahead and astern (inside the bow / stern limits) stay empty. Brighter where the odds are best (broadside),
// fading with the range and toward the limits. Gold for the player, dim red for a pirate (so the player can see where to sit to be out of its guns). Read from the one source, src/sim/fightGeometry.ts `cannonZone`, and the one odds shape, `broadside`
// (the end-on penalty of src/sim/fightRules.ts hitChance) and `rangeFactor`. Cheap: terrain-following quads (render3D.drawQuad with per-vertex alpha), a few hundred a ship, drawn from render3D.onRenderTransparent.
import { Color, render3D, vec3 } from 'littlejsengine'
import { broadside, cannonZone, rangeFactor } from '../sim/fightGeometry.ts'
import { TUNING } from '../sim/tuning.ts'
import { heightAt } from '../sim/terrain.ts'

export interface ZoneShip { x: number; z: number; heading: number; /** 'player' gold, else dim red. */ side: 'player' | 'foe' }
const GOLD = [1, 0.78, 0.2], RED = [0.85, 0.2, 0.15]
/** The fill's grid: the radial step (m) and the angular step (rad); how far (m) above the ground the fill and the outline float; the outline's half width (m). */
const RING = 6, STEP = 0.075, LIFT = 0.2, OUT_LIFT = 0.3, EDGE = 0.35
const c0 = new Color(1, 1, 1, 1), c1 = new Color(1, 1, 1, 1), c2 = new Color(1, 1, 1, 1), c3 = new Color(1, 1, 1, 1), cols = [c0, c1, c2, c3]
type V3 = ReturnType<typeof vec3>
/** The built geometry of one ship's two zones: the fill grid's vertices (a row per ring, nA + 1 to a row) with each vertex's alpha, and the outline quads; rebuilt only when the ship moved or turned (the key). */
interface Built { key: string; grid: V3[][][]; alpha: number[][][]; outline: V3[][] }
const cache = new Map<string, Built>()

function build(seed: number, s: ZoneShip): Built {
  const Z = cannonZone(), W = TUNING.battle.cannon, lo = Z.minOffBow, hi = Math.PI - Z.minOffStern, nA = Math.max(2, Math.ceil((hi - lo) / STEP)), nR = Math.max(2, Math.ceil(Z.range / RING))
  const base = s.side === 'player' ? 0.4 : 0.3, fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading)
  const dir = (th: number): [number, number] => [fx * Math.cos(th) + rx * Math.sin(th), fz * Math.cos(th) + rz * Math.sin(th)] // (a bearing from the bow, + = starboard)
  const at = (th: number, r: number, lift: number): V3 => { const [dx, dz] = dir(th), x = s.x + dx * r, z = s.z + dz * r; return vec3(x, heightAt(seed, x, z) + lift, z) }
  const grid: V3[][][] = [], alpha: number[][][] = [], outline: V3[][] = []
  for (const side of [1, -1]) {
    const g: V3[][] = [], al: number[][] = []
    for (let i = 0; i <= nR; i++) {
      const r = 3 + (Z.range - 3) * i / nR, row: V3[] = [], arow: number[] = []
      for (let j = 0; j <= nA; j++) { const th = side * (lo + (hi - lo) * j / nA); row.push(at(th, r, LIFT)); arow.push(base * (0.2 + 0.8 * broadside(th)) * (0.3 + 0.7 * rangeFactor(r, W))) }
      g.push(row); al.push(arow)
    }
    grid.push(g); alpha.push(al)
    for (const th of [side * lo, side * hi]) { // the two straight limit lines, as thin terrain-following quads
      const [dx, dz] = dir(th), nx = -dz * EDGE, nz = dx * EDGE
      for (let i = 0; i < nR; i++) {
        const r0 = 3 + (Z.range - 3) * i / nR, r1 = 3 + (Z.range - 3) * (i + 1) / nR, p = (r: number, k: number): V3 => { const x = s.x + dx * r + nx * k, z = s.z + dz * r + nz * k; return vec3(x, heightAt(seed, x, z) + OUT_LIFT, z) }
        outline.push([p(r0, -1), p(r1, -1), p(r1, 1), p(r0, 1)])
      }
    }
    for (let j = 0; j < nA; j++) { // the arc at the range
      const t0 = side * (lo + (hi - lo) * j / nA), t1 = side * (lo + (hi - lo) * (j + 1) / nA)
      outline.push([at(t0, Z.range - EDGE, OUT_LIFT), at(t0, Z.range, OUT_LIFT), at(t1, Z.range, OUT_LIFT), at(t1, Z.range - EDGE, OUT_LIFT)])
    }
  }
  return { key: '', grid, alpha, outline }
}

/**
 * Draws the zones of `ships` (call from render3D.onRenderTransparent). `seed` = the world's, for the ground height. Each zone is ONE continuous translucent fan of terrain-following quads sharing their vertices (per-vertex alpha: the brightest broadside and near the ship, fading smoothly
 * toward the angle limits and the range: no seams, no tiles) with a crisp outline: the two straight limit lines and the arc at the range, and nothing beyond the range; the wedges ahead and astern are left empty. The geometry is rebuilt only when a ship moved 0.4 m or turned 0.01 rad.
 */
export function drawCannonZones(seed: number, ships: readonly ZoneShip[]): void {
  for (const s of ships) {
    const key = `${seed}|${Math.round(s.x / 0.4)}|${Math.round(s.z / 0.4)}|${Math.round(s.heading / 0.01)}`
    let b = cache.get(s.side)
    if (!b || b.key !== key) { b = build(seed, s); b.key = key; cache.set(s.side, b) }
    const rgb = s.side === 'player' ? GOLD : RED
    b.grid.forEach((g, side) => {
      for (let i = 0; i + 1 < g.length; i++) for (let j = 0; j + 1 < g[i]!.length; j++) {
        const al = b!.alpha[side]!
        c0.set(rgb[0]!, rgb[1]!, rgb[2]!, al[i]![j]!); c1.set(rgb[0]!, rgb[1]!, rgb[2]!, al[i + 1]![j]!); c2.set(rgb[0]!, rgb[1]!, rgb[2]!, al[i + 1]![j + 1]!); c3.set(rgb[0]!, rgb[1]!, rgb[2]!, al[i]![j + 1]!)
        if (side === 0) render3D.drawQuad(g[i]![j]!, g[i + 1]![j]!, g[i + 1]![j + 1]!, g[i]![j + 1]!, undefined, cols); else render3D.drawQuad(g[i]![j + 1]!, g[i + 1]![j + 1]!, g[i + 1]![j]!, g[i]![j]!, undefined, cols) // (counter-clockwise seen from above on both sides)
      }
    })
    for (const c of [c0, c1, c2, c3]) c.set(rgb[0]!, rgb[1]!, rgb[2]!, 0.95)
    for (const q of b.outline) { render3D.drawQuad(q[0]!, q[1]!, q[2]!, q[3]!, undefined, cols); render3D.drawQuad(q[3]!, q[2]!, q[1]!, q[0]!, undefined, cols) }
  }
}
