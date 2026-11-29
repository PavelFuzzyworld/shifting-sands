// The trains' view (Q260, Q317, src/sim/trains.ts): every car is one instance of its watercraft-pack hull at its own scale (one set per model), its deck loads (containers and piles, one set per model) ride on it,
// and between consecutive cars hang a coupling: a thin dark rope (the pack's container stretched thin and tinted) from the stern lug of one hull to the bow lug of the next, with a buoy in its middle as a fender.
// All moved every frame from the sim's poses (one scratch set of vectors: nothing is allocated per frame beyond the sim's pose list). The hulls' lit windows glow at night with the fleet's lantern level.
// The glows (the ends' headlights) are additive billboards, drawn at dusk and night within TUNING.trains.lampRange, DIRECTIONAL (glowFacing: full ahead of the lamp, none from behind it; Q630, 2026-11-23). The people on the piers go through the character view (main.ts).
import type { InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { Color, InstancedMesh3D, Light3D, render3D, vec2, vec3 } from 'littlejsengine'
import { CAPS } from '../sim/quality.ts'
import { lanternLevel } from '../sim/daylight.ts'
import { CONSISTS, carPoses, glowFacing, headPool, poolStep, slotLugs, trainGlows, type CarPose, type TrainGlow, type TrainsState } from '../sim/trains.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'
import { glowTexture } from './sky.ts'
import { containerTint, onNightLevel } from './traffic.ts'
import { buildWindowEmissiveMap } from './vesselLights.ts'
import { submitTorches } from './torches.ts'

/** Q760 slice 2: whether the car of train `train` at (x, z) is left undrawn (inside a storm seen from outside); never for the train the player rides (the caller's rule). */
export type TrainHide = (train: number, x: number, z: number) => boolean

export interface TrainView {
  /** Moves every car, load and coupling to its pose (call once per frame). */
  update(st: TrainsState, seed: number, hide?: TrainHide): void
  destroy(): void
}

/** The coupling: the rope's thickness (m), how far it reaches into each hull (m, the bow is pointed and the stern notched: the ends hide in the hulls), the buoy's drop below the rope. */
const ROPE = { thick: 0.16, embed: 0.7, drop: 0.45, tint: new Color(0.2, 0.15, 0.1, 1) }
const ROPE_MODEL = 'water/cargo-container-a', BUOY_MODEL = 'water/buoy'
/** Q597: the height (m above the ground) of a coupled boat's rope lugs. */
const BOAT_HITCH = 1.2

interface Slot { set: InstancedMesh3DType; used: number; cap: number }

export function buildTrainView(catalog: Catalog): TrainView {
  const count = new Map<string, number>()
  const bump = (m: string, n = 1): void => { count.set(m, (count.get(m) ?? 0) + n) }
  let links = 0
  for (const kind of ['passenger', 'cargo'] as const) {
    for (const c of CONSISTS[kind]) { bump(c.model); for (const l of c.loads) bump(l.model) }
    links += CONSISTS[kind].length - 1 + 2 // (Q597: + the ropes to a coupled boat: from the car ahead, to the car behind)
  }
  bump(ROPE_MODEL, links); bump(BUOY_MODEL, links)
  const sets = new Map<string, Slot>(), offs: (() => void)[] = []
  for (const [model, n] of count) {
    const e = catalog.get(model), set = new InstancedMesh3D(e.mesh, n, e.texture)
    set.radius = 1e6
    for (let i = 0; i < n; i++) set.setTransformAt(i, vec3(0, -5000, 0), vec3(0, 0, 0), vec3(0, 0, 0))
    const map = model !== ROPE_MODEL && model !== BUOY_MODEL ? buildWindowEmissiveMap(catalog, model) : undefined
    if (map) { set.emissiveMap = map; offs.push(onNightLevel((l) => { set.emissiveMapColor = new Color(l, l, l, 1) })) }
    sets.set(model, { set, used: 0, cap: n })
  }
  const pos = vec3(), rot = vec3(), sc = vec3()
  const put = (model: string, x: number, y: number, z: number, rx: number, ry: number, k: number, tint?: Color, kz = k, kx = k, ky = k): void => {
    const e = sets.get(model)!
    pos.set(x, y, z); rot.set(rx, ry, 0); sc.set(kx, ky, kz)
    e.set.setTransformAt(e.used, pos, rot, sc)
    if (tint) e.set.setColorAt(e.used, tint)
    e.used++
  }
  /** Where a car's coupling lugs are: its middle moved `s` m along its own line of travel, at the lug height above the hull's own keel. */
  const lug = (q: CarPose, s: number, hitch: number, o: { x: number; y: number; z: number }): void => { o.x = q.x + q.fx * s; o.y = q.y + hitch - Math.sin(q.flip ? -q.rotX : q.rotX) * s; o.z = q.z + q.fz * s }
  const A = { x: 0, y: 0, z: 0 }, B = { x: 0, y: 0, z: 0 }
  /** A rope with its buoy from A to B. */
  const rope = (): void => {
    const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, run = Math.hypot(dx, dz), L = Math.hypot(run, dy)
    put(ROPE_MODEL, (A.x + B.x) / 2, (A.y + B.y) / 2 - ROPE.thick / 2, (A.z + B.z) / 2, -Math.atan2(dy, run), Math.atan2(dx, dz), 1, ROPE.tint, L / 2.76, ROPE.thick / 1.38, ROPE.thick / 1.104)
    put(BUOY_MODEL, (A.x + B.x) / 2, (A.y + B.y) / 2 - ROPE.drop - 0.3, (A.z + B.z) / 2, 0, 0, 1)
  }
  return {
    update(st, seed, hide) {
      for (const e of sets.values()) e.used = 0
      const poses = carPoses(st, seed)
      for (let i = 0; i < poses.length; i++) {
        const q = poses[i]!, car = CONSISTS[st.trains[q.train]!.kind][q.car]!, S = car.scale
        if (hide && hide(q.train, q.x, q.z)) continue // (Q760: a hidden car draws nothing: no load, no rope to the next; the car before it skips its rope to this one below)
        put(q.model, q.x, q.y, q.z, q.rotX, q.rotY, S)
        const cp = Math.cos(q.rotX), sp = -Math.sin(q.rotX), sg = q.flip ? -1 : 1 // (a positive rotX tips the model's bow (+Z) down; a flipped car's bow points backwards along the line of travel)
        for (const l of car.loads) { // a load rides on its hull: the model's +Z toward the bow, the same yaw and pitch
          const along = l.bow * sg
          put(l.model, q.x + q.fx * along * cp, q.y + l.up * cp + l.bow * sp, q.z + q.fz * along * cp, q.rotX, q.rotY, l.scale, l.tint !== undefined ? containerTint(`${q.train}:${q.car}:${l.tint}`) : undefined)
        }
        const n = poses[i + 1], t = st.trains[q.train]!, ride = t.ride?.on && t.ride.open > 0.98 ? slotLugs(t, seed, ROPE.embed, BOAT_HITCH) : undefined
        if (ride && ride.bow && q.car === t.ride!.after) { lug(q, -(q.len / 2 - ROPE.embed), car.hitch, A); Object.assign(B, ride.bow); rope() } // (Q597: the coupled boat in line behind this car: a rope to its bow)
        if (n && n.train === q.train && !(hide && hide(n.train, n.x, n.z))) { // the coupling to the car behind: from this car's stern lug to the next one's bow lug
          const c2 = CONSISTS[st.trains[n.train]!.kind][n.car]!
          if (ride && q.car === t.ride!.after) { Object.assign(A, ride.stern); lug(n, n.len / 2 - ROPE.embed, c2.hitch, B); rope(); continue } // (Q597 slice 2: the boat between: from its stern to the next car)
          lug(q, -(q.len / 2 - ROPE.embed), car.hitch, A) // (the model's forward is the direction of travel for a car, away from it for a flipped one: the pose's fx, fz is the direction of travel either way)
          lug(n, n.len / 2 - ROPE.embed, c2.hitch, B)
          rope()
        }
      }
      for (const e of sets.values()) for (let i = e.used; i < e.cap; i++) e.set.setTransformAt(i, pos.set(0, -5000, 0), rot.set(0, 0, 0), sc.set(0, 0, 0)) // (Q597 review: the rope count varies with a ride: an instance not written this frame is put away, or the last rope would hang where it was)
    },
    destroy: () => { offs.forEach((f) => f()); sets.forEach((e) => e.set.destroy()) },
  }
}

let glows: readonly TrainGlow[] = []
let level = 0
const posTmp = vec3(), sizeTmp = vec2(1), colHead = new Color(1, 0.96, 0.82, 1)

let pool: Light3D | undefined, poolOn = 0, poolLevel = 0
const poolCol = new Color(1, 0.9, 0.7, 1), poolAt = { x: 0, y: -1000, z: 0 }
/** Q641: whether the ridden train's headlamp pool is lit (for the debug line and the perf report's light count). */
export const trainLightOn = (): number => (pool && pool.intensity > 0 ? 1 : 0)
/** Call every frame: the night factor (0 day .. 1 night), the trains' state and the train the player rides (Q641: its headlamp lights the sand ahead with the one train light slot, LIGHT_SLOTS_TRAIN; off by day, when not riding, and on the quality ladder's lighthouse-lamp step). */
export function updateTrainGlows(st: TrainsState | undefined, seed: number | undefined, night: number, ridden?: number, hide?: TrainHide): void {
  level = lanternLevel(night)
  glows = st && seed !== undefined && level > 0 ? trainGlows(st, seed) : []
  if (hide && glows.length) { const g = glows as TrainGlow[]; let k = 0; for (let i = 0; i < g.length; i++) if (!hide(g[i]!.train, g[i]!.x, g[i]!.z)) g[k++] = g[i]!; g.length = k } // (Q760: a hidden train's headlamps burn no flame and no glow, by the caller's train rule (never the ridden train): the glows are a fresh list each frame, filtered in place)
  const T = TUNING.trains
  if (!pool) pool = new Light3D(vec3(0, 0, 0), T.poolRadius, poolCol, 0)
  const t = st && ridden !== undefined ? st.trains[ridden] : undefined, p = t && seed !== undefined && level > 0 && CAPS.lighthouseLight ? headPool(t, seed) : undefined
  poolOn = poolStep(poolOn, !!p, 1 / 60) // (eased in and out over poolFade s: no pop when the coupling ends or the leaving starts)
  if (p) { poolAt.x = p.x; poolAt.y = p.y; poolAt.z = p.z; poolLevel = level }
  pool.pos3D.set(poolAt.x, poolAt.y, poolAt.z); pool.radius = T.poolRadius; pool.intensity = T.poolIntensity * poolLevel * poolOn
  submitTorches('train', glows, level, 0) // (Q484: the headlamps burn: a real flame on each, in the hull's bow or stern that holds it)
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
      const d = Math.hypot(g.x - cam.x, g.y - cam.y, g.z - cam.z), fade = Math.max(0, Math.min(1, (range - d) / (range * 0.25))) * glowFacing(g, cam.x, cam.y, cam.z) // (Q630: a headlight is directional: full ahead of the lamp, nothing from behind it, e.g. from the tug's deck)
      if (fade <= 0.002) continue
      const c = colHead
      c.a = level * fade
      sizeTmp.set(g.size, g.size)
      render3D.drawBillboard(posTmp.set(g.x, g.y, g.z), sizeTmp, tex, c)
    }
  } finally {
    render3D.additive = was
  }
}
