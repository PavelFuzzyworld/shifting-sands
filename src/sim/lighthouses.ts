// Lighthouses (Q268): a pirate-kit tower (base, windowed middle, lamp room, roof) on the BROAD flat top of a big rock (Pavel: a thin spire looks strange): the top tier of a mesa island (`mesaTowerSite`: beside the river, set back
// from the rim) or the plateau of a rock village (outcrop; `outcropTowerSite`: the middle of the plateau's flat part, kept clear of the stairs); the main spire of a spires island only as a last resort, and only when its top is wide enough
// (`spireTopRadius` at least the tower's half width + TUNING.lighthouses.rimMargin). Fixed by the seed. From dusk to dawn the lamp sends a beam that turns (src/render/lighthouses.ts); it is a MACHINE that turns on its OWN spin timer (src/render/lighthouses.ts: world seconds, stopped while time is frozen), NOT the day clock: nothing here depends on
// the time of day except that the lamp is lit while it is dark (the sun's state, like the stars). Pure: no engine, no DOM.
//
// Placement (`placeLighthouses`): candidates are every mesa top, every outcrop whose plateau is big enough and (last) the main spire of every `spires` island with a wide enough top, each with its `room` (the radius of the free
// flat top round the tower, m); the largest room first (spires after all the others), up to TUNING.lighthouses.count are kept, each at least `minApart` metres from the ones already kept. Every candidate draws its phase whether or not it
// is kept (so one rejection never shifts the rest). The props (`lighthouseProps`) carry their exact y and stream through `layoutTile` next to the outcrops' (`lighthousePropsInTile`).
import { nearby, type Collider, type ColliderHash, type ColliderKind } from './collision.ts'
import { cellIndex, type Explored } from './explored.ts'
import { getIslands, islandProps, spacing, type Island, type IslandProp } from './islands.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { getOutcrops, outcropGround, type Outcrop } from './outcrops.ts'
import { stream } from './rng.ts'
import { heightAt, heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'

export interface Lighthouse {
  id: number
  /** Where the tower stands (the mesa's top tier, the plateau's middle or a spire's top). */
  x: number
  z: number
  /** The world height of the tower's bottom (m). */
  baseY: number
  /** The tower's turn (the piece yaw): 0 on a spire, the grid's own on a rock village so its square base lines up with the plateau. */
  yaw: number
  source: 'mesa' | 'outcrop' | 'spire'
  /** The island's or the outcrop's index. */
  ref: number
  /** The beam's angle (rad) at clock time 0. */
  phase: number
  /** Whether the lamp is lit (the hook for the Q283 repairs). Q785 (Pavel 2026-11-28: "turn off both lighthouses, break one into multiple pieces"): false for both, the start of the revised story (decisions.md: one is rebuilt by a builder with supplies, Q769; the other is the evil Night Watch, Q770). */
  lit: boolean
  /** Q785: broken (the first one placed): the base and the windowed middle still stand; the lamp room and the roof fell off the rock and lie on the sand at its foot (`fallen`). */
  broken: boolean
  /** The free flat top round the tower (m), from the placement. */
  room: number
  /** Q785: where the broken tower's lamp room and roof lie (world x, z, the sand's height y at rest, the way the piece points), or undefined when whole. */
  fallen?: { x: number; z: number; y: number; yaw: number }[]
  /** Q769: a broken tower that has been rebuilt (the lamp room and roof stand on it again): runtime only, set by `setLighthouseRepairs` (false at placement). `broken` stays the placement fact (the seed's ladders and the crushed patch); `isFallen` is what is lying on the sand NOW. */
  repaired: boolean
}

/** Q769: is the tower's lamp room and roof lying on the sand now (broken, and not yet repaired)? Visuals, collision and the photo request follow this; `underFallen` and the photo kinds stay on `broken`. */
export const isFallen = (l: Lighthouse): boolean => l.broken && !l.repaired

/** The tower's pieces from the bottom up (the pirate kit's tower models; the lamp room is `tower-top`). Pavel 2026-11-30: "the night watch needs to be taller, let's add at least 2 sections" (both towers, plain + windowed):
 *  two more middles (a plain one, then a windowed one) under the lamp room; a broken tower's stump keeps them, so the same lamp room and roof lie on the sand. */
export const LIGHTHOUSE_PIECES: readonly string[] = ['tower-base', 'tower-middle-windows', 'tower-middle', 'tower-middle-windows', 'tower-top', 'tower-roof']
/** Index of the lamp room in LIGHTHOUSE_PIECES. */
const LAMP_PIECE = 4
/** Q484: the lamp room holds a big fire: the Nature Kit's campfire_stones at this scale (0.54 m x 4.5 = 2.4 m across; the room is 5 m wide inside its battlements) on the floor of the crenellated top, which lies 2.015 m up the model's 2.785 m (measured from its triangles, like village.ts's tower floors). */
export const LIGHTHOUSE_FIRE = 'nature-campfire_stones'
const FIRE_SCALE = 4.5, LAMP_FLOOR = 2.015

const pieceHeight = (m: string): number => MODEL_FOOTPRINTS[m]!.size[1] * TUNING.lighthouses.scale
/** The tower's height (m). */
export const towerHeight = (): number => LIGHTHOUSE_PIECES.reduce((s, m) => s + pieceHeight(m), 0)
/** Half the tower's footprint (m): the base's half width at the piece scale. */
export const towerHalf = (): number => MODEL_FOOTPRINTS['tower-base']!.size[0] / 2 * TUNING.lighthouses.scale

/** The world height of a kit spire's top (what `layoutTile` makes of it: the bare-boulder branch of `commit` in props.ts, replayed here so this file does not import props.ts; the test compares them). */
export function spireTop(seed: number, p: IslandProp): number {
  const k = p.scale ?? 1, f = MODEL_FOOTPRINTS[p.model]!, r = spacing(p.model) * k, q = Math.min(r * 0.6, 6)
  const low = Math.min(heightAtRest(seed, p.x, p.z), heightAtRest(seed, p.x + q, p.z), heightAtRest(seed, p.x - q, p.z), heightAtRest(seed, p.x, p.z + q), heightAtRest(seed, p.x, p.z - q)) // (Q681: props.ts stands kit rocks on the floor; a spire is on an island, a still zone, where the floor is the rest ground, and this runs while the world is placed)
  const y = Math.max(low - TUNING.islands.kitBury * k, heightAtRest(seed, p.x, p.z) - 0.3 * f.size[1] * k)
  return y + f.max[1] * k
}

/** Where a tower can stand on outcrop `o`'s plateau: the middle of the plateau's flat part (the stairs' top cell is a ramp and stays free, and so does a walking band round the tower), or undefined when the plateau is too small (`room`: half the narrower side, the ranking value)
 *  (at least 12 m across the stairs' axis, 8 m of flat ground along it). Local axes: cell (i, j) is `cell` m, the centre of the grid is (o.x, o.z), +i is (cos yaw, sin yaw) and +j is (-sin yaw, cos yaw). */
export function outcropTowerSite(o: Outcrop): { x: number; z: number; room: number } | undefined {
  const T = o.tiers, st = o.stairs[0]!, cs = o.cell
  let i0 = T - 1, i1 = o.w - T, j0 = T - 1, j1 = o.d - T // the plateau's cells
  if (st.dir === 0) i0++; else if (st.dir === 2) i1--; else if (st.dir === 1) j0++; else j1-- // without the stairs' top cell
  const alongI = st.dir === 0 || st.dir === 2
  const along = (alongI ? i1 - i0 + 1 : j1 - j0 + 1) * cs, across = (alongI ? o.d - 2 * T + 2 : o.w - 2 * T + 2) * cs // the stairs' own row counts across the axis
  if (along < 8 || across < 12) return undefined
  const u = ((i0 + i1) / 2 + 0.5 - o.w / 2) * cs, v = ((j0 + j1) / 2 + 0.5 - o.d / 2) * cs, c = Math.cos(o.yaw), sn = Math.sin(o.yaw)
  return { x: o.x + u * c - v * sn, z: o.z + u * sn + v * c, room: Math.min(along, across) / 2 }
}

/** Where a tower can stand on mesa island `isl`'s top tier: beside the river (the middle column) on the right-hand side, in the middle of the strip between the river's edge (+ `riverGap`) and the rim, in the middle of the depth;
 *  `room` is the free radius there (half the narrower of the strip and the depth), and it must reach the tower's half width plus `rimMargin` or there is no site (a three-tier mesa's top is 3 cells wide, the river takes the middle one: none).
 *  `baseY` is the top tier's floor (the cubes' top). Read from the island's own cubes (not redrawn), so nothing there moves. */
export function mesaTowerSite(isl: Island): { x: number; z: number; baseY: number; yaw: number; room: number } | undefined {
  if (isl.kind !== 'mesa') return undefined
  const K = TUNING.lighthouses, cubes = islandProps(isl).filter((p) => p.role === 'cliff' && p.tier !== undefined)
  if (!cubes.length) return undefined
  const N = Math.max(...cubes.map((p) => p.tier!)), top = cubes.filter((p) => p.tier === N), s = top[0]!.scale!
  const axis = ((Math.round(isl.approach / (Math.PI / 2)) % 4) + 4) % 4 // the frame of islands.ts: f points out to the visitor, r to its right
  const fx = [1, 0, -1, 0][axis]!, fz = [0, 1, 0, -1][axis]!, rx = -fz, rz = fx
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
  for (const p of top) {
    const u = (p.x - isl.x) * rx + (p.z - isl.z) * rz, v = (p.x - isl.x) * fx + (p.z - isl.z) * fz
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
  }
  u0 -= s / 2; u1 += s / 2; v0 -= s / 2; v1 += s / 2
  const mid = (u0 + u1) / 2, a = mid + s / 2 + K.riverGap, w = u1 - a // the river tile is one cell wide
  const room = Math.min(w, v1 - v0) / 2
  if (room < towerHalf() + K.rimMargin) return undefined
  const u = a + w / 2, v = (v0 + v1) / 2
  return { x: isl.x + rx * u + fx * v, z: isl.z + rz * u + fz * v, baseY: top[0]!.y! + s, yaw: Math.atan2(fx, fz), room }
}

/** A rough half width (m) of a spire's top: a tenth of the model's narrower footprint side at its scale (the kit's rocks end in a point or a small knob; there is no measured top). */
export const spireTopRadius = (p: IslandProp): number => 0.1 * Math.min(MODEL_FOOTPRINTS[p.model]!.size[0], MODEL_FOOTPRINTS[p.model]!.size[2]) * (p.scale ?? 1)

/** Places the lighthouses (see the header). */
export function placeLighthouses(seed: number): Lighthouse[] {
  const K = TUNING.lighthouses
  const rng = stream(seed, 'lighthouses')
  const cand: { x: number; z: number; yaw: number; baseY: number; source: Lighthouse['source']; ref: number; phase: number; room: number }[] = []
  const islands = getIslands(seed)
  for (const isl of islands) {
    const site = mesaTowerSite(isl), phase = rng() * Math.PI * 2
    if (site) cand.push({ x: site.x, z: site.z, yaw: site.yaw, baseY: site.baseY, source: 'mesa', ref: isl.index, phase, room: site.room })
  }
  for (const o of getOutcrops(seed)) {
    const site = outcropTowerSite(o), phase = rng() * Math.PI * 2
    if (site) cand.push({ x: site.x, z: site.z, yaw: -o.yaw, baseY: outcropGround(o, site.x, site.z), source: 'outcrop', ref: o.index, phase, room: site.room })
  }
  for (const isl of islands) {
    if (isl.kind !== 'spires') continue
    const main = islandProps(isl).find((p) => p.main), phase = rng() * Math.PI * 2
    if (main && spireTopRadius(main) >= towerHalf() + K.rimMargin) cand.push({ x: main.x, z: main.z, yaw: 0, baseY: spireTop(seed, main) - K.sink * towerHeight(), source: 'spire', ref: isl.index, phase, room: spireTopRadius(main) })
  }
  cand.sort((a, b) => (a.source === 'spire' ? 1 : 0) - (b.source === 'spire' ? 1 : 0) || b.room - a.room) // the biggest top first, spires last (the sort is stable: ties keep the order above)
  const out: Lighthouse[] = []
  for (const c of cand) {
    if (out.length >= K.count) break
    if (out.some((l) => Math.hypot(l.x - c.x, l.z - c.z) < K.minApart)) continue
    const broken = out.length === 0
    out.push({ id: out.length, ...c, lit: false, broken, repaired: false, ...(broken ? { fallen: fallenSpots(seed, c) } : {}) }) // (Q785: both dark; the first, on the biggest top, broken)
  }
  return out
}

type Snap = { k: typeof TUNING.lighthouses; kitBury: number; tile: number }
let cache: { seed: number; islands: readonly unknown[]; outcrops: readonly unknown[]; snap: Snap; list: Lighthouse[] } | undefined
/** A copy of the tuning values the placement depends on, and a field-by-field comparison with the live ones (no string is built per call). */
const snapOf = (): Snap => ({ k: { ...TUNING.lighthouses }, kitBury: TUNING.islands.kitBury, tile: TUNING.props.tile })
function snapIsCurrent(a: Snap): boolean {
  const live = TUNING.lighthouses as Record<string, number>, old = a.k as Record<string, number>
  for (const key in live) if (old[key] !== live[key]) return false
  return a.kitBury === TUNING.islands.kitBury && a.tile === TUNING.props.tile
}
/** Q769: the repaired lighthouses (ids) of one seed, applied to the cached list and to every rebuild of it. */
let repairReg: { seed: number; ids: ReadonlySet<number>; lit: ReadonlySet<number> } | undefined
const applyRepairs = (seed: number, list: Lighthouse[]): void => { for (const l of list) { const mine = repairReg?.seed === seed; l.repaired = l.broken && mine && repairReg!.ids.has(l.id); l.lit = l.repaired || (!l.broken && mine && repairReg!.lit.has(l.id)) } } // (Q768 S0: a whole tower is lit by its own list, `lit`: the Night Watch's fix, Q770; a broken one only by being rebuilt) // (Pavel 2026-11-29: "let's just turn it on for now, there's no reason to not": a rebuilt tower is LIT (beam, fire, light pool); the other stays dark until Q768/Q770)
let tileCache: { list: Lighthouse[]; tiles: Map<string, IslandProp[]>; tile: number } | undefined
/** The seed's lighthouses (built once; rebuilt when the islands, the outcrops or the tuning change). */
export function getLighthouses(seed: number): readonly Lighthouse[] {
  const islands = getIslands(seed), outcrops = getOutcrops(seed)
  if (!cache || cache.seed !== seed || cache.islands !== islands || cache.outcrops !== outcrops || !snapIsCurrent(cache.snap)) { cache = { seed, islands, outcrops, snap: snapOf(), list: placeLighthouses(seed) }; applyRepairs(seed, cache.list) }
  return cache.list
}
/** Forget the placement (after changing TUNING values it depends on). */
export const resetLighthouseCache = (): void => { cache = undefined; tileCache = undefined; marksCache = undefined }
/** Q769: sets which of the seed's lighthouses are repaired (ids of broken ones; others are ignored), replacing the registry (another seed's entry is dropped: pass `[]` on every world load so nothing leaks between worlds). Applies at once to the cached list and to every later rebuild, clears the tile cache; returns whether any lighthouse's `repaired` changed (the caller then drops the stale prop tiles, `lighthouseTileKeys`). */
export function setLighthouseRepairs(seed: number, ids: readonly number[], lit: readonly number[] = []): boolean {
  repairReg = { seed, ids: new Set(ids), lit: new Set(lit) }
  if (!cache || cache.seed !== seed) return false // (no placement of this seed yet: its build applies the registry; a world load must not pay for a placement it may never use)
  const list = getLighthouses(seed) as Lighthouse[], before = list.map((l) => l.repaired), wasLit = list.map((l) => l.lit)
  applyRepairs(seed, list)
  const changed = list.some((l, i) => l.repaired !== before[i] || l.lit !== wasLit[i])
  if (changed) { tileCache = undefined; marksCache = undefined }
  return changed
}

/** The tower's pieces as props: stacked from `baseY`, kind 'lighthouse', exact y. On an outcrop the first piece carries one solid circle (a spire's own circles cover it). */
export function lighthouseProps(l: Lighthouse): IslandProp[] {
  if (isFallen(l)) return brokenProps(l)
  const s = TUNING.lighthouses.scale, out: IslandProp[] = []
  let y = l.baseY
  for (const model of LIGHTHOUSE_PIECES) {
    out.push({ model, kind: 'lighthouse', x: l.x, z: l.z, yaw: l.yaw, scale: s, y })
    y += pieceHeight(model)
  }
  if (l.lit) out.push({ model: LIGHTHOUSE_FIRE, kind: 'lighthouse', x: l.x, z: l.z, yaw: l.yaw, scale: FIRE_SCALE, y: lampFloor(l) - (MODEL_FOOTPRINTS[LIGHTHOUSE_FIRE]?.min[1] ?? 0) * FIRE_SCALE }) // (the firepit: after the pieces, so the tower's own stack is unchanged; Q785: a dark lamp room has no fire)
  if (l.source === 'outcrop') { const p = out[0]!; p.circles = [{ x: l.x, z: l.z, r: towerHalf() - 0.2 }]; p.top = y; p.group = 0x7c1d + l.id }
  return out
}

/** The pieces that stay standing on a broken tower (the base and the three middles) and the ones that fell (the lamp room and the roof). */
export const STANDING = LAMP_PIECE
/** The broken tower's stump height (m). */
const standingHeight = (): number => LIGHTHOUSE_PIECES.slice(0, STANDING).reduce((a, m) => a + pieceHeight(m), 0)
/** Q785: where the fallen pieces of a tower standing at `c` lie: on the sand just past the rock's foot, out from the rock's middle through the tower (the side it fell to), the two a few metres apart along the foot (fixed by the seed's geometry, no draw).
 *  The rock's reach that way is measured from its own blocks (a mesa's cliff cubes, an outcrop's cells; a spire's island radius), so the pieces never lie on the rock. */
export function fallenSpots(seed: number, c: { x: number; z: number; source: Lighthouse['source']; ref: number }): { x: number; z: number; y: number; yaw: number }[] {
  let cx = c.x, cz = c.z, pts: { x: number; z: number; r: number }[] = []
  if (c.source === 'outcrop') {
    const o = getOutcrops(seed)[c.ref]!, ci = Math.cos(o.yaw), si = Math.sin(o.yaw)
    cx = o.x; cz = o.z
    for (let j = 0; j < o.d; j++) for (let i = 0; i < o.w; i++) { const u = (i - (o.w - 1) / 2) * o.cell, v = (j - (o.d - 1) / 2) * o.cell; pts.push({ x: o.x + ci * u - si * v, z: o.z + si * u + ci * v, r: o.cell * 0.75 }) }
  } else {
    const isl = getIslands(seed)[c.ref]!
    cx = isl.x; cz = isl.z
    pts = islandProps(isl).filter((p) => p.role === 'cliff' || p.role === 'spire' || p.role === 'tier').map((p) => ({ x: p.x, z: p.z, r: (p.scale ?? 1) * 0.75 }))
    if (!pts.length) pts = [{ x: isl.x, z: isl.z, r: isl.radius }]
  }
  let dx = c.x - cx, dz = c.z - cz, d = Math.hypot(dx, dz)
  if (d < 1e-6) { dx = 1; dz = 0; d = 1 }
  dx /= d; dz /= d
  const reach = Math.max(...pts.map((p) => (p.x - cx) * dx + (p.z - cz) * dz + p.r)) + TUNING.lighthouses.fallGap
  const tx = -dz, tz = dx
  return [-1, 1].map((side) => {
    const x = cx + dx * reach + tx * side * 4, z = cz + dz * reach + tz * side * 4
    return { x, z, y: heightAtRest(seed, x, z), yaw: Math.atan2(tx * side, tz * side) }
  })
}
/** Q785: the broken tower: its base and windowed middle stand where they were (solid, as the whole tower is); the lamp room and the roof lie on their sides on the sand at the rock's foot (`fallen`), tipped a quarter turn (tilt), resting on their sides
 *  (y = the sand + most of their half width: the pieces are not round), each with one solid circle so a ship stops at them. No fire. */
function brokenProps(l: Lighthouse): IslandProp[] {
  const s = TUNING.lighthouses.scale, out: IslandProp[] = []
  let y = l.baseY
  for (const model of LIGHTHOUSE_PIECES.slice(0, STANDING)) { out.push({ model, kind: 'lighthouse', x: l.x, z: l.z, yaw: l.yaw, scale: s, y }); y += pieceHeight(model) }
  if (l.source === 'outcrop') { const p = out[0]!; p.circles = [{ x: l.x, z: l.z, r: towerHalf() - 0.2 }]; p.top = y; p.group = 0x7c1d + l.id }
  fallenCircles(l).forEach((c, k) => {
    const pose = fallenPiecePose(l, k)!
    out.push({ model: LIGHTHOUSE_PIECES[STANDING + k]!, kind: 'lighthouse', x: pose.x, z: pose.z, yaw: pose.yaw, tilt: pose.tilt, scale: s, y: pose.y, circles: [{ x: c.x, z: c.z, r: c.r }], top: pose.y + c.half, group: 0x7c2d + l.id * 4 + k })
  })
  return out
}
/** Q769: a piece pose for the repair cinematic: where (x, y, z), the yaw and the quarter-turn tilt (rad) of the model, whose origin is its bottom centre. */
export interface PiecePose { x: number; y: number; z: number; yaw: number; tilt: number }
/** Q769: where fallen piece `k` (0: the lamp room, 1: the roof) of broken tower `l` lies (exactly what `brokenProps` places), or undefined when `l` has no such piece. */
export function fallenPiecePose(l: Lighthouse, k: number): PiecePose | undefined {
  const at = l.fallen?.[k], c = fallenCircles(l)[k]
  if (!at || !c) return undefined
  return { x: at.x, y: at.y + c.half * 0.85, z: at.z, yaw: at.yaw, tilt: Math.PI / 2 }
}
/** Q769: where fallen piece `k` stands once the tower is whole (what `lighthouseProps` places for a standing tower: the same stack). */
export function towerPiecePose(l: Lighthouse, k: number): PiecePose | undefined {
  if (k < 0 || k >= LIGHTHOUSE_PIECES.length - STANDING) return undefined
  let y = l.baseY
  for (let i = 0; i < STANDING + k; i++) y += pieceHeight(LIGHTHOUSE_PIECES[i]!)
  return { x: l.x, y, z: l.z, yaw: l.yaw, tilt: 0 }
}
/** Q769: the prop-tile keys (`tx,tz`, props.ts `tileKey`) holding any piece of tower `l` in either state: the tower's own tile and the tiles of its fallen pieces (what to drop from a prop stream when the state changes). */
export function lighthouseTileKeys(l: Lighthouse): string[] {
  const T = TUNING.props.tile, keys = new Set<string>()
  const add = (x: number, z: number): void => { keys.add(`${Math.floor(x / T)},${Math.floor(z / T)}`) }
  add(l.x, l.z) // (the standing pieces)
  for (const at of l.fallen ?? []) add(at.x, at.z) // (a fallen piece's prop stands at its spot: fallenPiecePose)
  return [...keys]
}
/** Q785: the solid circle of each fallen piece of a broken tower (on the piece's middle: tipped a quarter turn the model's +Y lies along (sin yaw, cos yaw), the engine's R = Ry Rx Rz) and its half width. */
export function fallenCircles(l: Lighthouse): { x: number; z: number; r: number; half: number }[] {
  const s = TUNING.lighthouses.scale
  return (l.fallen ?? []).map((at, k) => {
    const model = LIGHTHOUSE_PIECES[STANDING + k]!, f = MODEL_FOOTPRINTS[model]!, half = (Math.max(f.size[0], f.size[2]) / 2) * s, mid = pieceHeight(model) / 2
    return { x: at.x + Math.sin(at.yaw) * mid, z: at.z + Math.cos(at.yaw) * mid, r: Math.max(half, mid) * 0.9, half }
  })
}
/** Q785 (review): is island prop `p` (a tree, a bush at the rock's foot) where a fallen piece of a broken tower lies? `layoutTile` leaves it out, as `underMesaTower` does on the top. */
export function underFallen(seed: number, p: IslandProp): boolean {
  for (const l of getLighthouses(seed)) if (l.broken) for (const c of fallenCircles(l)) if (Math.hypot(p.x - c.x, p.z - c.z) < c.r + 0.5 * spacing(p.model) * (p.scale ?? 1) + 1) return true
  return false
}

/** The lighthouse props whose tile is (tx, tz), built once per seed and tuning. */
export function lighthousePropsInTile(seed: number, tx: number, tz: number, asPlaced = false): readonly IslandProp[] {
  const list = getLighthouses(seed) as Lighthouse[]
  const T = TUNING.props.tile
  if (asPlaced && list.some((l) => l.repaired)) { // (Q769: the props as PLACED, every repair ignored (with no repair that is the live cache below): placement checks such as src/sim/marinas.ts read this, so a repair never moves a marina)
    if (!placedCache || placedCache.list !== list || placedCache.tile !== T) placedCache = { list, tile: T, tiles: tilesOf(list.map((l) => ({ ...l, repaired: false })), T) }
    return placedCache.tiles.get(`${tx},${tz}`) ?? []
  }
  if (!tileCache || tileCache.list !== list || tileCache.tile !== T) {
    const tiles = new Map<string, IslandProp[]>()
    for (const l of list) for (const p of lighthouseProps(l)) {
      const k = `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`
      const a = tiles.get(k)
      if (a) a.push(p)
      else tiles.set(k, [p])
    }
    tileCache = { list, tiles, tile: T }
  }
  return tileCache.tiles.get(`${tx},${tz}`) ?? []
}
let placedCache: { list: Lighthouse[]; tile: number; tiles: Map<string, IslandProp[]> } | undefined
function tilesOf(list: readonly Lighthouse[], T: number): Map<string, IslandProp[]> {
  const tiles = new Map<string, IslandProp[]>()
  for (const l of list) for (const p of lighthouseProps(l)) { const k = `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`, a = tiles.get(k); if (a) a.push(p); else tiles.set(k, [p]) }
  return tiles
}

/** The lighthouse standing on outcrop `index`, if any (its walk graph keeps clear of the tower). */
export const lighthouseOnOutcrop = (seed: number, index: number): Lighthouse | undefined => getLighthouses(seed).find((l) => l.source === 'outcrop' && l.ref === index)

/** The height of the lamp room's floor (m): the firepit stands on it. */
export function lampFloor(l: Lighthouse): number {
  let y = l.baseY
  for (let i = 0; i < LAMP_PIECE; i++) y += pieceHeight(LIGHTHOUSE_PIECES[i]!)
  return y + LAMP_FLOOR * TUNING.lighthouses.scale
}
/** Where the big fire's flame starts (just above the pit's stones; the torch pool's point, src/render/lighthouses.ts). */
export const firePos = (l: Lighthouse): { x: number; y: number; z: number } => ({ x: l.x, y: lampFloor(l) + 0.35, z: l.z })
/** The fire's middle (where the light and the beam start): a metre over the lamp room's floor. */
export function lampPos(l: Lighthouse): { x: number; y: number; z: number } {
  return { x: l.x, y: lampFloor(l) + 1.0, z: l.z }
}

let marksCache: { list: readonly Lighthouse[]; ex: Explored; mask: number; marks: { x: number; z: number }[] } | undefined
/** The lighthouses found: those whose fog cell is explored (the maps mark them). Called every frame: the list is rebuilt only when the set of explored lighthouses (a bitmask) changes. */
export function exploredLighthouses(seed: number, ex: Explored): { x: number; z: number }[] {
  const list = getLighthouses(seed)
  let mask = 0
  for (let i = 0; i < list.length; i++) if (ex.bits[cellIndex(ex, list[i]!.x, list[i]!.z)] === 1) mask |= 1 << i
  if (marksCache && marksCache.list === list && marksCache.ex === ex && marksCache.mask === mask) return marksCache.marks
  const marks = list.filter((_, i) => (mask & (1 << i)) !== 0).map((l) => ({ x: l.x, z: l.z }))
  marksCache = { list, ex, mask, marks }
  return marks
}

/** The beam's compass angle (rad; atan2(dz, dx) of its direction) at spin time `t` (s of the lighthouse's own timer): turns steadily. */
export const beamAngle = (l: Lighthouse, t: number): number => l.phase + 2 * Math.PI * TUNING.lighthouses.revPerSec * t
/** Is the lamp lit at this night factor (0 day .. 1 night, daylight.ts)? */
export const beamOn = (night: number): boolean => night > TUNING.lighthouses.nightOn
/** The nearest lit lighthouse within `maxDist` metres of (x, z), or undefined. */
export function nearestLitLighthouse(list: readonly Lighthouse[], x: number, z: number, maxDist = Infinity): Lighthouse | undefined {
  let best: Lighthouse | undefined, bd = maxDist
  for (const l of list) {
    if (!l.lit) continue
    const d = Math.hypot(l.x - x, l.z - z)
    if (d <= bd) { best = l; bd = d }
  }
  return best
}
/** How squarely the beam points at the camera, 0..1: a cos^8 lobe of the angle between the beam and the direction from the lighthouse to (camX, camZ) (the far beacon's flash). */
export function facingFlash(l: Lighthouse, angle: number, camX: number, camZ: number): number {
  const c = Math.cos(angle - Math.atan2(camZ - l.z, camX - l.x))
  return c <= 0 ? 0 : c ** 8
}

/** Is (x, z) within `margin` m of the tower's square base (turned by the tower's yaw: model +X is world (cos yaw, -sin yaw), +Z is (sin yaw, cos yaw))? */
export function nearTower(l: Lighthouse, x: number, z: number, margin = 0): boolean {
  const dx = x - l.x, dz = z - l.z, c = Math.cos(l.yaw), s = Math.sin(l.yaw), h = towerHalf() + margin
  return Math.abs(dx * c - dz * s) < h && Math.abs(dx * s + dz * c) < h
}

/** The towers that stand on an outcrop (fetch once per tile for `underTower`). */
export const outcropTowers = (seed: number): readonly Lighthouse[] => getLighthouses(seed).filter((l) => l.source === 'outcrop')
/** Is the outcrop prop `p` (a statue, a column, a floor tile...) under one of `towers` (`outcropTowers(seed)`), so that `layoutTile` leaves it out? The body (blocks, stairs) and anything below the plateau stay. */
export function underTower(towers: readonly Lighthouse[], p: IslandProp): boolean {
  if (p.kind !== 'arena' || p.role === 'cliff' || p.role === 'tier') return false
  for (const l of towers) if (p.y! >= l.baseY - 1e-6 && nearTower(l, p.x, p.z, 1)) return true
  return false
}

/** The towers that stand on a mesa (fetch once per tile for `underMesaTower`). */
export const mesaTowers = (seed: number): readonly Lighthouse[] => getLighthouses(seed).filter((l) => l.source === 'mesa')
/** Is the mesa prop `p` (a pine on the top tier) under one of `towers` (`mesaTowers(seed)`), so that `layoutTile` leaves it out? Only what stands on the tower's own tier is dropped; the draw of the mesa itself is unchanged. */
export function underMesaTower(towers: readonly Lighthouse[], p: IslandProp): boolean {
  if (p.role !== 'tier' || p.y === undefined) return false
  for (const l of towers) if (Math.abs(p.y - l.baseY) < 1 && nearTower(l, p.x, p.z, 1.5)) return true
  return false
}


// ---- Visibility of the far beacon (Q268, Pavel 2026-11-15: the lights were visible from very far and through rock formations) ----

/**
 * How visible a lighthouse's far beacon is, 0..1: 0 when something stands between the camera and the lamp (`occluded`), otherwise full out to `fadeStart` m and fading
 * linearly to 0 at `visibleRange` m. `dustFactor` (1 clear .. smaller in dust: `1 - TUNING.dust.beaconDim x dust`) shortens both distances in proportion. Pure.
 */
export function lighthouseVisibility(distance: number, occluded: boolean, dustFactor = 1): number {
  if (occluded) return 0
  const K = TUNING.lighthouses, f = Math.max(0.05, dustFactor), end = K.visibleRange * f, start = Math.min(K.fadeStart * f, end - 1)
  return Math.max(0, Math.min(1, (end - distance) / (end - start)))
}

/** Eases a visibility `cur` toward `target` (0 or 1) at a constant rate (1 / TUNING.lighthouses.fade per second): no popping when a rock hides or reveals the lamp. */
export function easeVisibility(cur: number, target: number, dt: number): number {
  const step = dt / Math.max(1e-3, TUNING.lighthouses.fade)
  return cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step)
}

