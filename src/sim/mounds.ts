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
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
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
export interface MoundCircle { x: number; z: number; r: number }
export interface Mound {
  layers: MoundLayer[]
  tiers: number
  /** Height (m) of the top platform above the bottom patches' base, and the last step (the top tier's own). */
  height: number
  lastStep: number
  /** The solid circles (relative to the rock's centre) and the radius of the disc that holds them all. */
  circles: MoundCircle[]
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
  const out: Mound = { layers, tiers, height: dy, lastStep, circles, bound }
  cache.set(key, out)
  return out
}

/** How far the rock's collider (the circles) reaches from the rock's centre along the direction `ang` (rad, world x / z). */
export function moundExtent(model: string, scale: number, ang: number): number {
  const ux = Math.cos(ang), uz = Math.sin(ang)
  let best = 0
  for (const c of moundOf(model, scale).circles) {
    const t = c.x * ux + c.z * uz, h = c.r * c.r - (c.x * c.x + c.z * c.z - t * t)
    if (h > 0) best = Math.max(best, t + Math.sqrt(h))
  }
  return best
}

/** The support of the rock's circles in direction `ang`: how far the farthest circle point lies along it (>= `moundExtent`; the planes it defines at that distance have no circle past them, whatever the sideways offset). */
export function moundSupport(model: string, scale: number, ang: number): number {
  const ux = Math.cos(ang), uz = Math.sin(ang)
  let best = 0
  for (const c of moundOf(model, scale).circles) best = Math.max(best, c.x * ux + c.z * uz + c.r)
  return best
}
