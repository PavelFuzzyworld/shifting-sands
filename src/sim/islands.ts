// Islands in the desert (Q215): raised plateaus, fixed by the seed (always there), on the dunes and flats. A GREEN island is
// grassy and wooded: pirate palms and Nature Kit trees (Q241; all breakable, like all palms), kit bushes and flowers, a few bare kit boulders and has a gentle ramp the ship can sail up; a ROCK island is a bare plateau with
// a cluster of giant rocks in the middle, inside a rocky wall of big rocks with one or two gaps wide enough for the hull. Pure: no engine, no DOM.
//
// Ground: inside an island's reach the ground's own relief is damped (TUNING.islands.damp) and the plateau height is added,
// both by a smoothstep weight (1 on the plateau, 0 at radius + blend). `heightAt` calls `applyIslands`; islands are binned per
// props tile (192 m) so a call looks at 0 or 1 islands (placement keeps reaches apart, so never more than one in practice).
// Props: `islandProps` lays out the wall / giants / palms / grass; `layoutTile` adds the ones of its tile (so they stream, collide
// and break through the tile machinery, with no new code in the view or the physics). Small props are clamped into their own tile;
// the big rocks (wall and giants, `scale` set) are exempt: they belong to the tile of their centre and may straddle its border.
import { biomeWeightsAt } from './biomes.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { moundExtent, moundOf, moundSupport } from './mounds.ts'
import type { PropKind } from './props.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'

/** green / rock: Q215; wooded / spires: Q241 stage 2. */
export type IslandKind = 'rock' | 'green' | 'wooded' | 'spires'

export interface Island {
  index: number
  x: number
  z: number
  /** Plateau radius (m). */
  radius: number
  /** Plateau height added to the ground (m). */
  height: number
  /** Width (m) of the ramp from the plateau down to the ground. */
  blend: number
  kind: IslandKind
  /** Direction (rad, from the centre, atan2(dz, dx)) a visitor should approach from: the middle of a rock island's first gap. */
  approach: number
  /** The gaps of a rock island's wall (centre angle and width in metres); none for the other kinds. */
  gaps: { a: number; w: number }[]
  propSeed: number
}

export interface IslandProp {
  model: string
  kind: PropKind
  x: number
  z: number
  yaw: number
  /** The scale of a big rock (the wall and the giants of a rock island) or of a Nature Kit model (Q241: trees, bushes, boulders); absent for the pirate kit's palms, grass and patches. */
  scale?: number
  role?: 'wall' | 'giant' | 'boulder' | 'camp' | 'spire'
}

/** The ground sample of an island at a point: weight 0..1 (1 on the plateau), lift = the plateau height x weight. */
export interface IslandSample { lift: number; weight: number; kind: IslandKind; island: Island }

const TAU = Math.PI * 2
const angDiff = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const smoothstep = (t: number): number => t * t * (3 - 2 * t)
/** How far an island's influence reaches from its centre. */
export const islandReach = (i: Island): number => i.radius + i.blend

/** 1 on the plateau, falling to 0 at radius + blend. */
function weightOf(i: Island, x: number, z: number): number {
  const dx = x - i.x, dz = z - i.z, d2 = dx * dx + dz * dz, reach = i.radius + i.blend
  if (d2 <= i.radius * i.radius) return 1
  if (d2 >= reach * reach) return 0
  return 1 - smoothstep((Math.sqrt(d2) - i.radius) / i.blend)
}

const spacing = (model: string): number => { const f = MODEL_FOOTPRINTS[model]!; return Math.max(f.size[0], f.size[2]) / 2 }

/** The solid circle of a big (scaled) rock: giantSolid x the mean footprint side x scale (a small rock's is 0.36, see `solidPart` in props.ts). */
export const rockSolidRadius = (model: string, scale: number): number => { const f = MODEL_FOOTPRINTS[model]!; return TUNING.islands.giantSolid * (f.size[0] + f.size[2]) / 2 * scale }

