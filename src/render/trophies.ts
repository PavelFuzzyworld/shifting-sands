// Q802 the trophies' view: one gold cup (the Kenney Mini Arena `trophy`) per trophy within TUNING.trophies.viewRange m of the camera, turning slowly, at the place src/main.ts hands over (a fixed spot, or the liner's deck as the liner moves).
// An object is made when its trophy comes into range and destroyed when it leaves, so a trophy far away costs nothing. A trophy that has been found shines the same (the Logbook counts them; the world does not change).
import type { EngineObject3D as EngineObject3DType } from 'littlejsengine'
import { EngineObject3D, vec3 } from 'littlejsengine'
import { MODEL_FOOTPRINTS } from '../sim/modelFootprints.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'

export const TROPHY_MODEL = 'arena/trophy'

/** Where a trophy is now: the base of the cup (the world spot of a fixed one, the liner's deck point of a liner's); the cup turns by itself. */
export interface TrophyPlace { id: number; x: number; y: number; z: number }

export interface TrophyView {
  /** Shows the trophies in `places` that are within range of the camera (camX, camZ) at the clock `t` (s); every other object is dropped. */
  update(places: readonly TrophyPlace[], t: number, camX: number, camZ: number): void
  destroy(): void
}

export function buildTrophyView(catalog: Catalog): TrophyView {
  const objs = new Map<number, EngineObject3DType>()
  const drop = (id: number): void => { objs.get(id)?.destroy(); objs.delete(id) }
  return {
    update(places, t, camX, camZ) {
      const K = TUNING.trophies, seen = new Set<number>()
      for (const p of places) {
        if (Math.hypot(p.x - camX, p.z - camZ) > K.viewRange) continue
        seen.add(p.id)
        let o = objs.get(p.id)
        if (!o) {
          const e = catalog.get(TROPHY_MODEL)
          o = new EngineObject3D(vec3(p.x, p.y, p.z), e.mesh, e.texture)
          o.castShadow = true; o.receiveShadow = true
          o.scale3D = vec3(K.scale, K.scale, K.scale)
          objs.set(p.id, o)
        }
        const bob = 0.06 * Math.sin(t * 1.7 + p.id) * K.scale * MODEL_FOOTPRINTS[TROPHY_MODEL]!.size[1] // (a slow bob and turn: the one thing that moves on a still deck or a rock, so the eye finds it)
        o.pos3D = vec3(p.x, p.y + K.lift + bob, p.z)
        o.rotation3D = vec3(0, t * K.spin + p.id, 0)
      }
      for (const id of [...objs.keys()]) if (!seen.has(id)) drop(id)
    },
    destroy() { for (const id of [...objs.keys()]) drop(id) },
  }
}
