// The sail boats' moving sails (Q416, Pavel 2026-11-18: "swing plus flutter, and on all sail boats, including villages'"). Kenney's water/boat-sail-a keeps its
// canvas in a node of its own ("sail"): a main aft of the mast and a jib forward of it. The fleet view (src/render/traffic.ts) draws the hull without them and
// each sail as its own instanced set, turned about its own pivot (the mast for the main, the forestay's foot for the jib) by the boom angle that
// src/sim/sails.ts boomAngle gives for the wind; the sail logos (src/render/logos.ts) ride on the main with the same matrix.
import type { Color, Matrix4, Mesh as MeshType, Vector3 } from 'littlejsengine'
import { Mesh, buildMatrix, vec3 } from 'littlejsengine'
import { forward, right } from '../sim/axes.ts'
import { boomAngle } from '../sim/sails.ts'
import type { ShipPlacement } from '../sim/traffic.ts'
import type { CatalogEntry } from './modelCatalog.ts'

/** One movable sail: it turns about the line through `pivot` along `axis` (model space, normalised like the catalog's mesh; `axis` a unit vector pointing up),
 *  at most `max` rad either way. Its mesh is moved so `pivot` is at the origin. */
export interface RigSail { mesh: MeshType; pivot: { x: number; y: number; z: number }; axis: { x: number; y: number; z: number }; max: number }
/** A model split for its rig: the hull (everything but the sail node) and its sails. */
export interface RigModel { hull: MeshType; sails: RigSail[] }

/** The models whose sail node moves, and the node's name. */
export const SAIL_RIGS: Record<string, { node: string }> = { 'water/boat-sail-a': { node: 'sail' } }

/** The z (model space, normalised) of boat-sail-a's mast: the sail node's translation (0.575) less the footprint's centre (0.1). */
export const SKIFF_MAST_Z = 0.475
/** The main: it turns about the (upright) mast, as far as boomAngle sends it. */
export const SKIFF_MAIN = { pivot: { x: 0, y: 0, z: SKIFF_MAST_Z }, axis: { x: 0, y: 1, z: 0 }, max: Math.PI }
/** Most the jib turns (rad): its sheet holds it in far closer than the main's boom (about 35 degrees). */
export const JIB_MAX = 0.6

/** Splits a rig model: the sail node's triangles that reach forward of the mast (any corner past it by 0.225) are the jib, and so is the jib's aft edge (a tall face
 *  just behind that line, at z ~0.67, over 1 m high: the mast's hoops reach the same z but are short); the rest is the main (with the mast, which turns about its
 *  own axis unseen). The jib turns about its forestay: the slanted line from its tack (its foremost corner, low at the bow) to its head (its highest point). */
export function splitRig(entry: CatalogEntry): RigModel {
  const node = SAIL_RIGS[entry.name]!.node
  const hull = new Mesh()
  let sail: { mesh: MeshType; color: Color } | undefined
  for (const p of entry.parts) { if (p.name === node) sail = p; else hull.combine(p.mesh, undefined, p.color) }
  if (!sail) return { hull: entry.mesh, sails: [] }
  const m = sail.mesh, tri = m.indices ?? m.points.map((_, i) => i)
  const main: number[] = [], jib: number[] = []
  let tack: Vector3 | undefined, head: Vector3 | undefined
  for (let t = 0; t + 2 < tri.length; t += 3) {
    const a = m.points[tri[t]!]!, b = m.points[tri[t + 1]!]!, c = m.points[tri[t + 2]!]!
    const zMax = Math.max(a.z, b.z, c.z), zMin = Math.min(a.z, b.z, c.z), ySpan = Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y)
    const fore = zMax > SKIFF_MAST_Z + 0.225 || (zMin > SKIFF_MAST_Z + 0.18 && ySpan > 1)
    ;(fore ? jib : main).push(tri[t]!, tri[t + 1]!, tri[t + 2]!)
    if (fore) for (const v of [a, b, c]) { if (!tack || v.z > tack.z) tack = v; if (!head || v.y > head.y) head = v }
  }
  const part = (idx: number[], pivot: RigSail['pivot'], axis: RigSail['axis'], max: number): RigSail => {
    const sub = new Mesh().addTriangles(m.points, idx, m.normals.length ? m.normals : undefined, m.uvs.length ? m.uvs : undefined, m.colors.length ? m.colors : undefined)
    const mesh = new Mesh().combine(sub, vec3(-pivot.x, -pivot.y, -pivot.z), sail!.color)
    mesh.doubleSided = m.doubleSided // (the canvas material is double sided; a new Mesh is not)
    return { mesh, pivot, axis, max }
  }
  const sails = [part(main, SKIFF_MAIN.pivot, SKIFF_MAIN.axis, SKIFF_MAIN.max)]
  if (jib.length && tack && head) {
    const d = head.subtract(tack), n = d.length() || 1
    sails.push(part(jib, { x: 0, y: tack.y, z: tack.z }, { x: 0, y: d.y / n, z: d.z / n }, JIB_MAX))
  }
  return { hull, sails }
}

