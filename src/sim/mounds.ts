// Rock mounds (Q228, Pavel 2026-11-11): every big rock stands on a raised base of sand patch models (patch-sand, patch-sand-foliage),
// one tier or a stack of up to four, each smaller than the one below like terraces. Pure: no engine, no DOM.
//
// Size: the bottom tier is THREE patches of one scale (rotated 120 degrees from each other, a hair apart in height so their tops never z-fight), which makes
// its outline much rounder than one blob and leaves no bare ground at the rock's foot; the scale is chosen so the farthest point of the outline
// (`PATCH_RMAX` x scale) is `moundBase` x the rock's spacing radius (half its larger footprint side) from the rock's middle. Each tier above is
// `moundTaper` smaller (1, 0.88, 0.76, 0.64), nudged off-centre by up to `moundOffset` of the base radius, with a random yaw and a random pick of the two
// patch models. A tier sits on the platform of the one below (0.25 x scale high; each step is 90 % of it so tiers overlap and no seam shows). The tier
// count follows the rock's scale (1 up to 6.5x, 2 to 9x, 3 to 11.5x, 4 above), so a bigger rock has a taller mound.
// Position-independent and deterministic: the layout is a function of (model, scale) alone (own random stream), so the wall can be spaced by it before its rocks are placed.
//
// Collision hugs the visible footprint: the outline of every patch (`PATCH_OUTLINE`, the model's measured radius every 5 degrees) is put through the
// layer's yaw, scale and offset, and the union is covered by `MOUND_CIRCLES` (12) circles, one per 30 degree sector, each reaching just past the farthest
// outline point of its sector (never less than the rock's own solid radius). The ship therefore comes to within about 1-2 m of the visible mound.
// Q265: that ring overshot a lot where the outline is irregular (the patch's radius varies by 1.7x, one circle per sector reached the farthest point of its whole sector, so circles
// stood in open ground beside the sand). The colliders (`circles`) are now FITTED to the union of the patches: the outlines are rasterised, `fitCircles` (circleFit.ts) picks
// MOUND_CIRCLES free circles that cover the cells and put little area outside, and every outline vertex is forced inside a circle. The ring is kept as `ring`: the islands
// space their walls by it (moundExtent / moundSupport), so the layout of the rocks does not move; `bound` (the foot disc, from the ring) still holds every fitted circle.
import { edgeDistance, fitCircles } from './circleFit.ts'
import { MODEL_FOOTPRINTS, MODEL_HULLS, PATCH_RADII } from './modelFootprints.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'

export const MOUND_MODELS = ['patch-sand', 'patch-sand-foliage'] as const

/** The patch model's outline: its farthest vertex from the middle in each 5 degree bin (angle = atan2(z, x) in model space, metres at scale 1; measured from the glb, linear between sparse vertices, max over the bin and a little beyond). */
export const PATCH_OUTLINE: readonly number[] = [
  3.91, 3.93, 3.96, 3.98, 3.98, 3.91, 3.79, 3.63, 3.38, 3.24, 3.3, 3.36, 3.37, 3.37, 3.27, 3.18, 3.08, 2.94, 2.81, 2.89, 2.97, 3.03, 3.05, 3.07, 3.08, 3.08, 3.04, 2.99, 2.94, 3.05, 3.22, 3.48, 3.64, 3.74, 3.83, 3.87,
  3.87, 3.85, 3.83, 3.8, 3.62, 3.44, 3.22, 2.94, 2.66, 2.63, 2.59, 2.55, 2.63, 2.71, 2.79, 2.86, 2.92, 2.98, 3.04, 3.1, 3.15, 3.2, 3.24, 3.35, 3.71, 4.06, 4.21, 4.27, 4.27, 4.21, 4.13, 3.75, 3.3, 3.47, 3.67, 3.88,
]
/** The farthest point of the outline (m at scale 1). */
export const PATCH_RMAX = 4.27
/** The height of the platform (the foliage variant only adds plants on top). */
export const PATCH_HEIGHT = MODEL_FOOTPRINTS['patch-sand']!.size[1]
/** The three bottom patches are this share of their scale apart in height (so coplanar tops do not flicker). */
const BOTTOM_LIFT = 0.012
/** Circles per rock, one per sector (8 gave a bumpy slide along a rock: shallow notches between the circles; 12 with the blended normal in `resolveShip` is smooth enough). */
export const MOUND_CIRCLES = 12

