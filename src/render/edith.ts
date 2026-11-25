// Q715 Edith's view: one object, the Kenney mini-arena statue (a figure on a plinth) scaled to TUNING.edith.height m, standing on her fixed base deep in the
// sand at her place (src/sim/edith.ts). The sand around her (the drawn terrain) does the hiding; the object is only made while she shows at all
// and the camera is within TUNING.edith.viewRange m, so a buried Edith costs nothing.
import type { EngineObject3D as EngineObject3DType } from 'littlejsengine'
import { EngineObject3D, vec3 } from 'littlejsengine'
import type { EdithSite } from '../sim/edith.ts'
import { MODEL_FOOTPRINTS } from '../sim/modelFootprints.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'

export const EDITH_MODEL = 'arena/statue'

export interface EdithView {
  /** Shows her (or not): `shown` = how much of her stands out of the sand now (0..1), (camX, camZ) the camera. */
  update(site: EdithSite | undefined, shown: number, camX: number, camZ: number): void
  destroy(): void
}

export function buildEdithView(catalog: Catalog): EdithView {
  let o: EngineObject3DType | undefined
  const drop = (): void => { o?.destroy(); o = undefined }
  return {
    update(site, shown, camX, camZ) {
      if (!site || shown <= 0 || Math.hypot(site.x - camX, site.z - camZ) > TUNING.edith.viewRange) { drop(); return }
      if (!o) {
        const e = catalog.get(EDITH_MODEL), k = TUNING.edith.height / MODEL_FOOTPRINTS[EDITH_MODEL]!.size[1]
        o = new EngineObject3D(vec3(site.x, site.base, site.z), e.mesh, e.texture)
        o.castShadow = true; o.receiveShadow = true
        o.scale3D = vec3(k, k, k)
      }
      o.pos3D = vec3(site.x, site.base, site.z)
      o.rotation3D = vec3(0, site.face, 0) // (every frame: the site object can change with a world rebuild)
    },
    destroy: drop,
  }
}
