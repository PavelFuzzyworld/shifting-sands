// What a train steers round (Q260): EVERY solid thing, from the same data the ships use. A train's `blockedAt(x, z, r)` is true when a disc of radius r at (x, z) would touch anything solid or
// lie where a train may not go: the world's colliders (village walls, towers, houses, docks, the rifts' circles: `World.hash`), the colliders of the props of every tile near it (scattered rocks up to
// 10x and their mounds, palms, an island's spires, mesa faces and giant rocks, a rock village's blocks, a forest's edge trees, a lighthouse's tower: `layoutTile`, built on demand and cached, so far
// trains see exactly what the player would see, not only what is streamed near the ship), and the open-water grid (`isOpen`: islands with their margin, rock villages, forests, rifts, the rim, every
// village's pad and blend, the badlands), plus ground steeper than TUNING.trains.slopeMax. (The first design checked only a margin from a few features and a train drove through a scaled-up rock formation:
// the props' colliders are the thing it missed.) Pure: no engine, no DOM.
import { addColliders, buildHash, nearby, removeColliders, type ColliderHash } from './collision.ts'
import { layoutTile } from './props.ts'
import { isOpen } from './routes.ts'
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
}

/** The biggest collider radius a prop can have (m): tiles within this much of a point are built before it is checked. */
const BIG = 40

export function makeTrainCtx(world: World): TrainCtx {
  return { seed: world.seed, world, tileHash: buildHash([]), tiles: new Map() }
}

/** The metres from a point at which solid things matter to a disc of radius `r`. */
export const checkRadius = (): number => 2.8 + TUNING.trains.sampleStep / 2 + TUNING.trains.clearance

function ensureTiles(ctx: TrainCtx, x: number, z: number, reach: number): void {
  const T = TUNING.props.tile, centres = ctx.world.villages.map((v) => v.village)
  for (let tx = Math.floor((x - reach) / T); tx <= Math.floor((x + reach) / T); tx++)
    for (let tz = Math.floor((z - reach) / T); tz <= Math.floor((z + reach) / T); tz++) {
      const k = `${tx},${tz}`
      if (ctx.tiles.has(k)) continue
      if (ctx.tiles.size >= 56) { // forget the oldest 16 tiles
        let n = 0
        for (const [ok, list] of ctx.tiles) { removeColliders(ctx.tileHash, list); ctx.tiles.delete(ok); if (++n >= 16) break }
      }
      const cs = layoutTile(ctx.seed, tx, tz, centres).colliders
      ctx.tiles.set(k, cs)
      addColliders(ctx.tileHash, cs)
    }
}

/** Would a disc of radius `r` at (x, z) touch anything solid, leave the world, stand on ground steeper than slopeMax, or lie where `isOpen` says no train may go? */
export function blockedAt(ctx: TrainCtx, x: number, z: number, r: number): boolean {
  const W = TUNING.world, lim = W.size / 2 - W.rimWidth - 20
  if (Math.abs(x) > lim || Math.abs(z) > lim) return true
  if (!isOpen(ctx.seed, x, z)) return true
  const d = 6, K = TUNING.trains
  const h0 = heightAt(ctx.seed, x, z)
  if (Math.hypot(heightAt(ctx.seed, x + d, z) - h0, heightAt(ctx.seed, x, z + d) - h0) / d > K.slopeMax) return true
  ensureTiles(ctx, x, z, r + BIG)
  for (const c of nearby(ctx.world.hash, x, z, r)) if (c.kind !== 'ship' && Math.hypot(c.x - x, c.z - z) < c.r + r) return true
  for (const c of nearby(ctx.tileHash, x, z, r)) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return true
  return false
}

/** Every solid circle within `reach` m of (x, z): the world's and the props' (for the tests' independent check). */
export function solidsNear(ctx: TrainCtx, x: number, z: number, reach: number): { x: number; z: number; r: number }[] {
  ensureTiles(ctx, x, z, reach + BIG)
  return [...nearby(ctx.world.hash, x, z, reach), ...nearby(ctx.tileHash, x, z, reach)].filter((c) => c.kind !== 'ship')
}

/** Forgets the built tiles (after the tuning the props depend on changes). */
export function resetTrainCtx(ctx: TrainCtx): void { removeColliders(ctx.tileHash, [...ctx.tiles.values()].flat()); ctx.tiles.clear() }

/** Would a disc of radius `r` at (x, z) touch a PROP's collider (rocks, palms, spires, mesa faces, rock-village blocks, forest edge trees, lighthouse towers)? Only the props: the runners start inside a village's own area, where `blockedAt` would say no. */
export function propBlockedAt(ctx: TrainCtx, x: number, z: number, r: number): boolean {
  ensureTiles(ctx, x, z, r + BIG)
  for (const c of nearby(ctx.tileHash, x, z, r)) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return true
  return false
}