/** The size multiplier of a far beacon at `distance` m: 1 out to `fadeStart`, shrinking to `farScale` at `visibleRange` (a far lighthouse is a small point, not a halo). */
export function beaconScale(distance: number): number {
  const K = TUNING.lighthouses, t = Math.max(0, Math.min(1, (distance - K.fadeStart) / Math.max(1, K.visibleRange - K.fadeStart)))
  return 1 + (K.farScale - 1) * t
}

/** How high (m over the ground at its centre) a world collider without a `top` rises, for the beacon's line of sight (Q316 review M1): a village's walls, houses and towers have no `top` (they are not rocks), and counted as infinitely tall they would hide a far beacon from anywhere behind a village. Kinds not listed (docks, palms, props without a top) never hide it. */
const OCCLUDER_HEIGHT: Partial<Record<ColliderKind, number>> = { wall: 6, house: 6, tower: 14 }
/** Colliders this close (m) to the lamp never hide it: its own tower and the rim it stands on (an outcrop lighthouse's tower is a circle ON the lamp, which would hide the beacon whenever its tile was streamed: Q316 review H2). */
const OWN_RADIUS = 15

let mesaCache: { islands: readonly Island[]; mesas: Island[] } | undefined
/** The mesa islands of the seed (cached per island list: the beacon test runs every 0.2 s per far lighthouse). */
function mesasOf(seed: number): Island[] {
  const islands = getIslands(seed)
  if (!mesaCache || mesaCache.islands !== islands) mesaCache = { islands, mesas: islands.filter((i) => i.kind === 'mesa') }
  return mesaCache.mesas
}

