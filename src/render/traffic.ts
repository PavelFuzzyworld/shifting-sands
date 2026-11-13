// The trade ships (Q213): one instanced mesh for all of them (one draw call), placed once per frame from their poses (src/sim/traffic.ts).
// A ship beyond TUNING.traffic.viewRange of the player is scaled to nothing. Instances are in world space and the set is culled by one sphere round the
// origin, so its radius covers the whole world.
import type { InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { InstancedMesh3D, vec3 } from 'littlejsengine'
import type { ShipPlacement } from '../sim/traffic.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'

export interface TrafficView {
  /** Places the ships (one per slot; undefined = none) as seen from the player at (px, pz). */
  update(ships: readonly (ShipPlacement | undefined)[], px: number, pz: number): void
  destroy(): void
}

export function buildTrafficView(catalog: Catalog, count: number): TrafficView {
  const entry = catalog.get(TUNING.traffic.model)
  const set: InstancedMesh3DType = new InstancedMesh3D(entry.mesh, Math.max(1, count), entry.texture)
  set.radius = TUNING.world.size * Math.SQRT1_2 + 30
  const none = vec3(0, 0, 0)
  for (let i = 0; i < set.maxCount; i++) set.setTransformAt(i, none, none, none)
  return {
    update(ships, px, pz) {
      const k = TUNING.traffic.scale
      for (let i = 0; i < set.maxCount; i++) {
        const p = ships[i]
        if (!p || Math.hypot(p.x - px, p.z - pz) > TUNING.traffic.viewRange) { set.setTransformAt(i, none, none, none); continue }
        // Like the player's ship: the Kenney model faces +Z (hence the +PI yaw) and a positive X rotation tips the bow DOWN.
        set.setTransformAt(i, vec3(p.x, p.y, p.z), vec3(-p.pitch, p.heading + Math.PI, p.roll), vec3(k, k, k))
      }
    },
    destroy: () => set.destroy(),
  }
}
