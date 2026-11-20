// Measures every Kenney model in public/assets/models/*.glb and writes src/sim/modelFootprints.ts, so the pure sim knows
// each model's size without loading glTF. For each model: the full node list (name, mesh, translation / rotation / scale),
// and the axis-aligned bounds of the whole model, from the POSITION accessors' min/max pushed through every node's world
// transform (a rotated node's box is the box of its rotated corners: conservative, never too small).
// Q265: it also projects every SOLID kit model's triangles onto the ground (all heights: the ship can reach the whole model of a boulder or spire at the scales used) and
// fits a few circles to that silhouette (src/sim/circleFit.ts, MODEL_CIRCLES; every mesh vertex ends inside one), and measures the sand patch's radius per 2.5 degrees (PATCH_RADII)
// for the rock mounds (src/sim/mounds.ts).
// Run: rtk proxy node --experimental-strip-types --no-warnings tools/measure-models.mjs   (re-run after `npm run assets`; test/village.test.ts checks the table covers every shipped .glb; it cannot tell whether the numbers are stale, so re-run this after `npm run assets`)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { clusterCircles, fitCircles } from '../src/sim/circleFit.ts'

const DIR = 'public/assets/models'
const OUT = 'src/sim/modelFootprints.ts'

// 4x4 column-major matrices, as glTF stores them.
const mul = (a, b) => {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}
const fromTRS = (t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) => {
  const [x, y, z, w] = q
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ]
  for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) r[c * 4 + i] *= s[c]
  r[12] = t[0]; r[13] = t[1]; r[14] = t[2]
  return r
}
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
const r3 = (v) => Math.round(v * 1000) / 1000
const round = (a) => a.map(r3)