/** Does a collider of the hash stand between the camera and the lamp: the line (sampled every 16 m, the hash asked spatially near each sample) passes through a circle of radius >= 1.5 m (or flagged `occludes`) BELOW its top (`top`, or the height of its kind over the ground), outside `OWN_RADIUS` of the lamp. Palms, ships, rifts never count. */
function colliderBlocks(seed: number, hash: ColliderHash, cx: number, cy: number, cz: number, lamp: { x: number; y: number; z: number }, own = OWN_RADIUS): boolean {
  const dx = lamp.x - cx, dz = lamp.z - cz, dy = lamp.y - cy, a = dx * dx + dz * dz
  if (a < 1e-9) return false
  const STEP = 16, n = Math.max(1, Math.ceil(Math.sqrt(a) / STEP))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    for (const o of nearby(hash, cx + dx * t, cz + dz * t, STEP / 2 + 1)) {
      if ((o.r < 1.5 && !o.occludes) || (o.kind === 'palm' && !o.occludes) || o.kind === 'ship' || o.kind === 'rift') continue // (Q473: a forest's edge trees are 'palm' colliders flagged `occludes`, like collision.ts freeFraction)
      if (Math.hypot(o.x - lamp.x, o.z - lamp.z) < own) continue
      if (rayHitsBelow(seed, o, cx, cy, cz, dx, dy, dz, a)) return true
    }
  }
  return false
}
function rayHitsBelow(seed: number, o: Collider, sx: number, sy: number, sz: number, dx: number, dy: number, dz: number, a: number): boolean {
  let top = o.top
  if (top === undefined) { const h = OCCLUDER_HEIGHT[o.kind]; if (h === undefined) return false; top = heightAt(seed, o.x, o.z) + h }
  const fx = sx - o.x, fz = sz - o.z, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - o.r * o.r, disc = b * b - 4 * a * c
  if (disc < 0) return false
  const sq = Math.sqrt(disc), t0 = (-b - sq) / (2 * a), t1 = (-b + sq) / (2 * a)
  if (t1 < 0 || t0 > 1) return false
  return sy + dy * Math.max(0, t0) <= top
}

