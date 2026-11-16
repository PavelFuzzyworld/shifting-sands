// A walled home village (M2 slice 1), laid out deterministically from a seed. Pure: no engine, no DOM. It returns what to
// draw (model placements) and what is solid (circle colliders); the view only places models, the physics only reads colliders.
//
// Local frame: `b` runs outward through the gate toward the harbor, `a` runs across (a = right of the harbor direction).
// Square wall 28 m across (Kenney wall pieces are 2 m wide, 2.8 m thick, 4.4 m tall), a tower at each corner, a tall
// tower in the middle, 4-6 houses with roofs. The gate (castle-gate, 4 m wide) is narrower than the 4.8 m ship, so the
// ship never goes in: the three docks (piers with flags; Q301 slots) are outside the walls, on the harbor side.
import type { Collider } from './collision.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { gardenOf, type Garden } from './gardens.ts'
import { dressingOf } from './villageDressing.ts'
import { faceOf, HOUSE_SCALE, platformAt, type Deck, type Spot, type SpotKind } from './villageSpots.ts'
import { insideInset, LEGACY_SPEC, wallDistances, type SizeClass, type VillageSpec, type WallShape } from './villageSpec.ts'

export interface Placed {
  model: string
  x: number
  y: number
  z: number
  /** Rotation about +Y (rad): the model's +X axis points to world (cos yaw, -sin yaw). */
  yaw: number
  /** Uniform scale of the model (default 1): the giant rocks of the rock islands (Q215). */
  scale?: number
  /** Per-instance colour multiplier (r, g, b) on top of the model's base tint, read by src/render/propSets.ts: the village floor's paths and dust (Q266). */
  tint?: readonly [number, number, number]
  /** Built invisible (scaled to nothing) until `PropSets.show` reveals it: the stump under a standing tree (Q272). */
  hidden?: boolean
}

/** A place to sleep (Q291): a bed inside a house or a floor mat out by the camp fire. `x, y, z` is where the bed's model stands (y: the floor or the ground), `face` the engine rotY of a person lying along it, `spot` (mats only) the id of the mat's 'mat' spot, where the sleeper walks to. */
export interface Bed {
  /** Index in `Village.beds`. */
  id: number
  /** The house's index, or -1 for a mat. */
  house: number
  x: number
  y: number
  z: number
  face: number
  model: string
  spot?: number
}

export interface Village {
  /** Centre of the village and of its flat pad. */
  cx: number
  cz: number
  /** Unit vector from the village out through the gate toward the harbor. */
  harbor: readonly [number, number]
  /** How many houses it has (4-12 by size class): the village's size, with its routes (`villageSizes`, routes.ts). */
  houses: number
  /** The size class, the wall shape, the spec it was built from (Q300) and the numbers the other systems scale with: `front` is the local b of the gate wall (the harbor side's docks, piers and berths lie relative to it; the legacy 14), `padExtra` metres more flat pad than TUNING.village.padRadius, `bounds` the villager path grid's box. */
  /** The people who live here when a condition (src/sim/villageCondition.ts) took some away; undefined = the full `houses * perHouse + extra`. */
  people?: number
  size: SizeClass
  shape: WallShape
  front: number
  padExtra: number
  bounds: { aMin: number; aMax: number; bMin: number; bMax: number }
  spec: VillageSpec
  placements: Placed[]
  colliders: Collider[]
  /** Lantern positions (world x, y, z): the corner towers and the central tower, both sides of the gate, the pier. Lit at dusk and night (src/render/lanterns.ts). */
  lanterns: { x: number; y: number; z: number }[]
  /** Mean height of the structural lanterns (towers, gate, pier), before the dressing's low stall and camp-fire glows: where the village's one real light hangs (`villageLightPos`); it must not drop when the dressing adds lamps. */
  lightY: number
  /** Where the ship ties up: position and sim heading (facing out to sea). Slot 0's moor point (the home dock, player start), always defined even at dockLevel 0. */
  dock: { x: number; z: number; heading: number }
  /** How many dock slots are built (0..DOCK_SLOTS, default all: `layoutVillage`'s `dockLevel`). Docks are upgradable state: slot k exists only while k < dockLevel (slot 0 is the first to be built). */
  dockLevel: number
  /** The built docks (slots 0..dockLevel-1): each its own pier, moor point and trade berth. `docks[0]` is the home dock (= `dock`, `berth`). */
  docks: Dock[]
  /** Centre of the gate on the outside of the wall. */
  gate: { x: number; z: number }
  /** Where a trade ship moors (Q213): see `berthOf`. */
  berth: Berth
  /** Where villagers go (Q274): doors, plaza, gate, pier ends, cargo, plus the dressing's stalls, benches and shore spots. `Spot.id` is the index in this array. */
  spots: Spot[]
  /** The beds: two in every house (house order, then bed order: ids 0..2*houses-1), then the floor mats round the camp fire (Q291). */
  beds: Bed[]
  /** The raised platforms the structures stand on (Q290): walkers rise onto a deck at its edge (`groundAt`, villagers.ts). */
  decks: Deck[]
  /** The fenced vegetable garden (Q292, src/sim/gardens.ts), or undefined when none fits. Its fence and dirt rows are in `placements`, its fence circles in `colliders`, its cells' standing places are the 'plot' spots. */
  garden?: Garden
}

