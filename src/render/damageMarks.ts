// Q586 (Pavel 2026-11-22): a ship's damage drawn on its model: SCORCH marks on both sides of the hull (bent to the hull's side, which is measured from the hull mesh at attach time) and RIPS on both faces of a torn sail, from src/sim/damageLook.ts.
// The texture is drawn in code (no art file): cell 0 a char blotch, cell 1 a rip. All the hull's marks are ONE mesh (one draw call), a child of the hull part; each torn sail's rips are one child of that sail part (they turn with the bracing).
// Decals are opaque and alpha cut (src/render/decals.ts). A part that is hidden (the sand ship while the player sails the dinghy: main.ts showDeep takes its mesh away) gets no new mark (a tile without a mesh would draw as a flat square): it is built once
// the part is shown again (`set` is called every frame).
import type { EngineObject3D as EngineObject3DType, GLTFObject, Vector3 } from 'littlejsengine'
import { Color, EngineObject3D, Mesh, TextureInfo, TileInfo, vec2, vec3 } from 'littlejsengine'
import { LIFT, SHIP_SAILS, profile } from './decals.ts'
import { lookKey, ripSpots, scorchSpots, type DamageLook } from '../sim/damageLook.ts'
import { MODEL_FOOTPRINTS } from '../sim/modelFootprints.ts'
import { mulberry32 } from '../sim/rng.ts'
import { TUNING } from '../sim/tuning.ts'

export interface DamageTextures { texture: TextureInfo; tile: TileInfo }
const CELL = 128
const UV_CHAR = [0, 0, 0.5, 1] as const, UV_RIP = [0.5, 0, 0.5, 1] as const

/** The marks' texture: a 256 x 128 canvas, drawn once (seeded, so it is the same every run). */
export function makeDamageTextures(): DamageTextures {
  const c = document.createElement('canvas')
  c.width = 2 * CELL; c.height = CELL
  const g = c.getContext('2d')!, r = mulberry32(586)
  const blob = (cx: number, cy: number, rad: number, fill: string): void => { // (a ragged round blot)
    g.beginPath()
    for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI * 2, k = rad * (0.72 + r() * 0.42); i ? g.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k) : g.moveTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k) }
    g.closePath(); g.fillStyle = fill; g.fill()
  }
  // cell 0: char: a dark brown blot with smaller black blots and a few bare-wood specks
  blob(64, 64, 50, 'rgb(46, 30, 20)')
  for (let i = 0; i < 9; i++) blob(64 + (r() - 0.5) * 60, 64 + (r() - 0.5) * 60, 10 + r() * 14, 'rgb(16, 12, 10)')
  for (let i = 0; i < 6; i++) blob(64 + (r() - 0.5) * 70, 64 + (r() - 0.5) * 70, 3 + r() * 3, 'rgb(92, 60, 36)')
  // cell 1: a rip: a frayed pale rim round a dark jagged hole
  blob(CELL + 64, 64, 46, 'rgb(196, 182, 150)')
  g.beginPath()
  for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2, k = (i % 2 ? 18 : 40) * (0.7 + r() * 0.5); i ? g.lineTo(CELL + 64 + Math.cos(a) * k, 64 + Math.sin(a) * k) : g.moveTo(CELL + 64 + Math.cos(a) * k, 64 + Math.sin(a) * k) }
  g.closePath(); g.fillStyle = 'rgb(28, 22, 18)'; g.fill()
  const texture = new TextureInfo(c, true, false, false)
  return { texture, tile: new TileInfo(vec2(0, 0), vec2(2 * CELL, CELL), texture) }
}

export interface DamageMarks {
  /** The look to show now (cheap when it is unchanged). */
  set(look: DamageLook): void
  destroy(): void
}

/** The outermost x of the triangles of `pts` / `tris` on `side` (+1 = +X) at height y, along z; undefined when the line misses the hull. */
function sideX(pts: readonly Vector3[], tris: readonly number[], side: 1 | -1, y: number, z: number): number | undefined {
  let best: number | undefined
  for (let t = 0; t + 2 < tris.length; t += 3) {
    const a = pts[tris[t]!]!, b = pts[tris[t + 1]!]!, c = pts[tris[t + 2]!]!
    if ((a.x * side < 0 && b.x * side < 0 && c.x * side < 0)) continue
    const d = (b.y - a.y) * (c.z - a.z) - (c.y - a.y) * (b.z - a.z) // (barycentric in the y-z plane)
    if (Math.abs(d) < 1e-9) continue
    const u = ((y - a.y) * (c.z - a.z) - (c.y - a.y) * (z - a.z)) / d, v = ((b.y - a.y) * (z - a.z) - (y - a.y) * (b.z - a.z)) / d
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
    const x = a.x + u * (b.x - a.x) + v * (c.x - a.x)
    if (x * side > 0 && (best === undefined || x * side > best * side)) best = x
  }
  return best
}
/** A mesh's triangles as vertex numbers (an indexed mesh's, or a strip's). */
const trianglesOf = (m: Mesh): number[] => {
  if (m.indices) return m.indices
  const out: number[] = []
  for (let i = 0; i + 2 < m.points.length; i++) out.push(...(i % 2 ? [i + 1, i, i + 2] : [i, i + 1, i + 2]))
  return out
}

