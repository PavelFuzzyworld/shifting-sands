// The ghost ship's view (Q267): one EngineObject3D of the ghost-ship model, drawn in the transparent stage (blended, depth writes off) WHITE (Pavel: not green: the model is drawn untextured, its green colormap left out, so the tint is the colour) with the sim's alpha, a little self light (emissive) so it glows in the dark, and a SHIMMER: the alpha wavers (two out-of-step ripples) and the hull bobs and sways a few centimetres on a private render timer (a look only: nothing in the sim depends on it). With no ghost the mesh is cleared (nothing drawn). No shadow, no wake.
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

const TINT = [1, 1, 1] as const
const EMISSIVE = 0.9
const shimmer = (t: number): number => 0.82 + 0.1 * Math.sin(t * 5.3) + 0.08 * Math.sin(t * 11.7 + 1.3) // (alpha factor 0.64 .. 1.0)

export function buildGhostView(catalog: Catalog): GhostView {
  const hull = HULLS.ghost, entry = catalog.get(hull.model) // (entry.texture is not used: untextured = white)
  const obj: EngineObject3DType = new EngineObject3D(vec3(0, -1000, 0), undefined, undefined, new Color(TINT[0], TINT[1], TINT[2], 0))
  obj.transparent = true
  obj.emissive = EMISSIVE
  obj.castShadow = false
  obj.receiveShadow = false
  obj.scale3D = vec3(hull.scale, hull.scale, hull.scale)
  return {
    update(g) {
      if (!g || g.alpha <= 0.002) { obj.mesh = undefined; return }
      obj.mesh = entry.mesh
      const t = performance.now() / 1000
      obj.pos3D = vec3(g.x, g.y + 0.12 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 4.1), g.z)
      obj.rotation3D = vec3(-g.pitch + 0.012 * Math.sin(t * 1.3), g.heading + Math.PI + 0.01 * Math.sin(t * 0.9), g.roll + 0.015 * Math.sin(t * 1.9)) // (the Kenney models face +Z; a positive X rotation tips the bow down: as the fleet view places hulls)
      obj.color = new Color(TINT[0], TINT[1], TINT[2], g.alpha * shimmer(t))
    },
    destroy() {
      obj.destroy()
    },
  }
}