/** One dock slot of a village: its pier (centre of the pier's seaward end), the moor point a player ship ties up at beside the pier (sim heading out to sea) and the trade berth. */
export interface Dock {
  slot: number
  pier: { x: number; z: number }
  x: number
  z: number
  heading: number
  berth: Berth
}

/** Dock slots a village can have (Pavel 2026-11-14: a village starts degraded with none and is upgraded to 3). Slot 0 is the home dock. */
export const DOCK_SLOTS = 3
/** Local `a` of each slot's pier (across the harbor): the home pier at 7, then 15 and 14 m apart toward -a (the ships arrive from -a). */
const DOCK_A = [7, -8, -22] as const
/** Metres between the trade berths of neighbouring slots, along the berth line toward -a (a cargo ship's model is 15.8 m long: 15.5 lets bow and stern just touch). It is as big as the leg allows: only the last 31 m of every route leg are exactly on the berth line (Chaikin rounds the corner at the entry point), so slot 2 (2 x 15.5 = 31 m before the home berth) is the last that is. Slot k's berth lies `k * BERTH_GAP` before the home berth on that final straight (traffic.ts and the routes test rely on it). */
export const BERTH_GAP = 15.5
/** A moor point is this far (a) west of its pier. */
const MOOR_OFF = -5, MOOR_B = 24

/** The trade berth of dock slot `slot` (0 = `berthOf`): the home berth moved `slot * BERTH_GAP` toward -a along the berth line, with the same lead-in and lead-out. Pure geometry. */
export function dockBerthOf(cx: number, cz: number, harbor: readonly [number, number], slot: number, front = 14): Berth {
  const [hx, hz] = harbor
  const rx = -hz, rz = hx
  const b = berthOf(cx, cz, harbor, front), k = slot * BERTH_GAP
  return { x: b.x - rx * k, z: b.z - rz * k, heading: b.heading, entry: { x: b.entry.x - rx * k, z: b.entry.z - rz * k }, exit: { x: b.exit.x - rx * k, z: b.exit.z - rz * k } }
}

/** The dock of the village nearest to (x, z) (the built ones; slot 0's moor point when none is built): rescue delivery and landing use it. */
export function nearestDock(v: Pick<Village, 'dock' | 'docks'>, x: number, z: number): { x: number; z: number; heading: number } {
  let best: { x: number; z: number; heading: number } = v.dock, bd = Infinity
  for (const d of v.docks) { const e = Math.hypot(d.x - x, d.z - z); if (e < bd) { bd = e; best = d } }
  return best
}

/** The seaward end of the pier of the village's dock nearest to (x, z) (the built ones; undefined when none is built): where a traveller put ashore walks to (Q302: the pier of the dock the ship lies at, not always the home pier). */
export function nearestPier(v: Pick<Village, 'docks'>, x: number, z: number): { x: number; z: number } | undefined {
  let best: { x: number; z: number } | undefined, bd = Infinity
  for (const d of v.docks) { const e = Math.hypot(d.x - x, d.z - z); if (e < bd) { bd = e; best = d.pier } }
  return best
}

/** The trade ship's mooring: its centre, the sim heading it lies at (along the across axis, facing +a, the way it leaves), and the points 50 m before and after it on that line (it arrives from `entry`, leaves toward `exit`, and never reverses). */
export interface Berth {
  x: number
  z: number
  heading: number
  entry: { x: number; z: number }
  exit: { x: number; z: number }
}

/** How far (m) the berth's entry and exit points lie from the berth along the ship. */
export const BERTH_LEAD = 50
/** The berth is this far (m) beyond the gate wall on the harbor side (b = front + 22 = 36 at the legacy front 14): 7.6 m beyond the end of the player's pier (b = 28.4), about 12 m from the dock spot (b = 24), still on the flat pad. */
const BERTH_OUT = 22