/** The disc that holds all the solid circles of a big rock WITH its mound (Q228; the circles hug the mound's visible outline, see mounds.ts): what the tile clamp, the giants' room and the keep-out use. */
export const rockFootRadius = (model: string, scale: number): number => moundOf(model, scale).bound

/** How far a big rock's circles reach from its centre in direction `ang` (rad): the wall is spaced by it. */
export const rockExtent = moundExtent
/** How far a big rock's circles reach along direction `ang` as a plane (the farthest circle point's projection): the wall's gap edges are placed by it, so they hold whatever the rocks' radial jitter. */
export const rockSupport = moundSupport

/** The largest scale not above `scale` whose foot radius (rock + mound) is at most `maxR`. */
const fitScale = (model: string, scale: number, maxR: number): number => { let s = scale; while (rockFootRadius(model, s) > maxR && s > 0.5) s *= 0.97; return s }

/** Rocks are only ever drawn large and sand-coloured (Pavel 2026-11-11: the grey models look wrong in the desert; the rock models are mountains). */
export const ROCK_MODELS = ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'] as const
const PALM_MODELS = ['palm-straight', 'palm-bend', 'palm-detailed-straight', 'palm-detailed-bend'] as const
const GRASS_MODELS = ['grass', 'grass-plant', 'grass-patch'] as const
// Nature Kit (Q241 stage 1; no texture, see render/modelCatalog.ts). Round trees, pines and kit palms are 'palm' colliders (they break and regrow like the pirate palms); bushes and flowers have no collider; boulders are orange.
export const KIT_ROUND_MODELS = ['nature-tree_default', 'nature-tree_oak', 'nature-tree_detailed', 'nature-tree_fat', 'nature-tree_tall'] as const
export const KIT_PINE_MODELS = ['nature-tree_pineRoundA', 'nature-tree_pineRoundB', 'nature-tree_pineRoundC', 'nature-tree_pineTallA', 'nature-tree_pineTallB'] as const
export const KIT_PALM_MODELS = ['nature-tree_palmTall', 'nature-tree_palmDetailedTall', 'nature-tree_palmBend'] as const
export const KIT_TREE_MODELS = [...KIT_ROUND_MODELS, ...KIT_PINE_MODELS, ...KIT_PALM_MODELS] as const
export const KIT_DECOR_MODELS = ['nature-plant_bush', 'nature-plant_bushDetailed', 'nature-plant_bushLarge', 'nature-plant_bushSmall', 'nature-flower_purpleA', 'nature-flower_redA', 'nature-flower_yellowA', 'nature-grass_large'] as const
export const KIT_ROCK_MODELS = ['nature-rock_largeA', 'nature-rock_largeB', 'nature-rock_largeC', 'nature-rock_tallA', 'nature-rock_tallB', 'nature-rock_tallC'] as const
// Stage 2 (Q241). A WOODED island uses 12 models in all (4 trees, 3 decor, 4 camp pieces, 1 boulder); a SPIRES island 11 (the 6 kit rocks and 5 decor): few per tile, few draw calls.
export const WOODED_PINE_MODELS = ['nature-tree_pineRoundA', 'nature-tree_pineTallB'] as const
export const WOODED_ROUND_MODELS = ['nature-tree_default', 'nature-tree_oak'] as const
export const WOODED_DECOR_MODELS = ['nature-plant_bush', 'nature-mushroom_redGroup', 'nature-grass_large'] as const
export const WOODED_ROCK_MODELS = ['nature-rock_largeB'] as const
export const CAMP_MODELS = { tent: 'nature-tent_detailedOpen', fire: 'nature-campfire_stones', logs: 'nature-log_stack', fence: 'nature-fence_simple' } as const
export const SPIRE_DECOR_MODELS = ['nature-plant_bush', 'nature-plant_bushLarge', 'nature-grass_large'] as const
export const SPIRE_CACTUS_MODELS = ['nature-cactus_short', 'nature-cactus_tall'] as const
/** The width of the hull (m): the spires are kept hull + TUNING.islands.spireClearance apart. */
export const HULL_WIDTH = 4.4

