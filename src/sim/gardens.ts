// Gardens (Q292): a fenced vegetable plot inside every village's walls, tended by the villagers (agents.ts goals tend / harvest / carry / load). This file is the PURE part: where the garden
// is and what it looks like (`gardenOf`, called by the village layout), and how it grows (`GardenState`, `stepGarden`, `cropModel`). Pure: no engine, no DOM.
//
// Layout: a fence of nature pieces (1 m each: four corner pieces, the plain sides, and on the side that faces the village centre a 2 m gap with the gate swung open outside; a 4 m square for the home village's 3 x 2 cells, larger for the big villages'
// `cols` x `rows`: Q300), solid to the villagers and the ship (chains of small circles, with the gap left open), and inside it `rows` rows of `cols` cells (a dirt row each, 1.1 m long, three or two plants on it). The cells
// have standing places ('plot' spots, one in front of each) where a person tends or picks. The site is the free house slot the layout reserves for it (the market stalls get the other free slots), else any spot inside the walls that fits: clear of every
// collider, deck (and its 0.4 m ramp), spot, floor mat, bench log and walkway plank (the walkway then also gets a branch to the gate). No garden fits in a village: none is made (the agents skip the garden goals).
//
// Growth: every cell has a growth 0..4 (the crop's stage: 0 bare dirt, 1..3 growing, 4 ripe) and a tended level 0..1 that wears off. While the sun is up, growth rises by dt / stageSeconds x (0.5 + tended).
import type { Collider } from './collision.ts'
import { hashString } from './rng.ts'
import { TUNING } from './tuning.ts'
import type { Placed } from './village.ts'
import { faceOf, type AtFn, type Deck } from './villageSpots.ts'

export type Crop = 'corn' | 'wheat'

export interface GardenCell {
  /** World position of the cell's middle and the ground height there. */
  x: number
  z: number
  y: number
  /** Which crop grows in it (a row is one crop). */
  crop: Crop
  /** The plants of the cell: their world positions. */
  plants: { x: number; z: number }[]
  /** Where a person stands to tend or pick it (in front of the row, on the gate side) and the engine rotY facing the row. */
  stand: { x: number; z: number; face: number }
  /** The cell's 'plot' spot (index in `Village.spots`); set by the village layout. */
  spot: number
}

export interface Garden {
  /** World centre of the garden and the ground height. */
  x: number
  z: number
  y: number
  /** Half the side of the fence (m): the larger of the two below. */
  half: number
  /** Half the fence's length along the gate side (`halfU`) and across it (`halfW`, 2 for the 3 x 2 garden). */
  halfU: number
  halfW: number
  /** The middle of the gate gap on the fence line, and the unit vector out through it (world). */
  gate: { x: number; z: number; dx: number; dz: number }
  cells: GardenCell[]
  /** The model placements: the fence pieces and the dirt rows (the village appends them to its placements; the crops are placed by the view, `cropPlacements`). */
  fence: Placed[]
  dirt: Placed[]
  /** The fence's solid circles (the village appends them to its colliders). */
  colliders: Collider[]
  /** The local (a, b) point outside the gate the walkway runs to. */
  target: [number, number]
}

const FENCE_SCALE = 1 // a fence piece is 1 m at scale 1
const FENCE_R = 0.15, FENCE_STEP = 0.5 // the fence's solid circles
const ROW_PITCH = 1.3, ROWS_MID = -0.2 // the rows' pitch across the garden (toward the gate) and where their middle lies: two rows at -0.85 and 0.45
const COL_PITCH = 1.1 // the cells along a row
const ROW_CROPS: readonly Crop[] = ['corn', 'wheat']
const DIRT_SCALE = 1.1
const PLANT_OFFSETS: Record<Crop, readonly number[]> = { corn: [-0.3, 0, 0.3], wheat: [-0.25, 0.25] }
const STAND_FRONT = 0.7 // a cell's standing place is this far toward the gate from its row

/** What the models of a crop are at growth stage 1..4: the model and its scale. Stage 4 is ripe. */
export function cropModel(crop: Crop, stage: number): { model: string; scale: number } {
  const s = Math.max(1, Math.min(4, Math.round(stage)))
  if (crop === 'corn') return { model: ['nature-crops_cornStageA', 'nature-crops_cornStageB', 'nature-crops_cornStageC', 'nature-crops_cornStageD'][s - 1]!, scale: 0.8 }
  return { model: s <= 2 ? 'nature-crops_wheatStageA' : 'nature-crops_wheatStageB', scale: [0.7, 1.0, 0.85, 1.0][s - 1]! }
}
/** The model a person carries away from a ripe cell of the crop. */
export const harvestModel = (crop: Crop): string => (crop === 'corn' ? 'nature-crop_pumpkin' : 'nature-crop_carrot')
/** Every model the gardens place or carry (the catalog loader needs them; the carried ones are also loaded by the character view). */
export const GARDEN_MODELS: readonly string[] = [
  'nature-crops_dirtRow', 'nature-fence_simple', 'nature-fence_corner', 'nature-fence_gate',
  'nature-crops_cornStageA', 'nature-crops_cornStageB', 'nature-crops_cornStageC', 'nature-crops_cornStageD', 'nature-crops_wheatStageA', 'nature-crops_wheatStageB',
  'nature-crop_pumpkin', 'nature-crop_carrot',
]