/** Pure geometry from the village's place, harbor direction and gate-wall distance `front` (no random numbers: nothing else in the village moves when it changes). */
export function berthOf(cx: number, cz: number, harbor: readonly [number, number], front = 14): Berth {
  const [hx, hz] = harbor
  const rx = -hz, rz = hx // across axis
  const BERTH_B = front + BERTH_OUT
  const x = cx + BERTH_B * hx, z = cz + BERTH_B * hz
  return { x, z, heading: Math.atan2(-rx, -rz), entry: { x: x - rx * BERTH_LEAD, z: z - rz * BERTH_LEAD }, exit: { x: x + rx * BERTH_LEAD, z: z + rz * BERTH_LEAD } }
}

/** A liner's anchorage (Q240): the berth pushed `out` (default TUNING.liners.anchorOut) metres further out along the harbor direction, with the berth's heading and its entry / exit lead (a `Berth` for the route planner). Pure geometry. */
export function anchorOf(cx: number, cz: number, harbor: readonly [number, number], out = TUNING.liners.anchorOut, front = 14): Berth {
  const [hx, hz] = harbor
  const rx = -hz, rz = hx
  const x = cx + (front + BERTH_OUT + out) * hx, z = cz + (front + BERTH_OUT + out) * hz
  return { x, z, heading: Math.atan2(-rx, -rz), entry: { x: x - rx * BERTH_LEAD, z: z - rz * BERTH_LEAD }, exit: { x: x + rx * BERTH_LEAD, z: z + rz * BERTH_LEAD } }
}

/** The home village sits here. The harbor faces south-south-east (the way the ship comes from), exactly at right angles to the
 *  opening wind (windAt blows toward angle 0.5 rad at t = 0), so a ship leaving the dock faces out to sea with the wind on the beam. */
export const HOME = { cx: TUNING.world.homeX, cz: TUNING.world.homeZ, harbor: [Math.sin(0.5), -Math.cos(0.5)] as const }

/** The beds (Q291): the Nature Kit bed is 0.335 x 0.747 m, drawn at the characters' scale (TUNING.characters.scale = 2, so a sleeper lies about as long as the bed). Two to a house, side by side along the house's own Z axis, `BED_SIDE` m either side of the middle of the house. */
const BED_SCALE = 2, BED_SIDE = 0.55
const height = (model: string): number => MODEL_FOOTPRINTS[model]!.size[1]

/** Yaw that turns a model's +X axis to point along (dx, dz). */
const yawFor = (dx: number, dz: number): number => Math.atan2(-dz, dx)

/** Floor grid cell size (m): path_wood at scale FLOOR_SCALE (a hair over 2, so jitter leaves no gap). */
const FLOOR_SCALE = 2.03
/** A house's door spot lies this far (m) from its centre, on the deck of its platform (Q290); the platform is set this far (m) toward the door (a porch), so the deck covers the house and the door spot is 0.2 m inside its edge. */
const DOOR_OUT = 1.85, PORCH = 0.3
const CELL_A = 2, CELL_B = 1.028 // the cell pitch is the tile at scale 2 (the tile is 1.0 x 0.514 m)

/**
 * The wooden walkways inside the walls (Q246, Q266, Q279, Q290): one path_wood tile per grid cell, looking hand-built. Planks are PATHS only (Q290): the main walkway from the gate to the central tower, a branch to every house, and an L-shaped branch (across, then along the walkway) to each target: the market stalls' keepers and customers, the benches by the campfire, the pier's root. Buildings and stalls stand on their platforms, not on planks. Each tile is turned half a turn (never mirrored: a mirrored instance lights differently), jittered a little, and tinted: most walkway planks clean light wood, some weathered (TUNING.village.floorWeathered), a few dusty sand-coloured near the walls and corners; a few short planks (path_woodEnd / path_woodCorner) are laid over as patches. Its random numbers come from their own stream, so nothing else in the village depends on them. `targets` are local (a, b) points. Exported for the tests.
 */