const hullTmp = buildMatrix(vec3(), vec3(), vec3(1, 1, 1)), localTmp = buildMatrix(vec3(), vec3(), vec3(1, 1, 1)), posTmp = vec3(), rotTmp = vec3(), scaleTmp = vec3()
/** The world matrix of a sail turned `angle` (rad, + = its back end to starboard; clamped to the sail's `max`) about its axis, on a hull placed as the fleet view
 *  places it (the +PI yaw: the Kenney models face +Z). Model starboard is -X: a right-hand turn about an upward axis takes an aft point toward -X. Written into `out`. */
export function rigMatrix(p: Pick<ShipPlacement, 'x' | 'y' | 'z' | 'pitch' | 'heading' | 'roll'>, scale: number, sail: Pick<RigSail, 'pivot' | 'axis' | 'max'>, angle: number, out: Matrix4): Matrix4 {
  buildMatrix(posTmp.set(p.x, p.y, p.z), rotTmp.set(-p.pitch, p.heading + Math.PI, p.roll), scaleTmp.set(scale, scale, scale), hullTmp)
  // The turn about the axis (Rodrigues), then back to the pivot; column major, as the engine's matrices are.
  const a = Math.max(-sail.max, Math.min(sail.max, angle)), c = Math.cos(a), s = Math.sin(a), t = 1 - c, { x, y, z } = sail.axis, L = localTmp.m
  L[0] = t * x * x + c; L[1] = t * x * y + s * z; L[2] = t * x * z - s * y; L[3] = 0
  L[4] = t * x * y - s * z; L[5] = t * y * y + c; L[6] = t * y * z + s * x; L[7] = 0
  L[8] = t * x * z + s * y; L[9] = t * y * z - s * x; L[10] = t * z * z + c; L[11] = 0
  L[12] = sail.pivot.x; L[13] = sail.pivot.y; L[14] = sail.pivot.z; L[15] = 1
  out.m.set(hullTmp.m)
  return out.multiply(localTmp)
}

/** One vessel's sail state: the smoothed boom angle and its flutter phase. */
interface SailState { boom: number; phase: number; seen: number }
export interface SailRigs {
  /** Moves each vessel's sail toward the wind's angle (`wind` = the direction it blows toward in the world, x and z; `time` s, `dt` s). `moving` = above a crawl. */
  step(id: string | number, heading: number, wind: { dx: number; dz: number }, moving: boolean, time: number, dt: number): number
  /** The angle to draw a vessel's sails at (0 for one never stepped). */
  angle(id: string | number): number
  /** Forgets the vessels not stepped since the last `sweep`. */
  sweep(): void
}

export function makeSailRigs(): SailRigs {
  const states = new Map<string | number, SailState>()
  const drawn = new Map<string | number, number>()
  let tick = 0
  return {
    step(id, heading, wind, moving, time, dt) {
      let s = states.get(id)
      if (!s) { const h = [...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); s = { boom: Number.NaN, phase: (h % 1000) / 1000 * 2 * Math.PI, seen: tick }; states.set(id, s) }
      s.seen = tick
      const [fx, fz] = forward(heading), [rx, rz] = right(heading) // (the wind in the boat's frame, as the sand ship's rig takes it)
      const b = boomAngle(wind.dx * fx + wind.dz * fz, wind.dx * rx + wind.dz * rz, Number.isNaN(s.boom) ? 0 : s.boom)
      s.boom = Number.isNaN(s.boom) ? b.angle : s.boom + (b.angle - s.boom) * (1 - Math.exp(-1.2 * dt)) // (the boom swings over slowly)
      const slack = b.irons || !moving
      const flutter = slack ? Math.sin(time * 10 + s.phase) * 0.14 + Math.sin(time * 6.7 + s.phase * 2) * 0.08 : Math.sin(time * 2.3 + s.phase) * 0.03
      const a = s.boom + flutter
      drawn.set(id, a)
      return a
    },
    angle: (id) => drawn.get(id) ?? 0,
    sweep() { for (const [id, s] of states) if (s.seen !== tick) { states.delete(id); drawn.delete(id) } tick++ },
  }
}
