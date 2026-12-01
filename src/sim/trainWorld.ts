// What a train steers round (Q260): EVERY solid thing, from the same data the ships use. A train's `blockedAt(x, z, r)` is true when a disc of radius r at (x, z) would touch anything solid or
// lie where a train may not go: the world's colliders (village walls, towers, houses, docks, the rifts' circles: `World.hash`), the colliders of the props of every tile near it (scattered rocks up to
// 10x and their mounds, palms, an island's spires, mesa faces and giant rocks, a rock village's blocks, a forest's edge trees, a lighthouse's tower: `layoutTile`, built on demand and cached, so far
// trains see exactly what the player would see, not only what is streamed near the ship), and the open-water grid (`isOpen`: islands with their margin, rock villages, forests, rifts, the rim, every
// village's pad and blend, the badlands), plus ground steeper than TUNING.trains.slopeMax. (The first design checked only a margin from a few features and a train drove through a scaled-up rock formation:
// the props' colliders are the thing it missed.) Pure: no engine, no DOM.
import { addColliders, buildHash, buried, ignoreBuried, nearby, removeColliders, type BuriedMemory, type Collider, type ColliderHash } from './collision.ts'
import { layoutTile } from './props.ts'
import { isOpenSteer as isOpen } from './openSteer.ts' // (Q238: also not near a houseboat village)
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import type { World } from './world.ts'

export interface TrainCtx {
  seed: number
  world: World
  /** The props' colliders of the tiles built so far. */
  tileHash: ColliderHash
  tiles: Map<string, import('./collision.ts').Collider[]>
  /** Where the player is (the caller sets it every tick): a train within TUNING.trains.viewRange of it never pops or jumps (src/sim/trains.ts). */
  viewer?: { x: number; z: number }
  /** Q820: a SECOND place the player is looking at (the ending's flight): a train within viewRange of it never pops or jumps either. Absent in normal play. */
  eye?: { x: number; z: number }
  /** Blocks of tile indices [tx0, tx1, tz0, tz1] known to be built (a fast path for `ensureTiles`, a few of them for callers in different places; cleared whenever tiles are forgotten). */
  covered?: [number, number, number, number][]
  /** Q368: the circles of the vessels (traders, skiffs, the player's hull; the caller sets it every tick): a RUNNER steers round and is pushed out of them (`solidsAround` with `vessels`). The trains never see them: they never yield. Omitted: none. */
  ships?: readonly Collider[]
  /** Q316 (Pavel 2026-11-30: "please fix #1"): the circles of the liners lying at anchor (`anchoredLiners`, src/sim/traffic.ts; the caller sets it every tick, they do not move): a TRAIN steers round them like a rock (`blockedAt`), so it no longer sails through an anchorage (the survey had 24-57 s overlaps up to 6 m deep). Omitted: none. */
  anchored?: readonly Collider[]
  /** The player's hull as one circle (Q368 review): kept apart from `ships` because a runner in the last 12 m of its pier lane passes it. Omitted: none. */
  player?: Collider
  /** Q650: the player's top speed (m/s; the caller sets it every tick): a train near the player (TUNING.trains.slowNear) slows to it when it is below cruise, so a slow ship (a T4) can come alongside. Omitted: no train slows. */
  slowFor?: number
  /** Q650 review: the train (index) whose speed is held as it is (no easing either way): the one a lock-on, catch-up, ride or uncoupling is running on, whose cinematics were planned at its speed of that moment. Omitted / -1: none. */
  holdTrain?: number
  /** Q793 (Pavel 2026-11-29: "runners (trains) only at docked villages"; src/sim/worldLife.ts `servedVillages`): the villages (indices) whose runner works and where people want to go. A runner at any other village idles at its pier (a trip already under way is finished); with fewer than two served villages no runner leaves. Omitted: every village is served, exactly as before (the simulation draws the same numbers). */
  served?: ReadonlySet<number>
}

/** Metres of extra room asked of the open-water grid (`isOpen`'s `slack`). */
const OPEN_SLACK = 3

/** The biggest collider radius a prop can have (m): tiles within this much of a point are built before it is checked. */
const BIG = 40

export function makeTrainCtx(world: World): TrainCtx {
  return { seed: world.seed, world, tileHash: buildHash([]), tiles: new Map() }
}

/** The metres from a point at which solid things matter to a disc of radius `r`. */
export const checkRadius = (): number => 2.8 + TUNING.trains.sampleStep / 2 + TUNING.trains.clearance