/** The crop instances of a garden, hidden at first: `[cell][stage 1..4 -> index 0..3]` lists the cell's plants at that stage. The view shows the stage the cell is at (`stageOf`). */
export function cropPlacements(g: Garden): Placed[][][] {
  return g.cells.map((c) => [1, 2, 3, 4].map((stage) => {
    const m = cropModel(c.crop, stage)
    return c.plants.map((p): Placed => ({ model: m.model, x: p.x, y: c.y + 0.03, z: p.z, yaw: hashString(`${p.x.toFixed(2)}:${p.z.toFixed(2)}`) % 628 / 100, scale: m.scale, hidden: true }))
  }))
}

/** The growth stage (0 bare, 1..4) of a growth value. */
export const stageOf = (growth: number): number => Math.max(0, Math.min(4, Math.floor(growth + 1e-9)))

// ---- growth ----

export interface GardenState {
  /** Per cell: growth 0..4 and how well it is tended 0..1. */
  growth: number[]
  tended: number[]
  /** Harvested crops waiting at the cargo spot, and how many have been loaded onto a berthed ship so far. */
  goods: number
  shipped: number
}

/** A garden's state at the start: each cell at its own stage (from the seed and the cell), half tended: nothing is bare or all ripe at once. Deterministic. */
export function newGardenState(g: Garden, key: string): GardenState {
  return {
    growth: g.cells.map((_, i) => (hashString(`${key}:cell${i}`) % 4000) / 1000),
    tended: g.cells.map(() => 0.5),
    goods: 0,
    shipped: 0,
  }
}

/** Advances every cell `dt` seconds: it grows while the sun is up (faster the better it is tended) and the tending wears off. */
export function stepGarden(st: GardenState, dt: number, sunUp: boolean): void {
  const G = TUNING.gardens
  for (let i = 0; i < st.growth.length; i++) {
    if (sunUp) st.growth[i] = Math.min(4, st.growth[i]! + dt / G.stageSeconds * (0.5 + st.tended[i]!))
    st.tended[i] = Math.max(0, st.tended[i]! - dt / G.tendedDecay)
  }
}

// ---- layout ----

export interface GardenCtx {
  at: AtFn
  /** The pad's floor height (m). */
  y0: number
  /** The garden's cells: `cols` along a row, `rows` rows (default 3 x 2); the fence grows with them. */
  cols?: number
  rows?: number
  /** The local points to try as a site after the free house slots (default: every metre of -11..11 each way, the home square). */
  scan?: readonly (readonly [number, number])[]
  /** The unused house slots (local a, b): the first choice of site. */
  slots: readonly [number, number][]
  colliders: readonly Collider[]
  decks: readonly Deck[]
  /** World points that must stay clear of the garden (spots, floor mats, bench logs). */
  keepOut: readonly { x: number; z: number }[]
  /** The walkway's planks (world x, z of each) with a branch to the local point `target` too. */
  floor: (target: [number, number]) => { x: number; z: number }[]
}

/** Is the local point (a, b) inside the box of half sizes `ha`, `hb` round (ga, gb)? */
const inBox = (a: number, b: number, ga: number, gb: number, ha: number, hb: number): boolean => Math.abs(a - ga) < ha && Math.abs(b - gb) < hb

/** The fence's half length along the gate side: whole 1 m pieces and an even count (the gate's 2 m gap sits in the middle), at least the home garden's 2 m (4 m side). */
export const gardenHalfU = (cols: number): number => { let side = Math.max(4, Math.ceil(cols * COL_PITCH + 0.7)); if (side % 2) side++; return side / 2 }
/** The fence's half length across (away from the gate): 2 m for two rows, one more per extra row. */
export const gardenHalfW = (rows: number): number => 2 + Math.max(0, rows - 2)

/**
 * The village's garden, or undefined when none fits. `at` maps the village's local frame (a across, b toward the harbor) to the world; the garden's sides are along local axes.
 */