/**
 * Is the lamp hidden from the camera? A line of sight from (cx, cy, cz) to the lamp, marched every `losStep` m against the ground (`heightAt`, which includes the mesas' and rock villages' plateaus), against a mesa's
 * body (a `mesaBulk` m high cylinder of half the plateau's radius over every mesa island except the one the lamp stands on: its cliff tiers are props, not in `heightAt`) and, where the colliders are known (the world's
 * villages and the ship's 400 m of prop tiles), against the big rocks' and cliffs' colliders and the villages' walls, houses and towers (`colliderBlocks`: only while the line passes below their top; nothing within
 * 15 m of the lamp), and against the OTHER lighthouses' towers (a cylinder round the base's corners up to the roof). Pure.
 */
export function lampHidden(seed: number, cx: number, cy: number, cz: number, l: Lighthouse, hash?: ColliderHash): boolean {
  return sightHidden(seed, cx, cy, cz, lampPos(l), hash, l.source === 'mesa' ? l.ref : -1)
}
/**
 * Is the point `to` hidden from (cx, cy, cz)? The line of sight `lampHidden` uses for every subject (Q660: the photo panel asks it for villages, trains, ships and herds too): marched every `losStep` m against the ground, against every mesa's body
 * (except the island `ownMesa`, which `to` stands on), against every lighthouse tower whose lamp is not within `own` (15 m) of `to` (unless the eye stands inside it) and, with a `hash`, against the colliders (`colliderBlocks`); nothing within 15 m of `to` counts. Pure.
 */