const centresCache = new WeakMap<World, World['villages'][number]['village'][]>()
/** How many built blocks `covered` remembers (one per caller in different places: the runners and the trains). */
const COVERED_BLOCKS = 6
/** Builds the prop tiles within `reach` m of (x, z) (cached; at most 56 are kept). A tile the current call needs is never forgotten to make room for another (Q316 review M3: the 16 oldest tiles could include the ones just built for this very query, which then silently had no colliders); the oldest tiles OUTSIDE the wanted block go. `covered` remembers the last few wanted blocks that are fully built, so several callers in different places each hit the fast path. */
function ensureTiles(ctx: TrainCtx, x: number, z: number, reach: number): void {
  const T = TUNING.props.tile, x0 = Math.floor((x - reach) / T), x1 = Math.floor((x + reach) / T), z0 = Math.floor((z - reach) / T), z1 = Math.floor((z + reach) / T)
  const cv = ctx.covered
  if (cv) for (const b of cv) if (x0 >= b[0] && x1 <= b[1] && z0 >= b[2] && z1 <= b[3]) return // (everything wanted is built: this runs for every sample of every arc)
  let forgot = false
  let centres = centresCache.get(ctx.world)
  if (!centres) { centres = ctx.world.villages.map((v) => v.village); centresCache.set(ctx.world, centres) }
  for (let tx = x0; tx <= x1; tx++)
    for (let tz = z0; tz <= z1; tz++) {
      const k = `${tx},${tz}`
      if (ctx.tiles.has(k)) continue
      if (ctx.tiles.size >= 56) { // forget the oldest 16 tiles that this call does not need
        let n = 0
        for (const [ok, list] of ctx.tiles) {
          const c = ok.indexOf(','), ox = +ok.slice(0, c), oz = +ok.slice(c + 1)
          if (ox >= x0 && ox <= x1 && oz >= z0 && oz <= z1) continue
          removeColliders(ctx.tileHash, list); ctx.tiles.delete(ok)
          if (++n >= 16) break
        }
        forgot = true; ctx.covered = undefined
      }
      const cs = layoutTile(ctx.seed, tx, tz, centres).colliders
      ctx.tiles.set(k, cs)
      addColliders(ctx.tileHash, cs)
    }
  if (!forgot) {
    const list = ctx.covered ?? (ctx.covered = [])
    list.push([x0, x1, z0, z1])
    if (list.length > COVERED_BLOCKS) list.shift()
  }
}

/** Would a disc of radius `r` at (x, z) touch anything solid, leave the world, stand on ground steeper than slopeMax, or lie where `isOpen` says no train may go? */
export function blockedAt(ctx: TrainCtx, x: number, z: number, r: number): boolean {
  const W = TUNING.world, lim = W.size / 2 - W.rimWidth - 20
  if (Math.abs(x) > lim || Math.abs(z) > lim) return true
  if (!isOpen(ctx.seed, x, z, -1, -1, OPEN_SLACK)) return true // (with a few metres more room than `isOpen` itself: a head that grazes the open grid's edge leaves its cars, which cut the corner of a turn, on the wrong side of it)
  const d = 6, K = TUNING.trains
  const h0 = heightAt(ctx.seed, x, z)
  if (Math.hypot(heightAt(ctx.seed, x + d, z) - h0, heightAt(ctx.seed, x, z + d) - h0) / d > K.slopeMax) return true
  ensureTiles(ctx, x, z, r + BIG)
  for (const c of nearby(ctx.world.hash, x, z, r)) if (c.kind !== 'ship' && Math.hypot(c.x - x, c.z - z) < c.r + r) return true
  for (const c of nearby(ctx.tileHash, x, z, r)) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return true
  if (ctx.anchored) for (const c of ctx.anchored) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return true
  return false
}

/** Every solid circle within `reach` m of (x, z): the world's and the props' (for the tests' independent check). */
export function solidsNear(ctx: TrainCtx, x: number, z: number, reach: number): { x: number; z: number; r: number }[] {
  ensureTiles(ctx, x, z, reach + BIG)
  return [...nearby(ctx.world.hash, x, z, reach), ...nearby(ctx.tileHash, x, z, reach)].filter((c) => c.kind !== 'ship')
}

/** Forgets the built tiles (after the tuning the props depend on changes). */
export function resetTrainCtx(ctx: TrainCtx): void { removeColliders(ctx.tileHash, [...ctx.tiles.values()].flat()); ctx.tiles.clear(); ctx.covered = undefined }

let GSEED = 1
const ground = (gx: number, gz: number): number => heightAt(GSEED, gx, gz)
const SOLIDS: Collider[] = []
/** Every solid circle within `reach` m of (x, z) that a vessel's hull can hit (`vessels`: plus the other vessels' circles `ctx.ships`, for the runners): the world's (walls, towers, houses, docks, rifts) and the props' (not ships; not a rock the dune buries, judged by the sand AT THE ROCK like the traders and skiffs, Q722: judged at (x, z), a rock lower on a dune's slope counted as buried and the arcs steered at it). With `mem` (a runner's, `hullReach` its hull's reach from (x, z)) a rock that came out of the sand under the hull stays ignored until the hull is clear of it (collision.ts ignoreBuried, Q681). Fills and returns `out` (default: ONE module array reused by every call: use it before the next call), so the per-tick cost is flat (Q316). */
export function solidsAround(ctx: TrainCtx, x: number, z: number, reach: number, out: Collider[] = SOLIDS, vessels = false, mem?: BuriedMemory, hullReach = 0): Collider[] {
  ensureTiles(ctx, x, z, reach + BIG)
  out.length = 0
  GSEED = ctx.seed
  const solid = (c: Collider): boolean => {
    const b = buried(c, ground, c.x, c.z)
    return mem ? !ignoreBuried(mem, c, b, Math.hypot(c.x - x, c.z - z) < c.r + hullReach) : !b
  }
  for (const c of nearby(ctx.world.hash, x, z, reach)) if (c.kind !== 'ship' && solid(c)) out.push(c)
  for (const c of nearby(ctx.tileHash, x, z, reach)) if (solid(c)) out.push(c)
  if (vessels && ctx.ships) for (const c of ctx.ships) if (Math.abs(c.x - x) <= reach + c.r && Math.abs(c.z - z) <= reach + c.r) out.push(c) // (Q368: runners only)
  return out
}