export function floorOf(seed: number, at: (a: number, b: number) => [number, number], y0: number, yaw: number, houses: readonly [number, number][], targets: readonly [number, number][] = [], spec: Pick<VillageSpec, 'legacy' | 'poly' | 'front' | 'walkEnd'> = LEGACY_SPEC): Placed[] {
  const rng = stream(seed, 'village:floor')
  const F = TUNING.village
  const out: Placed[] = []
  // Walkway cells (i across, j along the harbor direction): the gate (j = 14 at the legacy front) to the walkway's end (the tower: 0), and from it a row to each house.
  const jEnd = Math.round(spec.walkEnd / CELL_B)
  const path = new Set<string>()
  const key = (i: number, j: number): string => `${i},${j}`
  /** An L-shaped branch from the walkway column (a = 0) to cell (ti, tj): across at row tj, then along the column (it may run past the gate to the pier). */
  const branch = (ti: number, tj: number): void => {
    for (let i = Math.min(0, ti); i <= Math.max(0, ti); i++) path.add(key(i, tj))
    for (let j = Math.min(jEnd, tj); j <= Math.max(jEnd, tj); j++) path.add(key(0, j))
  }
  branch(0, Math.round(spec.front / CELL_B))
  for (const [ha, hb] of houses) branch(Math.round(ha / CELL_A), Math.round(hb / CELL_B))
  for (const [ta, tb] of targets) branch(Math.round(ta / CELL_A), Math.round(tb / CELL_B))
  const mul = (c: readonly [number, number, number], k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k]
  const ramp = (d: number, reach: number): number => d < 0 ? 0 : Math.max(0, 1 - d / reach)
  const cells = [...path].map((k) => k.split(',').map(Number) as [number, number]).sort((p, q) => p[0] - q[0] || p[1] - q[1])
  for (const [i, j] of cells) {
    const a = i * CELL_A, b = j * CELL_B
    const { wall, corner } = wallDistances(spec, a, b)
    const dusty = rng() < Math.max(ramp(wall, F.floorDustWall) * 0.6, ramp(corner, F.floorDustCorner))
    const weathered = !dusty && rng() < F.floorWeathered
    const base: readonly [number, number, number] = dusty ? F.floorDustTint : weathered ? F.floorWeatherTint : F.floorPathTint
    const tint = mul(base, 1 + (rng() - 0.5) * 0.1) // every plank slightly its own shade
    const half = rng() < 0.5 ? Math.PI : 0
    const [x, z] = at(a + (rng() - 0.5) * 0.03, b + (rng() - 0.5) * 0.03)
    out.push({ model: 'nature-path_wood', x, y: y0 + (dusty ? 0.012 : 0.02) + rng() * 0.004, z, yaw: yaw + half + (rng() - 0.5) * 0.05, scale: FLOOR_SCALE, tint })
    if (!dusty && Math.abs(i) < 7 && Math.abs(j) < 14 && rng() < F.floorPatch) {
      // A patch of short planks laid over the walkway, a different way up and a bit darker.
      const model = rng() < 0.5 ? 'nature-path_woodEnd' : 'nature-path_woodCorner'
      const [px, pz] = at(a + (rng() - 0.5) * 0.8, b + (rng() - 0.5) * 0.4)
      out.push({ model, x: px, y: y0 + 0.03, z: pz, yaw: Math.floor(rng() * 4) * Math.PI / 2 + (rng() - 0.5) * 0.1, scale: 2, tint: mul(F.floorWeatherTint, 0.85 + rng() * 0.15) })
    }
  }
  return out
}

/** The seed of village `i`'s layout: the home village uses the world seed itself (so it is the slice-1 village), the others get their own. */
export const layoutSeed = (seed: number, i: number): number => (i === 0 ? seed : (Math.imul(seed, 31) + i * 7919) >>> 0)

/** The points a garden may be tried at in a village that is not the home square: every metre inside the walls (the colliders and decks decide what really fits). */
function scanPoints(spec: VillageSpec): [number, number][] {
  const out: [number, number][] = []
  for (let a = Math.ceil(spec.bounds.aMin); a <= spec.bounds.aMax; a++) for (let b = Math.ceil(spec.bounds.bMin); b <= spec.bounds.bMax; b++) if (insideInset(spec.poly, a, b, 4)) out.push([a, b])
  return out
}

/** The house count (4-6) `layoutVillage` would give a layout seed, without building the village: it replays the layout stream's draws up to it (4 tower yaws, 7 slot shuffle swaps, then the count). */
export function houseCount(layout: number): number {
  const rng = stream(layout, 'village')
  for (let i = 0; i < 4 + 7; i++) rng()
  return 4 + Math.floor(rng() * 3)
}

/**
 * The village of layout seed `seed` at (cx, cz) with harbor direction `harbor`. `dockLevel` (0..DOCK_SLOTS) is how many dock slots are built; `spec` (Q300) is its size class and wall shape: the default, `LEGACY_SPEC`, is the home village's
 * 28 m square, built by exactly the old code paths (its numbers pinned by test/villageSnapshot.test.ts). Every harbor-side number (pier, cargo, dock, gate spot, berth) is measured from the gate wall (`spec.front`, 14 for the legacy square).
 */