export function sightHidden(seed: number, cx: number, cy: number, cz: number, to: { x: number; y: number; z: number }, hash?: ColliderHash, ownMesa = -1, own = OWN_RADIUS): boolean {
  const K = TUNING.lighthouses, dx = to.x - cx, dy = to.y - cy, dz = to.z - cz, len = Math.hypot(dx, dy, dz)
  if (len < 1) return false
  const n = Math.max(1, Math.ceil(len / K.losStep))
  const mesas = mesasOf(seed)
  for (let i = 1; i < n; i++) { // (the last step is the target itself)
    const t = i / n, x = cx + dx * t, z = cz + dz * t, y = cy + dy * t
    if (len - len * t < own) break // the target's own tower and rim: never what hides it (`own` 15 m for a lamp; Q802: a trophy is small, its own radius ~1.5 m: a wall or a tree beside it hides it)
    let top = heightAt(seed, x, z) + 0.5
    for (const m of mesas) if (ownMesa !== m.index && Math.hypot(x - m.x, z - m.z) < m.radius * 0.5) top = Math.max(top, m.height + K.mesaBulk)
    if (y < top) return true
  }
  // the lighthouse towers (Pavel 2026-11-25: the waypoint's beam showed in front of one, a few metres off the line behind it): a cylinder round the square base's corners up to the roof's top, every
  // lighthouse but the target's own (its lamp within OWN_RADIUS of the target), and none the eye stands inside (a camera passing through a tower sees out of it)
  const R = towerHalf() * Math.SQRT2, a = dx * dx + dz * dz
  if (a > 1e-9) for (const l of getLighthouses(seed)) {
    const p = lampPos(l)
    if (Math.hypot(p.x - to.x, p.z - to.z) < own || (cx - p.x) ** 2 + (cz - p.z) ** 2 < R * R) continue
    if (rayHitsBelow(seed, { x: p.x, z: p.z, r: R, kind: 'tower', top: l.baseY + (isFallen(l) ? standingHeight() : towerHeight()) }, cx, cy, cz, dx, dy, dz, a)) return true // (Q785: a broken tower is its stump)
  }
  return !!hash && colliderBlocks(seed, hash, cx, cy, cz, to, own)
}

