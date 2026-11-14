// The collision debug view (Pavel 2026-11-12: "add a debug view that shows those collision circles"): while debug mode is held (L1 / `) every collision circle
// within `RANGE` m of the ship is drawn as a ring of thin boxes lying on the ground (at the ground's height at each segment, a little above it), coloured by kind;
// the player's three hull circles are cyan, each trade ship's own hull circles blue. Cheap: opaque instanced boxes, only while the key is down, at most MAX_CIRCLES rings of 16-32 segments.
import { Color, render3D, vec3 } from 'littlejsengine'
import { buried, hullCentres, type Collider, type ColliderHash } from '../sim/collision.ts'
import type { ShipState } from '../sim/shipPhysics.ts'
import { HULLS } from '../sim/hulls.ts'
import { heightAt } from '../sim/terrain.ts'
import type { Trader } from '../sim/traffic.ts'
import { TUNING } from '../sim/tuning.ts'

const RANGE = 120
const MAX_CIRCLES = 260
const COLORS: Record<string, Color> = {
  rock: new Color(1, 0.25, 0.2), palm: new Color(0.3, 1, 0.3), wall: new Color(1, 0.85, 0.2), tower: new Color(1, 0.85, 0.2), house: new Color(1, 0.6, 0.2), dock: new Color(0.9, 0.5, 1), prop: new Color(0.8, 0.8, 0.8), ship: new Color(0.3, 0.55, 1),
}
const HULL = new Color(0.2, 0.9, 1), SHIP_HULL = new Color(0.3, 0.55, 1)
const GUIDE = new Color(1, 0.9, 0.2), CHOSEN = new Color(1, 0.3, 0.9)
const posTmp = vec3(), sizeTmp = vec3(), rotTmp = vec3()

function ring(seed: number, x: number, z: number, r: number, color: Color, lift: number): void {
  const n = Math.max(12, Math.min(32, Math.round(r * 2 * Math.PI / 3)))
  for (let i = 0; i < n; i++) {
    const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI
    const x0 = x + Math.cos(a0) * r, z0 = z + Math.sin(a0) * r, x1 = x + Math.cos(a1) * r, z1 = z + Math.sin(a1) * r
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2
    posTmp.set(mx, heightAt(seed, mx, mz) + lift, mz)
    sizeTmp.set(Math.hypot(x1 - x0, z1 - z0) + 0.1, 0.12, 0.35)
    rotTmp.set(0, -Math.atan2(z1 - z0, x1 - x0), 0) // model +X points to world (cos yaw, -sin yaw)
    render3D.drawBox(posTmp, sizeTmp, color, rotTmp)
  }
}

/** Draws the rings (call from render3D.onRenderTransparent while debug mode is held). */
export function drawCollisionCircles(seed: number, h: ColliderHash | undefined, ship: ShipState, traders: readonly Trader[] = []): void {
  if (h) {
    const ground = (x: number, z: number): number => heightAt(seed, x, z)
    const near: Collider[] = []
    for (let layer: ColliderHash | undefined = h; layer; layer = layer.extra)
      for (const o of layer.all) if (Math.hypot(o.x - ship.x, o.z - ship.z) < RANGE + o.r && near.length < MAX_CIRCLES && !buried(o, ground, o.x, o.z)) near.push(o) // (a buried rock is not solid: not drawn)
    for (const o of near) ring(seed, o.x, o.z, o.r, COLORS[o.kind] ?? COLORS.prop!, 0.5)
  }
  for (const [cx, cz] of hullCentres(ship)) ring(seed, cx, cz, TUNING.collision.hullRadius, HULL, 0.9)
  for (const t of traders) { // each trade ship's guide point on its route (yellow ring) and the heading its avoidance chose (a magenta line, 24 m long)
    if (Math.hypot(t.x - ship.x, t.z - ship.z) > RANGE + 300) continue
    ring(seed, t.guideX, t.guideZ, 2, GUIDE, 1.2)
    const fx = -Math.sin(t.heading), fz = -Math.cos(t.heading)
    for (const c of HULLS[t.hull].circles) ring(seed, t.x + fx * c.off, t.z + fz * c.off, c.r, SHIP_HULL, 0.9) // the ship's own hull circles
    const dx = -Math.sin(t.chosen), dz = -Math.cos(t.chosen), mx = t.x + dx * 12, mz = t.z + dz * 12
    posTmp.set(mx, heightAt(seed, mx, mz) + 1.2, mz)
    sizeTmp.set(24, 0.15, 0.4)
    rotTmp.set(0, -Math.atan2(dz, dx), 0)
    render3D.drawBox(posTmp, sizeTmp, CHOSEN, rotTmp)
  }
}
