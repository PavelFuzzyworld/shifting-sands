// Q265: the solid circles follow the model's real silhouette. The meshes are read from the shipped glbs here (independently of tools/measure-models.mjs, which fitted the
// kit models' circles) and projected onto the ground; the circles are then judged against that: how much of their area lies outside the silhouette, and whether any point of
// the silhouette is left out. The old circles (one per 30 degree sector round a mound; one circle of 0.4 x the mean side for a kit rock) are measured the same way, for comparison.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { clusterCircles, enclosingCircle, fitCircles } from '../src/sim/circleFit.ts'
import { MODEL_CIRCLES, MODEL_FOOTPRINTS, PATCH_RADII } from '../src/sim/modelFootprints.ts'
import { FIT_SLACK, MOUND_CIRCLES, moundOf } from '../src/sim/mounds.ts'
import { footprintCircles, layoutTile, solidPart } from '../src/sim/props.ts'
import { getWorld } from '../src/sim/world.ts'
import { setPads } from '../src/sim/terrain.ts'
import { ciTime, CI_PERF } from './soak.ts'

type V3 = [number, number, number]
const cache = new Map<string, V3[][]>()
/** Every triangle of a model (model space). */
function triangles(name: string): V3[][] {
  const hit = cache.get(name)
  if (hit) return hit
  const buf = readFileSync(new URL(`../public/assets/models/${name}.glb`, import.meta.url))
  const jl = buf.readUInt32LE(12), g = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8')), bin = buf.subarray(20 + jl + 8)
  type Acc = { bufferView: number; byteOffset?: number; componentType: number; count: number }
  const read = (i: number, comps: number): number[] => {
    const a = g.accessors[i] as Acc, bv = g.bufferViews[a.bufferView], off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), T = a.componentType
    const sz = T === 5126 || T === 5125 ? 4 : T === 5123 ? 2 : 1, stride = bv.byteStride ?? comps * sz, out: number[] = []
    for (let k = 0; k < a.count; k++) for (let c = 0; c < comps; c++) { const p = off + k * stride + c * sz; out.push(T === 5126 ? bin.readFloatLE(p) : T === 5123 ? bin.readUInt16LE(p) : T === 5125 ? bin.readUInt32LE(p) : bin.readUInt8(p)) }
    return out
  }
  // node transforms: translation / rotation / scale (the kit models have no matrices; a node without them is the identity)
  const tris: V3[][] = []
  const rot = (q: number[], v: V3): V3 => { // v rotated by the quaternion q
    const [x, y, z, w] = q as [number, number, number, number]
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0])
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)]
  }
  const visit = (i: number, f: (v: V3) => V3): void => {
    const n = g.nodes[i], t = n.translation ?? [0, 0, 0], q = n.rotation ?? [0, 0, 0, 1], sc = n.scale ?? [1, 1, 1]
    const here = (v: V3): V3 => { const r = rot(q, [v[0] * sc[0], v[1] * sc[1], v[2] * sc[2]]); return f([r[0] + t[0], r[1] + t[1], r[2] + t[2]]) }
    if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
      const pos = read(p.attributes.POSITION, 3), idx = p.indices !== undefined ? read(p.indices, 1) : Array.from({ length: pos.length / 3 }, (_, k) => k)
      const V = (k: number): V3 => here([pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!])
      for (let k = 0; k + 2 < idx.length; k += 3) tris.push([V(idx[k]!), V(idx[k + 1]!), V(idx[k + 2]!)])
    }
    for (const c of n.children ?? []) visit(c, here)
  }
  for (const r of g.scenes[g.scene ?? 0].nodes) visit(r, (v) => v)
  cache.set(name, tris)
  return tris
}

