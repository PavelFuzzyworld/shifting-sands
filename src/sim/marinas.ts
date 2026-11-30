// Houseboat villages (Q238 slice 1; internal id "marina", the player reads "houseboat village"): houseboats of the Watercraft Pack moored side by side along a plank walkway, standing on the flats. Exactly two per world (Q727), fixed by the
// seed (the first BIG, 6-10 houseboats, the second SMALL, 2-5). NOT a village: not in `world.villages`, no discovery, routes, trains or story; a place to sail to, round and (slices 2-4) to dock at.
// Like the outcrops (outcrops.ts) the pieces carry their exact height and their own circles and are streamed through `layoutTile` (`marinaPropsInTile`); unlike them the ground is NOT changed: a marina stands where the dunes'
// weight is 0 (the ground never drifts there; the relaxed passes of Q727 allow up to 0.04: at most 0.3 m of drift) and the ground at rest is nearly level, and each piece sits on its own bit of ground. Pure: no engine, no DOM.
//
// Local frame: the origin is the middle of the T-quay, local +u runs from the quay along the walkway (world direction (cos yaw, sin yaw)), local +v is (-sin yaw, cos yaw). The quay is five dock platforms along v at u = 0; the
// walkway is a row of platforms along +u from 2.5 m; the houseboats lie along it, alternating sides, each on a gangplank across the walkway's edge; the mooring lane for a ship alongside the quay is `laneOff` m out at u = -laneOff,
// running along v (the village docks' lane lies DOCK_LANE - QUAY_W = 5 m beyond their quay's middle: a cargo hull's side, r 2.8, is then 0.95 m clear of the quay tiles' circles).
//
// Placement happens LAST (after the villages, islands, rifts, routes, outcrops, forests, camps, pastures, finds and Edith), clear of all of them, so none of their lists moves. `isOpen` (routes.ts: where things are PLACED) does not know
// the marinas; `isOpenSteer` (what ships steer through) does. The pieces are solid through the props' own circles (props.ts), never through `world.colliders` (building those reads the world: a loop).
import { biomeWeightsAt, BIOMES } from './biomes.ts'
import { cellIndex, type Explored } from './explored.ts'
import { edithSite } from './edith.ts'
import { scatterFinds } from './finds.ts'
import { getIslands, islandKeepOut, islandPropsInTile, type IslandProp } from './islands.ts'
import { forestNear, forestPropsInTile } from './forests.ts'
import { lighthousePropsInTile } from './lighthouses.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { outcropNear, outcropPropsInTile } from './outcrops.ts'
import { getPastures } from './pastures.ts'
import { inCutOff } from './pirateLine.ts'
import { getRifts, riftNear } from './rifts.ts'
import { berthStarts, floodGrid, FILL_CELL, getRoutes, inLane, isOpenBoat, laneSegments, reachedAt } from './routes.ts'
import { HOUSE_MODELS, MARINA_MODELS } from './kenneyPacks.ts'
import { hashString, stream } from './rng.ts'
import { strandedSites } from './stranded.ts'
import { heightAtRest, plainDunes } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'
import { DECK_TOP, SPEAR_MODEL, SPEAR_SCALE, spearFirePoint } from './villageSpots.ts'
import { MARINA_NAMES } from '../content/marinas.ts'
import type { Village } from './village.ts'

export type MarinaSize = 'big' | 'small'

/** One moored houseboat: its model, where its middle is along the walkway (`u`) and across it (`v`, its sign the side), and its length along the walkway. */
export interface MarinaHouse { model: string; u: number; v: number; side: 1 | -1; length: number }

export interface Marina {
  index: number
  /** The quay's middle (world x, z): the frame's origin. */
  x: number
  z: number
  /** The walkway's direction (rad): local +u is the world direction (cos yaw, sin yaw), local +v is (-sin yaw, cos yaw). */
  yaw: number
  size: MarinaSize
  /** The name on the world map (src/content/marinas.ts). */
  name: string
  houses: MarinaHouse[]
  /** The walkway's far end (m along u), the footprint's u range and half width (the quay's approach lane, the walkway and the houses and their buoys) and its bounding circle (centre cx, cz). */
  uEnd: number
  uMin: number
  uMax: number
  hv: number
  cx: number
  cz: number
  reach: number
  /** The mooring: the lane point beside the quay's middle, the sim heading of a ship lying along it (+v) and the points `lead` m before and after it (entry / exit), like a village berth (slice 2 docks there). */
  harbor: { x: number; z: number; heading: number; entry: { x: number; z: number }; exit: { x: number; z: number } }
  /** The quay's middle and the walkway's far end as world points (slice 3: where people stand). */
  quay: { x: number; z: number }
  walkEnd: { x: number; z: number }
  /** The spear torches' flame points (world x, y, z), for the night (slice 3). */
  lanterns: { x: number; y: number; z: number }[]
  propSeed: number
  seed: number
  /** Which pass placed it: 0 = the strict one, n = `TUNING.marinas.relax[n - 1]` (Q727). */
  relaxed: number
}

