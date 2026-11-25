// Finds (Q440, Pavel 2026-11-18: "random drops to the landscape, same idea as what the storms will drop ... dig half-buried chests out of the sand, walk over half-buried ships"): half-buried things lying
// on the open sand: chests, crates and ship wrecks. Two sources: the SCATTER (a fixed set per seed, placed like the stranded camps: open ground, clear of villages and lanes, nearly flat) and the STORMS (when a
// dust storm dies it uncovers some along the path it swept: `uncoverAfterStorm`). The crew climb down from the ship in a short scene (src/sim/digScene.ts) to dig a chest or crate out or to walk over a wreck, and
// the reward (coins, a little timber) is paid at once. What was taken is saved per seed (src/mapStore.ts, `findsKey`); a taken scatter find stays taken, a storm find is simply removed from the list.
// Pure: no engine, no DOM; the view is src/render/finds.ts.
import type { Collider } from './collision.ts'
import { getRoutes, inLane, isOpen, laneSegments } from './routes.ts'
import { stream } from './rng.ts'
import { heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { getWorld } from './world.ts'

export type FindKind = 'chest' | 'crate' | 'wreck'
export type FindSource = 'scatter' | 'storm'
/** `face`: the yaw (rad) of a wreck's long axis (the axis runs along (sin face, cos face)); the others only turn by it. Storm finds have ids from STORM_FIND_BASE up, scatter finds from 0. */
export interface Find { id: number; kind: FindKind; source: FindSource; x: number; z: number; face: number; coins: number; timber: number }
/** `taken` = the scatter finds' ids already dug up; storm finds are removed from `storm` when taken. */
/** taken = scatter ids; storm = the uncovered finds still waiting; uncovered = the ids of storms whose finds were already uncovered (a storm that comes back alive after a crash, saved before its death, never uncovers twice). */
export interface FindsState { taken: number[]; storm: Find[]; uncovered: number[]; /** Q440: finds the player has SEEN (they show on the maps until taken). */ seen: number[] }

export const STORM_FIND_BASE = 100000
export const emptyFinds = (): FindsState => ({ taken: [], storm: [], uncovered: [], seen: [] })

/** Model heights (m, unscaled; src/sim/modelFootprints.ts) and the wreck's half length, used for the sinking and the wreck's walk. */
const CHEST_H = 1.147, CRATE_H = 0.77, WRECK_HALF = 5.3

/** How deep (m) a find sits below the ground: a chest or crate sinks `chestSink` of its own height, a wreck `wreckSink` m. */
export function findSink(kind: FindKind): number {
  const T = TUNING.finds
  return kind === 'chest' ? T.chestSink * CHEST_H * T.chestScale : kind === 'crate' ? T.chestSink * CRATE_H * T.crateScale : T.wreckSink
}

/** The scene a find starts: a chest or crate is dug out, a wreck is searched. */
export const findAction = (k: FindKind): 'dig' | 'search' => (k === 'wreck' ? 'search' : 'dig')

const reward = (kind: FindKind, r: () => number): { coins: number; timber: number } => {
  const T = TUNING.finds
  const [lo, hi, timber] = kind === 'chest' ? [T.chestCoinsMin, T.chestCoinsMax, 0] : kind === 'crate' ? [T.crateCoinsMin, T.crateCoinsMax, T.crateTimber] : [T.wreckCoinsMin, T.wreckCoinsMax, T.wreckTimber]
  return { coins: lo + Math.floor(r() * (hi - lo + 1)), timber }
}

/** Does open ground lie here: open, clear of villages and the home dock, off the trade lanes and nearly flat? (`segs`: the lane segments.) */
function goodGround(seed: number, segs: readonly number[], x: number, z: number): boolean {
  const T = TUNING.finds, world = getWorld(seed)
  if (!isOpen(seed, x, z)) return false
  if (world.villages.some((v) => Math.hypot(v.village.cx - x, v.village.cz - z) < T.villageClear)) return false
  const home = world.villages[0]!.village.dock
  if (Math.hypot(home.x - x, home.z - z) < T.homeClear) return false
  if (inLane(segs, x, z, T.laneClear)) return false
  const y = heightAtRest(seed, x, z) // (Q681: placement reads the ground at rest)
  let lo = y, hi = y
  for (let i = 0; i < 8; i++) {
    const h = heightAtRest(seed, x + Math.cos(i * Math.PI / 4) * T.flatRadius, z + Math.sin(i * Math.PI / 4) * T.flatRadius)
    lo = Math.min(lo, h); hi = Math.max(hi, h)
  }
  return hi - lo <= T.flatSpread
}

const lanesOf = (seed: number): number[] => {
  const half = TUNING.world.size / 2
  return laneSegments(getRoutes(seed), -half, -half, half, half, 0)
}

const cache = new Map<number, { key: string; finds: readonly Find[] }>()

/** The seed's scatter finds, in order (lowering `count` keeps the first ones). Cached per seed and tuning. */
export function scatterFinds(seed: number): readonly Find[] {
  const T = TUNING.finds, key = JSON.stringify([T, TUNING.world.size])
  const hit = cache.get(seed)
  if (hit && hit.key === key) return hit.finds
  const rng = stream(seed, 'finds'), half = TUNING.world.size / 2, segs = lanesOf(seed)
  const out: Find[] = []
  for (let k = 0; k < T.tries && out.length < T.count; k++) {
    const x = (rng() * 2 - 1) * half, z = (rng() * 2 - 1) * half, face = rng() * Math.PI * 2, pick = rng()
    const kind: FindKind = pick < T.chestShare ? 'chest' : pick < T.chestShare + T.crateShare ? 'crate' : 'wreck'
    const rw = reward(kind, rng)
    if (out.some((f) => Math.hypot(f.x - x, f.z - z) < T.spacing)) continue
    if (!goodGround(seed, segs, x, z)) continue
    out.push({ id: out.length, kind, source: 'scatter', x, z, face, ...rw })
  }
  cache.set(seed, { key, finds: out })
  return out
}

/** Every find lying there now: the untaken scatter finds then the storm finds. Allocates: callers cache it and rebuild when something changes. */
export function allFinds(seed: number, st: FindsState): Find[] {
  const taken = new Set(st.taken)
  return [...scatterFinds(seed).filter((f) => !taken.has(f.id)), ...st.storm]
}

/** The nearest find within reach of (x, z) (a wreck's reach is `wreckReach`, the rest `reach`), with its distance. */
export function findNear(list: readonly Find[], x: number, z: number): { find: Find; dist: number } | undefined {
  const T = TUNING.finds
  let best: { find: Find; dist: number } | undefined
  for (const f of list) {
    const d = Math.hypot(f.x - x, f.z - z)
    if (d > (f.kind === 'wreck' ? T.wreckReach : T.reach)) continue
    if (!best || d < best.dist) best = { find: f, dist: d }
  }
  return best
}

/** Takes a find (once): false when it was already taken. */
export function takeFind(st: FindsState, f: Find): boolean {
  const k = st.seen.indexOf(f.id)
  if (f.id < STORM_FIND_BASE) {
    if (st.taken.includes(f.id)) return false
    st.taken.push(f.id)
  } else {
    const i = st.storm.findIndex((s) => s.id === f.id)
    if (i < 0) return false
    st.storm.splice(i, 1)
  }
  if (k >= 0) st.seen.splice(k, 1) // (off the maps)
  return true
}

/** Q440: the player saw this find (it shows on the maps until taken). True when it is new. */
export function markSeen(st: FindsState, id: number): boolean {
  if (st.seen.includes(id)) return false
  st.seen.push(id)
  return true
}

/** Q440: how far (m) a half-buried find can be seen in this dust 0..1 (the caller adds the line of sight over the ground). */
export const findSightRange = (dust: number): number => TUNING.finds.sight * (1 - TUNING.finds.sightDust * Math.max(0, Math.min(1, dust)))

/** A dust storm has died: uncovers up to `perStorm` finds in the band it swept (its path from where it was born to where it died, `radius` m either side), kept clear of other finds and of villages, lanes
 *  and slopes like the scatter, never beyond `stormMax` waiting in all. Deterministic per storm id. Adds them to `st.storm` and returns them. */
export function uncoverAfterStorm(seed: number, st: FindsState, s: { id: number; bornX: number; bornZ: number; x: number; z: number; radius: number }): Find[] {
  if (st.uncovered.includes(s.id)) return []
  st.uncovered.push(s.id)
  if (st.uncovered.length > 64) st.uncovered.splice(0, st.uncovered.length - 64) // (storm ids only grow: the recent ones are enough)
  const T = TUNING.finds, rng = stream(seed, `stormfinds:${s.id}`), segs = lanesOf(seed), scatter = scatterFinds(seed)
  const dx = s.x - s.bornX, dz = s.z - s.bornZ, len = Math.hypot(dx, dz) || 1, px = -dz / len, pz = dx / len
  const out: Find[] = []
  for (let k = 0; k < 60 && out.length < T.perStorm && st.storm.length < T.stormMax; k++) {
    const u = rng(), off = (rng() * 2 - 1) * s.radius, face = rng() * Math.PI * 2, pick = rng()
    const x = s.bornX + dx * u + px * off, z = s.bornZ + dz * u + pz * off
    const kind: FindKind = pick < T.chestShare ? 'chest' : pick < T.chestShare + T.crateShare ? 'crate' : 'wreck'
    const rw = reward(kind, rng)
    if (Math.max(Math.abs(x), Math.abs(z)) > TUNING.world.size / 2) continue
    const near = (f: Find): boolean => Math.hypot(f.x - x, f.z - z) < T.spacing / 3
    if (scatter.some(near) || st.storm.some(near) || out.some(near)) continue
    if (!goodGround(seed, segs, x, z)) continue
    const f: Find = { id: STORM_FIND_BASE + s.id * 100 + out.length, kind, source: 'storm', x, z, face, ...rw }
    out.push(f); st.storm.push(f)
  }
  return out
}

/** The finds of a test scene, placed ahead of the start pose (heading as the ship's: forward is (-sin h, -cos h)): 'after' = a chest 40 m, a crate 70 m and a wreck 110 m ahead; 'chest' / 'wreck' = one find 14 / 18 m ahead (the ship stopped there). All are storm finds in the list (nothing is scattered). */
export function sceneFinds(seed: number, kind: 'after' | 'chest' | 'wreck', start: { x: number; z: number; heading: number }): FindsState {
  void seed
  const fx = -Math.sin(start.heading), fz = -Math.cos(start.heading), across = Math.atan2(-fz, fx) // (a wreck lies across the approach)
  const at = (n: number, k: FindKind, d: number): Find => ({ id: STORM_FIND_BASE + n, kind: k, source: 'storm', x: start.x + fx * d, z: start.z + fz * d, face: k === 'wreck' ? across : start.heading, ...reward(k, stream(1, `scene:${n}`)) })
  const storm = kind === 'after' ? [at(0, 'chest', 40), at(1, 'crate', 70), at(2, 'wreck', 110)] : kind === 'chest' ? [at(0, 'chest', 14)] : [at(0, 'wreck', 18)]
  return { taken: [], storm, uncovered: [], seen: [] }
}

/** The solid circles of the finds within `range` m of (x, z): a wreck has two (r 2.6, +-2.6 m along its axis), a chest or crate one (r 0.7). Allocates: call it when the set changes, not every frame. */
export function findColliders(list: readonly Find[], x: number, z: number, range: number): Collider[] {
  const out: Collider[] = []
  for (const f of list) {
    if (Math.hypot(f.x - x, f.z - z) > range) continue
    if (f.kind === 'wreck') {
      const ax = Math.sin(f.face), az = Math.cos(f.face)
      for (const s of [-1, 1]) out.push({ x: f.x + ax * 2.6 * s, z: f.z + az * 2.6 * s, r: 2.6, kind: 'rock' })
    } else out.push({ x: f.x, z: f.z, r: 0.7, kind: 'rock' })
  }
  return out
}

/** Half the length (m) of a wreck, scaled: the walk of the search scene runs along it. */
export const wreckHalf = (): number => WRECK_HALF * TUNING.finds.wreckScale

export const findsKey = (seed: number): string => `shifting-sands:finds:v1:seed${seed}`

const r1 = (n: number): number => Math.round(n * 10) / 10
const KINDS: readonly FindKind[] = ['chest', 'crate', 'wreck']
export const encodeFinds = (st: FindsState): string => JSON.stringify({ v: 1, taken: st.taken, uncovered: st.uncovered, seen: st.seen, storm: st.storm.map((f) => [f.id, KINDS.indexOf(f.kind), r1(f.x), r1(f.z), Math.round(f.face * 100) / 100, f.coins, f.timber]) })

/** A saved state; an empty one for anything missing, malformed or of another version (bad lines are dropped one by one). */
export function decodeFinds(text: string | null | undefined): FindsState {
  if (!text) return emptyFinds()
  try {
    const o = JSON.parse(text) as { v?: unknown; taken?: unknown; storm?: unknown; uncovered?: unknown; seen?: unknown }
    if (!o || o.v !== 1) return emptyFinds()
    const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
    const st = emptyFinds()
    if (Array.isArray(o.taken)) for (const t of o.taken) if (num(t) && Number.isInteger(t) && t >= 0 && !st.taken.includes(t)) st.taken.push(t)
    if (Array.isArray(o.seen)) for (const t of o.seen) if (num(t) && Number.isInteger(t) && t >= 0 && !st.seen.includes(t)) st.seen.push(t)
    if (Array.isArray(o.uncovered)) for (const t of o.uncovered) if (num(t) && Number.isInteger(t) && t >= 0 && !st.uncovered.includes(t)) st.uncovered.push(t) // (optional: saves before 2026-11-18 evening lack it)
    if (Array.isArray(o.storm)) for (const r of o.storm) {
      if (!Array.isArray(r) || r.length !== 7 || !r.every(num)) continue
      const [id, k, x, z, face, coins, timber] = r as number[]
      if (!Number.isInteger(id!) || id! < STORM_FIND_BASE || !Number.isInteger(k!) || k! < 0 || k! > 2 || st.storm.some((f) => f.id === id)) continue
      st.storm.push({ id: id!, kind: KINDS[k!]!, source: 'storm', x: x!, z: z!, face: face!, coins: Math.max(0, Math.floor(coins!)), timber: Math.max(0, Math.floor(timber!)) })
    }
    return st
  } catch { return emptyFinds() }
}