/** How far from an island's centre the random scatter must keep out (m, before the scattered prop's own radius): the plateau plus a margin, and for a rock island the whole wall (its rocks reach past the plateau). */
export const islandKeepOut = (i: Island): number =>
  i.kind === 'rock' ? i.radius * 0.9 * (1 + TUNING.islands.wallJitter) + Math.max(...ROCK_MODELS.map((m) => rockFootRadius(m, TUNING.islands.wallScaleMax))) + 6 : i.radius + 6

/** The kind of an accepted island: islands 0 and 1 are green and rock; later ones pick by TUNING.islands.weights, from their own seed: a green-sized island is green, wooded or (small) spires, a rock-sized one rock or (big) spires (a rock island needs its big plateau for the wall). */
function islandKindOf(cls: 'green' | 'rock', index: number, propSeed: number): IslandKind {
  if (index < 2) return cls
  const W = TUNING.islands.weights
  const kinds: IslandKind[] = cls === 'green' ? ['green', 'wooded', 'spires'] : ['rock', 'spires']
  let u = stream(propSeed, 'island-kind')() * kinds.reduce((n, k) => n + W[k], 0)
  for (const k of kinds) { if (u < W[k]) return k; u -= W[k] }
  return kinds[0]!
}

/** Placement: 8-12 islands, on dunes / flats only, clear of the villages, apart from each other and inside the rim. The first is green and the second rock (every seed has both); the others are any of the four kinds (the kind never moves an island). Deterministic from the seed; run after the villages so they are unchanged. */
export function placeIslands(seed: number, villages: readonly { cx: number; cz: number }[] = placeVillages(seed)): Island[] {
  const C = TUNING.islands, W = TUNING.world, V = TUNING.village
  const rng = stream(seed, 'islands')
  const want = C.countMin + Math.floor(rng() * (C.countMax - C.countMin + 1))
  const out: Island[] = []
  const w = [0, 0, 0, 0]
  let sandMin = 0.9, apart = 1 // relaxed in later passes if a seed cannot place countMin islands (seed 115 managed 7)
  const sandy = (x: number, z: number): boolean => { biomeWeightsAt(seed, x, z, w); return w[0]! + w[1]! >= sandMin }
  for (let pass = 0; pass < 3 && (pass === 0 || out.length < C.countMin); pass++) {
    if (pass > 0) { sandMin -= 0.1; apart -= 0.1 }
  for (let attempt = 0; attempt < 40000 && out.length < want; attempt++) {
    // Every number is drawn whether or not the attempt is kept.
    const ux = rng(), uz = rng(), radiusPick = rng(), height = C.heightMin + rng() * (C.heightMax - C.heightMin)
    const kindPick = rng(), a0 = rng() * Math.PI * 2, gapCount = 1 + Math.floor(rng() * 2), gapW1 = rng(), gapW2 = rng(), a2Off = (rng() - 0.5) * 1.2, propSeed = Math.floor(rng() * 4294967296)
    // The placement class (green-sized or rock-sized) is drawn exactly as before stage 2, so every island keeps its place; the kind it finally gets (wooded is a green-sized
    // island, spires a rock-sized one) is chosen from its own propSeed once it is accepted.
    const cls: 'green' | 'rock' = out.length === 0 ? 'green' : out.length === 1 ? 'rock' : kindPick < 0.5 ? 'green' : 'rock'
    const radius = cls === 'rock' ? C.rockRadiusMin + radiusPick * (C.rockRadiusMax - C.rockRadiusMin) : C.radiusMin + radiusPick * (C.radiusMax - C.radiusMin)
    const blend = C.blendBase + C.blendPerMetre * height
    const reach = radius + blend
    const lim = W.size / 2 - W.rimWidth - reach
    if (lim <= 0) continue
    const x = (ux * 2 - 1) * lim, z = (uz * 2 - 1) * lim
    if (villages.some((v) => Math.hypot(v.cx - x, v.cz - z) < Math.max(C.villageClear, V.padRadius + V.padBlend + reach))) continue
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < Math.max(C.spacing, (islandReach(o) + reach) * apart))) continue
    if (!sandy(x, z)) continue
    let ok = true
    for (const f of [0.5, 1]) for (let k = 0; k < 8 && ok; k++) ok = sandy(x + Math.cos(k * Math.PI / 4) * reach * f, z + Math.sin(k * Math.PI / 4) * reach * f)
    if (!ok) continue
    const kind = islandKindOf(cls, out.length, propSeed)
    const gaps = kind === 'rock'
      ? [{ a: a0, w: C.gapMin + gapW1 * (C.gapMax - C.gapMin) }, ...(gapCount === 2 ? [{ a: a0 + Math.PI + a2Off, w: C.gapMin + gapW2 * (C.gapMax - C.gapMin) }] : [])]
      : []
    out.push({ index: out.length, x, z, radius, height, blend, kind, approach: a0, gaps, propSeed })
  }
  }
  return out
}