/** The models a marina draws (kenneyPacks.ts lists them; the view loads them with the packs'). */
export { HOUSE_MODELS, MARINA_MODELS }

const PLATFORM = 'structure-platform', DOCK = 'structure-platform-dock', GANG = 'structure-platform-small'
/** The deck of a dock platform (m, the lowest plank tops of its model, see village.ts DOCK_DECK) and of a plain platform (villageSpots.ts DECK_TOP). */
const DOCK_DECK = 0.83
/** The walkway's deck stands this high above the sand under it (m), the houseboats' keels this far below it (the hulls sit in the sand like the trains' on it). */
const DECK_ABOVE = 0.3, HULL_SINK = 0.45
export const STEP = 2.5 // the platforms' size (m)
export const QUAY_V = [-5, -2.5, 0, 2.5, 5] as const
const GAP = 1.5, STAGGER = 2.5, U_FIRST = 3.75 // between two houseboats on one side, between one and the next across the walkway (along u), and where the first one may start
const APPROACH = 14, HALF_V = 11, END_PAD = 3 // the footprint: the quay's approach lane (m before the quay), the half width (houses reach 8.9 m, buoys a little more) and the pad beyond the walkway's end

/** Runs of placement must not look the placement up again (`marinaPropsInTile` returns nothing and caches nothing while the marinas are placed: the placement reads the pastures, which read the props' colliders). */
let placing = false
/** Runs `fn` with the marinas switched off (nothing is laid out for them). */
export function withoutMarinas<T>(fn: () => T): T {
  const was = placing
  placing = true
  try { return fn() } finally { placing = was }
}

/** The world point of local (u, v) of a marina's frame. */
export const toWorld = (m: Pick<Marina, 'x' | 'z' | 'yaw'>, u: number, v: number): [number, number] => {
  const c = Math.cos(m.yaw), s = Math.sin(m.yaw)
  return [m.x + u * c - v * s, m.z + u * s + v * c]
}
const toLocal = (m: Pick<Marina, 'x' | 'z' | 'yaw'>, x: number, z: number): [number, number] => {
  const c = Math.cos(m.yaw), s = Math.sin(m.yaw), dx = x - m.x, dz = z - m.z
  return [dx * c + dz * s, -dx * s + dz * c]
}

/** The houseboats along the walkway: house `i` on side -1, +1, -1, ... each starting after the previous one of its side (GAP) and at least STAGGER m past the one before it across the walkway. `picks` are 0..3 (a-d), one per house. */
function houseRow(count: number, picks: readonly number[], scale: number): { houses: MarinaHouse[]; uEnd: number } {
  const houses: MarinaHouse[] = []
  const end: Record<string, number> = { '-1': U_FIRST - GAP, '1': U_FIRST - GAP }
  let prev = -Infinity
  for (let i = 0; i < count; i++) {
    const model = HOUSE_MODELS[picks[i]! % HOUSE_MODELS.length]!, f = MODEL_FOOTPRINTS[model]!
    const length = f.size[2] * scale, half = f.size[0] * scale / 2, side: 1 | -1 = i % 2 ? 1 : -1
    const u = Math.max(end[String(side)]! + GAP + length / 2, prev + STAGGER)
    houses.push({ model, u, v: side * (STEP / 2 + 1.25 + 0.5 + half), side, length })
    end[String(side)] = u + length / 2
    prev = u
  }
  const last = Math.max(...houses.map((h) => h.u + h.length / 2))
  return { houses, uEnd: Math.ceil((last + 0.5) / STEP) * STEP + STEP / 2 }
}

