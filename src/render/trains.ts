// The trains' view (Q260, src/sim/trains.ts): every car is one instance of its model (one set per model: the express's four cars use three models, the freight's six use five), moved every frame from the sim's poses;
// the glows (the cab ends' headlights and the stations' lamps) are additive billboards, drawn at dusk and night within TUNING.trains.lampRange. The people on the platforms go through the character view (main.ts).
import type { InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { Color, InstancedMesh3D, render3D, vec2, vec3 } from 'littlejsengine'
import { lanternLevel } from '../sim/daylight.ts'
import { CONSISTS, carPoses, trainGlows, type TrainGlow, type TrainsState } from '../sim/trains.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'
import { glowTexture } from './sky.ts'

export interface TrainView {
  /** Moves every car to its pose (call once per frame). */
  update(st: TrainsState, seed: number): void
  destroy(): void
}

export function buildTrainView(catalog: Catalog): TrainView {
  const count = new Map<string, number>()
  for (const kind of ['passenger', 'cargo'] as const) for (const c of CONSISTS[kind]) count.set(c.model, (count.get(c.model) ?? 0) + 1)
  const sets = new Map<string, { set: InstancedMesh3DType; used: number }>()
  for (const [model, n] of count) {
    const e = catalog.get(model), set = new InstancedMesh3D(e.mesh, n, e.texture)
    set.radius = 1e6
    for (let i = 0; i < n; i++) set.setTransformAt(i, vec3(0, -5000, 0), vec3(0, 0, 0), vec3(0, 0, 0))
    sets.set(model, { set, used: 0 })
  }
  const S = TUNING.trains.scale, scale = vec3(S, S, S)
  return {
    update(st, seed) {
      for (const e of sets.values()) e.used = 0
      for (const q of carPoses(st, seed)) {
        const e = sets.get(q.model)!
        e.set.setTransformAt(e.used++, vec3(q.x, q.y, q.z), vec3(q.rotX, q.rotY, 0), scale)
      }
    },
    destroy: () => sets.forEach((e) => e.set.destroy()),
  }
}

let glows: readonly TrainGlow[] = []
let level = 0
const posTmp = vec3(), sizeTmp = vec2(1), colHead = new Color(1, 0.96, 0.82, 1)

/** Call every frame: the night factor (0 day .. 1 night) and the trains' state. */
export function updateTrainGlows(st: TrainsState | undefined, seed: number | undefined, night: number): void {
  level = lanternLevel(night)
  glows = st && seed !== undefined && level > 0 ? trainGlows(st, seed) : []
}

/** Draws the glows (call from render3D.onRenderTransparent, with the lanterns). */
export function drawTrainGlows(): void {
  if (level <= 0.001 || !glows.length) return
  const tex = glowTexture()
  if (!tex) return
  const cam = render3D.camera.pos, range = TUNING.trains.lampRange
  const was = render3D.additive
  render3D.additive = true
  try {
    for (const g of glows) {
      const d = Math.hypot(g.x - cam.x, g.y - cam.y, g.z - cam.z), fade = Math.max(0, Math.min(1, (range - d) / (range * 0.25)))
      if (fade <= 0) continue
      const c = colHead
      c.a = level * fade * (1)
      sizeTmp.set(g.size, g.size)
      render3D.drawBillboard(posTmp.set(g.x, g.y, g.z), sizeTmp, tex, c)
    }
  } finally {
    render3D.additive = was
  }
}
