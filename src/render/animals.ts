// The animals' view (Q261): the nearest `TUNING.animals.maxAlive` animals within `range` m are ANIMATED objects (the cube pets are not skinned but have node animations: walk, run, eat, idle, dance,
// gesture-negative, which the engine plays through GLTFObject; their own pool and caps via buildCharacterView's options), and every other animal within `farRange` m is one INSTANCED static model per species,
// posed by place and yaw only (the dust hides most of them). The pastures' grass tufts are instanced sets too, scaled by the pasture's grass level (eaten patches shrink), for the pastures within `tuftRange` m.
import type { GLTFModel, InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { InstancedMesh3D, loadGLTF, vec3 } from 'littlejsengine'
import { ANIMAL_MODEL, type AnimalPose, type Species } from '../sim/animals.ts'
import { TUFT_MODELS, tuftScale, tuftsOf, type Pasture } from '../sim/pastures.ts'
import { CAPS } from '../sim/quality.ts'
import { TUNING } from '../sim/tuning.ts'
import { buildCharacterView, type CharacterRequest, type CharacterView } from './characters.ts'
import { selectNearest } from './characterPool.ts'
import type { Catalog } from './modelCatalog.ts'

const SPECIES: readonly Species[] = ['cow', 'deer', 'lion', 'tiger']
const SMOOTH = 0.3, SNAP = 12 // (s, m)
const CAPACITY = 96 // instanced animals per species (the sim holds at most 10 x 5 herd members and 4 x 3 cats)

/** Loads the four animated models (the node animations stay in them; the feet are at y = 0 as stored). */
export async function loadAnimalModels(base: string): Promise<Map<string, GLTFModel>> {
  const names = SPECIES.map((s) => ANIMAL_MODEL[s])
  const list = await Promise.all(names.map((n) => loadGLTF(`${base}assets/models/${n}.glb`)))
  return new Map(names.map((n, i) => [n, list[i]!]))
}

export interface AnimalView {
  /** Draws the poses (all of the groups within the far range): the nearest few animated, the rest instanced. */
  update(poses: readonly AnimalPose[], cx: number, cz: number, dt?: number): void
  /** Updates the grass tufts of the pastures near the camera (a pasture is rewritten only when its grass changed by more than 0.05 or it came into range). */
  updatePastures(grass: readonly number[], cx: number, cz: number): void
  /** How many animals are drawn animated / as instances now. */
  alive(): { animated: number; instanced: number }
  destroy(): void
}

export function buildAnimalView(models: ReadonlyMap<string, GLTFModel>, catalog: Catalog, seed: number, pastures: readonly Pasture[], ground: (x: number, z: number) => number): AnimalView {
  const A = TUNING.animals
  const animated: CharacterView = buildCharacterView(models, {
    scale: (model) => A.scale[SPECIES.find((s) => ANIMAL_MODEL[s] === model) ?? 'cow'],
    maxAlive: () => Math.min(A.maxAlive, CAPS.animalMax),
    range: () => Math.min(A.range, CAPS.animalRange),
    poolSize: Math.max(A.maxAlive, 40),
  })
  const sets = new Map<Species, { set: InstancedMesh3DType; used: number }>()
  for (const sp of SPECIES) { const e = catalog.get(ANIMAL_MODEL[sp]); const set = new InstancedMesh3D(e.mesh, CAPACITY, e.texture); set.radius = 1e6; for (let i = 0; i < CAPACITY; i++) set.setTransformAt(i, vec3(0, -5000, 0), vec3(0, 0, 0), vec3(0, 0, 0)); sets.set(sp, { set, used: 0 }) }
  // the grass tufts: a fixed slot per tuft in the set of its model
  const tufts = pastures.map((p) => tuftsOf(seed, p))
  const slot: number[][] = []
  const count = new Map<string, number>()
  tufts.forEach((list, pi) => { slot[pi] = list.map((t) => { const n = count.get(t.model) ?? 0; count.set(t.model, n + 1); return n }) })
  const tuftSets = new Map<string, InstancedMesh3DType>()
  for (const m of TUFT_MODELS) { const n = count.get(m) ?? 0; if (!n) continue; const e = catalog.get(m); const set = new InstancedMesh3D(e.mesh, n, e.texture); set.radius = 1e6; for (let i = 0; i < n; i++) set.setTransformAt(i, vec3(0, -5000, 0), vec3(0, 0, 0), vec3(0, 0, 0)); tuftSets.set(m, set) }
  const shown = pastures.map(() => -1) // the grass level each pasture's tufts were drawn at (-1 = hidden)
  let drawn = { animated: 0, instanced: 0 }
  // SMOOTHING: the sim moves in 0.5 s ticks and a group's heading, speed or mode can change at a tick, which moved the whole formation at once (animals seemed to teleport). What is drawn eases toward the sim's pose
  // (time constant `SMOOTH` s, angles the short way round); a pose farther than `SNAP` m from what is drawn (a spawn, a settle after an absence) is taken at once; dt 0 (paused, frozen) holds still.
  const shownPose = new Map<string, { x: number; z: number; rotY: number }>()
  const smoothPoses = (poses: readonly AnimalPose[], dt: number): AnimalPose[] => {
    const k = dt > 0 ? 1 - Math.exp(-dt / SMOOTH) : 0, seen = new Set<string>()
    const out = poses.map((q) => {
      seen.add(q.key)
      let d = shownPose.get(q.key)
      if (!d || Math.hypot(q.x - d.x, q.z - d.z) > SNAP) { d = { x: q.x, z: q.z, rotY: q.rotY }; shownPose.set(q.key, d) }
      else if (k > 0) {
        d.x += (q.x - d.x) * k; d.z += (q.z - d.z) * k
        let da = q.rotY - d.rotY; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI
        d.rotY += da * k
      }
      return { ...q, x: d.x, z: d.z, y: ground(d.x, d.z), rotY: d.rotY }
    })
    if (shownPose.size > poses.length) for (const key of shownPose.keys()) if (!seen.has(key)) shownPose.delete(key)
    return out
  }
  const tuftGround = tufts.map((list, pi) => list.map((t) => ground(pastures[pi]!.x + t.dx, pastures[pi]!.z + t.dz))) // (each tuft's ground height, found once)
  return {
    update(rawPoses, cx, cz, dt = 0) {
      const poses = smoothPoses(rawPoses, dt)
      const reqs: CharacterRequest[] = poses.map((q) => ({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip }))
      const picked = selectNearest(reqs, cx, cz, Math.min(A.maxAlive, CAPS.animalMax), Math.min(A.range, CAPS.animalRange))
      animated.update(picked, cx, cz)
      const taken = new Set(picked.map((r) => r.key))
      const far = Math.min(A.farRange, 1e9)
      const per = new Map<Species, number>()
      let inst = 0
      for (const q of poses) {
        if (taken.has(q.key) || Math.hypot(q.x - cx, q.z - cz) > far) continue
        const entry = sets.get(q.species)!, i = per.get(q.species) ?? 0
        if (i >= CAPACITY) continue
        per.set(q.species, i + 1)
        entry.set.setTransformAt(i, vec3(q.x, q.y, q.z), vec3(0, q.rotY, 0), vec3(q.scale, q.scale, q.scale))
        inst++
      }
      for (const [sp, entry] of sets) { const n = per.get(sp) ?? 0; for (let i = n; i < entry.used; i++) entry.set.setTransformAt(i, vec3(0, -5000, 0), vec3(0, 0, 0), vec3(0, 0, 0)); entry.used = n }
      drawn = { animated: animated.alive(), instanced: inst }
    },
    updatePastures(grass, cx, cz) {
      pastures.forEach((p, pi) => {
        const inRange = Math.hypot(p.x - cx, p.z - cz) <= A.tuftRange + p.r
        const g = grass[pi] ?? 0
        if (!inRange) { if (shown[pi]! >= 0) { tufts[pi]!.forEach((t, k) => tuftSets.get(t.model)!.setTransformAt(slot[pi]![k]!, vec3(0, -5000, 0), vec3(0, 0, 0), vec3(0, 0, 0))); shown[pi] = -1 } return }
        if (shown[pi]! >= 0 && Math.abs(shown[pi]! - g) <= 0.05) return
        shown[pi] = g
        tufts[pi]!.forEach((t, k) => {
          const x = p.x + t.dx, z = p.z + t.dz, s = tuftScale(t.scale, g)
          tuftSets.get(t.model)!.setTransformAt(slot[pi]![k]!, vec3(x, tuftGround[pi]![k]!, z), vec3(0, t.yaw, 0), vec3(s, s, s))
        })
      })
    },
    alive: () => drawn,
    destroy() {
      animated.destroy()
      for (const e of sets.values()) e.set.destroy()
      for (const s of tuftSets.values()) s.destroy()
    },
  }
}