/** The flood's reached cells over open water for boats (`isOpenBoat`: the NPC boats' own rule, stricter than Q625's rock-village check, which lets badlands through) from the villages' berths, built once per placement. */
function reachGrid(seed: number): ReturnType<typeof floodGrid> {
  return floodGrid((x, z) => isOpenBoat(seed, x, z, -1, -1, 0), Math.ceil(TUNING.world.size / FILL_CELL), FILL_CELL, berthStarts(seed))
}

/** What one placement pass may relax (`TUNING.marinas.relax`, the values of `TUNING.marinas` it replaces): the strict pass is the plain tuning. */
export type MarinaRelax = (typeof TUNING.marinas.relax)[number]

/** Everything the placement reads, built once per seed. */
interface PlaceCtx {
  seed: number
  villages: ReturnType<typeof placeVillages>
  islands: ReturnType<typeof getIslands>
  routes: ReturnType<typeof getRoutes>
  camps: ReturnType<typeof strandedSites>
  pastures: ReturnType<typeof getPastures>
  finds: ReturnType<typeof scatterFinds>
  edith: ReturnType<typeof edithSite>
  lim: number
  grid?: ReturnType<typeof reachGrid>
}

/** Test hook: per-filter rejection counts of the last placement (cleared by the caller). */
export const placeStats: Record<string, number> = {}
const rej = (why: string): false => { placeStats[why] = (placeStats[why] ?? 0) + 1; return false }

