// The fleet view (Q213, Q237): one InstancedMesh3D per model in use (hull models and the tow boat's deck loads), made the first time a vessel of that model is
// within view. Every frame the visible vessels of a model are packed at the front of its set and `count` says how many draw (0 = nothing drawn, no scaling to
// nothing). A vessel beyond TUNING.traffic.viewRange of the player is skipped. Instances are in world space and each set is culled by one sphere round the
// origin, so its radius covers the whole world. A deck load rides on its hull (same yaw, pitch and roll) and shows only while the vessel `loaded`.
import type { InstancedMesh3D as InstancedMesh3DType } from 'littlejsengine'
import { Color, InstancedMesh3D, buildMatrix, vec3 } from 'littlejsengine'
import { HULLS, type HullKind } from '../sim/hulls.ts'
import type { ShipPlacement } from '../sim/traffic.ts'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import type { Catalog } from './modelCatalog.ts'
import { buildWindowEmissiveMap } from './vesselLights.ts'
import { SAIL_RIGS, rigMatrix, splitRig, type RigModel } from './sailRig.ts'

/** One vessel to draw: its pose (from `placementAt`), what it is, and whether its deck load is aboard. `id` picks the container colour. */
export interface FleetItem {
  id: number | string
  hull: HullKind
  loaded: boolean
  p: ShipPlacement
}

export interface TrafficView {
  /** Draws the vessels (undefined entries are skipped) as seen from the player at (px, pz). `sailAngle` = the angle a sail boat's sails are turned to (Q416,
   *  src/render/sailRig.ts; 0 when absent). */
  update(items: readonly (FleetItem | undefined)[], px: number, pz: number, sailAngle?: (it: FleetItem) => number): void
  destroy(): void
}

/** Container colours (multiplied with the texture: muted, so they read as painted steel). */
const CONTAINER_TINTS = [new Color(1, 1, 1), new Color(1, 0.55, 0.45), new Color(0.55, 0.75, 1), new Color(0.65, 1, 0.65), new Color(1, 0.9, 0.5), new Color(0.85, 0.65, 1)]
export const containerTint = (id: number | string): Color => {
  const key = String(id)
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return CONTAINER_TINTS[h % CONTAINER_TINTS.length]!
}

interface Slot {
  mesh: InstancedMesh3DType
  /** Instances placed so far this frame. */
  n: number
  tinted: boolean
}

// Lit windows at night (Q267): every water/ model gets the window emissive map, scaled by the lantern level (setNightLevel). Views register so a level change reaches live sets.
let nightLevel = 0
const nightAppliers = new Set<() => void>()
/** The lantern level (0..1, daylight.lanternLevel(night)) the fleet's lit windows glow at. Call every frame; cheap when unchanged. */
export function setNightLevel(level: number): void {
  if (level === nightLevel) return
  nightLevel = level
  for (const f of nightAppliers) f()
}

/** Registers a callback for the lantern level (called at once with the present one, and on every change); returns the function that removes it (the trains' view lights its houseboats' windows with it, Q317). */
export function onNightLevel(f: (level: number) => void): () => void {
  const g = (): void => f(nightLevel)
  nightAppliers.add(g)
  g()
  return () => { nightAppliers.delete(g) }
}

/** Q558 S5 (Pavel, 2026-11-27: NPC ships are "only tossed" in a Fury, never damaged): `at(x, z)` = how hard a Fury shakes things there, 0..1 (undefined = no Fury: nothing is added); `t` = the storm clock (s). Visual only: a little extra roll, pitch and heave (TUNING.fury.npcRoll rad). */
let toss: ((x: number, z: number) => number) | undefined, tossT = 0
export function setStormToss(at: ((x: number, z: number) => number) | undefined, t: number): void { toss = at; tossT = t }
/** The extra roll, pitch (rad) and heave (m) at a vessel's spot for a toss `k` 0..1, `t` s and a per-vessel phase. Pure (tested). */
export function tossOf(k: number, t: number, phase: number): { roll: number; pitch: number; heave: number } {
  const a = TUNING.fury.npcRoll * Math.max(0, Math.min(1, k))
  return { roll: a * Math.sin(t * 2.1 + phase), pitch: a * 0.6 * Math.sin(t * 1.6 + phase * 1.7 + 1), heave: 3 * a * Math.sin(t * 2.7 + phase * 0.6) }
}

let ownBoat = false // (the player's own dinghy / sailboat is drawn through here too: never tossed)
const posTmp = vec3(), rotTmp = vec3(), scaleTmp = vec3(), sailTmp = buildMatrix(vec3())

