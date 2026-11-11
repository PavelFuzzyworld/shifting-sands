// Biome props (M2 slice 3): rocks, palms, grass and ground patches scattered over the world, laid out per square tile from the
// seed and streamed with the ship. Pure: no engine, no DOM. The view only places models (render/propSets.ts); the physics
// only reads the circle colliders of the solid ones (rocks, palm trunks), which live in the tile's own hash layered over the villages'.
//
// Layout of one tile (`layoutTile`): for each kind of prop, candidate points are thrown uniformly over the tile in as many as
// the densest biome wants, and each is kept with the probability (biome weights at the point x that biome's density) / (densest
// density), so the density follows the smooth biome blend. A kept point is dropped if it is too close to a village, on the rim
// ramp, or touches an earlier prop of its tile (Poisson-disc style dart throwing: no two props overlap). A prop's centre stays
// inside its tile by its own radius, so two props of neighbouring tiles can never overlap either: every tile can be laid out
// alone, in any order, from the seed and its tile coordinates only.
import { BIOMES, biomeWeightsAt } from './biomes.ts'
import { addColliders, buildHash, removeColliders, type Collider, type ColliderHash } from './collision.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { applyFelled } from './trees.ts'
import { stream } from './rng.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import type { Placed } from './village.ts'

/** Order matters: it is the order of every `TUNING.props.density*` array and the order kinds claim space in (big things first, grass fills in last). */
export const PROP_KINDS = ['rocksSand', 'rocks', 'palm', 'grass', 'patchSand', 'patchGrass'] as const
export type PropKind = (typeof PROP_KINDS)[number]

const MODELS: Readonly<Record<PropKind, readonly string[]>> = {
  rocksSand: ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'],
  rocks: ['rocks-a', 'rocks-b', 'rocks-c'],
  palm: ['palm-straight', 'palm-bend', 'palm-detailed-straight', 'palm-detailed-bend'],
  grass: ['grass', 'grass-plant', 'grass-patch'],
  patchSand: ['patch-sand', 'patch-sand-foliage'],
  patchGrass: ['patch-grass', 'patch-grass-foliage'],
}
/** Placement order: large first. */
const ORDER: readonly PropKind[] = ['rocks', 'rocksSand', 'palm', 'patchSand', 'patchGrass', 'grass']

/** Every model a prop can be (the view loads these). */
export const PROP_MODELS: readonly string[] = [...new Set(PROP_KINDS.flatMap((k) => MODELS[k]))]

export interface PropPlacement extends Placed {
  kind: PropKind
}

export interface PropTile {
  key: string
  tx: number
  tz: number
  props: PropPlacement[]
  colliders: Collider[]
  /** The prop each collider belongs to (same order and length as `colliders`). */
  solidProps: PropPlacement[]
}

/** Radius (m) of the circle a prop keeps to itself: no two props' circles overlap. Half the larger side of the model's box. */
export function spacingRadius(model: string): number {
  const f = MODEL_FOOTPRINTS[model]!
  return Math.max(f.size[0], f.size[2]) / 2
}

/** The solid part of a model as a circle: radius and offset along the model's X axis (a bent palm's trunk is not at the middle of its box), or undefined for what the ship sails over (grass, patches). */
export function solidPart(model: string): { r: number; ox: number } | undefined {
  const f = MODEL_FOOTPRINTS[model]!
  if (model.startsWith('rocks-')) return { r: 0.36 * (f.size[0] + f.size[2]) / 2, ox: 0 }
  if (model.startsWith('palm-')) return { r: 0.55, ox: -(f.min[0] + f.max[0]) / 2 } // the model's own origin is the trunk's foot; the catalog centres the box
  return undefined
}

const densities = (): readonly (readonly number[])[] => [TUNING.props.densityDunes, TUNING.props.densityFlats, TUNING.props.densityBadlands, TUNING.props.densityGreen]
/** Expected number of `kind` per tile at a point's biome mix (exposed for tests and the debug line). */
export function densityAt(seed: number, x: number, z: number, kind: PropKind): number {
  const w = biomeWeightsAt(seed, x, z)
  const d = densities(), k = PROP_KINDS.indexOf(kind)
  let sum = 0
  for (let b = 0; b < BIOMES.length; b++) sum += w[b]! * (d[b]![k] ?? 0)
  return sum
}

const tileKey = (tx: number, tz: number): string => `${tx},${tz}`

/** Is (x, z) with radius `r` free of villages (their flat pad and its blend) and of the rim ramp? */
export function isClear(x: number, z: number, r: number, centres: readonly { cx: number; cz: number }[]): boolean {
  const W = TUNING.world, V = TUNING.village
  if (Math.max(Math.abs(x), Math.abs(z)) + r > W.size / 2 - W.rimWidth) return false
  const keep = V.padRadius + V.padBlend + r
  for (const c of centres) if (Math.hypot(c.cx - x, c.cz - z) < keep) return false
  return true
}