/** `tries` throws of a random place, turn and houseboat count (drawn from `rng`) until one keeps every clearance of `K` (the tuning with `relax` laid over it) on ground with dune weight <= duneMax and level within `relief`, an open lane the flood reaches, and a props tile of its own. */
function placeOne(c: PlaceCtx, rng: () => number, size: MarinaSize, placed: readonly Marina[], relax: MarinaRelax): Marina | undefined {
  const K = { ...TUNING.marinas, ...relax }, strict = Object.keys(relax).length === 0, V = TUNING.village, W = TUNING.world, seed = c.seed, { lim } = c
  const T = TUNING.props.tile, w4 = [0, 0, 0, 0], dunes = BIOMES.indexOf('dunes'), flats = BIOMES.indexOf('flats')
  const [lo, hi] = size === 'big' ? [K.bigMin, K.bigMax] : [K.smallMin, K.smallMax]
  for (let attempt = 0; attempt < K.tries; attempt++) {
    // every draw is made whether or not the try is kept
    const x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim, yaw = rng() * Math.PI * 2, n = lo + Math.floor(rng() * (hi - lo + 1))
    const picks = Array.from({ length: hi }, () => Math.floor(rng() * HOUSE_MODELS.length))
    const { houses, uEnd } = houseRow(n, picks, K.scale)
    const uMin = -APPROACH, uMax = uEnd + END_PAD, hv = HALF_V
    const m: Marina = { index: placed.length, x, z, yaw, size, name: '', houses, uEnd, uMin, uMax, hv, cx: 0, cz: 0, reach: 0, harbor: undefined as never, quay: { x, z }, walkEnd: { x, z }, lanterns: [], propSeed: 0, seed, relaxed: 0 }
    const [cx, cz] = toWorld(m, (uMin + uMax) / 2, 0), body = Math.hypot((uMax - uMin) / 2, hv)
    m.cx = cx; m.cz = cz; m.reach = body
    // the footprint's corners inside the rim's keep-out; every other clearance is measured from the footprint's rectangle (`marinaDist`), the ones that need a point and a radius from its bounding circle
    const corners = [[uMin, -hv], [uMin, hv], [uMax, -hv], [uMax, hv]].map(([u, v]) => toWorld(m, u!, v!))
    if (corners.some(([px, pz]) => Math.max(Math.abs(px!), Math.abs(pz!)) > lim)) { rej('rim'); continue }
    if (c.villages.some((v) => marinaDist(m, v.cx, v.cz) < V.padRadius + (strict ? 0 : v.spec?.padExtra ?? 0) + V.padBlend + K.villageClear)) { rej('village'); continue }
    if (marinaDist(m, W.homeX, W.homeZ) < K.homeClear) { rej('home'); continue }
    if (c.islands.some((i) => marinaDist(m, i.x, i.z) < islandKeepOut(i) + K.islandClear)) { rej('island'); continue }
    if (placed.some((o) => Math.hypot(o.cx - cx, o.cz - cz) < K.spacing)) { rej('spacing'); continue }
    if (c.camps.some((q) => marinaDist(m, q.x, q.z) < K.campClear) || c.finds.some((f) => marinaDist(m, f.x, f.z) < K.findClear)) { rej('camp/find'); continue }
    if (c.pastures.some((p) => marinaDist(m, p.x, p.z) < p.r + K.pastureClear)) { rej('pasture'); continue }
    if (c.edith && marinaDist(m, c.edith.x, c.edith.z) < K.edithClear) { rej('edith'); continue }
    if (riftNear(seed, cx, cz, body + K.riftClear) || outcropNear(seed, cx, cz, body + K.packClear) || forestNear(seed, cx, cz, body + K.packClear)) { rej('rift/pack'); continue }
    const segs = laneSegments(c.routes, cx - body, cz - body, cx + body, cz + body, TUNING.traffic.laneHalf + K.laneClear)
    if (segs.length && inLane(segs, cx, cz, body + K.laneClear)) { rej('lane'); continue }
    // the corners and the lane's far points must lie outside the pirate line's cut-off region (NPC boats keep out of it)
    if ([[uMin, -hv], [uMin, hv], [uMax, -hv], [uMax, hv], [0, 0]].some(([u, v]) => inCutOff(seed, ...toWorld(m, u!, v!)))) { rej('cutoff'); continue }
    // the ground under the walkway and the houses: dune weight <= duneMax at every sample (`flatsMin` can ask for flats too, 0 = any ground) and the ground at rest level; the approach lane may lie on any ground
    let ok = true, lowY = Infinity, highY = -Infinity
    for (let u = -3; ok && u <= uEnd + 1e-9; u = u >= uEnd ? uEnd + 1 : Math.min(uEnd, u + 6)) // (every 6 m, the last sample exactly at the walkway's end)
      for (let v = -9; v <= 9 + 1e-9; v += 4.5) {
        const [px, pz] = toWorld(m, u, v)
        biomeWeightsAt(seed, px, pz, w4)
        if (w4[dunes]! > K.duneMax || w4[flats]! < K.flatsMin) { ok = false; break }
        { const h = heightAtRest(seed, px, pz); lowY = Math.min(lowY, h); highY = Math.max(highY, h) }
      }
    if (!ok) { rej('dunes'); continue }
    if (highY - lowY > K.relief) { rej('relief'); continue }
    // its own props tiles: none the islands', outcrops', forests' or lighthouses' props also use (their tile budgets are pinned)
    let shared = false
    const xs = [0, 1, 2, 3].map((q) => toWorld(m, q % 2 ? uMax : uMin, q < 2 ? -hv : hv))
    for (let tx = Math.floor(Math.min(...xs.map((p) => p[0])) / T); tx <= Math.floor(Math.max(...xs.map((p) => p[0])) / T) && !shared; tx++)
      for (let tz = Math.floor(Math.min(...xs.map((p) => p[1])) / T); tz <= Math.floor(Math.max(...xs.map((p) => p[1])) / T); tz++)
        if (islandPropsInTile(seed, tx, tz).length || outcropPropsInTile(seed, tx, tz).length || forestPropsInTile(seed, tx, tz).length || lighthousePropsInTile(seed, tx, tz, true).length) { shared = true; break } // (Q769: the lighthouses as PLACED, so a repair never moves a marina)
    if (shared) { rej('tiles'); continue }
    // the mooring lane: open water for boats 60 m each way, and its ends reached by the flood from the villages' berths (Q625)
    const [hx, hz] = toWorld(m, -K.laneOff, 0), dvx = -Math.sin(yaw), dvz = Math.cos(yaw), lead = K.lead
    let open = true
    for (let d = -K.laneCheck; d <= K.laneCheck && open; d += 10) open = isOpenBoat(seed, hx + dvx * d, hz + dvz * d)
    if (!open) { rej('lane-water'); continue }
    c.grid ??= reachGrid(seed)
    if (!reachedAt(c.grid, hx - dvx * lead, hz - dvz * lead, 1.5 * FILL_CELL) || !reachedAt(c.grid, hx + dvx * lead, hz + dvz * lead, 1.5 * FILL_CELL)) { rej('flood'); continue }
    m.harbor = { x: hx, z: hz, heading: Math.atan2(-dvx, -dvz), entry: { x: hx - dvx * lead, z: hz - dvz * lead }, exit: { x: hx + dvx * lead, z: hz + dvz * lead } }
    const [qx, qz] = toWorld(m, 0, 0), [ex, ez] = toWorld(m, uEnd, 0)
    m.quay = { x: qx, z: qz }; m.walkEnd = { x: ex, z: ez }
    return m
  }
  return undefined
}