interface Grid { n: number; c: number; mask: Uint8Array }
const newGrid = (n: number, c: number): Grid => ({ n, c, mask: new Uint8Array(n * n) })
/** Marks the cells whose centre lies inside a triangle of `tris` mapped through `xf` (model x, z -> world x, z). */
function rasterise(g: Grid, tris: readonly V3[][], xf: (x: number, z: number) => [number, number]): void {
  const { n, c, mask } = g, h = n / 2
  for (const t of tris) {
    const p = t.map((v) => xf(v[0], v[2]))
    const area = (p[1]![0] - p[0]![0]) * (p[2]![1] - p[0]![1]) - (p[2]![0] - p[0]![0]) * (p[1]![1] - p[0]![1])
    if (Math.abs(area) < 1e-12) continue
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1])
    for (let iz = Math.max(0, Math.floor(Math.min(...zs) / c + h)); iz <= Math.min(n - 1, Math.floor(Math.max(...zs) / c + h)); iz++)
      for (let ix = Math.max(0, Math.floor(Math.min(...xs) / c + h)); ix <= Math.min(n - 1, Math.floor(Math.max(...xs) / c + h)); ix++) {
        const x = (ix + 0.5 - h) * c, z = (iz + 0.5 - h) * c
        const w0 = ((p[1]![0] - x) * (p[2]![1] - z) - (p[2]![0] - x) * (p[1]![1] - z)) / area, w1 = ((p[2]![0] - x) * (p[0]![1] - z) - (p[0]![0] - x) * (p[2]![1] - z)) / area
        if (w0 >= -1e-9 && w1 >= -1e-9 && 1 - w0 - w1 >= -1e-9) mask[iz * n + ix] = 1
      }
  }
}
interface Circle { x: number; z: number; r: number }
/** The share of the circles' union area outside the silhouette, the share of the silhouette outside every circle, and the farthest a mesh vertex lies outside every circle (m). */
function judge(g: Grid, circles: readonly Circle[], verts: readonly { x: number; z: number }[]): { outside: number; uncovered: number; worstVertex: number } {
  const { n, c, mask } = g, h = n / 2
  let area = 0, out = 0, sil = 0, unc = 0
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const x = (ix + 0.5 - h) * c, z = (iz + 0.5 - h) * c, m = mask[iz * n + ix]!
    const inC = circles.some((q) => (x - q.x) ** 2 + (z - q.z) ** 2 <= q.r * q.r)
    if (inC) { area++; if (!m) out++ }
    if (m) { sil++; if (!inC) unc++ }
  }
  let worst = 0
  for (const v of verts) worst = Math.max(worst, Math.min(...circles.map((q) => Math.hypot(v.x - q.x, v.z - q.z) - q.r)))
  return { outside: out / area, uncovered: unc / sil, worstVertex: worst }
}
const rotate = (yaw: number, scale: number) => (x: number, z: number): [number, number] => [(x * Math.cos(yaw) + z * Math.sin(yaw)) * scale, (-x * Math.sin(yaw) + z * Math.cos(yaw)) * scale]

const KIT = Object.keys(MODEL_CIRCLES)
const YAWS = [0, 1.1, 2.6, 4.0]
const LOG = (s: string): void => { if (process.env.FOOTPRINT_LOG) console.log(s) }

describe('circle fitting (circleFit.ts)', () => {
  const disc = (n: number, r: number, ox = 0, oz = 0): Uint8Array => { const m = new Uint8Array(n * n); for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) if ((x + 0.5 - n / 2 - ox) ** 2 + (z + 0.5 - n / 2 - oz) ** 2 <= r * r) m[z * n + x] = 1; return m }
  it('enclosingCircle holds every point and is close to the smallest', () => {
    const pts = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 2, z: 1 }, { x: 2, z: -1 }]
    const c = enclosingCircle(pts)
    for (const p of pts) expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeLessThanOrEqual(c.r + 1e-9)
    expect(c.r).toBeLessThan(2.1); expect(c.r).toBeGreaterThanOrEqual(2 - 1e-9)
  })
  it('one circle fits a disc tightly, and every shape cell and required point ends inside some circle', () => {
    const m = disc(40, 12), pts = [{ x: 0, z: 14 }, { x: -13, z: 3 }]
    for (const cs of [fitCircles(m, 40, 1, { k: 1, maxRadius: 20, points: pts }), fitCircles(m, 40, 1, { k: 4, maxRadius: 20, points: pts, lambda: 2 }), clusterCircles(m, 40, 1, 3, pts)]) {
      for (const p of pts) expect(cs.some((c) => Math.hypot(p.x - c.x, p.z - c.z) <= c.r + 1e-9)).toBe(true)
      for (let i = 0; i < 1600; i++) if (m[i]) { const x = (i % 40 + 0.5 - 20), z = (Math.floor(i / 40) + 0.5 - 20); expect(cs.some((c) => Math.hypot(x - c.x, z - c.z) <= c.r + 1e-9)).toBe(true) }
    }
    const one = fitCircles(m, 40, 1, { k: 1, maxRadius: 20 })
    expect(one).toHaveLength(1); expect(one[0]!.r).toBeLessThan(13.5); expect(Math.hypot(one[0]!.x, one[0]!.z)).toBeLessThan(1.5)
  })
})