/** Appends a decal grid (nu x nv cells) to the arrays. */
function addGrid(pts: Vector3[], uvs: ReturnType<typeof vec2>[], idx: number[], at: (u: number, v: number) => Vector3, nu: number, nv: number, uv: readonly [number, number, number, number]): void {
  const o = pts.length, row = nu + 1
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pts.push(at(i / nu, j / nv)); uvs.push(vec2(uv[0] + uv[2] * i / nu, uv[1] + uv[3] * j / nv)) }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const tl = o + j * row + i, tr = tl + 1, bl = tl + row, br = bl + 1; idx.push(tl, bl, br, tl, br, tr) }
}
const meshOf = (pts: Vector3[], uvs: ReturnType<typeof vec2>[], idx: number[]): Mesh => { const m = new Mesh().addTriangles(pts, idx, undefined, uvs).computeNormals(true); m.doubleSided = true; return m }

/** The damage marks of one ship object (`model` = its model name: the hull part is the part of that name; `seed` + `id` place the marks: the same ship always shows the same ones). */
export function attachDamageMarks(obj: GLTFObject, model: string, seed: number, id: string, tex: DamageTextures): DamageMarks {
  const parts = obj.model.parts.map((p, i) => ({ name: p.name, o: obj.parts[i] as EngineObject3DType }))
  const hull = parts.find((p) => p.name === model)?.o, sails = parts.filter((p) => p.name.startsWith('sail'))
  const nodes = MODEL_FOOTPRINTS[model]?.nodes ?? []
  const pts0 = hull?.mesh?.points ?? [], tris = hull?.mesh ? trianglesOf(hull.mesh) : []
  const widthCache = new Map<string, number>()
  const width = (side: 1 | -1, y: number, z: number): number => { // (the hull's half width there, measured once per 5 cm cell)
    const k = `${side}:${Math.round(y * 20)}:${Math.round(z * 20)}`
    let w = widthCache.get(k)
    if (w === undefined) { w = Math.abs(sideX(pts0, tris, side, y, z) ?? 2.4); widthCache.set(k, w) }
    return w
  }
  /** Takes a mark down and frees its GPU buffers at once (a mark is rebuilt whenever the look changes; a hidden one's mesh is with showDeep and is freed when collected). */
  const drop = (o: EngineObject3DType | undefined): void => { o?.mesh?.dispose(); o?.destroy() }
  let hullMark: EngineObject3DType | undefined, sailMarks: (EngineObject3DType | undefined)[] = [], key = '', dirty = false

  const buildHull = (look: DamageLook): void => {
    drop(hullMark); hullMark = undefined
    const n = look.scorch + (look.burnt ? TUNING.battle.look.burnt : 0)
    if (!hull || n <= 0) return
    const pts: Vector3[] = [], uvs: ReturnType<typeof vec2>[] = [], idx: number[] = []
    const spots = scorchSpots(seed, id, model, n)
    spots.forEach((s, i) => {
      const big = i % n >= look.scorch ? 1.6 : 1, size = s.size * big, c = Math.cos(s.spin), sn = Math.sin(s.spin)
      addGrid(pts, uvs, idx, (u, v) => {
        const a0 = (u - 0.5) * size, b0 = (0.5 - v) * size, a = a0 * c - b0 * sn, b = a0 * sn + b0 * c
        const y = s.y + b, z = s.z + (s.side === 1 ? -a : a) // (seen from +X the viewer's right is -Z)
        return vec3(s.side * (width(s.side, y, z) + LIFT), y, z)
      }, 3, 3, UV_CHAR)
    })
    hullMark = new EngineObject3D(vec3(), meshOf(pts, uvs, idx), tex.tile, new Color(1, 1, 1, 1))
    hull.addChild(hullMark)
    hullMark.pos3D = vec3()
  }
  const buildSail = (i: number, look: DamageLook): void => {
    drop(sailMarks[i]); sailMarks[i] = undefined
    const part = sails[i], n = look.rips[i] ?? 0, sh = part && SHIP_SAILS[part.name], t = part && nodes.find((q) => q.name === part.name)?.t
    if (!part || !sh || !t || n <= 0 || look.sails[i] !== 'torn') return
    const ty = t[1]!, tz = t[2]!, W = sh.size * 1.25, lift = LIFT + 0.03 // (over the logo)
    const pts: Vector3[] = [], uvs: ReturnType<typeof vec2>[] = [], idx: number[] = []
    for (const r of ripSpots(seed, id, i, n)) {
      const X = (r.u - 0.5) * W, Y = sh.y + (0.5 - r.v) * W, c = Math.cos(r.spin), sn = Math.sin(r.spin)
      for (const face of ['aft', 'fore'] as const) addGrid(pts, uvs, idx, (u, v) => {
        const a0 = (u - 0.5) * r.size, b0 = (0.5 - v) * r.size, a = a0 * c - b0 * sn, b = a0 * sn + b0 * c, yl = Y + b
        return face === 'aft' ? vec3(X - a, ty + yl, tz + profile(sh.aft, yl) - lift) : vec3(X + a, ty + yl, tz + profile(sh.fore, yl) + lift) // (from astern the viewer's right is -X)
      }, 2, 2, UV_RIP)
    }
    const m = new EngineObject3D(vec3(), meshOf(pts, uvs, idx), tex.tile, new Color(1, 1, 1, 1))
    part.o.addChild(m)
    m.pos3D = vec3()
    sailMarks[i] = m
  }
  const shown = (o: EngineObject3DType | undefined): boolean => !!o?.mesh

  return {
    set(look) {
      const k = lookKey(look)
      if (k === key && !dirty) return
      if (!shown(hull)) { dirty = true; return } // (hidden: build once it is shown)
      key = k; dirty = false
      buildHull(look)
      sailMarks.length = Math.max(sailMarks.length, sails.length)
      for (let i = 0; i < sails.length; i++) buildSail(i, look)
    },
    destroy() { drop(hullMark); for (const m of sailMarks) drop(m); hullMark = undefined; sailMarks = []; key = '' },
  }
}