/** Places the marinas: the strict pass first (the big one, then the small one, from the stream 'marinas': what slice 1 placed, so those marinas do not move), then, for each one still missing, the relaxed passes `TUNING.marinas.relax` one after the other (Q727: every world has both), from a stream of their own. The list is big first. */
export function placeMarinas(seed: number): Marina[] {
  const K = TUNING.marinas, W = TUNING.world
  const wasPlacing = placing
  placing = true
  const slots: (Marina | undefined)[] = []
  try {
    const c: PlaceCtx = { seed, villages: placeVillages(seed), islands: getIslands(seed), routes: getRoutes(seed), camps: strandedSites(seed), pastures: getPastures(seed), finds: scatterFinds(seed), edith: edithSite(seed), lim: W.size / 2 - W.rimWidth - K.rimClear }
    getRifts(seed)
    const rng = stream(seed, 'marinas'), placed = (): Marina[] => slots.filter((m): m is Marina => !!m)
    for (let k = 0; k < K.count; k++) slots[k] = placeOne(c, rng, k === 0 ? 'big' : 'small', placed(), {})
    const rng2 = stream(seed, 'marinas-relaxed')
    K.relax.forEach((relax, r) => {
      for (let k = 0; k < K.count; k++) if (!slots[k]) { const m = placeOne(c, rng2, k === 0 ? 'big' : 'small', placed(), relax); if (m) { m.relaxed = r + 1; slots[k] = m } }
    })
  } finally { placing = wasPlacing }
  const out = slots.filter((m): m is Marina => !!m)
  // names: a shuffle of the content list by the seed, the first two
  const rn = stream(seed, 'marina-names'), pool = [...MARINA_NAMES]
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rn() * (i + 1)); [pool[i], pool[j]] = [pool[j]!, pool[i]!] }
  out.forEach((m, i) => { m.index = i; m.propSeed = hashString(`marina,${seed},${i}`); m.name = pool[i % pool.length]! })
  for (const m of out) m.lanterns = lanternsOf(m)
  return out
}

/** The ground at rest under a piece of half sizes (hx, hz) along its own axes, centred at (x, z) turned `yaw`: the lowest of the middle and the four edge middles (a piece never floats). */
const lowGround = (seed: number, x: number, z: number, yaw: number, hx: number, hz: number): number => {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  let g = heightAtRest(seed, x, z)
  for (const [a, b] of [[hx, 0], [-hx, 0], [0, hz], [0, -hz]] as const) g = Math.min(g, heightAtRest(seed, x + a * c + b * s, z - a * s + b * c))
  return g
}

/** The deck's top height at local (u, v): DECK_ABOVE over the lowest ground of the platform there. */
export const deckAt = (m: Marina, u: number, v: number): number => {
  const [x, z] = toWorld(m, u, v)
  return lowGround(m.seed, x, z, m.yaw, STEP / 2, STEP / 2) + DECK_ABOVE
}

/** The deck's top beside local u (the platform nearest it: the quay's at u <= 0, the walkway's last one past its end). */
const deckNear = (m: Marina, u: number): number => deckAt(m, Math.max(0, Math.min(u, m.uEnd - STEP)), 0)

/** Where the spear torches stand (local u, v): one at each end of the quay and each side of the walkway's far end. */
export const torchSpots = (m: Marina): readonly (readonly [number, number])[] => [[-0.6, QUAY_V[0] - 0.9], [-0.6, QUAY_V[4] + 0.9], [m.uEnd - 1, -1.6], [m.uEnd - 1, 1.6]]

/** Where the crates stand (local u, v, model): on the quay's inner edge and the walkway (the people of slice 3 keep clear of them) and the flag stands at u = `uEnd - 1`, v = 0. */
export const crateSpots = (m: Marina): readonly (readonly [number, number, string])[] => [[1.5, -2.4, 'crate'], [1.5, 2.2, 'crate-bottles'], [STEP * 2, 0.6, 'crate'], [m.uEnd - STEP * 1.5, -0.5, 'crate']]

