// Village variety (Q300): the SPEC of a village (its size class, wall shape, wall polygon, inner towers, house slots, garden size, stall cap, flat pad and path-grid bounds), pure data computed from a class,
// a shape and a few orientation flags. `layoutVillage` (village.ts) builds the village from a spec; the home village always uses `LEGACY_SPEC` (today's 28 m square, unchanged except the larger 4x2 garden), the others get the
// specs `assignSpecs` (villagePlacement.ts) draws for them. Pure: no engine, no DOM, no random numbers here (the draws are made by the caller from the named streams 'village:spec' / 'village:spec:<i>').
//
// Local frame (as in village.ts): `a` runs across, `b` toward the harbour; the gate is in the wall at b = `front` and the docks, piers and berths all lie beyond it. Every number on the harbour side of the layout
// is written relative to `front` (the legacy 14), so a bigger village simply pushes its docks out by `front - 14`.
import { gardenHalfU, gardenHalfW } from './gardens.ts'

export type SizeClass = 'XS' | 'S' | 'M' | 'L' | 'XL'
export type WallShape = 'square' | 'rect' | 'hex' | 'oct' | 'ell'
export const SIZE_CLASSES: readonly SizeClass[] = ['XS', 'S', 'M', 'L', 'XL']
/** Size names for the map and the docs: outpost, hamlet, village, town, city. */
export const SIZE_NAMES: Record<SizeClass, string> = { XS: 'outpost', S: 'hamlet', M: 'village', L: 'town', XL: 'city' }

/** The village's house icon on the world map is this many times TUNING.map.iconSize (outpost 0.85, hamlet 1 .. city 1.5), and on the minimap this many px larger (0 .. 3): bigger villages read bigger (Q300). An unknown size (a village from an older caller) draws as a hamlet. */
export const MAP_ICON_SCALE: Record<SizeClass, number> = { XS: 0.85, S: 1, M: 1.15, L: 1.3, XL: 1.5 }
export const MINI_ICON_GROW: Record<SizeClass, number> = { XS: 0, S: 0, M: 1, L: 2, XL: 3 }
export const mapIconScale = (size?: SizeClass): number => MAP_ICON_SCALE[size ?? 'S']
export const miniIconGrow = (size?: SizeClass): number => MINI_ICON_GROW[size ?? 'S']

export interface VillageSpec {
  size: SizeClass
  shape: WallShape
  /** True only for the home village: today's exact code paths (the interleaved wall loop, the 8 house slots, the 4 corner towers in today's order). */
  legacy: boolean
  /** The wall polygon in local (a, b), counter-clockwise; every vertex gets a corner tower. */
  poly: readonly (readonly [number, number])[]
  /** The vertices in the order their towers are built (and draw their yaws): the polygon's own, except for the legacy square (today's order). */
  corners: readonly (readonly [number, number])[]
  /** Local b of the gate wall (legacy 14): the gate is at (0, front). */
  front: number
  /** Inner towers (legacy [[0, 0]]). */
  towers: readonly (readonly [number, number])[]
  /** Local b where the walkway column (a = 0) ends inside the walls (legacy 0). */
  walkEnd: number
  /** The plaza spot (legacy [0, 4]); the camp fire lies beside it. */
  plaza: readonly [number, number]
  /** Candidate house slots before the layout's shuffle (legacy: today's 8). */
  slots: readonly (readonly [number, number])[]
  /** The garden's reserved site (a lattice slot taken out of `slots`, with the room round it its fence needs): the garden is tried here first. Undefined for the legacy village and the hamlets (the garden takes a free house slot or anywhere that fits). */
  gardenAt?: readonly [number, number]
  /** How many houses (the home village's count is drawn by the layout itself, from its own stream, as it always was). */
  houses: number
  /** Garden size in cells (legacy 3 x 2). */
  garden: { cols: number; rows: number }
  /** Most market stalls. */
  stallCap: number
  /** The flat pad's radius is `TUNING.village.padRadius + padExtra` (legacy 0). */
  padExtra: number
  /** The villager path grid's box (legacy -20, 20, -16, 32). */
  bounds: { aMin: number; aMax: number; bMin: number; bMax: number }
}

/** Today's tower order: (-14,-14), (14,-14), (-14,14), (14,14). */
const LEGACY_CORNERS: readonly (readonly [number, number])[] = [[-14, -14], [14, -14], [-14, 14], [14, 14]]
/** Today's eight house slots (the layout shuffles them). */
const LEGACY_SLOTS: readonly (readonly [number, number])[] = [[-8, -8], [8, -8], [-8, 8], [8, 8], [-8, 0], [8, 0], [0, -8], [-4.5, 5]]