const spacing = (model: string): number => { const f = MODEL_FOOTPRINTS[model]!; return Math.max(f.size[0], f.size[2]) / 2 }
/** The rock's own solid radius (the same formula as `rockSolidRadius` in islands.ts, which cannot be imported here). */
const solidOf = (model: string, scale: number): number => { const f = MODEL_FOOTPRINTS[model]!; return TUNING.islands.giantSolid * (f.size[0] + f.size[2]) / 2 * scale }

/** 1 to `moundMaxLayers` tiers, more for a bigger rock. */
export const moundLayers = (scale: number): number => {
  const P = TUNING.props
  return Math.max(1, Math.min(P.moundMaxLayers, 1 + Math.floor((scale - P.rockScaleMin) / P.moundScalePerLayer)))
}

/** The bottom patch's scale: its farthest outline point is `moundBase` x the rock's spacing radius from the rock's middle. */
export const moundBaseScale = (model: string, scale: number): number => TUNING.props.moundBase * spacing(model) * scale / PATCH_RMAX
/** The farthest the bottom patch (scale `s0`) reaches from the rock's centre. */
export const moundBigRadius = (s0: number): number => s0 * PATCH_RMAX

export interface MoundLayer {
  model: string
  scale: number
  /** Offset from the rock's centre (m) and height above the bottom patch's base. */
  dx: number
  dz: number
  dy: number
  yaw: number
  /** Which tier (0 = bottom, which has three patches). */
  tier: number
}
/** A solid circle relative to the rock's centre. `top` (Q681; the tight fit only): a circle over the mound alone has the highest mound patch top under it less `margin` + TUNING.collision.buriedMargin (m above the mound's base), so `buried()` lets the ship over it wherever that mound shows less than `margin` above the live sand; without `top` it holds part of the rock (as high as the rock). */
export interface MoundCircle { x: number; z: number; r: number; top?: number }
/** Where the mound really shows above the ground (Pavel 2026-11-14: circles 15-30 m out in open sand): a patch counts as solid only where its top stands at least `margin` m above `ground` (rock-relative x, z). `base` is the world height of the bottom patches' base (`yb` in props.ts), `key` names the site so the fit can be cached. */
export interface MoundVisibility { base: number; ground: (x: number, z: number) => number; margin: number; key: string }
export interface Mound {
  layers: MoundLayer[]
  tiers: number
  /** Height (m) of the top platform above the bottom patches' base, and the last step (the top tier's own). */
  height: number
  lastStep: number
  /** The solid circles (relative to the rock's centre), fitted to the patches' union and the rock's own footprint at yaw 0 (Q265; computed on first use), and the radius of the disc that holds them all. */
  readonly circles: MoundCircle[]
  /** The same for a rock turned by `yaw` (rad; a rock's corner can overhang its mound, and where depends on its yaw). Fitted per call (about 10 ms). */
  circlesFor(yaw: number, vis?: MoundVisibility): MoundCircle[]
  /** The old ring of one circle per sector: wide, cheap, and what the islands' layout is spaced by. */
  ring: MoundCircle[]
  bound: number
}

const cache = new Map<string, Mound>()