/** Props of one island (the wall and giants, or palms and grass). Small props are clamped into their own props tile and clear of each other; the big rocks are not. Deterministic from the island alone. */
export function islandProps(isl: Island): IslandProp[] {
  const T = TUNING.props.tile
  const rng = stream(isl.propSeed, 'island-props')
  const out: IslandProp[] = []
  const taken: { x: number; z: number; r: number; m: number }[] = []
  /** Clamps (x, z) so the prop's circle lies inside one tile; false when it overlaps an earlier prop (or, with `margin`, comes closer than `margin` m to an earlier prop that has one too: the spires). */
  const put = (model: string, kind: PropKind, x: number, z: number, yaw: number, scale?: number, role?: IslandProp['role'], margin = 0): boolean => {
    const r = spacing(model) * (scale ?? 1)
    if (r * 2 >= T) return false
    const cl = (v: number): number => { const t = Math.floor(v / T); return Math.min((t + 1) * T - r, Math.max(t * T + r, v)) }
    x = cl(x); z = cl(z)
    if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + Math.min(o.m, margin))) return false
    taken.push({ x, z, r, m: margin })
    out.push(scale ? (role ? { model, kind, x, z, yaw, scale, role } : { model, kind, x, z, yaw, scale }) : { model, kind, x, z, yaw })
    return true
  }
  const pick = <A extends readonly string[]>(list: A): A[number] => list[Math.floor(rng() * list.length)]!
  /** Random points in the annulus minD..rad round the centre. */
  const scatter = (n: number, rad: number, make: () => { model: string; kind: PropKind; scale?: number; role?: IslandProp['role'] }, minD = 0, margin = 0): void => {
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, d = minD + Math.sqrt(rng()) * (rad - minD), yaw = rng() * Math.PI * 2
      const m = make()
      if (isl.gaps.some((g) => Math.abs(angDiff(a, g.a)) < 0.45)) continue // keep the way in from each gap to the middle open
      put(m.model, m.kind, isl.x + Math.cos(a) * d, isl.z + Math.sin(a) * d, yaw, m.scale, m.role, margin)
    }
  }
  if (isl.kind === 'rock') {
    const R = isl.radius * 0.9
    const g0 = isl.gaps[0]!
    const K = TUNING.islands
    // THE WALL (Pavel 2026-11-11, replacing the ring of small rocks): big sand rocks (scale wallScaleMin..Max) side by side round the plateau,
    // their colliders overlapping, jittered in radius and yaw, so it is a continuous irregular wall; the declared gaps stay open.
    // Each rock draws its radial jitter first (j), so its gap-edge position can be solved with it.
    type WallRock = { model: string; scale: number; j: number }
    const draw = (): WallRock => {
      const model = pick(ROCK_MODELS), scale = K.wallScaleMin + rng() * (K.wallScaleMax - K.wallScaleMin)
      return { model, scale, j: rng() }
    }
    const radOf = (c: WallRock): number => R * (1 + (c.j - 0.5) * 2 * K.wallJitter)
    // A wall rock at angle th (rad round the island) reaches ahead (toward larger angles) and behind by its circles' extent along the tangent (the spacing of neighbours).
    const ahead = (c: WallRock, th: number): number => rockExtent(c.model, c.scale, th + Math.PI / 2)
    const behind = (c: WallRock, th: number): number => rockExtent(c.model, c.scale, th - Math.PI / 2)
    // A gap's edges: the rock before a gap is placed so that the plane touching its circles (perpendicular to the gap's tangent) is half the gap's width short of the gap's middle,
    // the rock after it likewise on the other side. The plane, not the ray from the centre, and the rock's own radius: the opening holds whatever the radial jitter.
    const sinOff = (v: number, c: WallRock): number => Math.asin(Math.max(-1, Math.min(1, v / radOf(c))))
    const nearEdge = (c: WallRock, g: { a: number; w: number }): number => g.a + sinOff(-g.w / 2 - rockSupport(c.model, c.scale, g.a + Math.PI / 2), c)
    const farEdge = (c: WallRock, g: { a: number; w: number }): number => g.a + sinOff(g.w / 2 + rockSupport(c.model, c.scale, g.a - Math.PI / 2), c)
    let cur = draw()
    let theta = farEdge(cur, g0)
    const emit = (c: WallRock, th: number): void => {
      const rad = radOf(c)
      out.push({ model: c.model, kind: 'rocksSand', x: isl.x + Math.cos(th) * rad, z: isl.z + Math.sin(th) * rad, yaw: rng() * Math.PI * 2, scale: c.scale, role: 'wall' })
    }
    for (let guard = 0; guard < 400; guard++) {
      // The other gaps stay open: a rock that would reach into one is placed exactly at the gap's near edge (when it falls before the gap's middle),
      // or, when it falls past the middle, it closes the wall at the near edge and the next rock starts exactly at the far edge.
      let jumped = false
      for (const g of isl.gaps.slice(1)) {
        const lo = nearEdge(cur, g), hi = farEdge(cur, g)
        if (theta > lo && theta < hi) {
          if (theta < g.a) theta = lo
          else { emit(cur, lo); cur = draw(); theta = farEdge(cur, g); jumped = true }
        }
      }
      if (jumped) continue
      const stop = nearEdge(cur, g0) + TAU // where this rock would touch the first gap's start edge
      const last = theta >= stop
      if (last) theta = stop
      emit(cur, theta)
      if (last) break
      const next = draw()
      theta += (ahead(cur, theta) + behind(next, theta)) * K.wallOverlap / R
      cur = next
    }
    // The centrepiece: a giant rock on the plateau's middle (Pavel 2026-11-11: the rock models are mountains), and 1-2 smaller boulders leaning against it
    // (Kenney's sample shows clusters of 2-4). Their colliders end at least 4.4 m (a hull circle) short of the wall's.
    // The room inside the wall: how far in from the middle the wall's own circles reach at the nearest (each rock's extent toward the middle, its real position).
    let wallIn = Infinity
    for (const w of out) if (w.role === 'wall') wallIn = Math.min(wallIn, Math.hypot(w.x - isl.x, w.z - isl.z) - rockExtent(w.model, w.scale!, Math.atan2(isl.z - w.z, isl.x - w.x)))
    const room = wallIn - 4.4 - 0.5
    const gm = pick(ROCK_MODELS)
    const want = Math.min(K.giantScaleMin + rng() * (K.giantScaleMax - K.giantScaleMin), K.giantRingShare * R / spacing(gm))
    // leave the patch band free, but never shrink the giant below its minimum scale if that still fits the room
    const gScale = Math.max(fitScale(gm, want, room - K.patchBand), Math.min(fitScale(gm, want, room), K.giantScaleMin))
    out.push({ model: gm, kind: 'rocksSand', x: isl.x, z: isl.z, yaw: rng() * Math.PI * 2, scale: gScale, role: 'giant' })
    let patchFrom = rockFootRadius(gm, gScale) + 1.5 // the sand patches stand between the giants' mounds and the wall's (they may touch them: both are sand)
    for (let c = 1 + Math.floor(rng() * 2), tries = 0; c > 0 && tries < 8; tries++) {
      const cm = pick(ROCK_MODELS), a = rng() * Math.PI * 2, yaw = rng() * Math.PI * 2
      const d = gScale * spacing(gm) * 0.66
      const cs = fitScale(cm, gScale * (0.5 + rng() * 0.17), room - d)
      if (cs < gScale * 0.35 || isl.gaps.some((g) => Math.abs(angDiff(a, g.a)) < 0.7)) continue
      out.push({ model: cm, kind: 'rocksSand', x: isl.x + Math.cos(a) * d, z: isl.z + Math.sin(a) * d, yaw, scale: cs, role: 'giant' })
      patchFrom = Math.max(patchFrom, d + rockFootRadius(cm, cs) + 1.5) // ... and of every boulder
      c--
    }
    const patchTo = room + 1
    if (patchTo > patchFrom + 4) scatter(Math.round(isl.radius / 8), patchTo, () => ({ model: rng() < 0.5 ? 'patch-sand' : 'patch-sand-foliage', kind: 'patchSand' }), patchFrom)
  } else if (isl.kind === 'wooded') {
    const K = TUNING.islands
    const kitScale = (): number => K.kitScale * (1 + (rng() - 0.5) * 2 * K.kitScaleJitter)
    // The camp at the middle: a tent (solid), a campfire, a stack of logs (solid) and a few fence pieces on an arc (decoration only); everything else keeps K.campClear m from the middle.
    const a0 = rng() * Math.PI * 2, tentYaw = rng() * Math.PI * 2
    put(CAMP_MODELS.tent, 'kitSolid', isl.x, isl.z, tentYaw, K.kitScale, 'camp')
    put(CAMP_MODELS.fire, 'kitDecor', isl.x + Math.cos(a0) * 4.6, isl.z + Math.sin(a0) * 4.6, rng() * Math.PI * 2, K.kitScale, 'camp')
    const aLogs = a0 + 2.2 + rng() * 1.2
    put(CAMP_MODELS.logs, 'kitSolid', isl.x + Math.cos(aLogs) * 4.6, isl.z + Math.sin(aLogs) * 4.6, rng() * Math.PI * 2, K.kitScale, 'camp')
    const aFence = rng() * Math.PI * 2
    for (let k = -1; k <= 1; k++) {
      const th = aFence + k * 0.64, tx = -Math.sin(th), tz = Math.cos(th) // the fence's long side runs along the arc: model +X is world (cos yaw, -sin yaw)
      put(CAMP_MODELS.fence, 'kitDecor', isl.x + Math.cos(th) * 8.6, isl.z + Math.sin(th) * 8.6, Math.atan2(-tz, tx), K.kitScale, 'camp')
    }
    // 1-2 bare orange boulders, then dense woods of pines and round trees (all breakable 'palm' colliders), then bushes, mushrooms and grass.
    scatter(K.woodedBoulderMin + Math.floor(rng() * (K.woodedBoulderMax - K.woodedBoulderMin + 1)), isl.radius * 0.8, () => ({ model: pick(WOODED_ROCK_MODELS), kind: 'kitRock', scale: K.boulderScaleMin + rng() * (K.boulderScaleMax - K.boulderScaleMin), role: 'boulder' }), K.campClear)
    scatter(Math.round(isl.radius * K.woodedTreeDensity), isl.radius * 0.88, () => ({ model: pick(rng() < K.woodedPineShare ? WOODED_PINE_MODELS : WOODED_ROUND_MODELS), kind: 'palm', scale: kitScale() }), K.campClear)
    scatter(Math.round(isl.radius * K.woodedDecorDensity), isl.radius * 0.9, () => ({ model: pick(WOODED_DECOR_MODELS), kind: 'kitDecor', scale: kitScale() }), 3)
  } else if (isl.kind === 'spires') {
    const K = TUNING.islands
    const kitScale = (): number => K.kitScale * (1 + (rng() - 0.5) * 2 * K.kitScaleJitter)
    const margin = HULL_WIDTH + K.spireClearance // the free water between any two spires' circles (the ship sails between them)
    const zone = isl.radius * 0.88, area = (isl.radius / 100) ** 2 // the clusters are laid for a 100 m plateau and thinned for a small one
    const clusterR = Math.min(K.spireClusterRadius, zone * 0.6)
    // Clusters (the first at the middle): a tall main spire and smaller ones about it, all bare orange kit rocks at 8-16x with ONE solid circle (and a top) each.
    const clusters = Math.max(1, Math.round((K.spireClustersMin + Math.floor(rng() * (K.spireClustersMax - K.spireClustersMin + 1))) * area))
    for (let c = 0; c < clusters; c++) {
      const ca = rng() * Math.PI * 2, cd = c === 0 ? 0 : Math.sqrt(rng()) * (zone - clusterR * 0.5) // the first cluster is at the middle (the scenes sail at it)
      const cx = isl.x + Math.cos(ca) * cd, cz = isl.z + Math.sin(ca) * cd
      const members = K.spireMembersMin + Math.floor(rng() * (K.spireMembersMax - K.spireMembersMin + 1))
      for (let m = 0; m < members; m++) {
        const a = rng() * Math.PI * 2, d = m === 0 ? 0 : (0.25 + 0.75 * Math.sqrt(rng())) * clusterR, yaw = rng() * Math.PI * 2
        const model = pick(KIT_ROCK_MODELS)
        const want = m === 0 ? K.spireScaleMax - rng() * (K.spireScaleMax - K.spireScaleMin) * 0.35 : K.spireScaleMin + rng() * (K.spireScaleMax - K.spireScaleMin) * 0.55
        const scale = Math.min(want, 0.45 * zone / spacing(model)) // on a small plateau a spire stays well inside it
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d
        if (Math.hypot(x - isl.x, z - isl.z) > zone) continue
        put(model, 'kitRock', x, z, yaw, scale, 'spire', margin)
      }
    }
    // A few bushes, grass tufts and cacti toward the edge (no collider).
    scatter(Math.max(8, Math.round(isl.radius * K.spireDecorDensity)), isl.radius * 0.92, () => ({ model: pick(SPIRE_DECOR_MODELS), kind: 'kitDecor', scale: kitScale() }), isl.radius * 0.45)
    scatter(Math.max(3, Math.round(isl.radius * K.spireCactusDensity)), isl.radius * 0.92, () => ({ model: pick(SPIRE_CACTUS_MODELS), kind: 'kitDecor', scale: kitScale() }), isl.radius * 0.45)
  } else {
    const K = TUNING.islands
    const kitScale = (): number => K.kitScale * (1 + (rng() - 0.5) * 2 * K.kitScaleJitter)
    // Big things first (they claim their room): 3-5 bare kit boulders (orange rock_large / rock_tall, 4-6x, solid, no mound) ...
    const boulders = K.boulderMin + Math.floor(rng() * (K.boulderMax - K.boulderMin + 1))
    scatter(boulders, isl.radius * 0.7, () => ({ model: pick(KIT_ROCK_MODELS), kind: 'kitRock', scale: K.boulderScaleMin + rng() * (K.boulderScaleMax - K.boulderScaleMin), role: 'boulder' }), isl.radius * 0.15)
    // ... then the trees: 40 % the pirate kit's palms, the rest kit round trees, pines and kit palms (all breakable 'palm' colliders) ...
    scatter(Math.round(isl.radius / K.treeSpacing), isl.radius * 0.8, () => {
      if (rng() < K.pirateShare) return { model: pick(PALM_MODELS), kind: 'palm' }
      const group = rng(), list = group < 1 / 3 ? KIT_ROUND_MODELS : group < 2 / 3 ? KIT_PINE_MODELS : KIT_PALM_MODELS
      return { model: pick(list), kind: 'palm', scale: kitScale() }
    })
    // ... then bushes, flowers and kit grass (no collider).
    scatter(Math.round(isl.radius * K.kitDecorDensity), isl.radius * 0.85, () => ({ model: pick(KIT_DECOR_MODELS), kind: 'kitDecor', scale: kitScale() }))
    scatter(Math.round(isl.radius / 5), isl.radius * 0.85, () => ({ model: rng() < 0.5 ? 'patch-grass' : 'patch-grass-foliage', kind: 'patchGrass' }))
    scatter(Math.round(isl.radius * 1.2), isl.radius * 0.9, () => ({ model: pick(GRASS_MODELS), kind: 'grass' }))
  }
  return out
}