/** The spear torches' flame points (`spearFirePoint`), for the night. */
function lanternsOf(m: Marina): Marina['lanterns'] {
  return torchSpots(m).map(([u, v]) => { const [x, z] = toWorld(m, u, v); return { x, y: spearFirePoint(deckNear(m, u)), z } })
}

interface MarinaSet { key: string; list: Marina[] }
let cache: { seed: number; set: MarinaSet } | undefined
let checks = 0
const keyOf = (seed: number): string => JSON.stringify([seed, TUNING.marinas, TUNING.world.size, TUNING.world.rimWidth, TUNING.world.homeX, TUNING.world.homeZ, TUNING.village, TUNING.islands, TUNING.rifts, TUNING.outcrops, TUNING.forests, TUNING.biome, TUNING.terrain, TUNING.traffic.laneHalf, TUNING.traffic.islandMargin, TUNING.props.tile, TUNING.stranded, TUNING.finds, TUNING.animals.pastures])
function setFor(seed: number): MarinaSet {
  // The key is a JSON.stringify: checked once in a while (a tuning change), not on every call.
  if (!cache || cache.seed !== seed || (++checks & 1023) === 0) {
    const key = keyOf(seed)
    if (!cache || cache.seed !== seed || cache.set.key !== key) { cache = undefined; tileCache.clear(); cache = { seed, set: { key, list: placeMarinas(seed) } } }
  }
  return cache!.set
}
/** Forget the placement (after changing TUNING values it depends on; the cache also checks its key now and then, like the outcrops'). */
export const resetMarinaCache = (): void => { cache = undefined; tileCache.clear() }

/** The seed's marinas (built once). While they are being placed: none. */
export const getMarinas = (seed: number): readonly Marina[] => (placing || plainDunes() ? [] : setFor(seed).list) // (a scene's plain dunes have no props and no marinas: layoutTile lays none out)

/** Is (x, z) within `margin` metres of a marina's footprint (the walkway, the houseboats, their buoys and the quay's approach lane)? Props, camps, spawns and what ships steer through (`isOpenSteer`) use it. */
export function marinaNear(seed: number, x: number, z: number, margin = 0): boolean {
  if (placing || plainDunes()) return false
  for (const m of setFor(seed).list) {
    const R = m.reach + margin, dx = x - m.cx, dz = z - m.cz
    if (dx * dx + dz * dz > R * R) continue
    if (marinaDist(m, x, z) <= margin) return true
  }
  return false
}

/** Metres from (x, z) to the nearest point of the marina's footprint rectangle (0 inside it). */
export const marinaDist = (m: Marina, x: number, z: number): number => { const [u, v] = toLocal(m, x, z); return Math.hypot(Math.max(m.uMin - u, 0, u - m.uMax), Math.max(Math.abs(v) - m.hv, 0)) }

/** The marina whose footprint (plus `margin`) holds (x, z), or undefined. */
export const marinaAt = (seed: number, x: number, z: number, margin = 0): Marina | undefined => getMarinas(seed).find((m) => marinaDist(m, x, z) <= margin)

/** The marinas whose fog cell has been explored: the minimaps and the world map mark them (a place found by sailing past), with their names. */
export function exploredMarinas(seed: number, ex: Explored): { x: number; z: number; name: string; size: MarinaSize }[] {
  return getMarinas(seed).filter((m) => ex.bits[cellIndex(ex, m.cx, m.cz)] === 1).map((m) => ({ x: m.cx, z: m.cz, name: m.name, size: m.size }))
}

/** Piece yaw turning the model's +Z to the world direction (dx, dz) (the houseboats and gangplanks are long along their own Z). */
const yawZ = (dx: number, dz: number): number => Math.atan2(dx, dz)

