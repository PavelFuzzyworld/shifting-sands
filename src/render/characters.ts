// The character view (Q274 slice 1): the little people on the vessels, drawn as skinned, animated GLTFObjects (one object per character: a skinned mesh cannot be instanced, so
// the count is capped: TUNING.characters.maxAlive, nearest to the camera first, only within `range`). Objects are pooled (src/render/characterPool.ts): one pool across the models,
// a slot keeps its object and animation from frame to frame while the same character stays in range, unused objects are parked far below the world and stop animating.
// Whatever a character holds (the sword-bearer's sword, a villager's harvested crop or crate: `hold`) is one more object that hangs on the right arm joint every frame (a few per model, made when first needed).
import type { GLTFModel, GLTFObject as GLTFObjectType } from 'littlejsengine'
import { Matrix4, loadGLTF, vec3 } from 'littlejsengine'
import { CHARACTER_FILES, SPEAR, SWORD, type CrewClip } from '../sim/crew.ts'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { SlotPool, selectNearest } from './characterPool.ts'

/** One character to draw this frame: a stable key (vessel + member), the model, the world pose (engine Euler angles) and the clip to play. */
export interface CharacterRequest {
  key: string
  model: string
  x: number
  y: number
  z: number
  rotX: number
  rotY: number
  rotZ: number
  clip: CrewClip
  /** Lying asleep (Q291): the clip is a non-looping fall (`die`) that holds its last frame; a character that is drawn from the start of the view (just came into range) is put at that last frame at once instead of falling again. */
  lying?: boolean
  /** Holds the sword (hung on the right arm). */
  sword?: boolean
  /** Holds this model (a name in CHARACTER_FILES, hung on the right arm like the sword): a harvested crop or a crate (Q292). */
  hold?: string
  /** Always gets a place (the player's own crew): placed before every other request. */
  keep?: boolean
}

export interface CharacterView {
  /** Draws the requests that are within range of the camera at (cx, cz), nearest first, at most TUNING.characters.maxAlive. */
  update(reqs: readonly CharacterRequest[], cx: number, cz: number): void
  /** How many characters are drawn now. */
  alive(): number
  /** Was the character with this key drawn by the last `update` (it was near enough and inside the cap)? */
  drawn(key: string): boolean
  destroy(): void
}

const PARKED_Y = -5000
/** Where a held model sits in the arm-right joint's space (m, unscaled model units) and how big it is drawn. The rigs are in a T-pose with the animations bending them: the right arm lies along -X from the joint, so the fist is at x = -0.14, and every pose the sword-bearer uses turns the arm about Y or Z, so the blade (+Y in the sword model) stands up from the fist. The crops and the crate are drawn small, in the hand (measured in tools/screenshots.mjs `garden`). */
interface Hold { pos: readonly [number, number, number]; rot: readonly [number, number, number]; scale: number }
const HOLDS: Record<string, Hold> = {
  [SWORD]: { pos: [-0.14, 0, 0], rot: [0, 0, 0], scale: 1 },
  [SPEAR]: { pos: [-0.14, -0.12, 0], rot: [0, 0, 0], scale: 1 }, // (Q483: the guards' torch spear: held by its lower part, the tip 0.48 up: the flame burns there)
  'nature-crop_pumpkin': { pos: [-0.14, 0.04, 0.06], rot: [0, 0, 0], scale: 0.15 },
  'nature-crop_carrot': { pos: [-0.14, 0.04, 0.06], rot: [0, 0, 0], scale: 0.15 },
  'tool-shovel': { pos: [-0.14, 0.04, 0.06], rot: [Math.PI, 0, 0], scale: 0.15 },
  crate: { pos: [-0.14, 0.04, 0.08], rot: [0, 0, 0], scale: 0.15 },
}

/** Loads the character glbs (the models stay as stored: feet at y = 0). Resolves to a view factory-ready model table. */
export async function loadCharacterModels(base: string): Promise<Map<string, GLTFModel>> {
  const list = await Promise.all(CHARACTER_FILES.map((n) => loadGLTF(`${base}assets/models/${n}.glb`)))
  return new Map(CHARACTER_FILES.map((n, i) => [n, list[i]!]))
}

interface Slot { obj: GLTFObjectType; clip: string | undefined }