function readGlbJson(file) {
  const buf = readFileSync(file)
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB`)
  const len = buf.readUInt32LE(12)
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'))
}

function measure(name) {
  const g = readGlbJson(`${DIR}/${name}.glb`)
  const nodes = g.nodes ?? []
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const world = new Array(nodes.length)
  const local = (n) => (n.matrix ? n.matrix : fromTRS(n.translation, n.rotation, n.scale))
  const visit = (i, parent) => {
    const m = mul(parent, local(nodes[i]))
    world[i] = m
    const mesh = nodes[i].mesh !== undefined ? g.meshes[nodes[i].mesh] : undefined
    for (const p of mesh?.primitives ?? []) {
      const a = g.accessors[p.attributes.POSITION]
      for (const x of [a.min[0], a.max[0]]) for (const y of [a.min[1], a.max[1]]) for (const z of [a.min[2], a.max[2]]) {
        const w = apply(m, [x, y, z])
        for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], w[k]); max[k] = Math.max(max[k], w[k]) }
      }
    }
    for (const c of nodes[i].children ?? []) visit(c, m)
  }
  const I = fromTRS()
  const roots = g.scenes?.[g.scene ?? 0]?.nodes ?? nodes.map((_, i) => i)
  for (const r of roots) visit(r, I)
  return {
    min: round(min), max: round(max),
    size: round(max.map((v, k) => v - min[k])),
    nodes: nodes.map((n) => ({
      name: n.name ?? '', ...(n.mesh !== undefined ? { mesh: g.meshes[n.mesh].name ?? String(n.mesh) } : {}),
      ...(n.translation ? { t: round(n.translation) } : {}), ...(n.rotation ? { r: round(n.rotation) } : {}), ...(n.scale ? { s: round(n.scale) } : {}),
    })),
  }
}

/** All triangles of a model in model space, as [[x, y, z] x 3]. */
function triangles(name) {
  const buf = readFileSync(`${DIR}/${name}.glb`)
  const jl = buf.readUInt32LE(12), g = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8')), bin = buf.subarray(20 + jl + 8)
  const nodes = g.nodes ?? [], tris = []
  const read = (i, comps) => {
    const a = g.accessors[i], bv = g.bufferViews[a.bufferView], off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), T = a.componentType
    const sz = T === 5126 || T === 5125 ? 4 : T === 5123 ? 2 : 1, stride = bv.byteStride ?? comps * sz, out = []
    for (let k = 0; k < a.count; k++) for (let c = 0; c < comps; c++) { const p = off + k * stride + c * sz; out.push(T === 5126 ? bin.readFloatLE(p) : T === 5123 ? bin.readUInt16LE(p) : T === 5125 ? bin.readUInt32LE(p) : bin.readUInt8(p)) }
    return out
  }
  const visit = (i, parent) => {
    const n = nodes[i], m = mul(parent, n.matrix ? n.matrix : fromTRS(n.translation, n.rotation, n.scale))
    if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue
      const pos = read(p.attributes.POSITION, 3), idx = p.indices !== undefined ? read(p.indices, 1) : pos.map((_, k) => k / 3).filter((k) => Number.isInteger(k))
      const V = (k) => apply(m, [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]])
      for (let k = 0; k + 2 < idx.length; k += 3) tris.push([V(idx[k]), V(idx[k + 1]), V(idx[k + 2])])
    }
    for (const c of n.children ?? []) visit(c, m)
  }
  for (const r of g.scenes?.[g.scene ?? 0]?.nodes ?? nodes.map((_, i) => i)) visit(r, fromTRS())
  return tris
}

/** Marks the cells (centre (ox, oz), cell `c`, n x n) the triangles' ground projection touches (a cell is in when its centre is inside a triangle, or a triangle vertex falls in it: thin triangles still count). */
function rasterise(tris, n, c, ox, oz) {
  const mask = new Uint8Array(n * n), h = n / 2
  const cellOf = (x, z) => [Math.floor((x - ox) / c + h), Math.floor((z - oz) / c + h)]
  for (const t of tris) {
    const p = t.map((v) => [v[0], v[2]])
    for (const [x, z] of p) { const [ix, iz] = cellOf(x, z); if (ix >= 0 && ix < n && iz >= 0 && iz < n) mask[iz * n + ix] = 1 }
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1])
    if (Math.abs(area) < 1e-12) continue
    const [x0, z0] = cellOf(Math.min(p[0][0], p[1][0], p[2][0]), Math.min(p[0][1], p[1][1], p[2][1])), [x1, z1] = cellOf(Math.max(p[0][0], p[1][0], p[2][0]), Math.max(p[0][1], p[1][1], p[2][1]))
    for (let iz = Math.max(0, z0); iz <= Math.min(n - 1, z1); iz++) for (let ix = Math.max(0, x0); ix <= Math.min(n - 1, x1); ix++) {
      const x = ox + (ix + 0.5 - h) * c, z = oz + (iz + 0.5 - h) * c
      const w0 = ((p[1][0] - x) * (p[2][1] - z) - (p[2][0] - x) * (p[1][1] - z)) / area, w1 = ((p[2][0] - x) * (p[0][1] - z) - (p[0][0] - x) * (p[2][1] - z)) / area
      if (w0 >= -1e-9 && w1 >= -1e-9 && 1 - w0 - w1 >= -1e-9) mask[iz * n + ix] = 1
    }
  }
  return mask
}

/** The solid models whose circles are fitted: the kit's boulders, spires, tents, log stacks and statues (the sand rocks stand on mounds, which are fitted at run time: mounds.ts). */
const SOLID = /^nature-(rock|tent|log|statue)_/
const CIRCLE_GRID = 96
/** 1 to 6 circles, the count with the least (share of circle area outside the silhouette + 2.5 % per circle after the first). */
function fitModel(name) {
  const tris = triangles(name), f = out[name]
  const ox = (f.min[0] + f.max[0]) / 2, oz = (f.min[2] + f.max[2]) / 2, side = Math.max(f.size[0], f.size[2]) * 1.15
  const n = CIRCLE_GRID, c = side / n, mask = rasterise(tris, n, c, ox, oz)
  const points = tris.flatMap((t) => t.map((v) => ({ x: v[0] - ox, z: v[2] - oz })))
  const outsideOf = (circles) => {
    let inside = 0, area = 0 // measured on the grid
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
      const x = (ix + 0.5 - n / 2) * c, z = (iz + 0.5 - n / 2) * c
      if (circles.some((q) => (x - q.x) ** 2 + (z - q.z) ** 2 <= q.r * q.r)) { area++; if (mask[iz * n + ix]) inside++ }
    }
    return 1 - inside / area
  }
  let best, bestCost = Infinity
  for (let k = 1; k <= 6; k++) {
    // two fitters, the better one wins: the greedy cover (good for lumpy shapes) and the clustering (good for compact and elongated ones)
    const cands = [fitCircles(mask, n, c, { k, lambda: 2, radii: 14, maxRadius: side * 0.55, step: 2, points, pad: 0.5 * c }), clusterCircles(mask, n, c, k, points, 0.5 * c)].map((q) => ({ q, o: outsideOf(q) }))
    const pick = cands.reduce((m, x) => (x.o < m.o ? x : m))
    if (process.env.FIT_LOG) console.log(name, k, pick.o.toFixed(3))
    if (pick.o + 0.025 * (k - 1) < bestCost) { bestCost = pick.o + 0.025 * (k - 1); best = pick.q.map((q) => [r3(q.x + ox), r3(q.z + oz), Math.ceil(q.r * 1000) / 1000]) }
  }
  return best
}

/** The sand patch's radius (m) per 2.5 degrees (angle = atan2(z, x) in model space): the farthest point of either patch model's silhouette in the bin. */
function patchRadii() {
  const bins = 144, R = new Array(bins).fill(0), n = 700, c = 0.012
  for (const name of ['patch-sand', 'patch-sand-foliage']) {
    const mask = rasterise(triangles(name), n, c, 0, 0)
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) if (mask[iz * n + ix]) {
      const x = (ix + 0.5 - n / 2) * c, z = (iz + 0.5 - n / 2) * c, b = Math.floor(((Math.atan2(z, x) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * bins) % bins
      R[b] = Math.max(R[b], Math.hypot(x, z) + c * 0.7)
    }
  }
  return R.map(r3)
}

/** The convex hull of a model's ground projection (counter-clockwise [x, z], model space, scale 1): the sand rocks' footprint, which the mounds' fit adds to the patches' (a rock can overhang its mound). */
function hullOf(name) {
  const pts = triangles(name).flatMap((t) => t.map((v) => [v[0], v[2]])).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (arr) => { const h = []; for (const p of arr) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop(); h.push(p) } h.pop(); return h }
  return [...half(pts), ...half([...pts].reverse())].map(([x, z]) => [r3(x), r3(z)])
}

const names = [...readdirSync(DIR).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)), ...readdirSync(`${DIR}/water`).filter((f) => f.endsWith('.glb')).map((f) => `water/${f.slice(0, -4)}`), ...readdirSync(`${DIR}/shop`).filter((f) => f.endsWith('.glb')).map((f) => `shop/${f.slice(0, -4)}`), ...readdirSync(`${DIR}/arena`).filter((f) => f.endsWith('.glb')).map((f) => `arena/${f.slice(0, -4)}`), ...readdirSync(`${DIR}/forest`).filter((f) => f.endsWith('.glb')).map((f) => `forest/${f.slice(0, -4)}`), ...readdirSync(`${DIR}/animals`).filter((f) => f.endsWith('.glb')).map((f) => `animals/${f.slice(0, -4)}`), 'chars/weapon-spear'].sort() // chars/weapon-spear = the dock torches' spear (Q486; the other character models are drawn by the character view, not placed), water/ = the Watercraft Pack, shop/ = the Mini Shop kit, arena/ = the Mini Arena (Q286), forest/ = the Mini Forest (Q289), animals/ = the Cube Pets (Q261) (own colormaps)
const out = {}
for (const n of names) out[n] = measure(n)
const circlesOut = {}
for (const n of names) if (SOLID.test(n)) circlesOut[n] = fitModel(n)
const trisOut = {}
for (const n of names) trisOut[n] = triangles(n).length
const radii = patchRadii()
const hullsOut = {}
for (const n of names) if (/^rocks-sand-/.test(n)) hullsOut[n] = hullOf(n)

const ts = `// GENERATED by tools/measure-models.mjs from public/assets/models/*.glb: do not edit by hand.
// Per model: bounds of the whole model in model space (metres, Y up, bow/front +Z for the ships), the size, and the node
// list with each node's own translation / rotation (quaternion) / scale as stored in the glTF. MODEL_CIRCLES: a few circles [x, z, r] (model space, scale 1) that
// cover the ground silhouette of every solid kit model (every mesh vertex inside one); PATCH_RADII: the sand patch's radius per 2.5 degrees (the rock mounds' outline); MODEL_HULLS: the sand rocks' ground hull.

export interface NodeInfo {
  name: string
  mesh?: string
  t?: readonly number[]
  r?: readonly number[]
  s?: readonly number[]
}
export interface ModelFootprint {
  min: readonly [number, number, number]
  max: readonly [number, number, number]
  size: readonly [number, number, number]
  nodes: readonly NodeInfo[]
}

export const MODEL_FOOTPRINTS: Readonly<Record<string, ModelFootprint>> = {
${Object.entries(out).map(([k, v]) => `  '${k}': ${JSON.stringify(v).replace(/"(\w+)":/g, '$1:').replace(/"/g, "'")},`).join('\n')}
}

export const MODEL_CIRCLES: Readonly<Record<string, readonly (readonly [number, number, number])[]>> = {
${Object.entries(circlesOut).map(([k, v]) => `  '${k}': ${JSON.stringify(v)},`).join('\n')}
}

/** Convex hull (counter-clockwise [x, z], model space, scale 1) of the ground projection of each sand rock. */
export const MODEL_HULLS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
${Object.entries(hullsOut).map(([k, v]) => `  '${k}': ${JSON.stringify(v)},`).join('\n')}
}

/** Triangles per model (every mesh of every node counted once): the budget tests' load estimate (props instances x tris). */
export const MODEL_TRIS: Readonly<Record<string, number>> = {
${Object.entries(trisOut).map(([k, v]) => `  '${k}': ${v},`).join('\n')}
}

export const PATCH_RADII: readonly number[] = ${JSON.stringify(radii)}
`
writeFileSync(OUT, ts)
console.log(`wrote ${OUT}: ${names.length} models`)