/** The home village's spec: exactly today's 28 m square. Its `houses` is a placeholder: the layout draws the home count from its own stream. */
export const LEGACY_SPEC: VillageSpec = {
  size: 'S', shape: 'square', legacy: true,
  poly: [[-14, -14], [14, -14], [14, 14], [-14, 14]], corners: LEGACY_CORNERS, front: 14,
  towers: [[0, 0]], walkEnd: 0, plaza: [0, 4], slots: LEGACY_SLOTS, houses: 4,
  garden: { cols: 4, rows: 2 }, stallCap: 8, padExtra: 0, bounds: { aMin: -20, aMax: 20, bMin: -16, bMax: 32 },
}

/** The pad radius that the berth (front + 22) and the corner towers (+ 8) need, beyond today's 36: used to size `padExtra`. */
const PAD_BASE = 36

// ---- geometry ----

type P = readonly [number, number]
const area = (poly: readonly P[]): number => { let s = 0; poly.forEach(([a, b], i) => { const [c, d] = poly[(i + 1) % poly.length]!; s += a * d - c * b }); return s / 2 }
export const polygonArea = (poly: readonly P[]): number => Math.abs(area(poly))

const distSeg = (p: P, q: P, a: number, b: number): number => {
  const dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((a - p[0]) * dx + (b - p[1]) * dy) / l2)) : 0
  return Math.hypot(a - (p[0] + t * dx), b - (p[1] + t * dy))
}
/** Is (a, b) inside the polygon (ray casting)? */
export function insidePoly(poly: readonly P[], a: number, b: number): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ai, bi] = poly[i]!, [aj, bj] = poly[j]!
    if ((bi > b) !== (bj > b) && a < (aj - ai) * (b - bi) / (bj - bi) + ai) inside = !inside
  }
  return inside
}
/** Distance from (a, b) to the nearest wall edge. */
export const edgeDistance = (poly: readonly P[], a: number, b: number): number => Math.min(...poly.map((p, i) => distSeg(p, poly[(i + 1) % poly.length]!, a, b)))
/** Is (a, b) inside the polygon and at least `m` metres from every wall edge? */
export const insideInset = (poly: readonly P[], a: number, b: number, m: number): boolean => insidePoly(poly, a, b) && edgeDistance(poly, a, b) >= m

/** How far (m) a point inside the walls lies from the wall, and from the nearest corner: the floor's dust (village.ts `floorOf`). For the legacy square the old formulas (exact, no rounding). */
export function wallDistances(spec: Pick<VillageSpec, 'legacy' | 'poly'>, a: number, b: number): { wall: number; corner: number } {
  if (spec.legacy) return { wall: 14 - Math.max(Math.abs(a), Math.abs(b)), corner: Math.hypot(14 - Math.abs(a), 14 - Math.abs(b)) }
  return { wall: edgeDistance(spec.poly, a, b), corner: Math.min(...spec.poly.map(([va, vb]) => Math.hypot(a - va, b - vb))) }
}

const squarePoly = (ha: number, hb: number): P[] => [[-ha, -hb], [ha, -hb], [ha, hb], [-ha, hb]]
/** Flat-topped regular hexagon of apothem `p`: the gate edge (length 2p / sqrt(3)) is on top. */
const hexPoly = (p: number): P[] => { const r = 2 * p / Math.sqrt(3); return [[r, 0], [r / 2, p], [-r / 2, p], [-r, 0], [-r / 2, -p], [r / 2, -p]] }
/** Flat-topped regular octagon of apothem `p`. */
const octPoly = (p: number): P[] => { const r = p / Math.cos(Math.PI / 8); return Array.from({ length: 8 }, (_, k): P => [r * Math.cos(Math.PI / 8 + k * Math.PI / 4), r * Math.sin(Math.PI / 8 + k * Math.PI / 4)]) }
/** An L: a square of half side `h` with an `n` x `n` notch cut from a back corner (b = -h side), at the left (-a) or, mirrored, the right. */
const ellPoly = (h: number, n: number, mirror: boolean): P[] => {
  const left: P[] = [[-h + n, -h], [h, -h], [h, h], [-h, h], [-h, -h + n], [-h + n, -h + n]]
  return mirror ? left.map(([a, b]): P => [-a, b]).reverse() : left
}