// ---- Where the beam stops (Q763) ----

/** The top (m) of a collider as something a level beam cannot pass through, or undefined when it never blocks (the beacon's rules: small circles, palms (unless `occludes`), ships and rifts do not; a collider without a `top` stands as high as its kind over the ground). */
function blockerTop(seed: number, o: Collider): number | undefined {
  if ((o.r < 1.5 && !o.occludes) || (o.kind === 'palm' && !o.occludes) || o.kind === 'ship' || o.kind === 'rift') return undefined
  if (o.top !== undefined) return o.top
  const h = OCCLUDER_HEIGHT[o.kind]
  return h === undefined ? undefined : heightAt(seed, o.x, o.z) + h
}

/** Is the level beam at height `y` over (x, z) in the ground or a mesa's body (not `ownMesa`'s)? */
function beamInGround(seed: number, x: number, z: number, y: number, ownMesa: number): boolean {
  const K = TUNING.lighthouses
  let top = heightAt(seed, x, z) + 0.5
  for (const m of mesasOf(seed)) if (ownMesa !== m.index && Math.hypot(x - m.x, z - m.z) < m.radius * 0.5) top = Math.max(top, m.height + K.mesaBulk)
  return y < top
}

/** Where along the level ray (from (px, pz) in direction (c, s), over `len` m, at height `y`) it first enters a blocking collider of `hash` (a segment-against-circle test, so a small rock between two samples counts), as a distance from (px, pz), or Infinity. Colliders within OWN_RADIUS of the lamp (lx, lz) never block. */
function colliderEntry(seed: number, hash: ColliderHash, px: number, pz: number, c: number, s: number, len: number, y: number, lx: number, lz: number): number {
  let best = Infinity
  for (const o of nearby(hash, px + c * len / 2, pz + s * len / 2, len / 2 + 1)) {
    if (Math.hypot(o.x - lx, o.z - lz) < OWN_RADIUS) continue
    const top = blockerTop(seed, o)
    if (top === undefined || y > top) continue
    const fx = px - o.x, fz = pz - o.z, b = fx * c + fz * s, q = fx * fx + fz * fz - o.r * o.r, disc = b * b - q
    if (disc < 0) continue
    const sq = Math.sqrt(disc), t0 = -b - sq, t1 = -b + sq
    if (t1 < 0 || t0 > len) continue
    best = Math.min(best, Math.max(0, t0))
  }
  return best
}