/** The props of tile (tx, tz): deterministic from the seed and the tile only (and the TUNING values read here). `centres` are the villages' centres. */
export function layoutTile(seed: number, tx: number, tz: number, centres: readonly { cx: number; cz: number }[]): PropTile {
  const T = TUNING.props.tile
  const x0 = tx * T, z0 = tz * T
  const rng = stream(seed, `props:${tx},${tz}`)
  const d = densities()
  const props: PropPlacement[] = []
  const colliders: Collider[] = []
  const solidProps: PropPlacement[] = []
  const taken: { x: number; z: number; r: number }[] = []
  const w = [0, 0, 0, 0]
  for (const kind of ORDER) {
    const ki = PROP_KINDS.indexOf(kind)
    const dmax = Math.max(...d.map((row) => row[ki] ?? 0))
    if (dmax <= 0) continue
    const models = MODELS[kind]
    const n = Math.floor(dmax + rng())
    for (let i = 0; i < n; i++) {
      // Every random number is drawn whether or not the point is kept, so one rejection never shifts the rest.
      const model = models[Math.floor(rng() * models.length)]!
      const u = rng(), v = rng(), pick = rng(), yaw = rng() * Math.PI * 2
      const r = spacingRadius(model)
      if (r * 2 >= T) continue
      const x = x0 + r + u * (T - 2 * r), z = z0 + r + v * (T - 2 * r)
      biomeWeightsAt(seed, x, z, w)
      let dens = 0
      for (let b = 0; b < BIOMES.length; b++) dens += w[b]! * (d[b]![ki] ?? 0)
      if (pick * dmax >= dens) continue
      if (!isClear(x, z, r, centres)) continue
      if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) continue
      taken.push({ x, z, r })
      // On the ground: rocks sink a little into the lowest point of their footprint; palms, grass and patches sit on the ground under their middle.
      const solid = solidPart(model)
      const y = kind === 'rocks' || kind === 'rocksSand'
        ? Math.min(heightAt(seed, x, z), heightAt(seed, x + r * 0.6, z), heightAt(seed, x - r * 0.6, z), heightAt(seed, x, z + r * 0.6), heightAt(seed, x, z - r * 0.6)) - 0.15
        : heightAt(seed, x, z) + (kind === 'patchSand' || kind === 'patchGrass' ? 0.04 : 0)
      const placed: PropPlacement = { model, x, y, z, yaw, kind }
      props.push(placed)
      if (solid) {
        solidProps.push(placed)
        // Model +X points to world (cos yaw, -sin yaw).
        colliders.push({ x: x + solid.ox * Math.cos(yaw), z: z - solid.ox * Math.sin(yaw), r: solid.r, kind: kind === 'palm' ? 'palm' : 'rock' })
      }
    }
  }
  return { key: tileKey(tx, tz), tx, tz, props, colliders, solidProps }
}

/** The tiles alive around the ship and the colliders of their solid props. */
export interface PropStream {
  seed: number
  centres: readonly { cx: number; cz: number }[]
  tiles: Map<string, PropTile>
  /** Colliders of all live tiles, layered over the villages' with `layered` (collision.ts). */
  hash: ColliderHash
}

export const newPropStream = (seed: number, centres: readonly { cx: number; cz: number }[]): PropStream => ({ seed, centres, tiles: new Map(), hash: buildHash([]) })

/** Metres from (x, z) to the nearest point of a tile's square. */
function tileDistance(tx: number, tz: number, x: number, z: number): number {
  const T = TUNING.props.tile
  const dx = Math.max(tx * T - x, 0, x - (tx + 1) * T), dz = Math.max(tz * T - z, 0, z - (tz + 1) * T)
  return Math.hypot(dx, dz)
}

/** Tiles beyond the rim ramp hold nothing: skip them. */
function tileInWorld(tx: number, tz: number): boolean {
  const T = TUNING.props.tile, lim = TUNING.world.size / 2 - TUNING.world.rimWidth
  return tx * T < lim && (tx + 1) * T > -lim && tz * T < lim && (tz + 1) * T > -lim
}

/**
 * Brings the stream up to date for a ship at (x, z): releases the tiles beyond releaseRange, builds the missing tiles within
 * loadRange nearest first, at most `budget` of them (default tilesPerFrame; pass Infinity to build them all at once, e.g. at a
 * scene start). Palms in `felled` (trees.ts) are left out of a built tile (no prop, no collider). Returns what changed so the view can build or destroy its instances.
 */
export function updatePropStream(st: PropStream, x: number, z: number, budget = TUNING.props.tilesPerFrame, felled?: ReadonlyMap<string, number>): { built: PropTile[]; released: PropTile[] } {
  const P = TUNING.props, T = P.tile
  const released: PropTile[] = []
  for (const [k, t] of st.tiles)
    if (tileDistance(t.tx, t.tz, x, z) >= Math.max(P.releaseRange, P.loadRange + P.tile)) {
      st.tiles.delete(k)
      removeColliders(st.hash, t.colliders)
      released.push(t)
    }
  const want: { tx: number; tz: number; d: number }[] = []
  for (let tx = Math.floor((x - P.loadRange) / T); tx <= Math.floor((x + P.loadRange) / T); tx++)
    for (let tz = Math.floor((z - P.loadRange) / T); tz <= Math.floor((z + P.loadRange) / T); tz++) {
      if (st.tiles.has(tileKey(tx, tz)) || !tileInWorld(tx, tz)) continue
      const d = tileDistance(tx, tz, x, z)
      if (d < P.loadRange) want.push({ tx, tz, d })
    }
  want.sort((a, b) => a.d - b.d)
  const built: PropTile[] = []
  for (const w of want.slice(0, budget)) {
    const t = layoutTile(st.seed, w.tx, w.tz, st.centres)
    if (felled?.size) applyFelled(t, felled)
    st.tiles.set(t.key, t)
    addColliders(st.hash, t.colliders)
    built.push(t)
  }
  return { built, released }
}

/** Drops every tile (a scene change or a tuning rebuild); returns them so the view can destroy its instances. */
export function clearPropStream(st: PropStream): PropTile[] {
  const all = [...st.tiles.values()]
  st.tiles.clear()
  for (const t of all) removeColliders(st.hash, t.colliders)
  return all
}