/** What a view takes from TUNING / the quality caps by default (the people's) and what another view (the animals, Q261) overrides: its own model scale, how many it draws at once and how far. */
export interface ViewOpts {
  scale?: (model: string) => number
  maxAlive?: () => number
  range?: () => number
  /** How many objects the pool may hold (default TUNING.characters.maxAlive). */
  poolSize?: number
}

export function buildCharacterView(models: ReadonlyMap<string, GLTFModel>, opts: ViewOpts = {}): CharacterView {
  const maxAlive = opts.maxAlive ?? ((): number => Math.min(TUNING.characters.maxAlive, CAPS.charMax))
  const range = opts.range ?? ((): number => Math.min(TUNING.characters.range, CAPS.charRange))
  const scaleOf = opts.scale ?? ((): number => TUNING.characters.scale)
  const park = (s: Slot): void => { s.obj.pos3D = vec3(0, PARKED_Y, 0); s.obj.animationPlaying = false; s.clip = undefined }
  const pool = new SlotPool<Slot>((model) => {
    const m = models.get(model)
    if (!m) throw new Error(`character model ${model} is not loaded`)
    const slot: Slot = { obj: m.createObject(vec3(0, PARKED_Y, 0)), clip: undefined }
    return slot
  }, (s) => s.obj.destroy(), opts.poolSize ?? TUNING.characters.maxAlive)
  /** The held objects: a few per model, the first `heldUsed[model]` of them in use this frame. */
  const held = new Map<string, GLTFObjectType[]>()
  const heldUsed = new Map<string, number>()
  const heldHome = (o: GLTFObjectType): void => { o.localMatrix = undefined; o.pos3D = vec3(0, PARKED_Y, 0) }
  const heldObject = (model: string): GLTFObjectType | undefined => {
    const m = models.get(model)
    if (!m) return undefined
    let list = held.get(model)
    if (!list) { list = []; held.set(model, list) }
    const n = heldUsed.get(model) ?? 0
    heldUsed.set(model, n + 1)
    if (!list[n]) { list[n] = m.createObject(vec3(0, PARKED_Y, 0)); heldHome(list[n]!) }
    return list[n]
  }
  const offsets = new Map<string, Matrix4>()
  const offsetOf = (model: string): Matrix4 => {
    let m = offsets.get(model)
    if (!m) { const h = HOLDS[model] ?? HOLDS[SWORD]!; m = Matrix4.translation(vec3(...h.pos)).multiply(Matrix4.rotation(vec3(...h.rot))).multiply(Matrix4.scaling(vec3(h.scale, h.scale, h.scale))); offsets.set(model, m) }
    return m
  }
  let drawn = 0
  let drawnKeys = new Set<string>()
  return {
    update(reqs, cx, cz) {
      const C = TUNING.characters
      const picked = selectNearest(reqs, cx, cz, maxAlive(), range()) // (the pool keeps its size: only fewer are chosen)
      const { used, idle } = pool.assign(picked)
      for (const s of idle) park(s)
      heldUsed.clear()
      for (const { req, slot, fresh } of used) {
        const o = slot.obj
        o.pos3D = vec3(req.x, req.y, req.z)
        o.rotation3D = vec3(req.rotX, req.rotY, req.rotZ)
        const sc = scaleOf(req.model)
        o.scale3D = vec3(sc, sc, sc)
        if (fresh || slot.clip !== req.clip.name) {
          o.animationPlaying = true
          o.play(req.clip.name, req.clip.loop, 1, fresh ? 0 : C.blend)
          slot.clip = req.clip.name
          if (fresh && req.lying && o.animation) o.setAnimationTime(o.animation.duration) // already down: no fall to watch
        }
        const model = req.hold ?? (req.sword ? SWORD : undefined)
        if (model) {
          const j = o.getJointMatrix('arm-right'), h = heldObject(model)
          if (j && h) h.localMatrix = j.copy().multiply(offsetOf(model))
        }
      }
      for (const [model, list] of held) for (let n = heldUsed.get(model) ?? 0; n < list.length; n++) heldHome(list[n]!) // (the unused ones go back below the world)
      drawn = used.length
      drawnKeys = new Set(used.map((u) => u.req.key))
    },
    alive: () => drawn,
    drawn: (key) => drawnKeys.has(key),
    destroy() {
      pool.destroy()
      for (const list of held.values()) for (const o of list) o.destroy()
    },
  }
}