export function gardenOf(ctx: GardenCtx): Garden | undefined {
  const { at } = ctx
  const cols = ctx.cols ?? 3, rows = ctx.rows ?? 2, HU = gardenHalfU(cols), HW = gardenHalfW(rows)
  /** The box the fence fills in the village's local axes, for a gate facing `gn`: the gate side's normal (W) runs along a or b. */
  const halves = (gn: readonly [number, number]): [number, number] => (gn[0] !== 0 ? [HW, HU] : [HU, HW])
  const [ox, oz] = at(0, 0), [x1, z1] = at(1, 0), [x2, z2] = at(0, 1)
  const ea: [number, number] = [x1 - ox, z1 - oz], eb: [number, number] = [x2 - ox, z2 - oz]
  const toLocal = (x: number, z: number): [number, number] => [(x - ox) * ea[0] + (z - oz) * ea[1], (x - ox) * eb[0] + (z - oz) * eb[1]]

  const ok = (ga: number, gb: number, gn: readonly [number, number]): boolean => {
    const [ha, hb] = halves(gn)
    for (const c of ctx.colliders) { // the fence's circles sit on the box's edge: clear of the whole box by their own radius and 0.3 m
      const [ca, cb] = toLocal(c.x, c.z)
      if (Math.hypot(Math.max(Math.abs(ca - ga) - ha, 0), Math.max(Math.abs(cb - gb) - hb, 0)) < c.r + FENCE_R + 0.15) return false
      if (Math.hypot(ca - (ga + gn[0] * (HW + 1.0)), cb - (gb + gn[1] * (HW + 1.0))) < c.r + 0.6) return false // the way in from the gate stays open
    }
    for (const k of ctx.keepOut) { const [ka, kb] = toLocal(k.x, k.z); if (inBox(ka, kb, ga, gb, ha + 0.6, hb + 0.6)) return false }
    for (const d of ctx.decks) { // a deck's walking ramp reaches 0.4 m outside it
      const cs = Math.cos(d.yaw), sn = Math.sin(d.yaw)
      for (let ia = -6; ia <= 6; ia++) for (let ib = -6; ib <= 6; ib++) {
        const [x, z] = at(ga + ia * ha / 6, gb + ib * hb / 6), dx = x - d.x, dz = z - d.z
        if (Math.max(Math.abs(dx * cs - dz * sn) - d.hx, Math.abs(dx * sn + dz * cs) - d.hz) < 0.6) return false
      }
    }
    const target: [number, number] = [ga + gn[0] * (HW + 2.5), gb + gn[1] * (HW + 2.5)]
    for (const p of ctx.floor(target)) { // a plank (2.03 x 1.03 m, axis-aligned in the village frame) must not overlap the box (plus a hand) unless it is outside the gate
      const [pa, pb] = toLocal(p.x, p.z)
      if (Math.abs(pa - ga) < ha + 1.0 + 0.2 && Math.abs(pb - gb) < hb + 0.52 + 0.2) return false
    }
    return true
  }
  const gateDir = (ga: number, gb: number): [number, number] => (Math.abs(ga) >= Math.abs(gb) ? [-Math.sign(ga || 1), 0] : [0, -Math.sign(gb)])

  const sites: [number, number][] = [...ctx.slots]
  const scan: [number, number][] = ctx.scan ? ctx.scan.map(([a, b]) => [a, b]) : []
  if (!ctx.scan) for (let a = -11; a <= 11; a++) for (let b = -11; b <= 11; b++) scan.push([a, b])
  scan.sort((p, q) => Math.max(Math.abs(q[0]), Math.abs(q[1])) - Math.max(Math.abs(p[0]), Math.abs(p[1])) || Math.abs(p[0]) + Math.abs(p[1]) - Math.abs(q[0]) - Math.abs(q[1]) || p[0] - q[0] || p[1] - q[1])
  sites.push(...scan)
  for (const [ga, gb] of sites) {
    const gn = gateDir(ga, gb)
    if (ok(ga, gb, gn)) return build(ga, gb, gn)
  }
  return undefined

  function build(ga: number, gb: number, gn: readonly [number, number]): Garden {
    const [cx, cz] = at(ga, gb)
    const G: [number, number] = [gn[0] * ea[0] + gn[1] * eb[0], gn[0] * ea[1] + gn[1] * eb[1]] // world unit vector out through the gate
    const T: [number, number] = [-G[1], G[0]] // along the gate side
    const pt = (u: number, w: number): [number, number] => [cx + u * T[0] + w * G[0], cz + u * T[1] + w * G[1]]
    const y = ctx.y0 + 0.02
    const fence: Placed[] = [], colliders: Collider[] = []
    const yawOfNormal = (nx: number, nz: number): number => Math.atan2(-nx, -nz) // a piece whose fence line is on its -Z side, that side facing outward n
    const piece = (model: string, u: number, w: number, yaw: number): void => { const [x, z] = pt(u, w); fence.push({ model, x, y, z, yaw, scale: FENCE_SCALE }) }
    const run = (n: number): number[] => Array.from({ length: n }, (_, k) => k - (n - 1) / 2) // n pieces' middles along a side, centred
    // The four corner pieces: the model has fence on its -Z side and its +X side, so n1 (its -Z side's outward direction) and n2 = (-n1z, n1x) must be the corner's two outward sides.
    for (const su of [-1, 1]) for (const sw of [-1, 1]) {
      const nU: [number, number] = [su * T[0], su * T[1]], nW: [number, number] = [sw * G[0], sw * G[1]]
      const n1 = Math.hypot(-nU[1] - nW[0], nU[0] - nW[1]) < 1e-6 ? nU : nW // (-n1z, n1x) = the other side's normal
      piece('nature-fence_corner', su * (HU - FENCE_SCALE / 2), sw * (HW - FENCE_SCALE / 2), yawOfNormal(n1[0], n1[1]))
    }
    // The three plain sides' middle pieces (the back side HU * 2 - 2 of them, the lateral sides HW * 2 - 2 each).
    for (const [nu, nw] of [[0, -1], [1, 0], [-1, 0]] as const) {
      const n: [number, number] = [nu * T[0] + nw * G[0], nu * T[1] + nw * G[1]]
      for (const t of run(nu === 0 ? 2 * HU - 2 : 2 * HW - 2)) piece('nature-fence_simple', nu === 0 ? t : nu * (HU - 0.5), nu === 0 ? nw * (HW - 0.5) : t, yawOfNormal(n[0], n[1]))
    }
    // The gate side: the pieces between the corners and the 2 m gap (none for the 4 m side), mirrored either side.
    for (let u = 1.5; u <= HU - 1.5 + 1e-9; u++) for (const sign of [-1, 1]) piece('nature-fence_simple', sign * u, HW - 0.5, yawOfNormal(G[0], G[1]))
    // The gate, swung open outside: hinged on the gap's -u end, its leaf running out along G.
    const hinge = pt(-1, HW), yg = Math.atan2(-G[1], G[0]), lx = -0.5 * FENCE_SCALE, lz = -0.5 * FENCE_SCALE
    fence.push({ model: 'nature-fence_gate', x: hinge[0] - (lx * Math.cos(yg) + lz * Math.sin(yg)), y, z: hinge[1] - (-lx * Math.sin(yg) + lz * Math.cos(yg)), yaw: yg, scale: FENCE_SCALE })
    // The solid circles: every side along its line, the gate side with the gap (|u| < 1) left open.
    for (const [nu, nw] of [[0, -1], [1, 0], [-1, 0], [0, 1]] as const) {
      const len = nu === 0 ? HU : HW
      for (let t = -len; t <= len + 1e-9; t += FENCE_STEP) {
        if (nw === 1 && Math.abs(t) < 1 - 1e-9) continue
        if (nu !== 0 && Math.abs(t) > len - 1e-9) continue // (the corners belong to the sides along u)
        const [x, z] = nu === 0 ? pt(t, nw * HW) : pt(nu * HU, t)
        colliders.push({ x, z, r: FENCE_R, kind: 'prop' })
      }
    }
    // The cells, their dirt rows and the places to stand.
    const cells: GardenCell[] = [], dirt: Placed[] = []
    const rowYaw = Math.atan2(-T[1], T[0]) // the dirt row's long axis along T
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      const w = ROWS_MID + (r - (rows - 1) / 2) * ROW_PITCH, u = (k - (cols - 1) / 2) * COL_PITCH
      const crop = ROW_CROPS[r % 2]!
      const [x, z] = pt(u, w), [sx, sz] = pt(u, w + STAND_FRONT)
      dirt.push({ model: 'nature-crops_dirtRow', x, y, z, yaw: rowYaw, scale: DIRT_SCALE })
      cells.push({ x, z, y, crop, plants: PLANT_OFFSETS[crop].map((o) => { const [px, pz] = pt(u + o, w); return { x: px, z: pz } }), stand: { x: sx, z: sz, face: faceOf(-G[0], -G[1]) }, spot: -1 })
    }
    const [gx, gz] = pt(0, HW)
    return { x: cx, z: cz, y, half: Math.max(HU, HW), halfU: HU, halfW: HW, gate: { x: gx, z: gz, dx: G[0], dz: G[1] }, cells, fence, dirt, colliders, target: [ga + gn[0] * (HW + 2.5), gb + gn[1] * (HW + 2.5)] }
  }
}