describe('solid kit models: the fitted circles hug the mesh silhouette (Q265)', () => {
  it('every solid kit model has a fitted set of 1 to 6 circles, and the table covers exactly the models solidPart treats as solid kit props', () => {
    expect(KIT.length).toBeGreaterThanOrEqual(9)
    for (const m of KIT) {
      expect(MODEL_FOOTPRINTS[m], m).toBeDefined()
      expect(solidPart(m, 1), m).toBeDefined()
      expect(MODEL_CIRCLES[m]!.length, m).toBeGreaterThanOrEqual(1); expect(MODEL_CIRCLES[m]!.length, m).toBeLessThanOrEqual(6)
    }
    for (const m of Object.keys(MODEL_FOOTPRINTS)) if (/^nature-(rock|tent|log|statue)_/.test(m)) expect(MODEL_CIRCLES[m], `${m} has no fitted circles: run tools/measure-models.mjs`).toBeDefined()
  })
  it('little of the circles lies outside the silhouette and no mesh vertex is left out, for several scales and yaws (and the old single circle was worse)', () => {
    let sumNew = 0, sumOld = 0, uncOld = 0, n = 0
    for (const m of KIT) for (const scale of [1, 5, 12]) for (const yaw of YAWS) {
      const f = MODEL_FOOTPRINTS[m]!, tris = triangles(m), side = Math.max(f.size[0], f.size[2]) * scale
      const g = newGrid(110, side * 1.6 / 110)
      rasterise(g, tris, rotate(yaw, scale))
      const verts = tris.flatMap((t) => t.map((v) => { const [x, z] = rotate(yaw, scale)(v[0], v[2]); return { x, z } }))
      const cs = footprintCircles(m, 0, 0, yaw, scale)!
      const a = judge(g, cs, verts)
      expect(a.worstVertex, `${m} x${scale} yaw ${yaw}: a vertex outside every circle (m)`).toBeLessThanOrEqual(0.002 * scale)
      expect(a.uncovered, `${m} x${scale} yaw ${yaw}`).toBeLessThanOrEqual(0.01)
      expect(a.outside, `${m} x${scale} yaw ${yaw}: share of the circles outside the mesh`).toBeLessThanOrEqual(0.42) // a square tower in one circle is 36 % outside at best
      const old = solidPart(m, scale)!, b = judge(g, [{ x: 0, z: 0, r: old.r }], verts)
      sumNew += a.outside; sumOld += b.outside; uncOld += b.uncovered; n++
    }
    LOG(`kit models: circles outside the mesh, avg ${(sumNew / n).toFixed(3)} (old single circle ${(sumOld / n).toFixed(3)}, which also left ${(uncOld / n).toFixed(3)} of the silhouette uncovered)`)
    expect(sumNew / n).toBeLessThan(0.25)
    expect(uncOld / n, 'the old single circle left much of the mesh outside').toBeGreaterThan(0.1)
  }, ciTime(60000))
})