interface IslandSet {
  seed: number
  size: number
  tile: number
  list: Island[]
  /** Islands whose reach touches each tile (index tz * n + tx after shifting by the half world). */
  bins: (Island[] | undefined)[]
  n: number
  /** Island props by tile key "tx,tz". */
  tileProps: Map<string, IslandProp[]>
}

let cache: IslandSet | undefined
function build(seed: number): IslandSet {
  const size = TUNING.world.size, tile = TUNING.props.tile
  const list = placeIslands(seed)
  const n = Math.ceil(size / tile) + 1, half = size / 2
  const bins: (Island[] | undefined)[] = new Array(n * n).fill(undefined)
  const tileProps = new Map<string, IslandProp[]>()
  for (const i of list) {
    const reach = islandReach(i)
    const x0 = Math.max(0, Math.floor((i.x - reach + half) / tile)), x1 = Math.min(n - 1, Math.floor((i.x + reach + half) / tile))
    const z0 = Math.max(0, Math.floor((i.z - reach + half) / tile)), z1 = Math.min(n - 1, Math.floor((i.z + reach + half) / tile))
    for (let tz = z0; tz <= z1; tz++) for (let tx = x0; tx <= x1; tx++) (bins[tz * n + tx] ??= []).push(i)
    for (const p of islandProps(i)) {
      const k = `${Math.floor(p.x / tile)},${Math.floor(p.z / tile)}`
      const l = tileProps.get(k)
      if (l) l.push(p)
      else tileProps.set(k, [p])
    }
  }
  return { seed, size, tile, list, bins, n, tileProps }
}
function setFor(seed: number): IslandSet {
  if (!cache || cache.seed !== seed || cache.size !== TUNING.world.size || cache.tile !== TUNING.props.tile) cache = build(seed)
  return cache
}
/** Forget the placement (after changing TUNING values it depends on). */
export const resetIslandCache = (): void => { cache = undefined }

