// The finds' view (Q440): the half-buried chests, crates and wrecks (src/sim/finds.ts), one object each, made and removed as the list changes. The view is built from the catalog models 'chest', 'crate'
// and 'ship-wreck'. A find being dug or searched is posed by the scene (`pose`: src/sim/digScene.ts digFindPose) until `clearPose`. Models are only made within `TUNING.finds.viewRange` m of the camera.
import type { EngineObject3D as EngineObject3DType } from 'littlejsengine'
import { EngineObject3D, vec3 } from 'littlejsengine'
import type { Find, FindKind } from '../sim/finds.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'

export interface FindView {
  /** Shows `list` (objects made for new finds within viewRange of (camX, camZ), removed for those gone or out of range). Cheap when nothing changed: call it every frame, with `version` bumped when `list`
   *  changes or the sand moved. `lieOf` says where a find's model base is and whether the sand hides it (Q681: src/sim/finds.ts findLie). */
  sync(list: readonly Find[], version: number, camX: number, camZ: number, lieOf: (f: Find) => { base: number; hidden: boolean }): void
  /** Poses find `id` by hand (y = the world height of the model's base, scale = a multiplier); it stays posed (sync leaves it alone) until `clearPose`. A scale of 0 hides it. */
  pose(id: number, x: number, y: number, z: number, yaw: number, scale: number): void
  clearPose(id?: number): void
  destroy(): void
}

const MODEL: Record<FindKind, string> = { chest: 'chest', crate: 'crate', wreck: 'ship-wreck' }
const SCALE = (k: FindKind): number => (k === 'chest' ? TUNING.finds.chestScale : k === 'crate' ? TUNING.finds.crateScale : TUNING.finds.wreckScale)
const TILT = (k: FindKind): readonly [number, number] => (k === 'crate' ? [0.1, 0.25] : k === 'wreck' ? [0.05, TUNING.finds.wreckRoll] : [0, 0]) // [pitch, roll]
const HIDDEN_Y = -5000

export function buildFindView(catalog: Catalog): FindView {
  const objs = new Map<number, { o: EngineObject3DType; f: Find }>(), posed = new Set<number>()
  let seen = -1, lastX = 1e9, lastZ = 1e9
  const make = (f: Find): EngineObject3DType => {
    const e = catalog.get(MODEL[f.kind]), o = new EngineObject3D(vec3(f.x, 0, f.z), e.mesh, e.texture)
    o.castShadow = true; o.receiveShadow = true
    return o
  }
  const place = (o: EngineObject3DType, f: Find, x: number, y: number, z: number, yaw: number, k: number): void => {
    const [pitch, roll] = TILT(f.kind), s = SCALE(f.kind) * k
    o.pos3D = vec3(x, k <= 0 ? HIDDEN_Y : y, z)
    o.rotation3D = vec3(pitch, yaw + Math.PI, roll)
    o.scale3D = vec3(s, s, s)
  }
  return {
    sync(list, version, camX, camZ, lieOf) {
      const moved = Math.hypot(camX - lastX, camZ - lastZ) > 8
      if (version === seen && !moved) return
      seen = version; lastX = camX; lastZ = camZ
      const live = new Set<number>(), R = TUNING.finds.viewRange
      for (const f of list) if (posed.has(f.id) || Math.hypot(f.x - camX, f.z - camZ) <= R) live.add(f.id)
      for (const id of posed) live.add(id) // (a find being dug stays though the list no longer holds it: a storm dying mid-scene rebuilds the list)
      for (const [id, e] of objs) if (!live.has(id)) { e.o.destroy(); objs.delete(id); posed.delete(id) }
      for (const f of list) {
        if (!live.has(f.id)) continue
        let e = objs.get(f.id)
        if (!e) { e = { o: make(f), f }; objs.set(f.id, e) } else if (posed.has(f.id)) continue
        const lie = lieOf(f)
        place(e.o, f, f.x, lie.base, f.z, f.face, lie.hidden ? 0 : 1)
      }
    },
    pose(id, x, y, z, yaw, scale) {
      const e = objs.get(id)
      if (!e) return
      posed.add(id)
      place(e.o, e.f, x, y, z, yaw, scale)
    },
    clearPose(id) {
      if (id === undefined) posed.clear()
      else posed.delete(id)
      seen = -1 // (the next sync puts the resting pose back)
    },
    destroy() { for (const e of objs.values()) e.o.destroy(); objs.clear(); posed.clear() },
  }
}