export function buildTrafficView(catalog: Catalog, capacity: number): TrafficView {
  const sets = new Map<string, Slot>()
  let cap = Math.max(8, capacity)
  const radius = TUNING.world.size * Math.SQRT1_2 + 30
  const rigs = new Map<string, RigModel>() // (Q416: a sail boat's hull is drawn without its sails; each sail is a set of its own, `${model}#sail${i}`)
  const rigOf = (model: string): RigModel | undefined => {
    if (!SAIL_RIGS[model]) return undefined
    let r = rigs.get(model)
    if (!r) rigs.set(model, (r = splitRig(catalog.get(model))))
    return r
  }
  const make = (model: string, room: number): Slot => {
    const [base, sail] = model.split('#sail'), entry = catalog.get(base!), rig = rigOf(base!)
    const geo = rig ? (sail === undefined ? rig.hull : rig.sails[Number(sail)]!.mesh) : entry.mesh
    const mesh: InstancedMesh3DType = new InstancedMesh3D(geo, room, entry.texture)
    mesh.radius = radius
    mesh.count = 0
    const map = model.startsWith('water/') && sail === undefined ? buildWindowEmissiveMap(catalog, base!) : undefined
    if (map) { mesh.emissiveMap = map; mesh.emissiveMapColor = new Color(nightLevel, nightLevel, nightLevel, 1) }
    return { mesh, n: 0, tinted: model.includes('container') }
  }
  const setFor = (model: string): Slot => {
    let s = sets.get(model)
    if (!s) sets.set(model, (s = make(model, cap)))
    return s
  }
  /** Places one instance (the hull's own rotation: the Kenney models face +Z, hence the +PI yaw, and a positive X rotation tips the bow DOWN). */
  const put = (s: Slot, x: number, y: number, z: number, p: ShipPlacement, k: number, tint?: Color): void => {
    if (s.n >= s.mesh.maxCount) return
    let ex = 0, ep = 0, eh = 0
    if (toss && !ownBoat) { const k = toss(x, z); if (k > 0.02) { const o = tossOf(k, tossT, x * 0.37 + z * 0.23); ex = o.roll; ep = o.pitch; eh = o.heave } }
    posTmp.set(x, y + eh, z)
    rotTmp.set(-p.pitch - ep, p.heading + Math.PI, p.roll + ex)
    scaleTmp.set(k, k, k)
    s.mesh.setTransformAt(s.n, posTmp, rotTmp, scaleTmp)
    if (tint) s.mesh.setColorAt(s.n, tint)
    s.n++
  }
  const applyNight = (): void => { for (const s of sets.values()) if (s.mesh.emissiveMap) s.mesh.emissiveMapColor = new Color(nightLevel, nightLevel, nightLevel, 1) }
  nightAppliers.add(applyNight)
  return {
    update(items, px, pz, sailAngle) {
      if (items.length > cap) { // more vessels than room: rebuild the sets bigger (rare)
        cap = items.length * 2
        for (const s of sets.values()) s.mesh.destroy()
        sets.clear()
      }
      for (const s of sets.values()) s.n = 0
      const range = Math.min(TUNING.traffic.viewRange, CAPS.trafficViewRange) // the quality ladder (Q294) can shorten it
      for (const it of items) {
        if (!it) continue
        const p = it.p
        ownBoat = it.id === 'player'
        if (!ownBoat && Math.hypot(p.x - px, p.z - pz) > range) continue // (the player's own boat is always drawn: Q818 S2, the render centre can be far from it)
        const hull = HULLS[it.hull]
        put(setFor(hull.model), p.x, p.y, p.z, p, hull.scale)
        const rig = rigOf(hull.model)
        if (rig) {
          const a = sailAngle?.(it) ?? 0
          rig.sails.forEach((sl, i) => {
            const s = setFor(`${hull.model}#sail${i}`)
            if (s.n >= s.mesh.maxCount) return
            s.mesh.setMatrixAt(s.n++, rigMatrix(p, hull.scale, sl, a, sailTmp))
          })
        }
        if (hull.deck && it.loaded) {
          const d = hull.deck, cp = Math.cos(p.pitch), sp = Math.sin(p.pitch)
          // forward is (-sin heading, -cos heading); a positive pitch lifts the bow
          const along = d.bow * cp
          const s = setFor(d.model)
          put(s, p.x - Math.sin(p.heading) * along, p.y + d.up * cp + d.bow * sp, p.z - Math.cos(p.heading) * along, p, d.scale, s.tinted ? containerTint(it.id) : undefined)
        }
      }
      for (const s of sets.values()) s.mesh.count = s.n
    },
    destroy() {
      nightAppliers.delete(applyNight)
      for (const s of sets.values()) s.mesh.destroy()
      sets.clear()
    },
  }
}