/** Every prop of one marina (the quay, the walkway, the gangplanks, the houseboats with their circles, the flag, torches, buoys and crates). Deterministic from the marina alone. */
export function marinaProps(m: Marina): IslandProp[] {
  const K = TUNING.marinas, seed = m.seed
  const rng = stream(m.propSeed, 'marina-props')
  const out: IslandProp[] = []
  const c = Math.cos(m.yaw), s = Math.sin(m.yaw)
  const ux = c, uz = s, vx = -s, vz = c // the world directions of local +u and +v
  const walkGroup = hashString(`marina-walk,${m.propSeed}`)
  const put = (model: string, u: number, v: number, y: number, yaw: number, scale: number | undefined, role?: IslandProp['role']): IslandProp => {
    const [x, z] = toWorld(m, u, v)
    const p: IslandProp = { model, kind: 'marina', x, z, yaw, scale: scale ?? 1, y }
    if (role) p.role = role
    out.push(p)
    return p
  }
  const sizeOf = (model: string): readonly [number, number, number] => MODEL_FOOTPRINTS[model]!.size as unknown as [number, number, number]
  /** A walkway piece (platform, dock platform or gangplank) at local (u, v): its deck at the sand + DECK_ABOVE, a solid circle of `r` (the walkway is one group: a ship slides along it). */
  const deckPiece = (model: string, u: number, v: number, yaw: number, deck: number, r = 1.4): IslandProp => {
    const top = deckAt(m, u, v)
    const p = put(model, u, v, top - deck, yaw, 1)
    p.circles = [{ x: p.x, z: p.z, r }]; p.top = top + 1; p.group = walkGroup; p.occludes = false
    return p
  }
  // THE QUAY: five dock platforms across the walkway's end, and the walkway's platforms from the quay's side
  for (const v of QUAY_V) deckPiece(DOCK, 0, v, yawZ(ux, uz), DOCK_DECK)
  const n = Math.round((m.uEnd - STEP / 2) / STEP)
  for (let k = 1; k <= n; k++) deckPiece(PLATFORM, k * STEP, 0, yawZ(ux, uz), DECK_TOP)
  // THE HOUSEBOATS: on the sand beside the walkway, each on a gangplank (the plank's length across the walkway's edge), the circles along the hull every 2.5 m
  m.houses.forEach((h, i) => {
    const [x0, z0] = toWorld(m, h.u, h.v)
    const yaw = Math.atan2(c, s) + (h.side === 1 ? 0 : Math.PI) // the model's +X (its side) turned toward the walkway, its length along it
    const ground = lowGround(seed, x0, z0, yaw, MODEL_FOOTPRINTS[h.model]!.size[0] * K.scale / 2, h.length / 2)
    const p = put(h.model, h.u, h.v, ground - HULL_SINK, yaw, K.scale)
    const half = MODEL_FOOTPRINTS[h.model]!.size[0] * K.scale / 2, r = Math.hypot(half, 1.25), cnt = Math.max(2, Math.round(h.length / 2.5))
    const circles: { x: number; z: number; r: number }[] = []
    for (let q = 0; q < cnt; q++) { const [cx, cz] = toWorld(m, h.u + (q - (cnt - 1) / 2) * (h.length - 2.5) / Math.max(1, cnt - 1), h.v); circles.push({ x: cx, z: cz, r }) }
    p.circles = circles; p.top = p.y! + sizeOf(h.model)[1] * K.scale; p.group = hashString(`marina-house,${m.propSeed},${i}`); p.occludes = true
    const gu = Math.max(STEP, Math.round(h.u / STEP) * STEP) // the gangplank joins the walkway's platform nearest the house's middle
    deckPiece(GANG, gu, h.side * STEP, yawZ(vx * h.side, vz * h.side), DECK_TOP, 1.2)
  })
  // THE DRESSING: a flag at the walkway's far end, the spear torches, buoys round the approach, crates on the quay and the deck (none solid: they stand on a walkway circle that already holds the ship off)
  put('flag-high', m.uEnd - 1.0, 0, deckNear(m, m.uEnd), yawZ(ux, uz), 1.5)
  for (const [u, v] of torchSpots(m)) put(SPEAR_MODEL, u, v, deckNear(m, u), 0, SPEAR_SCALE)
  const buoys: readonly (readonly [number, number])[] = [[-APPROACH + 1, -HALF_V + 1.5], [-APPROACH + 1, HALF_V - 1.5], [-5, -HALF_V + 0.5], [-5, HALF_V - 0.5], [m.uEnd * 0.5, -HALF_V + 0.5], [m.uEnd * 0.5, HALF_V - 0.5], [m.uEnd + 1, -HALF_V + 2], [m.uEnd + 1, HALF_V - 2]]
  for (const [u, v] of buoys) { const [bx, bz] = toWorld(m, u, v), g = lowGround(seed, bx, bz, 0, 0.5, 0.5); put('water/buoy', u, v, g - 0.35, rng() * Math.PI * 2, 1.5) }
  for (const [u, v, model] of crateSpots(m)) put(model, u, v, deckNear(m, u), rng() * Math.PI * 2, 1.2)
  return out
}