export function layoutVillage(seed: number, cx = HOME.cx, cz = HOME.cz, harbor: readonly [number, number] = HOME.harbor, dockLevel = DOCK_SLOTS, spec: VillageSpec = LEGACY_SPEC): Village {
  const rng = stream(seed, 'village')
  const front = spec.front, D = front - 14 // the harbor side's literals below are the legacy ones plus D
  const housePos: [number, number][] = []
  const [hx, hz] = harbor
  const rx = -hz, rz = hx // across axis
  const y0 = TUNING.village.baseHeight
  const at = (a: number, b: number): [number, number] => [cx + a * rx + b * hx, cz + a * rz + b * hz]
  const placements: Placed[] = []
  const colliders: Collider[] = []
  const put = (model: string, a: number, b: number, yaw: number, y = y0): number => {
    const [x, z] = at(a, b)
    placements.push({ model, x, y, z, yaw })
    return y + height(model)
  }
  // Q290: every structure stands on a structure-platform; its deck top is where the building's base goes.
  const decks: Deck[] = []
  const platforms: Placed[] = [] // appended last, so the other placements keep their order
  const platform = (a: number, b: number, scale: number, yaw: number): Deck => {
    const p = platformAt(at, a, b, scale, yaw, y0)
    platforms.push(p.placement)
    decks.push(p.deck)
    return p.deck
  }
  const lanterns: { x: number; y: number; z: number }[] = []
  const lamp = (a: number, b: number, y: number): void => { const [x, z] = at(a, b); lanterns.push({ x, y, z }) }
  const solid = (a: number, b: number, r: number, kind: Collider['kind']): void => {
    const [x, z] = at(a, b)
    colliders.push({ x, z, r, kind })
  }

  // Walls: pieces every 2 m between the corner towers; the harbor wall has the gate in the middle instead.
  const alongA = yawFor(rx, rz), alongB = yawFor(hx, hz)
  const worldYaw = (da: number, db: number): number => yawFor(da * rx + db * hx, da * rz + db * hz) // yaw of a model whose +X runs along local direction (da, db)
  // Walls and corner towers stand on the sand, with no platform (Pavel 2026-11-14: platforms are for the buildings inside the walls).
  if (spec.legacy) {
    for (let k = -13; k <= 13; k += 2) {
      put('castle-wall', k, -14, alongA)
      solid(k, -14, 1.4, 'wall')
      put('castle-wall', -14, k, alongB)
      solid(-14, k, 1.4, 'wall')
      put('castle-wall', 14, k, alongB)
      solid(14, k, 1.4, 'wall')
      if (Math.abs(k) >= 3) { put('castle-wall', k, 14, alongA); solid(k, 14, 1.4, 'wall') }
    }
  } else {
    // Any polygon: each edge is cut into runs (the gate wall loses the gate's 4 m, |a| < 2, and nothing more), and a run of length L gets ceil(L / 2) pieces spread evenly over the whole run (pitch <= 2 m, so the 2 m pieces overlap and never gap), each turned along its edge.
    // (Until 2026-11-15 the whole |a| < 3 was left out: 6 m for the 4 m gate, a 1 m gap either side of it; Pavel's report on Hollow Anchor.)
    spec.poly.forEach(([a0, b0], i) => {
      const [a1, b1] = spec.poly[(i + 1) % spec.poly.length]!, len = Math.hypot(a1 - a0, b1 - b0), da = (a1 - a0) / len, db = (b1 - b0) / len
      const yaw = worldYaw(da, db), onGate = Math.abs(b0 - front) < 1e-9 && Math.abs(b1 - front) < 1e-9
      let runs: [number, number][] = [[0, len]]
      if (onGate) { const t0 = Math.min((-2 - a0) / da, (2 - a0) / da), t1 = Math.max((-2 - a0) / da, (2 - a0) / da); runs = ([[0, t0], [t1, len]] as [number, number][]).filter((r) => r[1] - r[0] > 0.5) } // (a sliver of less than 0.5 m beside the gate is covered by the neighbouring piece's overlap: it gets no piece of its own)
      for (const [s, e] of runs) {
        const n = Math.ceil((e - s) / 2 - 1e-9)
        for (let k = 0; k < n; k++) {
          const t = s + (k + 0.5) * (e - s) / n, a = a0 + da * t, b = b0 + db * t
          put('castle-wall', a, b, yaw)
          solid(a, b, 1.4, 'wall')
        }
      }
    })
  }
  put('castle-gate', 0, front, alongA)
  for (const a of [-1.7, 1.7]) solid(a, front, 1.3, 'wall') // the gate's two sides: the opening is too narrow for the hull anyway

  // Corner towers (one on every vertex of the wall), four pieces stacked (base, middle, windows, roof: 9.4 m, the wall is 4.4 m; Q263: the hat roofs used to sit right on the wall tops), on the sand (no platform).
  spec.corners.forEach(([a, b], i) => {
    let yaw = Math.floor(rng() * 4) * Math.PI / 2 // (one draw per tower, as ever)
    if (!spec.legacy) { // an angle that is not a right one (hexagon, octagon): the tower turns to the corner's bisector, so its square body hides the joint of the two walls
      const [pa, pb] = spec.poly[(i + spec.poly.length - 1) % spec.poly.length]!, [na, nb] = spec.poly[(i + 1) % spec.poly.length]!
      const l1 = Math.hypot(a - pa, b - pb), l2 = Math.hypot(na - a, nb - b)
      const e1: [number, number] = [(a - pa) / l1, (b - pb) / l1], e2: [number, number] = [(na - a) / l2, (nb - b) / l2]
      if (Math.abs(e1[0] * e2[0] + e1[1] * e2[1]) > 1e-6) { const ox = e1[1] + e2[1], oy = -e1[0] - e2[0]; yaw = worldYaw(ox, oy) } // outward normals (e.b, -e.a) of the two edges, summed
    }
    let y = put('tower-base', a, b, yaw, y0)
    y = put('tower-middle', a, b, yaw, y)
    y = put('tower-middle-windows', a, b, yaw, y)
    lamp(a, b, put('tower-roof', a, b, yaw, y) + 0.5)
    solid(a, b, 2.2, 'tower')
  })
  // The inner towers (Q290; one, or two in the big villages): one base at the bottom only, then middle and windows levels alternating, crowned by a watch (taller than the corner towers' 9.4 m). Like the corner towers they stand on the sand, with no platform (Pavel 2026-11-14).
  for (const [ta, tb] of spec.towers) {
    let y = y0
    y = put('tower-base', ta, tb, 0, y)
    for (const m of ['tower-middle', 'tower-middle-windows', 'tower-middle', 'tower-middle-windows'] as const) y = put(m, ta, tb, 0, y)
    lamp(ta, tb, put('tower-watch', ta, tb, 0, y) + 0.5)
    solid(ta, tb, 1.85, 'tower')
  }
  for (const a of [-3.2, 3.2]) lamp(a, front + 1.6, y0 + 3.6)

  // The way a house's door faces (a unit step in a or b): toward the walkway column (a = 0), or along b when the house sits on it.
  const doorDir = (a: number, b: number): [number, number] => { const sa = Math.abs(a) > 0.5 ? -Math.sign(a) : 0; return [sa, sa === 0 ? -Math.sign(b || 1) : 0] }
  // Houses (structure + roof) in some of the spec's slots (the home village: 4-6 of eight round the centre), shuffled, jittered and turned a quarter turn at a time.
  const slots: [number, number][] = spec.slots.map(([a, b]) => [a, b])
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slots[i], slots[j]] = [slots[j]!, slots[i]!]
  }
  const drawn = 4 + Math.floor(rng() * 3) // (the home village's own count; the others' is in their spec. The draw is made either way: the stream after it is the same)
  const houses = spec.legacy ? drawn : spec.houses
  const houseTop: number[] = [] // each house's deck top: its door stands there
  const houseYaw: number[] = []
  for (const [sa, sb] of slots.slice(0, houses)) {
    const a = sa + (rng() - 0.5) * 2, b = sb + (rng() - 0.5) * 2
    const yaw = Math.floor(rng() * 4) * Math.PI / 2
    const [da, db] = doorDir(a, b)
    const deck = platform(a + da * PORCH, b + db * PORCH, HOUSE_SCALE, yaw)
    const top = put('structure', a, b, yaw, deck.y)
    put('structure-roof', a, b, yaw, top)
    houseYaw.push(yaw)
    solid(a, b, 1.6, 'house')
    housePos.push([a, b])
    houseTop.push(deck.y)
  }

  // Beds (Q291): two in each house, long axis along the house's Z, standing on the deck.
  const beds: Bed[] = []
  const bedPlacements: Placed[] = [] // appended last, so the other placements keep their order
  housePos.forEach(([a, b], i) => {
    const [hx0, hz0] = at(a, b), yaw = houseYaw[i]!, c = Math.cos(yaw), sn = Math.sin(yaw)
    for (const side of [-1, 1]) {
      const x = hx0 + side * BED_SIDE * c, z = hz0 - side * BED_SIDE * sn, y = houseTop[i]!
      beds.push({ id: beds.length, house: i, x, y, z, face: yaw, model: 'nature-bed' })
      bedPlacements.push({ model: 'nature-bed', x, y: y + 0.05 * BED_SCALE, z, yaw, scale: BED_SCALE })
    }
  })

  // Outside the gate, on the harbor side: the home pier (dock slot 0) running out to sea with a flag at its end. (The barrels, crate and chest that stood beside it were removed 2026-11-14: they blocked ships and did nothing.)
  // The other dock slots' piers come after the dressing (`extraPiers`), so this base layout is the same at any dock level above 0.
  const PIER_A = DOCK_A[0]
  /** A pier at local `A`: `tiles` big platforms from b = front + 4.5 every 2.5 m, a small end piece at `small` and a flag on it (or on the last tile); returns the deck top. Its circles are 'dock' colliders. */
  const pier = (A: number, tiles: number, small: number, flag: boolean, to: Placed[]): number => {
    let top = y0
    for (let i = 0; i < tiles; i++) {
      const b = 18.5 + D + i * 2.5, [x, z] = at(A, b)
      to.push({ model: 'structure-platform-dock', x, y: y0, z, yaw: alongA })
      top = y0 + height('structure-platform-dock')
      solid(A, b, 1.25, 'dock')
    }
    const [x, z] = at(A, small)
    to.push({ model: 'structure-platform-dock-small', x, y: y0, z, yaw: alongA }); solid(A, small, 1.0, 'dock')
    if (flag) to.push({ model: 'flag-high', x, y: top, z, yaw: alongB })
    for (const b of [20.5 + D, 25.5 + D]) if (b < small - 0.4) lamp(A + 1.1, b, top + 1.8)
    return top
  }
  const pierTop = dockLevel > 0 ? pier(PIER_A, 4, 28.4 + D, true, placements) : y0 + height('structure-platform-dock')

  // Villager spots (no random numbers). Ids are the array index: doors 0..houses-1 (house order), then plaza, gate, 2 pierEnd, 2 cargo, then the dressing's.
  const spots: Spot[] = []
  const spot = (kind: SpotKind, a: number, b: number, y: number, fa: number, fb: number, house?: number): void => {
    const [x, z] = at(a, b), [x2, z2] = at(a + fa, b + fb)
    const s: Spot = { id: spots.length, kind, x, z, y, face: faceOf(x2 - x, z2 - z) }
    if (house !== undefined) s.house = house
    spots.push(s)
  }
  housePos.forEach(([a, b], i) => { // DOOR_OUT m from the house centre toward the walkway column, on the deck (Q290); faces the walkway
    const [sa, sb] = doorDir(a, b)
    spot('door', a + sa * DOOR_OUT, b + sb * DOOR_OUT, houseTop[i]!, sa, sb, i)
  })
  spot('plaza', spec.plaza[0], spec.plaza[1], y0, 0, -1)
  spot('gate', 0, front + 1.8, y0, 0, 1)
  for (const da of [-0.6, 0.6]) spot('pierEnd', PIER_A + da, 28 + D, pierTop, 0, 1)
  for (const a of [10.5, -5]) spot('cargo', a, 20.2 + D, y0, 0, -1) // (the second moved from a = -7.5 to -5 for the dock at -8, outside the ship lane (-3.5..4.5); the crates and barrels that marked them are gone, the docker still works there)
  // The garden (Q292): in a free house slot (or anywhere inside the walls that fits), clear of everything so far and of the walkway (which gets a branch to its gate). The dressing is laid round it: its fence circles are colliders for it, and the stalls use the other free slots.
  const walkBase: [number, number][] = DOCK_A.slice(0, dockLevel).map((A): [number, number] => [A, 18.5 + D]) // the pier roots of the built docks
  const garden = gardenOf({
    at, y0, slots: spec.gardenAt ? [[spec.gardenAt[0], spec.gardenAt[1]], ...slots.slice(houses)] : slots.slice(houses), colliders, decks, keepOut: spots, cols: spec.garden.cols, rows: spec.garden.rows,
    scan: spec.legacy ? undefined : scanPoints(spec),
    floor: (target) => floorOf(seed, at, y0, alongA, housePos, [...walkBase, target], spec),
  })
  const lightY = lanterns.reduce((sum, l) => sum + l.y, 0) / lanterns.length
  // The market (L and XL villages): the stalls take the free slots nearest the plaza first, so they cluster into a market round it.
  const free = slots.slice(houses).filter(([a, b]) => !garden || (spec.legacy
    ? at(a, b).every((v, k) => Math.abs(v - (k === 0 ? garden.x : garden.z)) > 0.5) // (the home village's old test also drops every slot that shares a row or column with the garden: kept as it was, its stalls are pinned)
    : at(a, b).some((v, k) => Math.abs(v - (k === 0 ? garden.x : garden.z)) > 0.5))) // (the others: only the garden's own slot)
  if (!spec.legacy && (spec.size === 'L' || spec.size === 'XL')) free.sort((p, q) => Math.hypot(p[0] - spec.plaza[0], p[1] - spec.plaza[1]) - Math.hypot(q[0] - spec.plaza[0], q[1] - spec.plaza[1]))
  const dressing = dressingOf({ seed, spec, at, y0, pierTop, alongA, alongB, housePos, mats: Math.max(0, houses * TUNING.villagers.perHouse + TUNING.villagers.extra - beds.length) + TUNING.rescue.matsReserve, // (Q280: the last matsReserve are kept for the people who come home; this stays pure and never reads the stranded sites)
     freeSlots: free, gardenFence: garden?.colliders, colliders: garden ? [...colliders, ...garden.colliders] : colliders, decks })
  placements.push(...dressing.placements)
  colliders.push(...dressing.colliders)
  lanterns.push(...dressing.lanterns)
  const spotBase = spots.length
  for (const d of dressing.spots) spots.push({ ...d, id: spots.length })
  for (const m of dressing.mats) beds.push({ id: beds.length, house: -1, x: m.x, y: m.y, z: m.z, face: m.yaw, model: 'nature-bed_floor', spot: spotBase + m.spot })
  decks.push(...dressing.decks)
  placements.push(...platforms, ...bedPlacements)
  // The other dock slots (after the dressing, so the base layout and the dressing's draws are unchanged): slot 1 a full pier, slot 2 a shorter one (the pad ends 36 m out). Only the built slots get a pier.
  if (dockLevel > 1) pier(DOCK_A[1], 4, 28.4 + D, true, placements)
  if (dockLevel > 2) pier(DOCK_A[2], 3, 25.9 + D, true, placements)

  // The walkways (Q290) come last, once the stalls and benches exist: from the gate to the (first) inner tower, a branch to each house, and an L-shaped branch to each stall, customer and bench, and to the pier's root (7, front + 4.5).
  const walk: [number, number][] = [...spots.filter((s) => s.kind === 'stall' || s.kind === 'customer' || s.kind === 'bench').map((s): [number, number] => [(s.x - cx) * -hz + (s.z - cz) * hx, (s.x - cx) * hx + (s.z - cz) * hz]), ...walkBase]
  if (garden) {
    placements.push(...garden.fence, ...garden.dirt)
    colliders.push(...garden.colliders)
    for (const c of garden.cells) {
      const s: Spot = { id: spots.length, kind: 'plot', x: c.stand.x, z: c.stand.z, y: c.y, face: c.stand.face, plot: garden.cells.indexOf(c) }
      c.spot = s.id
      spots.push(s)
    }
    walk.push(garden.target)
    lanterns.push({ x: garden.gate.x + garden.gate.dx * 0.5 + garden.gate.dz * 1.2, y: garden.y + 1.3, z: garden.gate.z + garden.gate.dz * 0.5 - garden.gate.dx * 1.2 }) // a lamp beside the gate
  }
  placements.unshift(...floorOf(seed, at, y0, alongA, housePos, walk, spec)) // first, as it always was

  const [dxw, dzw] = at(DOCK_A[0] + MOOR_OFF, MOOR_B + D)
  const [gx, gz] = at(0, front + 1.8)
  // The ship's sim heading ψ faces (-sin ψ, -cos ψ): out to sea along the harbor direction.
  const heading = Math.atan2(-hx, -hz)
  const docks: Dock[] = DOCK_A.slice(0, dockLevel).map((A, slot) => {
    const [x, z] = at(A + MOOR_OFF, MOOR_B + D), [px, pz] = at(A, (slot === 2 ? 25.9 : 28.4) + D)
    return { slot, pier: { x: px, z: pz }, x, z, heading, berth: dockBerthOf(cx, cz, harbor, slot, front) }
  })
  return { cx, cz, harbor, houses, size: spec.size, shape: spec.shape, front, padExtra: spec.padExtra, bounds: spec.bounds, spec: spec.legacy ? { ...spec, houses } : spec, placements, colliders, lanterns, lightY, dock: { x: dxw, z: dzw, heading }, dockLevel, docks, gate: { x: gx, z: gz }, berth: berthOf(cx, cz, harbor, front), spots, beds, decks, ...(garden ? { garden } : {}) }
}

/** The home village for a seed. */
export const homeVillage = (seed: number): Village => layoutVillage(seed)
