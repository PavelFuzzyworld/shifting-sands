// The character view (Q274 slice 1): the little people on the vessels, drawn as skinned, animated GLTFObjects (one object per character: a skinned mesh cannot be instanced, so
// the count is capped: TUNING.characters.maxAlive, nearest to the camera first, only within `range`). Objects are pooled (src/render/characterPool.ts): one pool across the models,
// a slot keeps its object and animation from frame to frame while the same character stays in range, unused objects are parked far below the world and stop animating.
// The sword-bearer's sword is one more object that hangs on the right arm joint every frame.
import type { GLTFModel, GLTFObject as GLTFObjectType } from 'littlejsengine'
import { Matrix4, loadGLTF, vec3 } from 'littlejsengine'
import { CHARACTER_FILES, SWORD, type CrewClip } from '../sim/crew.ts'
import { TUNING } from '../sim/tuning.ts'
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
  /** Holds the sword (hung on the right arm). */
  sword?: boolean
  /** Always gets a place (the player's own crew): placed before every other request. */
  keep?: boolean
}

export interface CharacterView {
  /** Draws the requests that are within range of the camera at (cx, cz), nearest first, at most TUNING.characters.maxAlive. */
  update(reqs: readonly CharacterRequest[], cx: number, cz: number): void
  /** How many characters are drawn now. */
  alive(): number
  destroy(): void
}

const PARKED_Y = -5000
/** Where the sword sits in the arm-right joint's space (m, unscaled model units). The rigs are in a T-pose with the animations bending them: the right arm lies along -X from the joint, so the fist is at x = -0.14, and every pose the sword-bearer uses turns the arm about Y or Z, so the blade (+Y in the sword model) stands up from the fist. */
const SWORD_OFFSET = { pos: [-0.14, 0, 0] as const, rot: [0, 0, 0] as const }

/** Loads the character glbs (the models stay as stored: feet at y = 0). Resolves to a view factory-ready model table. */
export async function loadCharacterModels(base: string): Promise<Map<string, GLTFModel>> {
  const list = await Promise.all(CHARACTER_FILES.map((n) => loadGLTF(`${base}assets/models/${n}.glb`)))
  return new Map(CHARACTER_FILES.map((n, i) => [n, list[i]!]))
}

interface Slot { obj: GLTFObjectType; clip: string | undefined }

export function buildCharacterView(models: ReadonlyMap<string, GLTFModel>): CharacterView {
  const park = (s: Slot): void => { s.obj.pos3D = vec3(0, PARKED_Y, 0); s.obj.animationPlaying = false; s.clip = undefined }
  const pool = new SlotPool<Slot>((model) => {
    const m = models.get(model)
    if (!m) throw new Error(`character model ${model} is not loaded`)
    const slot: Slot = { obj: m.createObject(vec3(0, PARKED_Y, 0)), clip: undefined }
    return slot
  }, (s) => s.obj.destroy(), TUNING.characters.maxAlive)
  const swordModel = models.get(SWORD)
  const sword = swordModel ? swordModel.createObject(vec3(0, PARKED_Y, 0)) : undefined
  const swordHome = (): void => { if (sword) { sword.localMatrix = undefined; sword.pos3D = vec3(0, PARKED_Y, 0) } }
  swordHome()
  let drawn = 0
  const offset = Matrix4.translation(vec3(...SWORD_OFFSET.pos)).multiply(Matrix4.rotation(vec3(...SWORD_OFFSET.rot)))
  return {
    update(reqs, cx, cz) {
      const C = TUNING.characters
      const picked = selectNearest(reqs, cx, cz, C.maxAlive, C.range)
      const { used, idle } = pool.assign(picked)
      for (const s of idle) park(s)
      let swordUsed = false
      for (const { req, slot, fresh } of used) {
        const o = slot.obj
        o.pos3D = vec3(req.x, req.y, req.z)
        o.rotation3D = vec3(req.rotX, req.rotY, req.rotZ)
        o.scale3D = vec3(C.scale, C.scale, C.scale)
        if (fresh || slot.clip !== req.clip.name) {
          o.animationPlaying = true
          o.play(req.clip.name, req.clip.loop, 1, fresh ? 0 : C.blend)
          slot.clip = req.clip.name
        }
        if (req.sword && sword) {
          const j = o.getJointMatrix('arm-right')
          if (j) { sword.localMatrix = j.copy().multiply(offset); swordUsed = true }
        }
      }
      if (!swordUsed) swordHome()
      drawn = used.length
    },
    alive: () => drawn,
    destroy() {
      pool.destroy()
      sword?.destroy()
    },
  }
}