// ---- the class tables (Q300 plan 3.2) ----

interface ClassRow { shapes: readonly WallShape[]; minHouses: number; maxHouses: number; garden: { cols: number; rows: number }; stallCap: number }
/** Per size class: the shapes it may take, the house range, the garden's cells and the most stalls. Areas relative to the home village's 28 x 28: XS about x0.72 (an outpost: a 24 m square, 2-3 houses, Q303), S x1.0, M x1.35, L x1.65, XL x2.0. */
export const CLASS_TABLE: Record<SizeClass, ClassRow> = {
  XS: { shapes: ['square', 'hex'], minHouses: 2, maxHouses: 3, garden: { cols: 3, rows: 2 }, stallCap: 2 },
  S: { shapes: ['square', 'hex', 'oct'], minHouses: 4, maxHouses: 6, garden: { cols: 4, rows: 2 }, stallCap: 4 },
  M: { shapes: ['square', 'rect', 'hex', 'oct'], minHouses: 6, maxHouses: 8, garden: { cols: 5, rows: 2 }, stallCap: 5 },
  L: { shapes: ['square', 'rect', 'oct', 'ell'], minHouses: 7, maxHouses: 10, garden: { cols: 5, rows: 3 }, stallCap: 6 },
  XL: { shapes: ['square', 'rect', 'oct', 'ell'], minHouses: 9, maxHouses: 12, garden: { cols: 6, rows: 4 }, stallCap: 8 },
}

/** The wall polygon of a class and shape. `along`: a rectangle's long axis runs along b (toward the harbour) instead of across; `mirror`: an L's notch is at the right instead of the left. */
export function polygonOf(size: SizeClass, shape: WallShape, along = false, mirror = false): P[] {
  switch (shape) {
    case 'square': return squarePoly(...((): [number, number] => { const h = { XS: 12, S: 14, M: 16, L: 18, XL: 20 }[size]; return [h, h] })())
    case 'rect': { const d = { XS: 28, S: 28, M: 38, L: 46, XL: 56 }[size]; return along ? squarePoly(14, d / 2) : squarePoly(d / 2, 14) } // 28 m the short way
    case 'hex': return hexPoly({ XS: 12.8, S: 15, M: 17.5, L: 19, XL: 21 }[size])
    case 'oct': return octPoly({ XS: 15.5, S: 15.5, M: 18, L: 20, XL: 22 }[size])
    case 'ell': return ellPoly({ XS: 17, S: 17, M: 17, L: 19, XL: 21 }[size], { XS: 10, S: 10, M: 10, L: 12, XL: 14 }[size], mirror)
  }
}

/** The inner towers, the walkway's end and the plaza. XL has two towers whatever the shape, L two for a rectangle or an L; a rectangle that runs along b stacks them on the walkway column (the second reached by an ordinary branch), the others stand either side of the centre. */
function towersOf(size: SizeClass, shape: WallShape, along: boolean, front: number): { towers: P[]; walkEnd: number; plaza: P } {
  const two = size === 'XL' || (size === 'L' && (shape === 'rect' || shape === 'ell'))
  if (!two) return { towers: [[0, 0]], walkEnd: 0, plaza: [0, 4] }
  if (shape === 'rect' && along) return { towers: [[0, front - 14], [0, front - 34]], walkEnd: front - 14, plaza: [0, front - 24] }
  const t = size === 'XL' ? 10 : 8
  return { towers: [[-t, 0], [t, 0]], walkEnd: 0, plaza: [0, 4] }
}

