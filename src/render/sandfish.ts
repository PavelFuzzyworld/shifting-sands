// The sand fish's view (Q261, src/sim/sandfish.ts): one instanced set of the cube pets' fish (not animated: the tail wiggle is a yaw in the pose), up to TUNING.animals.fishMax of them.
import type { InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { InstancedMesh3D, vec3 } from 'littlejsengine'
import { ANIMAL_MODEL } from '../sim/animals.ts'
import type { FishPose } from '../sim/sandfish.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'

export interface SandFishView {
  update(poses: readonly FishPose[]): void
  destroy(): void
}

export function buildSandFishView(catalog: Catalog): SandFishView {
  const cap = Math.max(TUNING.animals.fishMax, 16), e = catalog.get(ANIMAL_MODEL.fish)
  const set: InstancedMesh3DType = new InstancedMesh3D(e.mesh, cap, e.texture)
  set.radius = 1e6
  const hide = (i: number): void => set.setTransformAt(i, vec3(0, -5000, 0), vec3(0, 0, 0), vec3(0, 0, 0))
  for (let i = 0; i < cap; i++) hide(i)
  let used = 0
  return {
    update(poses) {
      const n = Math.min(cap, poses.length)
      for (let i = 0; i < n; i++) { const q = poses[i]!; set.setTransformAt(i, vec3(q.x, q.y, q.z), vec3(q.rotX, q.rotY, 0), vec3(q.scale, q.scale, q.scale)) }
      for (let i = n; i < used; i++) hide(i)
      used = n
    },
    destroy: () => set.destroy(),
  }
}