/** Marina props by tile key, built once per seed and tuning. */
const tileCache = new Map<string, Map<string, IslandProp[]>>()
export function marinaPropsInTile(seed: number, tx: number, tz: number): readonly IslandProp[] {
  if (placing) return []
  const set = setFor(seed)
  let mp = tileCache.get(set.key)
  if (!mp) {
    tileCache.clear()
    mp = new Map()
    const T = TUNING.props.tile
    for (const m of set.list) for (const p of marinaProps(m)) {
      const k = `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`
      const l = mp.get(k)
      if (l) l.push(p)
      else mp.set(k, [p])
    }
    tileCache.set(set.key, mp)
  }
  return mp.get(`${tx},${tz}`) ?? []
}

/** A start for the marina scene (Q238): `standoff` m (55 default) off the first (big) houseboat village, on the side of its houseboats (+v, else -v), facing the middle of its walkway, gear 2: the houseboats are in front of you and the quay's lane runs off to one side. */
export function marinaSpot(world: { seed: number }, standoff = 55): { x: number; z: number; heading: number } {
  const m = getMarinas(world.seed)[0]
  if (!m) throw new Error('no marina')
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth, vx = -Math.sin(m.yaw), vz = Math.cos(m.yaw)
  for (const side of [1, -1]) {
    const [x, z] = toWorld(m, m.uEnd / 2, side * (m.hv + standoff)), dx = side * vx, dz = side * vz // (away from the walkway)
    if (Math.max(Math.abs(x), Math.abs(z)) > lim - 10 || marinaNear(world.seed, x, z, standoff * 0.6)) continue
    return { x, z, heading: Math.atan2(dx, dz) } // forward(psi) = (-sin psi, -cos psi) must point at (-dx, -dz): psi = atan2(dx, dz)
  }
  throw new Error('no clear approach to the marina')
}

/** Q238 slice 2: a houseboat village is a PLACE a ship can dock at, like a village; its place id (`vi`, what the dock flow, the dock offer and the visit carry) is MARINA_VI + its index, so it never meets a village's index (the world has at most a dozen villages). */
export const MARINA_VI = 100
export const marinaVi = (mi: number): number => MARINA_VI + mi
/** The index of the marina place `vi` is (the caller looks it up in `getMarinas`), or undefined when `vi` is a village (or -1: no place). */
export const marinaOfVi = (vi: number): number | undefined => (Number.isInteger(vi) && vi >= MARINA_VI ? vi - MARINA_VI : undefined)
/** The marina place `vi` is in this world, or undefined (a village, no place, or an index the world does not have). */
export const marinaAtVi = (seed: number, vi: number): Marina | undefined => { const mi = marinaOfVi(vi); return mi === undefined ? undefined : getMarinas(seed)[mi] }

const dockSources = new WeakMap<Marina, Pick<Village, 'harbor' | 'docks'>>()
/** What the dock flow (autodock.ts `dockFrame` / `offerDock`) reads of a place: one dock, slot 0, its moor on the mooring lane beside the quay's middle (the lane the player and the village docks share the geometry of), the quay's ship side as the `pier`, and the berth's lead points. `harbor` = the way out of the quay (the lane's open side). Built once per marina. */
export function marinaDockSource(m: Marina): Pick<Village, 'harbor' | 'docks'> {
  let s = dockSources.get(m)
  if (!s) {
    const [px, pz] = toWorld(m, -STEP / 2, 0), h = m.harbor
    s = { harbor: [-Math.cos(m.yaw), -Math.sin(m.yaw)], docks: [{ slot: 0, pier: { x: px, z: pz }, x: h.x, z: h.z, heading: h.heading, berth: { x: h.x, z: h.z, heading: h.heading, entry: h.entry, exit: h.exit } }] }
    dockSources.set(m, s)
  }
  return s
}
/** The dock source of place `vi` when it is a marina of this world (a village's comes from the world). */
export const marinaSourceAt = (seed: number, vi: number): Pick<Village, 'harbor' | 'docks'> | undefined => { const m = marinaAtVi(seed, vi); return m ? marinaDockSource(m) : undefined }
