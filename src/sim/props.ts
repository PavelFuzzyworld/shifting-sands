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
import { CAMP_MODELS, getIslands, spacing as modelSpacing, islandKeepOut, islandPropsInTile, KIT_DECOR_MODELS, KIT_ROCK_MODELS, KIT_TREE_MODELS, MESA_MODELS, rockFootRadius, SPIRE_CACTUS_MODELS, WOODED_DECOR_MODELS, type Island, type IslandProp } from './islands.ts'
import { riftNear } from './rifts.ts'
import type { StreamAnchor } from './viewFocus.ts' // (Q818: a point the stream loads round; `solid` = the ship, a far view anchor is view-only)
import { ARENA_MODELS, FOREST_MODELS, MARINA_MODELS, RACE_MODELS } from './kenneyPacks.ts'
import { forestNear, forestPropsInTile } from './forests.ts'
import { outcropNear, outcropPropsInTile } from './outcrops.ts'
import { marinaNear, marinaPropsInTile } from './marinas.ts'
import { courseNear, courseSegments, inCourse } from './raceCourses.ts'
import { LIGHTHOUSE_FIRE, LIGHTHOUSE_PIECES, lighthousePropsInTile, mesaTowers, outcropTowers, underFallen, underMesaTower, underTower } from './lighthouses.ts'
import { MODEL_CIRCLES, MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { PATCH_HEIGHT, moundBigRadius, moundOf } from './mounds.ts'
import { getRoutes, inLane, laneSegments } from './routes.ts'
import { strandedSites } from './stranded.ts'
import { edithSite, inEdithBowl } from './edith.ts'
import { applyFelled } from './trees.ts'
import { hashString, stream } from './rng.ts'
import { groundFloorAt, heightAtRest, plainDunes } from './terrain.ts'
import { TUNING } from './tuning.ts'
import type { Placed } from './village.ts'

/** Order matters: it is the order of every `TUNING.props.density*` array and the order kinds claim space in (big things first, grass fills in last). The last four (Q241, Nature Kit: bare boulders and spires, decoration, the camp's solid tent and logs, the mesa's cliff cubes, waterfall panels and river tiles) are island-only: no density, never scattered (not in `ORDER`); a kit TREE is a `palm` (breakable, regrows) with a scale, see `solidPart`. */
export const PROP_KINDS = ['rocksSand', 'rocks', 'palm', 'grass', 'patchSand', 'patchGrass', 'kitRock', 'kitDecor', 'kitSolid', 'kitCliff', 'arena', 'forest', 'lighthouse', 'marina'] as const
export type PropKind = (typeof PROP_KINDS)[number]

const MODELS: Readonly<Record<PropKind, readonly string[]>> = {
  // Both rock kinds draw the desert-coloured models (the grey ones look wrong in the desert, Pavel 2026-11-11); `rocks` is the badlands' kind.
  rocksSand: ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'],
  rocks: ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'],
  palm: ['palm-straight', 'palm-bend', 'palm-detailed-straight', 'palm-detailed-bend'],
  grass: ['grass', 'grass-plant', 'grass-patch'],
  patchSand: ['patch-sand', 'patch-sand-foliage'],
  patchGrass: ['patch-grass', 'patch-grass-foliage'],
  kitRock: KIT_ROCK_MODELS,
  kitDecor: [...KIT_DECOR_MODELS, ...WOODED_DECOR_MODELS, CAMP_MODELS.fire, CAMP_MODELS.fence, ...SPIRE_CACTUS_MODELS, MESA_MODELS.crops].filter((m, i, a) => a.indexOf(m) === i),
  kitSolid: [CAMP_MODELS.tent, CAMP_MODELS.logs, MESA_MODELS.statue],
  // Q286 / Q289: the Mini Arena and Mini Forest packs (own folders arena/ and forest/): outcrop and forest props only (exact y, no density, never scattered)
  arena: ARENA_MODELS,
  forest: FOREST_MODELS,
  // Q268: a lighthouse's tower pieces (pirate kit, top-level folder): exact y, never scattered
  lighthouse: [...LIGHTHOUSE_PIECES, LIGHTHOUSE_FIRE],
  // Q238: a houseboat village's pieces (marinas.ts): exact y, their own circles, never scattered
  marina: MARINA_MODELS,
  kitCliff: [MESA_MODELS.block, MESA_MODELS.face, MESA_MODELS.faceStone, MESA_MODELS.wall, MESA_MODELS.wallStone, MESA_MODELS.fall, MESA_MODELS.fallTop, MESA_MODELS.cave, MESA_MODELS.caveStone, MESA_MODELS.steps, MESA_MODELS.river, MESA_MODELS.pool, MESA_MODELS.rock, MESA_MODELS.stoneA],
}
/** Placement order: large first. */
const ORDER: readonly PropKind[] = ['rocks', 'rocksSand', 'palm', 'patchSand', 'patchGrass', 'grass']

/** Every model a prop can be (the view loads these). */
/** The stump every tree carries hidden beneath it and shows once the tree is felled (Q272). */
export const STUMP_MODEL = 'nature-stump_round'
/** The stranded travellers' camp props (Q274 slice 3, stranded.ts campOf): the view must load them. */
const CAMP_PROP_MODELS = ['nature-campfire_stones', 'flag-pennant', 'boat-row-small'] as const
export const PROP_MODELS: readonly string[] = [...new Set([...PROP_KINDS.filter((k) => k !== 'arena' && k !== 'forest' && k !== 'marina').flatMap((k) => MODELS[k]), ...KIT_TREE_MODELS, STUMP_MODEL, ...CAMP_PROP_MODELS])]

/** The Mini Arena (Q286) and Mini Forest (Q289) models in their own folders: the view loads them too (kept apart from PROP_MODELS, which are the models of the top-level folder, so tests of the shipped files by folder hold). */
export const PACK_PROP_MODELS: readonly string[] = [...ARENA_MODELS, ...FOREST_MODELS, ...MARINA_MODELS, ...RACE_MODELS] // (Q239: and the race gates, which are not props but dynamic objects (src/render/raceGates.ts, only for the race in progress), src/render/raceGates.ts; Q238: and a houseboat village's pieces: the Watercraft Pack's houseboats and buoy, the platforms, flag, crates and the spear torch)

export interface PropPlacement extends Placed {
  kind: PropKind
  /** A big rock (Q228): how many tiers of sand patches it stands on, and the world height of the top of its mound (the rock's own y is a little below it). */
  moundLayers?: number
  /** How many patch instances that mound has in `PropTile.mounds` (the bottom tier is three patches). */
  moundPatches?: number
  moundTop?: number
}

export interface PropTile {
  key: string
  tx: number
  tz: number
  props: PropPlacement[]
  /** The sand patches of the big rocks' mounds (Q228), bottom layer first per rock: decoration only (the rock's collider covers them), drawn with `props`. */
  mounds: PropPlacement[]
  colliders: Collider[]
  /** The prop each collider belongs to (same order and length as `colliders`). */
  solidProps: PropPlacement[]
  /** Q272: each tree's stump (tree prop -> stump prop). Not in `props` (so nothing counts it as a prop); drawn with them, built `hidden`; `fell` / `applyFelled` (trees.ts) reveal it. */
  stumps: Map<PropPlacement, PropPlacement>
  /** Q473: the stumps of the forests' fellable trees, made ready but NOT in `stumps` (hundreds of hidden instances a tile would double the tile's instance count): `fell` / `applyFelled` move a stump to `stumps` when its tree goes down, and the view draws them as the tile's small `revealed` set. */
  lazyStumps: Map<PropPlacement, PropPlacement>
  /** Q473: the lazy stumps that have been revealed (also in `stumps`): the view draws them as one small set of their own, so a felled forest tree never rebuilds the tile's big set. */
  revealed: PropPlacement[]
  /** Q818: are this tile's colliders in the stream's hash? A tile that only a far view anchor (a camera looking at a far place) keeps alive is view-only (false): nothing steers by it. Laid out solid; `updatePropStreamAt` sets it. */
  solid: boolean
}

/** Radius (m) of the circle a prop keeps to itself: no two props' circles overlap. Half the larger side of the model's box (a kit boulder's or tent's fitted circles may reach a little further: see `spacing` in islands.ts). */
export function spacingRadius(model: string): number {
  return modelSpacing(model)
}

/** The circles of a solid kit model's footprint (Q265) for a prop at (x, z) with this yaw and scale: fitted to the mesh's ground silhouette offline (MODEL_CIRCLES in modelFootprints.ts), not one circle round the box's middle. Undefined for a model without a fitted set. */
export function footprintCircles(model: string, x: number, z: number, yaw: number, scale = 1): { x: number; z: number; r: number }[] | undefined {
  const cs = MODEL_CIRCLES[model]
  if (!cs) return undefined
  const c = Math.cos(yaw), s = Math.sin(yaw) // model +X is world (cos yaw, -sin yaw), +Z is (sin yaw, cos yaw)
  return cs.map(([mx, mz, r]) => ({ x: x + (mx * c + mz * s) * scale, z: z + (-mx * s + mz * c) * scale, r: r * scale }))
}

/** The solid part of a model as a circle: radius and offset along the model's X axis (a bent palm's trunk is not at the middle of its box), or undefined for what the ship sails over (grass, patches). */
export function solidPart(model: string, scale = 1): { r: number; ox: number } | undefined {
  const f = MODEL_FOOTPRINTS[model]!
  if (model.startsWith('nature-tree_')) return { r: TUNING.islands.kitTreeSolid * scale, ox: -(f.min[0] + f.max[0]) / 2 } // Q241: a thin trunk (radius x scale), at the model's origin like the pirate palms
  if (model.startsWith('nature-rock_')) return { r: TUNING.islands.kitRockSolid * (f.size[0] + f.size[2]) / 2 * scale, ox: 0 } // Q241: a bare boulder: one circle of the mean side x kitRockSolid x scale
  if (model.startsWith('nature-tent_') || model.startsWith('nature-log_') || model.startsWith('nature-statue_')) return { r: TUNING.islands.kitCampSolid * (f.size[0] + f.size[2]) / 2 * scale, ox: 0 } // Q241 stage 2: the camp's tent and log stack and the mesa's obelisk, one circle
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

/** The lowest ground FLOOR (Q681: the lowest the drifting dunes ever leave it, `groundFloorAt`) under a mound whose bottom patch reaches `F` metres from (x, z): the middle, 8 points at 0.5 F, 12 at 0.75 F and 16 at 0.97 F (the outline is irregular, between 0.6 F and F; probing past a short side only buries the patch more). */
export function moundGround(seed: number, x: number, z: number, F: number): number {
  let g = groundFloorAt(seed, x, z)
  for (let a = 0; a < 8; a++) g = Math.min(g, groundFloorAt(seed, x + Math.cos(a * Math.PI / 4) * 0.5 * F, z + Math.sin(a * Math.PI / 4) * 0.5 * F))
  for (let a = 0; a < 12; a++) g = Math.min(g, groundFloorAt(seed, x + Math.cos(a * Math.PI / 6) * 0.75 * F, z + Math.sin(a * Math.PI / 6) * 0.75 * F))
  for (let a = 0; a < 16; a++) g = Math.min(g, groundFloorAt(seed, x + Math.cos(a * Math.PI / 8) * 0.97 * F, z + Math.sin(a * Math.PI / 8) * 0.97 * F))
  return g
}

export const tileKey = (tx: number, tz: number): string => `${tx},${tz}`

/** Is (x, z) with radius `r` free of villages (their flat pad and its blend), of the rim ramp and (given the seed) of the rifts? */
export function isClear(x: number, z: number, r: number, centres: readonly { cx: number; cz: number; padExtra?: number }[], islands: readonly Island[] = [], seed?: number): boolean {
  const W = TUNING.world, V = TUNING.village
  if (Math.max(Math.abs(x), Math.abs(z)) + r > W.size / 2 - W.rimWidth) return false
  if (seed !== undefined && riftNear(seed, x, z, r + 2)) return false // not in a rift (Q258) or on its lip
  if (seed !== undefined && outcropNear(seed, x, z, r + 2)) return false // not on a rock village (Q286)
  if (seed !== undefined && forestNear(seed, x, z, r + 2)) return false // not in a forest (Q289)
  if (seed !== undefined && marinaNear(seed, x, z, r + 2)) return false // not in a houseboat village (Q238)
  const keep = V.padRadius + V.padBlend + r
  for (const c of centres) if (Math.hypot(c.cx - x, c.cz - z) < keep + (c.padExtra ?? 0)) return false
  for (const i of islands) {
    if (Math.hypot(i.x - x, i.z - z) < islandKeepOut(i) + r) return false // the islands lay out their own props
    // the island scenes start 70 m off the plateau on the approach side (islandSpot in world.ts): keep a big rock from standing on it
    if (Math.hypot(i.x + Math.cos(i.approach) * (i.radius + 70) - x, i.z + Math.sin(i.approach) * (i.radius + 70) - z) < 25 + r) return false
  }
  return true
}

/** The props of tile (tx, tz): deterministic from the seed and the tile only (and the TUNING values read here). `centres` are the villages' centres. */
export function layoutTile(seed: number, tx: number, tz: number, centres: readonly { cx: number; cz: number }[]): PropTile {
  const T = TUNING.props.tile
  const x0 = tx * T, z0 = tz * T
  const rng = stream(seed, `props:${tx},${tz}`)
  const d = densities()
  const props: PropPlacement[] = []
  const mounds: PropPlacement[] = []
  const colliders: Collider[] = []
  const solidProps: PropPlacement[] = []
  const stumps = new Map<PropPlacement, PropPlacement>()
  const lazyStumps = new Map<PropPlacement, PropPlacement>()
  const taken: { x: number; z: number; r: number }[] = []
  const w = [0, 0, 0, 0]
  const edith = plainDunes() ? undefined : edithSite(seed) // Q715: nothing is scattered in Edith's bowl (her swell would leave it hanging over the sand)
  const camps = plainDunes() ? [] : strandedSites(seed) // Q274: a camp's clearing has no scattered rock or palm; its props are laid out below
  const islands = plainDunes() ? [] : getIslands(seed) // a scene's plain-dunes override has no islands (heightAt skips them too)
  // Trade-ship lanes (Q213): no rocks or palms scattered within laneHalf + their own radius of a route (islands are kept clear of by the route itself; the village berths lie on flat, prop-free pads).
  const lanes = plainDunes() ? [] : laneSegments(getRoutes(seed), x0, z0, x0 + T, z0 + T, TUNING.traffic.laneHalf + 100)
  // Q239: a race course's corridor stays open too (no solid scatter within `corridor` + the prop's radius of its legs; grass and patches keep off its marks' spots only); none while the courses are placed (raceCourses.ts withoutCourses)
  const courseSegs = plainDunes() ? [] : courseSegments(seed, x0, z0, x0 + T, z0 + T, TUNING.races.corridor + 100)
  /** Puts a prop on the ground and, if it is solid, its collider (shared by the scatter and the islands' own props). */
  /** `ip` (an island's own prop) may carry a `y` (the model's bottom, exact: the mesa's cubes and what stands on its tiers; no collider of its own then) and ready-made `circles` with their `top` and `group`. */
  const commit = (model: string, kind: PropKind, x: number, z: number, yaw: number, scale?: number, ip?: IslandProp): void => {
    const k = scale ?? 1, r = spacingRadius(model) * k
    const solid = ip?.y !== undefined ? undefined : solidPart(model, k)
    const bury = model.startsWith('nature-') ? TUNING.islands.kitBury * k : 0 // every kit model has a 0.05 base plate below y = 0
    // Model +X points to world (cos yaw, -sin yaw); a palm's trunk foot is at `ox` along it.
    const fx = solid ? x + solid.ox * Math.cos(yaw) * k : x, fz = solid ? z - solid.ox * Math.sin(yaw) * k : z
    const rest = (cx: number, cz: number): number => heightAtRest(seed, cx, cz) // (Q681 slice 4: the light props are laid out on the ground at rest; the view lifts them onto the live sand, main.ts rideSand)
    const low = (cx: number, cz: number, q: number): number => Math.min(rest(cx, cz), rest(cx + q, cz), rest(cx - q, cz), rest(cx, cz + q), rest(cx, cz - q))
    // Q681 (Pavel 2026-11-25: "rocks only" get buried): rocks stand on the ground's FLOOR, the lowest the drifting dunes ever leave it, so a passing crest buries them and a trough uncovers them; everything else (palms, grass, patches, decoration) is laid out on the ground at rest (slice 4) and rides the live surface: the view lifts it by the sand's change there (main.ts rideSand).
    const floor = (cx: number, cz: number): number => groundFloorAt(seed, cx, cz)
    const lowFloor = (cx: number, cz: number, q: number): number => Math.min(floor(cx, cz), floor(cx + q, cz), floor(cx - q, cz), floor(cx, cz + q), floor(cx, cz - q))
    // On the ground (the drawn mesh is the exact height sampled every 2 m and interpolated, so on a crest it lies a little below heightAt):
    // rocks sink into the lowest point of their footprint, a palm's foot into the lowest point within half a metre of the trunk (-9 cm), grass
    // and patches into the lowest point within their own footprint (at most a metre) but never more than 40 % of their height below the ground under their middle (a sunk-in tuft would vanish; a patch on a slope hangs over its downhill side instead).
    const tall = MODEL_FOOTPRINTS[model]!.size[1] * k
    const y = ip?.y ?? (kind === 'rocks' || kind === 'rocksSand' ? Math.max(lowFloor(x, z, Math.min(r * 0.6, 6)) - 0.15 * k, floor(x, z) - 0.3 * tall) // big rocks: a bounded probe, and never sunk more than 30 % of their height (into the floor)
      : kind === 'kitRock' || kind === 'kitSolid' ? Math.max(lowFloor(x, z, Math.min(r * 0.6, 6)) - bury, floor(x, z) - 0.3 * tall) // a kit boulder stands bare on the plateau (no mound), its base plate buried
      : kind === 'kitDecor' ? Math.max(low(x, z, Math.min(1, r * 0.5)) - 0.02 - bury, rest(x, z) - 0.4 * tall)
      : kind === 'palm' ? low(fx, fz, 0.5) - Math.max(0.09, bury) // a kit tree's buried base plate (0.05 x scale) already sinks it more than the crest guard
      : Math.max(low(x, z, Math.min(1, r * 0.5)) + (kind === 'grass' ? -0.03 : 0.02), rest(x, z) - 0.4 * tall))
    const placed: PropPlacement = scale ? { model, x, y, z, yaw, kind, scale } : { model, x, y, z, yaw, kind }
    if (ip?.tilt) placed.tilt = ip.tilt // (Q785: a piece lying on its side)
    const sandRock = kind === 'rocks' || kind === 'rocksSand'
    let yb = 0 // the bottom patches' base (world y), set with the mound
    if (scale && sandRock) { // Q228 (only the sand rocks get a mound; kit boulders stand bare): the rock stands on a mound of sand patches
      const m = moundOf(model, scale), P = TUNING.props, s0 = m.layers[0]!.scale
      // The bottom patch sits on the lowest ground of its whole footprint (`moundGround`: the middle and rings of 8, 12 and 16 directions out to its outline's radius, no cap) and is buried a little, so no air shows under its rim.
      yb = moundGround(seed, x, z, moundBigRadius(s0)) - P.moundBury * PATCH_HEIGHT * s0
      for (const l of m.layers) mounds.push({ model: l.model, x: x + l.dx, y: yb + l.dy, z: z + l.dz, yaw: l.yaw, kind: 'patchSand', scale: l.scale })
      placed.moundLayers = m.tiers
      placed.moundPatches = m.layers.length
      placed.moundTop = yb + m.height
      placed.y = Math.max(y, placed.moundTop - 0.5 * m.lastStep) // on the top platform, a little sunk in it (never lower than on bare ground)
    }
    props.push(placed)
    if (ip?.circles && ip.fellable) { // Q473: a forest tree: its trunk circle is a 'palm' collider (felled by a fast ship, regrows) and leaves a stump
      const c = ip.circles[0]!
      solidProps.push(placed)
      colliders.push({ x: c.x, z: c.z, r: c.r, kind: 'palm', ...(ip.top !== undefined ? { top: ip.top } : {}), ...(ip.occludes ? { occludes: true } : {}) })
      lazyStumps.set(placed, { model: STUMP_MODEL, x: c.x, y: placed.y, z: c.z, yaw, kind: 'kitDecor', scale: k * TUNING.forests.stumpScale })
    } else if (ip?.circles) { // the mesa's face circles (islands.ts): ready-made, all as high as the mesa's top, one group
      for (const c of ip.circles) { solidProps.push(placed); colliders.push({ x: c.x, z: c.z, r: c.r, kind: 'rock', top: ip.top, group: ip.group, occludes: ip.occludes ?? true }) } // (the mesa's face circles pull the camera in; a forest's small solids say `occludes: false`)
    } else if (solid) {
      const group = hashString(`${model},${x},${z}`)
      if (scale && sandRock) // a big rock: the circles that hug its mound's outline (mounds.ts), all as high as the rock's top
        // Q681: the mound's circles are fitted against the REST ground (the mound standing moundVisible above the sand as the world was made: Pavel 2026-11-14, "a mound sunk in a dune stops nothing"), and a circle over the mound alone has the mound's own top there (`MoundCircle.top`), so sand drifting over that mound lets the ship over it (`buried`) while the rock's circles (as high as the rock) always stop it. Mound a trough uncovers that was under the sand at rest has no circle: the ship slides over those low patches.
        for (const c of moundOf(model, scale).circlesFor(yaw, ip ? undefined : { base: yb, ground: (dx, dz) => heightAtRest(seed, x + dx, z + dz), margin: TUNING.props.moundVisible, key: `${x},${z},${TUNING.props.moundVisible}` })) { solidProps.push(placed); colliders.push({ x: x + c.x, z: z + c.z, r: c.r, kind: 'rock', top: c.top !== undefined ? Math.min(yb + c.top, placed.y + tall) : placed.y + tall, group }) }
      else if (kind === 'kitRock' || kind === 'kitSolid') { // a bare kit boulder / spire or the camp's tent: the circles fitted to its mesh (Q265), all as high as its top, one group
        for (const c of footprintCircles(model, x, z, yaw, k) ?? [{ x: fx, z: fz, r: solid.r }]) { solidProps.push(placed); colliders.push({ x: c.x, z: c.z, r: c.r, kind: 'rock', top: placed.y + tall, group }) }
      } else {
        solidProps.push(placed)
        colliders.push({ x: fx, z: fz, r: solid.r, kind: kind === 'palm' ? 'palm' : 'rock' })
        if (kind === 'palm') { // Q272: the stump the tree leaves when it is felled: at its foot, hidden while the tree stands
          const stump: PropPlacement = { model: STUMP_MODEL, x: fx, y: placed.y, z: fz, yaw, kind: 'kitDecor', scale: scale ? k * TUNING.trees.stumpScale : TUNING.trees.stumpScalePalm, hidden: true }
          stumps.set(placed, stump)
        }
      }
    }
  }
  for (const kind of ORDER) {
    const ki = PROP_KINDS.indexOf(kind)
    const dmax = Math.max(...d.map((row) => row[ki] ?? 0))
    if (dmax <= 0) continue
    const models = MODELS[kind]
    const n = Math.floor(dmax + rng())
    for (let i = 0; i < n; i++) {
      // Every random number is drawn whether or not the point is kept, so one rejection never shifts the rest.
      const model = models[Math.floor(rng() * models.length)]!
      const u = rng(), v = rng(), pick = rng(), yaw = rng() * Math.PI * 2, big = TUNING.props.rockScaleMin + rng() * (TUNING.props.rockScaleMax - TUNING.props.rockScaleMin)
      const scale = kind === 'rocks' || kind === 'rocksSand' ? big : undefined // rocks are only ever large
      const r = scale ? rockFootRadius(model, scale) : spacingRadius(model) // a big rock claims its collider, which covers its mound: the whole mound stays inside the tile and clear of its neighbours (Q228)
      if (r * 2 >= T) continue
      const x = x0 + r + u * (T - 2 * r), z = z0 + r + v * (T - 2 * r)
      biomeWeightsAt(seed, x, z, w)
      let dens = 0
      for (let b = 0; b < BIOMES.length; b++) dens += w[b]! * (d[b]![ki] ?? 0)
      if (pick * dmax >= dens) continue
      if (!isClear(x, z, r, centres, islands, plainDunes() ? undefined : seed)) continue
      if (lanes.length && kind !== 'grass' && !kind.startsWith('patch') && inLane(lanes, x, z, r)) continue // a lane stays open for the ships (grass and patches are not solid: they stay)
      if (courseSegs.length && kind !== 'grass' && !kind.startsWith('patch') && inCourse(courseSegs, x, z, r)) continue // (a course's corridor stays open for the racers)
      if (courseSegs.length && courseNear(seed, x, z, r)) continue // (nothing grows at a gate's spot)
      if (camps.length && kind !== 'grass' && !kind.startsWith('patch') && camps.some((c) => Math.hypot(c.x - x, c.z - z) < TUNING.stranded.clearing + r)) continue // a stranded traveller's camp (grass and patches are not solid: they stay)
      if (inEdithBowl(edith, x, z, r)) continue
      if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) continue
      taken.push({ x, z, r })
      commit(model, kind, x, z, yaw, scale)
    }
  }
  // The islands' own props whose tile this is (clamped inside it, clear of each other; the scatter keeps out of the islands).
  if (!plainDunes()) { const mesaTs = mesaTowers(seed); for (const p of islandPropsInTile(seed, tx, tz)) if (!underMesaTower(mesaTs, p) && !underFallen(seed, p)) commit(p.model, p.kind, p.x, p.z, p.yaw, p.scale, p) }
  // The rock villages' (Q286), the forests' (Q289), the lighthouses' (Q268), and the houseboat villages' (Q238) own props: exact y, their own circles, like the mesa's.
  if (!plainDunes()) { const towers = outcropTowers(seed); for (const p of [...outcropPropsInTile(seed, tx, tz).filter((q) => !underTower(towers, q)), ...forestPropsInTile(seed, tx, tz), ...lighthousePropsInTile(seed, tx, tz), ...marinaPropsInTile(seed, tx, tz)]) commit(p.model, p.kind, p.x, p.z, p.yaw, p.scale, p) }
  // The stranded travellers' camp props whose tile this is: decoration, not solid (no collider), lying on the ground like the village dressing.
  for (const c of camps) for (const p of c.camp) if (Math.floor(p.x / T) === tx && Math.floor(p.z / T) === tz) commit(p.model, 'kitDecor', p.x, p.z, p.yaw, p.scale)
  return { key: tileKey(tx, tz), tx, tz, props, mounds, colliders, solidProps, stumps, lazyStumps, revealed: [], solid: true }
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

/** Metres from (x, z) to the nearest of `anchors` (Infinity for none), and the same for the solid ones only. */
function nearestOf(tx: number, tz: number, anchors: readonly StreamAnchor[]): { any: number; solid: number } {
  let any = Infinity, solid = Infinity
  for (const a of anchors) { const d = tileDistance(tx, tz, a.x, a.z); if (d < any) any = d; if (a.solid && d < solid) solid = d }
  return { any, solid }
}

/**
 * Brings the stream up to date for the anchors (the ship = solid; optionally a far view anchor): releases the tiles beyond the release range of EVERY anchor
 * (at most `releaseBudget` per call, the farthest first), builds the missing tiles within loadRange of any anchor nearest first, at most `budget` of those near
 * a solid anchor and `focusBudget` of those only a far anchor wants (default tilesPerFrame; pass Infinity to build them all at once, e.g. at a scene start).
 * A tile's colliders are in the hash exactly as a ship-only stream would have them (built within loadRange of a solid anchor, kept until releaseRange): a far-only tile is view-only, and its colliders go in
 * when the ship comes within loadRange (and out when it is beyond releaseRange again), so the ship, the traders, the skiffs and the runners steer exactly as without the far view.
 * `releaseBudget` caps only how many tiles are let go per call (the caller passes Infinity when there is no far anchor: releases then happen at once, as before); their colliders always go at once.
 * Palms in `felled` (trees.ts) are left out of a built tile (no prop, no collider). Returns what changed so the view can build or destroy its instances.
 */
export function updatePropStreamAt(st: PropStream, anchors: readonly StreamAnchor[], budget = TUNING.props.tilesPerFrame, focusBudget = budget, felled?: ReadonlyMap<string, number>, loadCap = Infinity, releaseBudget = Infinity): { built: PropTile[]; released: PropTile[] } {
  const P = TUNING.props, T = P.tile
  const load = Math.min(P.loadRange, loadCap) // the quality ladder (Q294) can shorten the range; the release range follows it by the same amount
  const release = Math.max(P.releaseRange - (P.loadRange - load), load + T)
  const released: PropTile[] = []
  const gone: { t: PropTile; d: number }[] = []
  for (const t of st.tiles.values()) {
    const n = nearestOf(t.tx, t.tz, anchors)
    if (n.any >= release) { // (no anchor keeps it: it goes, and its colliders go NOW even when the release itself waits for the budget)
      if (t.solid) { t.solid = false; removeColliders(st.hash, t.colliders) }
      gone.push({ t, d: n.any })
      continue
    }
    const solid = t.solid ? n.solid < release : n.solid < load // (the stream's own hysteresis: a ship-only stream builds within load and keeps until release, so the hash is the same)
    if (solid && !t.solid) { t.solid = true; addColliders(st.hash, t.colliders) }
    else if (!solid && t.solid) { t.solid = false; removeColliders(st.hash, t.colliders) }
  }
  gone.sort((a, b) => b.d - a.d)
  for (const g of gone.slice(0, releaseBudget)) {
    st.tiles.delete(g.t.key)
    released.push(g.t)
  }
  const near: { tx: number; tz: number; d: number }[] = [], far: { tx: number; tz: number; d: number }[] = []
  const seen = new Set<string>()
  for (const a of anchors)
    for (let tx = Math.floor((a.x - load) / T); tx <= Math.floor((a.x + load) / T); tx++)
      for (let tz = Math.floor((a.z - load) / T); tz <= Math.floor((a.z + load) / T); tz++) {
        const key = tileKey(tx, tz)
        if (seen.has(key) || st.tiles.has(key) || !tileInWorld(tx, tz)) continue
        seen.add(key)
        const n = nearestOf(tx, tz, anchors)
        if (n.solid < load) near.push({ tx, tz, d: n.solid })
        else if (n.any < load) far.push({ tx, tz, d: n.any })
      }
  near.sort((a, b) => a.d - b.d)
  far.sort((a, b) => a.d - b.d)
  const built: PropTile[] = []
  for (const w of [...near.slice(0, budget), ...far.slice(0, focusBudget)]) {
    const t = layoutTile(st.seed, w.tx, w.tz, st.centres)
    if (felled?.size) applyFelled(t, felled)
    t.solid = nearestOf(w.tx, w.tz, anchors).solid < load
    st.tiles.set(t.key, t)
    if (t.solid) addColliders(st.hash, t.colliders)
    built.push(t)
  }
  return { built, released }
}

/** The tiles alive round one (solid) point: `updatePropStreamAt` with the ship as the only anchor. */
export function updatePropStream(st: PropStream, x: number, z: number, budget = TUNING.props.tilesPerFrame, felled?: ReadonlyMap<string, number>, loadCap = Infinity): { built: PropTile[]; released: PropTile[] } {
  return updatePropStreamAt(st, [{ x, z, solid: true }], budget, budget, felled, loadCap)
}

/** Drops every tile (a scene change or a tuning rebuild); returns them so the view can destroy its instances. */
export function clearPropStream(st: PropStream): PropTile[] {
  const all = [...st.tiles.values()]
  st.tiles.clear()
  for (const t of all) if (t.solid) removeColliders(st.hash, t.colliders)
  return all
}

/** Q769: forgets the built tiles `keys` (`tileKey`: `tx,tz`) and their colliders, as the release loop of `updatePropStream` does; the next update builds them again (a lighthouse changing from fallen to repaired). Returns the dropped tiles so the view can destroy their instances. */
export function dropTiles(st: PropStream, keys: readonly string[]): PropTile[] {
  const out: PropTile[] = []
  for (const k of keys) {
    const t = st.tiles.get(k)
    if (!t) continue
    st.tiles.delete(k)
    if (t.solid) removeColliders(st.hash, t.colliders)
    out.push(t)
  }
  return out
}