/** The seed's islands (built once). */
export const getIslands = (seed: number): readonly Island[] => setFor(seed).list

/** The island props whose tile is (tx, tz). */
export const islandPropsInTile = (seed: number, tx: number, tz: number): readonly IslandProp[] => setFor(seed).tileProps.get(`${tx},${tz}`) ?? []

function binFor(s: IslandSet, x: number, z: number): Island[] | undefined {
  const half = s.size / 2
  const tx = Math.floor((x + half) / s.tile), tz = Math.floor((z + half) / s.tile)
  if (tx < 0 || tz < 0 || tx >= s.n || tz >= s.n) return undefined
  return s.bins[tz * s.n + tx]
}

/** The island ground under (x, z) (the one with the largest weight), or undefined away from every island. */
export function islandAt(seed: number, x: number, z: number): IslandSample | undefined {
  const bin = binFor(setFor(seed), x, z)
  if (!bin) return undefined
  let best: IslandSample | undefined
  for (const i of bin) {
    const w = weightOf(i, x, z)
    if (w > 0 && (!best || w > best.weight)) best = { lift: i.height * w, weight: w, kind: i.kind, island: i }
  }
  return best
}

/** The ground height `h` at (x, z) with any island applied: relief damped, plateau added (called by `heightAt`; no allocation). */
export function applyIslands(seed: number, x: number, z: number, h: number): number {
  const bin = binFor(setFor(seed), x, z)
  if (!bin) return h
  const damp = TUNING.islands.damp
  for (const i of bin) {
    const w = weightOf(i, x, z)
    if (w > 0) h = h * (1 - damp * w) + i.height * w
  }
  return h
}
