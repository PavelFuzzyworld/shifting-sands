// The ghost ship's view (Q267): one EngineObject3D of the ghost-ship model, drawn in the transparent stage (blended, depth writes off) with a pale green tint whose
// alpha is the sim's, and a little self light (emissive) so it glows in the dark. With no ghost the mesh is cleared (nothing drawn). No shadow, no wake.
import type { EngineObject3D as EngineObject3DType } from 'littlejsengine'
import { Color, EngineObject3D, vec3 } from 'littlejsengine'
import { HULLS } from '../sim/hulls.ts'
import type { Ghost } from '../sim/ghost.ts'
import type { Catalog } from './modelCatalog.ts'

export interface GhostView {
  /** Places the ghost (undefined hides it). */
  update(g: Ghost | undefined): void
  destroy(): void
}

const TINT = [0.6, 1, 0.85] as const
const EMISSIVE = 0.6

export function buildGhostView(catalog: Catalog): GhostView {
  const hull = HULLS.ghost, entry = catalog.get(hull.model)
  const obj: EngineObject3DType = new EngineObject3D(vec3(0, -1000, 0), undefined, entry.texture, new Color(TINT[0], TINT[1], TINT[2], 0))
  obj.transparent = true
  obj.emissive = EMISSIVE
  obj.castShadow = false
  obj.receiveShadow = false
  obj.scale3D = vec3(hull.scale, hull.scale, hull.scale)
  return {
    update(g) {
      if (!g || g.alpha <= 0.002) { obj.mesh = undefined; return }
      obj.mesh = entry.mesh
      obj.pos3D = vec3(g.x, g.y, g.z)
      obj.rotation3D = vec3(-g.pitch, g.heading + Math.PI, g.roll) // (the Kenney models face +Z; a positive X rotation tips the bow down: as the fleet view places hulls)
      obj.color = new Color(TINT[0], TINT[1], TINT[2], g.alpha)
    },
    destroy() {
      obj.destroy()
    },
  }
}