/**
 * How far (m) lighthouse `l`'s beam, level at the lamp's height and pointing along compass angle `angle`, reaches before the ground, a mesa's body or a big rock / village wall / tower (the colliders of `hash`, by the far beacon's rules: `blockerTop`) stops it, at most `TUNING.lighthouses.beamLen` (Q763, Pavel 2026-11-28: "right now the lighthouse beacon goes right through terrain, like a large rock outcropping"). Marched in `losStep` m steps from `OWN_RADIUS` out: the ground at each step's end (then the last step is halved `cutRefine` times so the cut sits on the edge) and every collider against the whole step as a segment against its circle (a small rock between two samples cuts it too, at its near edge). Pure; about (beamLen - 15) / losStep height samples, no allocation but the collider lookups.
 */
export function beamCut(seed: number, l: Lighthouse, angle: number, hash?: ColliderHash): number {
  const K = TUNING.lighthouses, lamp = lampPos(l), c = Math.cos(angle), s = Math.sin(angle), own = l.source === 'mesa' ? l.ref : -1
  let clear = OWN_RADIUS
  while (clear < K.beamLen) {
    const d = Math.min(K.beamLen, clear + K.losStep)
    const hit = hash ? colliderEntry(seed, hash, lamp.x + c * clear, lamp.z + s * clear, c, s, d - clear, lamp.y, lamp.x, lamp.z) : Infinity
    let end = Infinity
    if (beamInGround(seed, lamp.x + c * d, lamp.z + s * d, lamp.y, own)) {
      let lo = clear, hi = d
      for (let i = 0; i < K.cutRefine; i++) { const mid = (lo + hi) / 2; if (beamInGround(seed, lamp.x + c * mid, lamp.z + s * mid, lamp.y, own)) hi = mid; else lo = mid }
      end = lo
    }
    const stop = Math.min(clear + hit, end)
    if (stop < Infinity) return Math.max(OWN_RADIUS, stop)
    clear = d
  }
  return K.beamLen
}