describe('rock mounds: the fitted circles hug the sand patches (Q265)', () => {
  const MODELS = ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c']
  it('the share of the circles outside the sand is small, nothing visible is left out, the rock itself is inside (scales 4-14, several yaws), and it beats the old ring', () => {
    let sumNew = 0, sumOld = 0, n = 0, worstNew = 0
    for (const m of MODELS) for (const scale of [4, 5.5, 7, 8.5, 10, 12, 14]) for (const yaw of [0.4, 2.2, 3.9]) {
      const mo = moundOf(m, scale), side = mo.bound * 2.2
      const g = newGrid(150, side / 150)
      for (const l of mo.layers) rasterise(g, triangles(l.model), (x, z) => { const [a, b] = rotate(l.yaw, l.scale)(x, z); return [l.dx + a, l.dz + b] })
      const rock = triangles(m), rockVerts = rock.flatMap((t) => t.map((v) => { const [x, z] = rotate(yaw, scale)(v[0], v[2]); return { x, z } }))
      const sandVerts = mo.layers.flatMap((l) => triangles(l.model).flatMap((t) => t.map((v) => { const [a, b] = rotate(l.yaw, l.scale)(v[0], v[2]); return { x: l.dx + a, z: l.dz + b } })))
      rasterise(g, rock, rotate(yaw, scale)) // the rock leans over nothing the mound lacks, but count it as part of the silhouette anyway
      const circles = mo.circlesFor(yaw), a = judge(g, circles, [...sandVerts, ...rockVerts])
      if (process.env.FOOTPRINT_LOG && a.worstVertex > 0.015 * scale) console.log(m, scale, yaw, 'sand', judge(g, circles, sandVerts).worstVertex.toFixed(3), 'rock', judge(g, circles, rockVerts).worstVertex.toFixed(3))
      expect(circles.length).toBeLessThanOrEqual(MOUND_CIRCLES)
      expect(a.worstVertex, `${m} x${scale}: a vertex outside every circle (m)`).toBeLessThanOrEqual(FIT_SLACK * mo.bound + 1e-6) // a thin tip may stay out by FIT_TOLERANCE of the foot radius
      expect(a.uncovered, `${m} x${scale} yaw ${yaw}`).toBeLessThanOrEqual(0.01)
      expect(a.outside, `${m} x${scale} yaw ${yaw}`).toBeLessThanOrEqual(0.17)
      const old = judge(g, mo.ring, [])
      sumNew += a.outside; sumOld += old.outside; worstNew = Math.max(worstNew, a.outside); n++
    }
    LOG(`mounds: circles outside the sand, avg ${(sumNew / n).toFixed(3)} worst ${worstNew.toFixed(3)} (old ring ${(sumOld / n).toFixed(3)})`)
    expect(sumNew / n).toBeLessThan(sumOld / n * 0.7)
  }, ciTime(120000))
  it('PATCH_RADII is a ground silhouette table of 144 bins that reaches the patch outline', () => {
    expect(PATCH_RADII).toHaveLength(144)
    for (const r of PATCH_RADII) { expect(r).toBeGreaterThan(2); expect(r).toBeLessThan(4.6) }
  })
  it('fitting is cheap enough to do per rock (under 8 ms each warm; a loose bound, the machine may be loaded)', () => {
    for (let s = 4.01; s <= 6; s += 0.37) for (const m of MODELS) void moundOf(m, s).circlesFor(1) // warm-up
    const t0 = performance.now(); let k = 0
    for (let s = 6.01; s <= 14; s += 0.37) for (const m of MODELS) { moundOf(m, s).circlesFor(s); k++ }
    expect((performance.now() - t0) / k).toBeLessThan(8 * CI_PERF) // (2026-11-21: 8.5 ms on the loaded TrueNAS CI runner failed a deploy-check; the slow box gets the CI factor like the other wall-clock bounds: CI_PERF since 2026-11-29)
  })
  it('a full tile build stays cheap (seeds 1-3, 6 x 6 tiles round the origin and every tile of the rock islands): under 25 ms a tile after warm-up on average', () => {
    let total = 0, tiles = 0, worst = 0
    for (const seed of [1, 2, 3]) {
      const w = getWorld(seed), cs = w.villages.map((v) => v.village)
      setPads(w.pads)
      const T = 192, list: [number, number][] = []
      for (let tx = -3; tx < 3; tx++) for (let tz = -3; tz < 3; tz++) list.push([tx, tz])
      for (const i of w.islands.filter((o) => o.kind === 'rock')) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) list.push([Math.floor(i.x / T) + a, Math.floor(i.z / T) + b])
      for (const [tx, tz] of list.slice(0, 6)) layoutTile(seed, tx, tz, cs) // warm-up
      for (const [tx, tz] of list) { const t0 = performance.now(); layoutTile(seed, tx, tz, cs); const d = performance.now() - t0; total += d; tiles++; worst = Math.max(worst, d) }
    }
    if (process.env.FOOTPRINT_LOG) console.log(`tile build: ${(total / tiles).toFixed(2)} ms average over ${tiles} tiles, worst ${worst.toFixed(1)} ms`)
    expect(total / tiles).toBeLessThan(25 * CI_PERF) // (CI_PERF: CI 8x, only gross regressions; see test/soak.ts)
    setPads([])
  }, ciTime(120000))
})