/** The mound under a rock of `model` at `scale` (relative to the rock's centre; cached). */
export function moundOf(model: string, scale: number): Mound {
  const Q = TUNING.props, key = `${model},${scale},${Q.moundBase},${Q.moundTaper},${Q.moundOffset},${Q.moundMaxLayers},${Q.moundScalePerLayer},${Q.rockScaleMin},${TUNING.islands.giantSolid}` // every tuning value the layout reads
  const hit = cache.get(key)
  if (hit) return hit
  const P = TUNING.props
  const rng = stream(0, `mound:${model},${scale}`)
  const tiers = moundLayers(scale), s0 = moundBaseScale(model, scale), baseR = moundBigRadius(s0)
  const layers: MoundLayer[] = []
  let dy = 0, lastStep = 0
  for (let k = 0; k < tiers; k++) {
    const yaw = rng() * Math.PI * 2, a = rng() * Math.PI * 2, off = rng(), pick = rng(), pick2 = rng(), pick3 = rng()
    const s = s0 * (1 - P.moundTaper * k)
    if (k === 0) {
      ;[pick, pick2, pick3].forEach((q, c) => layers.push({ model: MOUND_MODELS[q < 0.5 ? 0 : 1]!, scale: s, dx: 0, dz: 0, dy: c * BOTTOM_LIFT * s, yaw: yaw + c * Math.PI * 2 / 3, tier: 0 }))
      dy = 2 * BOTTOM_LIFT * s
    } else {
      const d = off * P.moundOffset * baseR
      layers.push({ model: MOUND_MODELS[pick < 0.5 ? 0 : 1]!, scale: s, dx: Math.cos(a) * d, dz: Math.sin(a) * d, dy, yaw, tier: k })
    }
    lastStep = 0.9 * PATCH_HEIGHT * s
    dy += lastStep
  }
  // The visible outline points of every patch (rock-centred), and for each sector the farthest of them.
  const N = PATCH_OUTLINE.length, solid = solidOf(model, scale)
  const far = new Array<number>(MOUND_CIRCLES).fill(solid)
  const half = Math.PI / MOUND_CIRCLES + 0.1 // points up to a sector's half width + 5.7 degrees from its axis count, so a point on a boundary is covered by both neighbours
  for (const l of layers)
    for (let i = 0; i < N; i++) {
      const phi = i * 2 * Math.PI / N - l.yaw, r = PATCH_OUTLINE[i]! * l.scale // model +X points to world (cos yaw, -sin yaw): a model angle a is world angle a - yaw
      const px = l.dx + Math.cos(phi) * r, pz = l.dz + Math.sin(phi) * r, d = Math.hypot(px, pz), ang = Math.atan2(pz, px)
      for (let s = 0; s < MOUND_CIRCLES; s++) {
        const sa = s * 2 * Math.PI / MOUND_CIRCLES
        if (Math.abs(Math.atan2(Math.sin(ang - sa), Math.cos(ang - sa))) <= half && d > far[s]!) far[s] = d
      }
    }
  const rFactor = 1.02 * Math.sqrt(1.25 - Math.cos(Math.PI / MOUND_CIRCLES)) // a circle at half the sector's farthest point that just covers a point of that distance on the sector's edge
  const circles: MoundCircle[] = []
  let bound = 0
  for (let s = 0; s < MOUND_CIRCLES; s++) {
    const a = s * 2 * Math.PI / MOUND_CIRCLES, rho = far[s]!
    circles.push({ x: Math.cos(a) * 0.5 * rho, z: Math.sin(a) * 0.5 * rho, r: rFactor * rho })
    bound = Math.max(bound, (0.5 + rFactor) * rho)
  }
  if (cache.size > 4000) cache.clear()
  let fitted: MoundCircle[] | undefined
  const byYaw = new Map<number | string, MoundCircle[]>() // a tile that streams out and in again lays the same rock (same yaw) out again: no refit
  const circlesFor = (yaw: number, vis?: MoundVisibility): MoundCircle[] => {
    const key = vis ? `${yaw}|${vis.key}` : yaw
    let c = byYaw.get(key)
    if (!c) { c = vis ? fitMoundTight(layers, bound, solid, MODEL_HULLS[model], yaw, scale, vis) : fitMound(layers, bound, solid, MODEL_HULLS[model], yaw, scale); if (byYaw.size >= 4) byYaw.clear(); byYaw.set(key, c) }
    return c
  }
  const out: Mound = { layers, tiers, height: dy, lastStep, ring: circles, bound, circlesFor, get circles() { return (fitted ??= circlesFor(0)) } }
  cache.set(key, out)
  return out
}