/** The centred lattice of house slots (pitch 6 m for a hamlet, 6.5 m otherwise): kept when inside the walls by 5.3 m, 5.9 m from every corner, 5.5 m clear of the inner towers, 4.5 m of the plaza, off the walkway column and the gate's approach. Ordered by b descending, then a ascending. */
function slotsOf(poly: readonly P[], towers: readonly P[], plaza: P, size: SizeClass): P[] {
  const PA = size === 'S' || size === 'XS' ? 6 : 6.5, PB = size === 'S' || size === 'XS' ? 6 : 6.5, INSET = 5.3 // (a deck's 1.75 m half side, 1 m of jitter, 0.3 m porch and 0.7 m clear of a 1.4 m wall circle)
  const as = poly.map((p) => p[0]), bs = poly.map((p) => p[1])
  const lat = (lo: number, hi: number, pitch: number, shift: number): number[] => { const mid = (lo + hi) / 2 + shift * pitch / 2, n = Math.floor((hi - lo - 2 * INSET) / pitch) + 1; return Array.from({ length: Math.max(0, n) }, (_, k) => mid + (k - (n - 1) / 2) * pitch) }
  const tryShift = (sa: number, sb: number): P[] => {
    const out: P[] = []
    for (const b of lat(Math.min(...bs), Math.max(...bs), PB, sb)) for (const a of lat(Math.min(...as), Math.max(...as), PA, sa)) {
      if (Math.abs(a) < 3) continue // the walkway column (and the gate's approach)
      if (!insideInset(poly, a, b, INSET)) continue
      if (poly.some(([va, vb]) => Math.hypot(a - va, b - vb) < 5.9)) continue // (a corner tower's 2.2 m circle, the same margins)
      if (towers.some(([ta, tb]) => Math.hypot(a - ta, b - tb) < 5.5) || Math.hypot(a - plaza[0], b - plaza[1]) < 4.5) continue
      out.push([a, b])
    }
    return out
  }
  // The lattice may sit on the polygon's middle or half a pitch off it (either axis): the variant that keeps the most slots wins (ties: the centred one).
  let best: P[] = []
  for (const [sa, sb] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { const o = tryShift(sa, sb); if (o.length > best.length) best = o }
  return best.sort((p, q) => q[1] - p[1] || p[0] - q[0])
}

/** Bounds on even metres, so the villager path grid (pitch 0.5 m from the box's corner) has a cell on a = 0: the 0.8 m gate opening is crossed on its middle line only. */
const evenDown = (v: number): number => Math.floor(v / 2 + 1e-9) * 2
const evenUp = (v: number): number => Math.ceil(v / 2 - 1e-9) * 2

// ---- docks (Q338, Pavel 2026-11-16) ----

/** How many docks a village of each size class has when it is complete: outpost and hamlet 1, village and town 2, city 3. */
export const DOCKS_BY_SIZE: Record<SizeClass, number> = { XS: 1, S: 1, M: 2, L: 2, XL: 3 }
/** The ship's lane runs this far (m) out from the wall of its dock (on the gate side: the old trade berth line, front + 22). */
export const DOCK_LANE = 22

/** Where one dock stands, in the local frame: `m` the point of the wall the pier starts from, `n` the unit vector out of the wall, `t` the unit vector along it (the dock's canonical heading: a ship moored there faces +t, or -t), `d` the wall's distance from the centre along `n`. */
export interface DockSide { slot: number; m: P; n: P; t: P; d: number }

/**
 * The wall sides of a village's `count` docks (Pavel 2026-11-16: one dock per wall side, each with its own lane). Slot 0 is the gate wall (the pier runs out of the gate); slot 1 the wall whose outward normal is
 * nearest +a, slot 2 the one nearest -a (ties: the edge nearer the harbor, then the longer). The pier starts at the middle of that edge.
 */
export function dockSides(poly: readonly P[], front: number, count: number): DockSide[] {
  const out: DockSide[] = [{ slot: 0, m: [0, front], n: [0, 1], t: [1, 0], d: front }]
  const ccw = area(poly) > 0
  for (const [slot, dir] of [[1, 1], [2, -1]] as const) {
    if (slot >= count) break
    let best: { key: number; mb: number; len: number; side: DockSide } | undefined
    poly.forEach(([a0, b0], i) => {
      const [a1, b1] = poly[(i + 1) % poly.length]!, len = Math.hypot(a1 - a0, b1 - b0), ea = (a1 - a0) / len, eb = (b1 - b0) / len
      const n: P = ccw ? [eb, -ea] : [-eb, ea], key = n[0] * dir, mb = (b0 + b1) / 2, m: P = [(a0 + a1) / 2, mb]
      if (key < 0.5) return
      if (!best || key > best.key + 1e-6 || (Math.abs(key - best.key) <= 1e-6 && (mb > best.mb + 1e-6 || (Math.abs(mb - best.mb) <= 1e-6 && len > best.len))))
        best = { key, mb, len, side: { slot, m, n, t: [n[1], -n[0]], d: m[0] * n[0] + m[1] * n[1] } }
    })
    if (best) out.push(best.side)
  }
  return out
}

/** The wall polygon's largest distance from the centre, and the pad radius a village needs: every dock's lane (22 m beyond its wall: front + 22 on the gate side) and its corner towers (+ 8) must lie on the flat pad; today's village needs exactly the old 36. */
export const padExtraOf = (poly: readonly P[], front: number, docks = 1): number => Math.max(0, Math.ceil(Math.max(...dockSides(poly, front, docks).map((s) => s.d + DOCK_LANE), Math.max(...poly.map(([a, b]) => Math.hypot(a, b))) + 8) - PAD_BASE))

export interface SpecDraws {
  /** A rectangle's long axis runs along the harbour direction. */
  along: boolean
  /** An L's notch is at the right. */
  mirror: boolean
  /** 0..1: where in the class's house range this village falls. */
  houseRoll: number
}

/** The spec of a class and shape (pure: the three orientation draws come in). Houses are kept to the slots (less the garden's reserved site and the room round it) minus two for the market. */
export function makeSpec(size: SizeClass, shape: WallShape, draws: SpecDraws): VillageSpec {
  const row = CLASS_TABLE[size]
  const poly = polygonOf(size, shape, draws.along, draws.mirror)
  const front = Math.max(...poly.map((p) => p[1]))
  const { towers, walkEnd, plaza } = towersOf(size, shape, draws.along, front)
  const slots = slotsOf(poly, towers, plaza, size)
  const want = row.minHouses + Math.floor(draws.houseRoll * (row.maxHouses - row.minHouses + 1))
  // A bigger garden (M and up) has its site reserved in the lattice: the slot farthest from the plaza that costs the fewest others (the fence's box, the way in from its gate and the house decks round it need room). A hamlet's 4 m garden takes a free slot.
  let gardenAt: P | undefined, left = slots
  if (size !== 'S' && size !== 'XS') {
    const H = { cols: row.garden.cols, rows: row.garden.rows }, HU = gardenHalfU(H.cols), HW = gardenHalfW(H.rows)
    for (const strict of [2, 1, 0]) { // the best sites first; if none, the outermost-in-its-row rule goes, then the wall margin
      let bestKey = -Infinity
      for (const site of slots) {
        const alongA0 = Math.abs(site[0]) >= Math.abs(site[1])
        if (strict >= 1 && Math.abs(site[0]) - (alongA0 ? HW : HU) < 1.4) continue // (clear of the walkway column's planks)
        if (strict >= 1 && !insideInset(poly, site[0], site[1], Math.max(HU, HW) + 2.2)) continue // (the fence's box clear of the wall circles by a walker's width)
        if (strict >= 2 && slots.some((q) => Math.abs(q[1] - site[1]) < 3 && Math.sign(q[0]) === Math.sign(site[0]) && Math.abs(q[0]) > Math.abs(site[0]) + 1)) continue // (the outermost slot of its row: the walkway branches of houses further out would cross the fence)
        const alongA = alongA0, ha = alongA ? HW : HU, hb = alongA ? HU : HW // (its gate faces the walkway column: along a for a site off to the side)
        const gate: P = alongA ? [site[0] - Math.sign(site[0] || 1) * (HW + 1), site[1]] : [site[0], site[1] - Math.sign(site[1] || 1) * (HW + 1)]
        const rest = slots.filter((q) => q !== site && !(Math.abs(q[0] - site[0]) < ha + 3.6 && Math.abs(q[1] - site[1]) < hb + 3.6) && Math.hypot(q[0] - gate[0], q[1] - gate[1]) >= 3.7)
        const key = rest.length * 1000 + Math.hypot(site[0] - plaza[0], site[1] - plaza[1])
        if (key > bestKey) { bestKey = key; gardenAt = site; left = rest }
      }
      if (gardenAt) break
    }
  }
  const spare = 2 // slots kept free of houses for the market (a hamlet: also its garden)
  const houses = Math.max(Math.min(row.minHouses, left.length - spare), Math.min(want, left.length - spare))
  const as = poly.map((p) => p[0]), bs = poly.map((p) => p[1])
  return {
    size, shape, legacy: false, poly, corners: poly, front, towers, walkEnd, plaza, slots: left, ...(gardenAt ? { gardenAt } : {}), houses, garden: { ...row.garden }, stallCap: row.stallCap,
    padExtra: padExtraOf(poly, front, DOCKS_BY_SIZE[size]),
    bounds: { aMin: evenDown(Math.min(...as) - 6), aMax: evenUp(Math.max(...as) + 6), bMin: evenDown(Math.min(...bs) - 2), bMax: evenUp(front + 18) },
  }
}

/** The pad radius of a spec (the live TUNING value plus its extra). */
export const padOf = (spec: Pick<VillageSpec, 'padExtra'>, padRadius: number): number => padRadius + spec.padExtra