/** One lighthouse's beam cut as the renderer keeps it: the eased length drawn, the target it eases to, the seconds until the target is re-measured, and the frame it was last stepped in. */
export interface CutState { len: number; target: number; wait: number; frame: number }

/**
 * Steps a lighthouse's cut state by `dt` s (real time) and returns the length to draw: the target is re-measured with `measure` (the expensive `beamCut`) only every `TUNING.lighthouses.cutEvery` s, the length eases toward it (`easeBeamLength`), and the FIRST time a state is made (`st` undefined) the length is the target at once (a beam coming into range is not seen growing from 0). Stepping twice in one `frame` does nothing the second time. Pure apart from `measure`.
 */
export function stepCutState(st: CutState | undefined, frame: number, dt: number, measure: () => number): CutState {
  if (!st) { const m = measure(); return { len: m, target: m, wait: TUNING.lighthouses.cutEvery, frame } }
  if (st.frame === frame) return st
  st.frame = frame
  st.wait -= dt
  if (st.wait <= 0) { st.target = measure(); st.wait = TUNING.lighthouses.cutEvery }
  st.len = easeBeamLength(st.len, st.target, dt)
  return st
}

/** Eases the drawn beam length `cur` toward `target` (m): it shortens at once at `cutEase` m/s x 3 and grows back at `cutEase` m/s, so a rock's edge sweeping past is a quick soft step, not a jump. */
export function easeBeamLength(cur: number, target: number, dt: number): number {
  const up = TUNING.lighthouses.cutEase * dt
  return target > cur ? Math.min(target, cur + up) : Math.max(target, cur - up * 3)
}

/** The light pool's distance (m) along the beam: `poolDist`, but never past the cut (a margin `cutFade` / 2 before it), so the pool does not light ground behind a blocking rock; at least 1 m. */
export const poolDistance = (cut: number): number => Math.max(1, Math.min(TUNING.lighthouses.poolDist, cut - TUNING.lighthouses.cutFade / 2))