/** Grid cells per side when a mound is rasterised for the fit (coarse on purpose: the fit runs per rock; every outline vertex is still forced inside a circle). */
/** A point of the outline may stay this share of the foot radius outside every circle: a thin tip of a sand lobe is not worth swelling a circle for (0.6 m on an 8x rock). */
/** Allowed miss = the tolerance plus the grid's own slop (half a cell). */
export const FIT_SLACK = 0.02 + 0.5 / 32
export const FIT_TOLERANCE = 0.02
const FIT_GRID = 32
const TIGHT_GRID_MAX = 96
/** The most circles of a scattered rock's tight fit (it adds circles until its outline is followed: about 20-35). */
const TIGHT_MAX = 48
/** The patch's radius (m at scale 1) at a model angle (rad), from the measured table `PATCH_RADII` (the farthest point of the mesh in the angle's 2.5 degree bin: constant over the bin, so a spike anywhere in it is inside; tighter than PATCH_OUTLINE, which the old ring uses). */
function outlineAt(a: number): number {
  const N = PATCH_RADII.length
  return PATCH_RADII[Math.floor((((a / (2 * Math.PI)) % 1) + 1) % 1 * N) % N]!
}

/** MOUND_CIRCLES circles fitted to the union of the layers' outlines, the rock's own solid disc and (when `hull` is known) the rock's footprint turned by `yaw` at `scale`, all inside the foot disc `bound`. */
function fitMound(layers: readonly MoundLayer[], bound: number, solid: number, hull: readonly (readonly [number, number])[] | undefined, yaw: number, scale: number): MoundCircle[] {
  const n = FIT_GRID, cell = 2 * bound / n, mask = new Uint8Array(n * n)
  const ls = layers.map((l) => ({ l, c: Math.cos(l.yaw), s: Math.sin(l.yaw) }))
  const cy = Math.cos(yaw), sy = Math.sin(yaw) // model (x, z) of the rock -> world: (x cos + z sin, -x sin + z cos) x scale, the same turn as everywhere else
  const hv = (hull ?? []).map(([x, z]) => ({ x: (x * cy + z * sy) * scale, z: (-x * sy + z * cy) * scale })) // a rotation: still counter-clockwise, so a point is inside when it is left of every edge
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const x = (ix + 0.5 - n / 2) * cell, z = (iz + 0.5 - n / 2) * cell
    let hit = x * x + z * z <= solid * solid
    if (!hit && hv.length) { hit = true; for (let k = 0; k < hv.length && hit; k++) { const a = hv[k]!, b = hv[(k + 1) % hv.length]!; if ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x) < 0) hit = false } }
    for (let k = 0; k < ls.length && !hit; k++) {
      const { l } = ls[k]!, px = x - l.dx, pz = z - l.dz
      hit = px * px + pz * pz <= (outlineAt(Math.atan2(pz, px) + l.yaw) * l.scale) ** 2
    }
    if (hit) mask[iz * n + ix] = 1
  }
  const points: { x: number; z: number }[] = []
  for (const l of layers) for (let i = 0; i < PATCH_RADII.length; i++) for (const e of [0.02, 0.5, 0.98]) { // the bin's two edges and middle at its farthest radius: a spike anywhere in the bin
    const phi = (i + e) * 2 * Math.PI / PATCH_RADII.length - l.yaw, r = PATCH_RADII[i]! * l.scale
    const x = l.dx + Math.cos(phi) * r, z = l.dz + Math.sin(phi) * r
    // a point inside another patch's outline is no boundary point (the bottom tier's three patches hide most of each other's): left out, it only slows the fit
    if (!ls.some((o) => o.l !== l && (x - o.l.dx) ** 2 + (z - o.l.dz) ** 2 < (0.99 * outlineAt(Math.atan2(z - o.l.dz, x - o.l.dx) + o.l.yaw) * o.l.scale) ** 2)) points.push({ x, z })
  }
  for (const v of hv) points.push(v) // the rock's corners stay inside a circle
  const circles = fitCircles(mask, n, cell, { k: MOUND_CIRCLES, lambda: 3, radii: 8, maxRadius: 0.62 * bound, step: 3, points, pad: 0.5 * cell, reach: bound, tol: FIT_TOLERANCE * bound, limit: (x, z) => bound - Math.hypot(x, z) })
  for (const c of circles) c.r = Math.min(c.r, bound - Math.hypot(c.x, c.z)) // a point at the very edge of the foot disc never needs more than that
  return circles
}

