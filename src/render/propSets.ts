// Instanced prop sets: all the copies of one model (every wall piece of a village, say) drawn as one call.
// Instances sit in world space; the set is culled by one sphere around the world origin, so its radius is set from the
// farthest instance (the engine would work it out too, this just skips that work).
import type { InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { Color, InstancedMesh3D, vec3 } from 'littlejsengine'
import { LIGHTHOUSE_FIRE, LIGHTHOUSE_PIECES } from '../sim/lighthouses.ts'
import { deepInRegion, hiddenByMoving, stormHideTouchesMoving, stormHideTouchesRegion, type StormHide } from '../sim/storms.ts'
import type { Region } from '../sim/pirateLine.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Placed } from '../sim/village.ts'
import type { Catalog } from './modelCatalog.ts'
import { onNightLevel } from './traffic.ts'
import { buildWindowEmissiveMap } from './vesselLights.ts'

export interface PropSets {
  readonly sets: readonly InstancedMesh3DType[]
  /** Hides a placement's instance (a felled palm) by scaling it to nothing. */
  hide(p: Placed): void
  /** Reveals a placement built `hidden` (the stump of a felled tree). */
  show(p: Placed): void
  /** Draws a placement at `k` of its size, `dy` metres above its place (Q347: the dock pieces popping up in the build scene). */
  pose(p: Placed, k: number, dy: number): void
  /** Draws a placement somewhere else: at (x, y, z), turned `yaw`, at `k` of its size (Q347: the logs swinging onto the deck). */
  place(p: Placed, x: number, y: number, z: number, yaw: number, k: number, tilt?: number): void
  /** Q823: multiplies a placement's colour to its model's base tint times `mult` (r, g, b), REPLACING the placement's own `tint`; undefined = plain: the pirate base's pieces darken as they fall into ruins. */
  recolor(p: Placed, mult: readonly [number, number, number] | undefined): void
  /** Q760: masks the instances that stand inside a storm (not drawn) and shows those that no longer do. Composes with hide / show / pose / place: a masked instance keeps taking their changes and shows the latest when unmasked (a felled palm stays felled). Returns how many are masked. */
  stormMask(h: StormHide): number
  /** How many instances the storm masks now. */
  maskedCount(): number
  destroy(): void
}

/** Never masked by a storm (Q760): the lighthouse towers (their beams and lamp glow stay drawn by design, a beam must not hang over nothing). */
const EXEMPT: ReadonlySet<string> = new Set([...LIGHTHOUSE_PIECES, LIGHTHOUSE_FIRE])

/** One set's storm-mask bookkeeping: each instance's place, whether it is masked, the 16 floats of a masked instance's real matrix (the mask zeroes its 3x3 so it draws as nothing), and the box of the places. */
interface Mask { xs: Float32Array; zs: Float32Array; on: Uint8Array; stash: Float32Array | undefined; n: number; exempt: boolean; region: Region | undefined; deep: Uint8Array | undefined; x0: number; z0: number; x1: number; z1: number }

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
  const where = new Map<Placed, { set: InstancedMesh3DType; index: number; mask: Mask; base: Color | undefined }>()
  const masks: { set: InstancedMesh3DType; mask: Mask }[] = []
  let maskedNow = 0
  const offs: (() => void)[] = []
  for (const [name, list] of byModel) {
    const entry = catalog.get(name)
    const set = new InstancedMesh3D(entry.mesh, list.length, entry.texture)
    let reach = 0
    const baseTint = tintOf(name)
    const mask: Mask = { xs: new Float32Array(list.length), zs: new Float32Array(list.length), on: new Uint8Array(list.length), stash: undefined, n: 0, exempt: EXEMPT.has(name), region: undefined, deep: undefined, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }
    masks.push({ set, mask })
    const meshRadius = entry.mesh.computeRadius()
    list.forEach((p, i) => {
      set.setTransformAt(i, vec3(p.x, p.y, p.z), vec3(p.tilt ?? 0, p.yaw, 0), p.hidden ? vec3(0, 0, 0) : p.scale ? vec3(p.scale, p.scale, p.scale) : undefined)
      where.set(p, { set, index: i, mask, base: baseTint })
      mask.xs[i] = p.x; mask.zs[i] = p.z
      mask.x0 = Math.min(mask.x0, p.x); mask.x1 = Math.max(mask.x1, p.x); mask.z0 = Math.min(mask.z0, p.z); mask.z1 = Math.max(mask.z1, p.z)
      reach = Math.max(reach, Math.hypot(p.x, p.y, p.z) + (p.scale ?? 1) * meshRadius) // the set is culled by one sphere round the origin: a scaled instance reaches `scale` times further
    })
    const tint = tintOf(name) // (a model with no base tint still takes a per-instance one: the broken dock's planks)
    if (tint || list.some((p) => p.tint)) { const base = tint ?? new Color(1, 1, 1); list.forEach((p, i) => set.setColorAt(i, p.tint ? new Color(Math.min(1, base.r * p.tint[0]), Math.min(1, base.g * p.tint[1]), Math.min(1, base.b * p.tint[2])) : base)) }
    if (name.startsWith('water/boat-house')) { // Q238 slice 3: a houseboat village's windows glow at night, like the trains' houseboats (the fleet's lantern level)
      const map = buildWindowEmissiveMap(catalog, name)
      if (map) { set.emissiveMap = map; offs.push(onNightLevel((l) => { set.emissiveMapColor = new Color(l, l, l, 1) })) }
    }
    set.radius = reach
    sets.push(set)
  }
  const hideMatrix = (set: InstancedMesh3DType, m: Mask, i: number): void => { // (keeps the real matrix in the stash, zeroes its 3x3: it draws as nothing)
    const d = set.matrixData, k = i * 16
    if (!m.stash) m.stash = new Float32Array(set.maxCount * 16)
    m.stash.set(d.subarray(k, k + 16), k)
    d[k] = d[k + 1] = d[k + 2] = d[k + 4] = d[k + 5] = d[k + 6] = d[k + 8] = d[k + 9] = d[k + 10] = 0
    set.markDirty(i)
  }
  /** After a placement call: a masked instance has the new matrix in the set; stash it and mask it again. */
  const remask = (w: { set: InstancedMesh3DType; index: number; mask: Mask }): void => { if (w.mask.on[w.index]) hideMatrix(w.set, w.mask, w.index) }
  return {
    sets,
    hide(p) {
      const w = where.get(p)
      if (w) { w.set.setTransformAt(w.index, vec3(p.x, p.y, p.z), vec3(p.tilt ?? 0, p.yaw, 0), vec3(0, 0, 0)); remask(w) }
    },
    show(p) {
      const w = where.get(p)
      if (w) { w.set.setTransformAt(w.index, vec3(p.x, p.y, p.z), vec3(p.tilt ?? 0, p.yaw, 0), p.scale ? vec3(p.scale, p.scale, p.scale) : undefined); remask(w) }
    },
    pose(p, k, dy) {
      const w = where.get(p), sc = (p.scale ?? 1) * Math.max(0, k)
      if (w) { w.set.setTransformAt(w.index, vec3(p.x, p.y + dy, p.z), vec3(p.tilt ?? 0, p.yaw, 0), vec3(sc, sc, sc)); remask(w) }
    },
    place(p, x, y, z, yaw, k, tilt = 0) {
      const w = where.get(p), sc = (p.scale ?? 1) * Math.max(0, k)
      if (!w) return
      w.set.setTransformAt(w.index, vec3(x, y, z), vec3(tilt, yaw, 0), vec3(sc, sc, sc))
      remask(w)
      w.set.radius = Math.max(w.set.radius, Math.hypot(x, y, z) + 10 * sc) // (the set is culled by one sphere round the origin, sized at build: a piece moved farther out must grow it, or the whole set vanishes)
    },
    recolor(p, mult) {
      const w = where.get(p)
      if (!w) return
      const b = w.base ?? new Color(1, 1, 1), m = mult ?? [1, 1, 1]
      w.set.setColorAt(w.index, new Color(Math.min(1, b.r * m[0]), Math.min(1, b.g * m[1]), Math.min(1, b.b * m[2])))
    },
    stormMask(h) {
      for (const { set, mask: m } of masks) {
        if (m.exempt) continue
        const moving = stormHideTouchesMoving(h, m.x0, m.z0, m.x1, m.z1), reg = stormHideTouchesRegion(h, m.x0, m.z0, m.x1, m.z1)
        if (!moving && !reg && !m.n) continue // (nothing here is under a storm and nothing is masked: the common case, two box tests)
        if (reg && (m.region !== h.region || !m.deep)) { // (the region never moves: which instances lie deep in it is worked out once per set)
          const r = h.region!
          m.region = r; m.deep = new Uint8Array(m.xs.length)
          for (let i = 0; i < m.xs.length; i++) m.deep[i] = deepInRegion(r, m.xs[i]!, m.zs[i]!) ? 1 : 0
        }
        for (let i = 0; i < m.xs.length; i++) {
          const want = (moving && hiddenByMoving(h, m.xs[i]!, m.zs[i]!)) || (reg && m.deep![i] === 1)
          if (want === !!m.on[i]) continue
          if (want) { hideMatrix(set, m, i); m.on[i] = 1; m.n++; maskedNow++ }
          else { // (unmask: the stash holds the real matrix, whatever hide / show / pose / place did meanwhile)
            const d = set.matrixData, k = i * 16
            d.set(m.stash!.subarray(k, k + 16), k)
            set.markDirty(i); m.on[i] = 0; m.n--; maskedNow--
          }
        }
      }
      return maskedNow
    },
    maskedCount: () => maskedNow,
    destroy: () => { offs.forEach((f) => f()); sets.forEach((s) => s.destroy()) },
  }
}
