// Instanced prop sets: all the copies of one model (every wall piece of a village, say) drawn as one call.
// Instances sit in world space; the set is culled by one sphere around the world origin, so its radius is set from the
// farthest instance (the engine would work it out too, this just skips that work).
import type { InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { Color, InstancedMesh3D, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import type { Placed } from '../sim/village.ts'
import type { Catalog } from './modelCatalog.ts'

export interface PropSets {
  readonly sets: readonly InstancedMesh3DType[]
  /** Hides a placement's instance (a felled palm) by scaling it to nothing. */
  hide(p: Placed): void
  /** Reveals a placement built `hidden` (the stump of a felled tree). */
  show(p: Placed): void
  destroy(): void
}

/** Models drawn darker than the kit's own colours (a multiplier per instance): the mesa's cores (their grass tops are the plateau) and the village floor planks: the Nature Kit's bright materials clip to near white in the noon sun. */
const tintOf = (model: string): Color | undefined => (model === 'nature-cliff_block_rock' ? new Color(...TUNING.islands.mesaGrassTint) : model.startsWith('nature-path_wood') ? new Color(...TUNING.village.floorTint) : model === 'nature-stump_round' ? new Color(...TUNING.trees.stumpTint) : undefined)

/** One InstancedMesh3D per distinct model in `placements`. */
export function buildPropSets(catalog: Catalog, placements: readonly Placed[]): PropSets {
  const byModel = new Map<string, Placed[]>()
  for (const p of placements) {
    const list = byModel.get(p.model)
    if (list) list.push(p)
    else byModel.set(p.model, [p])
  }
  const sets: InstancedMesh3DType[] = []
  const where = new Map<Placed, { set: InstancedMesh3DType; index: number }>()
  for (const [name, list] of byModel) {
    const entry = catalog.get(name)
    const set = new InstancedMesh3D(entry.mesh, list.length, entry.texture)
    let reach = 0
    const meshRadius = entry.mesh.computeRadius()
    list.forEach((p, i) => {
      set.setTransformAt(i, vec3(p.x, p.y, p.z), vec3(0, p.yaw, 0), p.hidden ? vec3(0, 0, 0) : p.scale ? vec3(p.scale, p.scale, p.scale) : undefined)
      where.set(p, { set, index: i })
      reach = Math.max(reach, Math.hypot(p.x, p.y, p.z) + (p.scale ?? 1) * meshRadius) // the set is culled by one sphere round the origin: a scaled instance reaches `scale` times further
    })
    const tint = tintOf(name)
    if (tint) list.forEach((p, i) => set.setColorAt(i, p.tint ? new Color(Math.min(1, tint.r * p.tint[0]), Math.min(1, tint.g * p.tint[1]), Math.min(1, tint.b * p.tint[2])) : tint))
    set.radius = reach
    sets.push(set)
  }
  return {
    sets,
    hide(p) {
      const w = where.get(p)
      if (w) w.set.setTransformAt(w.index, vec3(p.x, p.y, p.z), vec3(0, p.yaw, 0), vec3(0, 0, 0))
    },
    show(p) {
      const w = where.get(p)
      if (w) w.set.setTransformAt(w.index, vec3(p.x, p.y, p.z), vec3(0, p.yaw, 0), p.scale ? vec3(p.scale, p.scale, p.scale) : undefined)
    },
    destroy: () => sets.forEach((s) => s.destroy()),
  }
}