/** The tight fit of a SCATTERED rock (Pavel 2026-11-14: circles 15-30 m out in open sand): the rock's own outline (`hull`, turned by `yaw`, at `scale`) plus the part of its mound that really shows above the ground (`vis`) and is not a thin ledge (narrower than `moundLedge` x 2). Circles are added until that shape is covered, each no more than `moundOver` beyond its edge (circleFit's tight mode; the grid is `moundCell` m). Every circle stays inside the foot disc `bound`. */
function fitMoundTight(layers: readonly MoundLayer[], bound: number, solid: number, hull: readonly (readonly [number, number])[] | undefined, yaw: number, scale: number, vis: MoundVisibility): MoundCircle[] {
  const P = TUNING.props, n = Math.max(32, Math.min(TIGHT_GRID_MAX, Math.ceil(2 * bound / P.moundCell))), cell = 2 * bound / n
  const ls = layers.map((l) => ({ l, top: vis.base + l.dy + PATCH_HEIGHT * l.scale }))
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const hv = (hull ?? []).map(([x, z]) => ({ x: (x * cy + z * sy) * scale, z: (-x * sy + z * cy) * scale }))
  const hullM = new Uint8Array(n * n), mound = new Uint8Array(n * n), topAt = new Float64Array(n * n).fill(-Infinity) // (topAt: the highest patch top over a cell, world y; +Infinity on the rock)
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const x = (ix + 0.5 - n / 2) * cell, z = (iz + 0.5 - n / 2) * cell
    let hit = !hv.length && x * x + z * z <= solid * solid // (a rock without a fitted outline: its solid disc)
    if (hv.length) { hit = true; for (let k = 0; k < hv.length && hit; k++) { const a = hv[k]!, b = hv[(k + 1) % hv.length]!; if ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x) < 0) hit = false } }
    if (hit) { hullM[iz * n + ix] = 1; topAt[iz * n + ix] = Infinity; continue }
    const g = vis.ground(x, z)
    for (let k = 0; k < ls.length; k++) {
      const { l, top } = ls[k]!, px = x - l.dx, pz = z - l.dz
      if (px * px + pz * pz <= (outlineAt(Math.atan2(pz, px) + l.yaw) * l.scale) ** 2) {
        topAt[iz * n + ix] = Math.max(topAt[iz * n + ix]!, top)
        if (top - g >= vis.margin) mound[iz * n + ix] = 1
      }
    }
  }
  // Opening (erode, then grow back): a ledge of sand narrower than 2 x moundLedge is no wall worth a ring of tiny circles.
  const t = P.moundLedge
  let solidMound = mound
  if (t > 0) {
    const d = edgeDistance(mound, n, cell), eroded = new Uint8Array(n * n)
    for (let i = 0; i < n * n; i++) eroded[i] = mound[i] && d[i]! > t ? 1 : 0
    const back = edgeDistance(eroded.map((v) => 1 - v), n, cell) // for each cell outside the eroded set: the distance to it
    solidMound = new Uint8Array(n * n)
    for (let i = 0; i < n * n; i++) solidMound[i] = mound[i] && back[i]! <= t + 0.5 * cell ? 1 : 0
  }
  const mask = new Uint8Array(n * n)
  for (let i = 0; i < n * n; i++) mask[i] = hullM[i] || solidMound[i] ? 1 : 0
  const at = (x: number, z: number): boolean => { const ix = Math.floor(x / cell + n / 2), iz = Math.floor(z / cell + n / 2); return ix >= 0 && iz >= 0 && ix < n && iz < n && mask[iz * n + ix] === 1 }
  const points: { x: number; z: number }[] = []
  for (const l of layers) for (let i = 0; i < PATCH_RADII.length; i++) for (const e of [0.02, 0.5, 0.98]) { // the bin's two edges and middle at its farthest radius
    const phi = (i + e) * 2 * Math.PI / PATCH_RADII.length - l.yaw, r = PATCH_RADII[i]! * l.scale
    const x = l.dx + Math.cos(phi) * r, z = l.dz + Math.sin(phi) * r, k = cell / Math.max(1e-6, Math.hypot(x - l.dx, z - l.dz))
    if (!at(x + (l.dx - x) * k, z + (l.dz - z) * k)) continue // not a standing edge (buried, or a ledge): nothing to cover there
    if (!ls.some((o) => o.l !== l && (x - o.l.dx) ** 2 + (z - o.l.dz) ** 2 < (0.99 * outlineAt(Math.atan2(z - o.l.dz, x - o.l.dx) + o.l.yaw) * o.l.scale) ** 2)) points.push({ x, z })
  }
  for (const v of hv) points.push(v) // the rock's corners stay inside a circle
  const circles: MoundCircle[] = fitCircles(mask, n, cell, { k: TIGHT_MAX, maxOver: P.moundOver, core: P.moundCore, maxRadius: 0.62 * bound, step: 2, points, pad: 0.5 * cell, reach: bound, tol: FIT_TOLERANCE * bound, limit: (x, z) => bound - Math.hypot(x, z) })
  for (const c of circles) {
    c.r = Math.min(c.r, bound - Math.hypot(c.x, c.z))
    // Q681: the highest thing under the circle (its solid cells): the rock (no `top`) or the highest mound patch (`top`, above the base)
    let hi = -Infinity
    const i0 = Math.max(0, Math.floor((c.x - c.r) / cell + n / 2)), i1 = Math.min(n - 1, Math.floor((c.x + c.r) / cell + n / 2))
    const j0 = Math.max(0, Math.floor((c.z - c.r) / cell + n / 2)), j1 = Math.min(n - 1, Math.floor((c.z + c.r) / cell + n / 2))
    for (let iz = j0; iz <= j1 && hi < Infinity; iz++) for (let ix = i0; ix <= i1; ix++) {
      const x = (ix + 0.5 - n / 2) * cell, z = (iz + 0.5 - n / 2) * cell
      if (!mask[iz * n + ix] || (x - c.x) ** 2 + (z - c.z) ** 2 > c.r * c.r) continue
      hi = Math.max(hi, topAt[iz * n + ix]!)
      if (hi === Infinity) break
    }
    // (lowered by the visibility margin and the collision's buried margin, so `buried()` drops the circle exactly where the mound shows less than `margin` above the live sand: Pavel 2026-11-14, "a mound sunk in a dune stops nothing")
    if (hi > -Infinity && hi < Infinity) c.top = hi - vis.base - vis.margin - TUNING.collision.buriedMargin
  }
  return circles
}

/** How far the rock's collider (the circles) reaches from the rock's centre along the direction `ang` (rad, world x / z). */
export function moundExtent(model: string, scale: number, ang: number): number {
  const ux = Math.cos(ang), uz = Math.sin(ang)
  let best = 0
  for (const c of moundOf(model, scale).ring) {
    const t = c.x * ux + c.z * uz, h = c.r * c.r - (c.x * c.x + c.z * c.z - t * t)
    if (h > 0) best = Math.max(best, t + Math.sqrt(h))
  }
  return best
}

/** The support of the rock's circles in direction `ang`: how far the farthest circle point lies along it (>= `moundExtent`; the planes it defines at that distance have no circle past them, whatever the sideways offset). */
export function moundSupport(model: string, scale: number, ang: number): number {
  const ux = Math.cos(ang), uz = Math.sin(ang)
  let best = 0
  for (const c of moundOf(model, scale).ring) best = Math.max(best, c.x * ux + c.z * uz + c.r)
  return best
}
