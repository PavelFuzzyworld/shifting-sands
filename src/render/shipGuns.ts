// The player's cannons on the deck (Q376, Pavel 2026-11-17: "the player's ship carries cannons from the start, visible on deck"): the ship's guns (hulls.ts playerGuns(vessel): one a side on every ship, in the rail gap, Q497) as
// cannon objects standing on the deck at the ship's pose, both sides, always (not only in a Standoff). While a Standoff is on the battle view (src/render/battleView.ts) mounts and moves
// its own for the facing side, so these are parked then (`update(..., false)`); the dinghy has none.
import type { EngineObject3D as EngineObject3DType } from 'littlejsengine'
import { EngineObject3D, vec3 } from 'littlejsengine'
import { playerGuns } from '../sim/hulls.ts'
import type { Vessel } from '../sim/vessel.ts'
import { shipPoint, type ShipPose } from '../sim/shipLanterns.ts'
import type { Catalog } from './modelCatalog.ts'

export interface ShipGuns {
  /** Stands the guns of `vessel` on the deck at `pose` when `on`, else parks them out of sight. */
  update(pose: ShipPose, on: boolean, vessel?: Vessel): void
  destroy(): void
}

const PARK = -2000

export function buildShipGuns(catalog: Catalog): ShipGuns {
  const entry = catalog.get('cannon'), objs: EngineObject3DType[] = playerGuns('shipLarge').map(() => { // (enough for any ship: one a side; a smaller ship's spare ones stay parked)
    const o = new EngineObject3D(vec3(0, PARK, 0), entry.mesh, entry.texture)
    o.castShadow = true
    o.scale3D = vec3(0.8, 0.8, 0.8)
    return o
  })
  let parked = true
  return {
    update(pose, on, vessel = 'ship') {
      const rows = playerGuns(vessel)
      if (!on || !rows.length) { if (!parked) { for (const o of objs) o.pos3D = vec3(0, PARK, 0); parked = true } return }
      parked = false
      for (let i = rows.length; i < objs.length; i++) objs[i]!.pos3D = vec3(0, PARK, 0)
      rows.forEach((g, i) => {
        const p = shipPoint(pose, g.bow, g.side, g.up), c = Math.cos(g.yaw), s = Math.sin(g.yaw), o = objs[i]!
        o.pos3D = vec3(p.x, p.y, p.z)
        o.rotation3D = vec3(-pose.pitch * c - pose.roll * s, pose.heading + Math.PI + g.yaw, -pose.pitch * s + pose.roll * c) // (as battleView's placeCannons)
      })
    },
    destroy() { for (const o of objs) o.destroy() },
  }
}
