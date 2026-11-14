// A walled home village (M2 slice 1), laid out deterministically from a seed. Pure: no engine, no DOM. It returns what to
// draw (model placements) and what is solid (circle colliders); the view only places models, the physics only reads colliders.
//
// Local frame: `b` runs outward through the gate toward the harbor, `a` runs across (a = right of the harbor direction).
// Square wall 28 m across (Kenney wall pieces are 2 m wide, 2.8 m thick, 4.4 m tall), a tower at each corner, a tall
// tower in the middle, 4-6 houses with roofs. The gate (castle-gate, 4 m wide) is narrower than the 4.8 m ship, so the
// ship never goes in: the dock, flag and barrels are outside the walls, on the harbor side.
import type { Collider } from './collision.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { gardenOf, type Garden } from './gardens.ts'
import { dressingOf } from './villageDressing.ts'
import { faceOf, HOUSE_SCALE, platformAt, TOWER_SCALE, type Deck, type Spot, type SpotKind } from './villageSpots.ts'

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
  /** How many houses it has (4-6): the village's size, with its routes (`villageSizes`, routes.ts). */
  houses: number
  placements: Placed[]
  colliders: Collider[]
  /** Lantern positions (world x, y, z): the corner towers and the central tower, both sides of the gate, the pier. Lit at dusk and night (src/render/lanterns.ts). */
  lanterns: { x: number; y: number; z: number }[]
  /** Mean height of the structural lanterns (towers, gate, pier), before the dressing's low stall and camp-fire glows: where the village's one real light hangs (`villageLightPos`); it must not drop when the dressing adds lamps. */
  lightY: number
  /** Where the ship ties up: position and sim heading (facing out to sea). */
  dock: { x: number; z: number; heading: number }
  /** Centre of the gate on the outside of the wall. */
  gate: { x: number; z: number }
  /** Where a trade ship moors (Q213): see `berthOf`. */
  berth: Berth
  /** Where villagers go (Q274): doors, plaza, gate, pier ends, cargo, plus the dressing's stalls, benches and shore spots. `Spot.id` is the index in this array. */
  spots: Spot[]
  /** The beds: two in every house (house order, then bed order: ids 0..2*houses-1), then the floor mats round the camp fire (Q291). */
  beds: Bed[]
  /** The houses' roofs, index = house (the same `Placed` objects as in `placements`): a roof is hidden while somebody sleeps in its house and the camera is near (src/sim/roofCut.ts). */
  roofs: Placed[]
  /** The raised platforms the structures stand on (Q290): walkers rise onto a deck at its edge (`groundAt`, villagers.ts). */
  decks: Deck[]
  /** The fenced vegetable garden (Q292, src/sim/gardens.ts), or undefined when none fits. Its fence and dirt rows are in `placements`, its fence circles in `colliders`, its cells' standing places are the 'plot' spots. */
  garden?: Garden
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
/** The berth is this far out on the harbor side: 7.6 m beyond the end of the player's pier (b = 28.4), about 12 m from the dock spot (b = 24), still on the flat pad. */
const BERTH_B = 36

/** Pure geometry from the village's place and harbor direction (no random numbers: nothing else in the village moves when it changes). */
export function berthOf(cx: number, cz: number, harbor: readonly [number, number]): Berth {
  const [hx, hz] = harbor
  const rx = -hz, rz = hx // across axis
  const x = cx + BERTH_B * hx, z = cz + BERTH_B * hz
  return { x, z, heading: Math.atan2(-rx, -rz), entry: { x: x - rx * BERTH_LEAD, z: z - rz * BERTH_LEAD }, exit: { x: x + rx * BERTH_LEAD, z: z + rz * BERTH_LEAD } }
}

/** A liner's anchorage (Q240): the berth pushed `out` (default TUNING.liners.anchorOut) metres further out along the harbor direction, with the berth's heading and its entry / exit lead (a `Berth` for the route planner). Pure geometry. */
export function anchorOf(cx: number, cz: number, harbor: readonly [number, number], out = TUNING.liners.anchorOut): Berth {
  const [hx, hz] = harbor
  const rx = -hz, rz = hx
  const x = cx + (BERTH_B + out) * hx, z = cz + (BERTH_B + out) * hz
  return { x, z, heading: Math.atan2(-rx, -rz), entry: { x: x - rx * BERTH_LEAD, z: z - rz * BERTH_LEAD }, exit: { x: x + rx * BERTH_LEAD, z: z + rz * BERTH_LEAD } }
}

/** The home village sits here. The harbor faces south-south-east (the way the ship comes from), exactly at right angles to the
 *  opening wind (windAt blows toward angle 0.5 rad at t = 0), so a ship leaving the dock faces out to sea with the wind on the beam. */
export const HOME = { cx: TUNING.world.homeX, cz: TUNING.world.homeZ, harbor: [Math.sin(0.5), -Math.cos(0.5)] as const }

const HALF = 14 // half the wall square (m)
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
export function floorOf(seed: number, at: (a: number, b: number) => [number, number], y0: number, yaw: number, houses: readonly [number, number][], targets: readonly [number, number][] = []): Placed[] {
  const rng = stream(seed, 'village:floor')
  const F = TUNING.village
  const out: Placed[] = []
  // Walkway cells (i across, j along the harbor direction): the gate (j = 14) to the tower (0), and from it a row to each house.
  const path = new Set<string>()
  const key = (i: number, j: number): string => `${i},${j}`
  /** An L-shaped branch from the walkway column (a = 0) to cell (ti, tj): across at row tj, then along the column (it may run past the gate to the pier). */
  const branch = (ti: number, tj: number): void => {
    for (let i = Math.min(0, ti); i <= Math.max(0, ti); i++) path.add(key(i, tj))
    for (let j = Math.min(0, tj); j <= Math.max(0, tj); j++) path.add(key(0, j))
  }
  branch(0, 14)
  for (const [ha, hb] of houses) branch(Math.round(ha / CELL_A), Math.round(hb / CELL_B))
  for (const [ta, tb] of targets) branch(Math.round(ta / CELL_A), Math.round(tb / CELL_B))
  const mul = (c: readonly [number, number, number], k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k]
  const ramp = (d: number, reach: number): number => d < 0 ? 0 : Math.max(0, 1 - d / reach)
  const cells = [...path].map((k) => k.split(',').map(Number) as [number, number]).sort((p, q) => p[0] - q[0] || p[1] - q[1])
  for (const [i, j] of cells) {
    const a = i * CELL_A, b = j * CELL_B
    const wall = HALF - Math.max(Math.abs(a), Math.abs(b)), corner = Math.hypot(HALF - Math.abs(a), HALF - Math.abs(b))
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

/** The house count (4-6) `layoutVillage` would give a layout seed, without building the village: it replays the layout stream's draws up to it (4 tower yaws, 7 slot shuffle swaps, then the count). */
export function houseCount(layout: number): number {
  const rng = stream(layout, 'village')
  for (let i = 0; i < 4 + 7; i++) rng()
  return 4 + Math.floor(rng() * 3)
}

export function layoutVillage(seed: number, cx = HOME.cx, cz = HOME.cz, harbor: readonly [number, number] = HOME.harbor): Village {
  const rng = stream(seed, 'village')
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
  for (let k = -13; k <= 13; k += 2) {
    // Q290: the piece at k = +-13 would run into a corner tower's platform (the wall stops at its edge); its collider stays.
    const corner = Math.abs(k) === 13
    if (!corner) put('castle-wall', k, -HALF, alongA)
    solid(k, -HALF, 1.4, 'wall')
    if (!corner) put('castle-wall', -HALF, k, alongB)
    solid(-HALF, k, 1.4, 'wall')
    if (!corner) put('castle-wall', HALF, k, alongB)
    solid(HALF, k, 1.4, 'wall')
    if (Math.abs(k) >= 3) { if (!corner) put('castle-wall', k, HALF, alongA); solid(k, HALF, 1.4, 'wall') }
  }
  put('castle-gate', 0, HALF, alongA)
  for (const a of [-1.7, 1.7]) solid(a, HALF, 1.3, 'wall') // the gate's two sides: the opening is too narrow for the hull anyway

  // Corner towers, four pieces stacked (base, middle, windows, roof: 9.4 m, the wall is 4.4 m; Q263: the hat roofs used to sit right on the wall tops), each on a platform (Q290).
  for (const [a, b] of [[-HALF, -HALF], [HALF, -HALF], [-HALF, HALF], [HALF, HALF]] as const) {
    const yaw = Math.floor(rng() * 4) * Math.PI / 2
    let y = platform(a, b, TOWER_SCALE, yaw).y
    y = put('tower-base', a, b, yaw, y)
    y = put('tower-middle', a, b, yaw, y)
    y = put('tower-middle-windows', a, b, yaw, y)
    lamp(a, b, put('tower-roof', a, b, yaw, y) + 0.5)
    solid(a, b, 2.2, 'tower') // covers the platform's corners (half size 1.875, corners reach 2.65 m) well enough
  }
  // The central tower (Q290): one base at the bottom only, then middle and windows levels alternating, crowned by a watch (12.8 m on its platform, taller than the corner towers' 9.4 m).
  let y = platform(0, 0, TOWER_SCALE, 0).y
  y = put('tower-base', 0, 0, 0, y)
  for (const m of ['tower-middle', 'tower-middle-windows', 'tower-middle', 'tower-middle-windows'] as const) y = put(m, 0, 0, 0, y)
  lamp(0, 0, put('tower-watch', 0, 0, 0, y) + 0.5)
  for (const a of [-3.2, 3.2]) lamp(a, HALF + 1.6, y0 + 3.6)
  solid(0, 0, 1.85, 'tower')

  // The way a house's door faces (a unit step in a or b): toward the walkway column (a = 0), or along b when the house sits on it.
  const doorDir = (a: number, b: number): [number, number] => { const sa = Math.abs(a) > 0.5 ? -Math.sign(a) : 0; return [sa, sa === 0 ? -Math.sign(b || 1) : 0] }
  // Houses (structure + roof) in 4-6 of eight slots round the centre, jittered and turned a quarter turn at a time.
  const slots: [number, number][] = [[-8, -8], [8, -8], [-8, 8], [8, 8], [-8, 0], [8, 0], [0, -8], [-4.5, 5]]
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slots[i], slots[j]] = [slots[j]!, slots[i]!]
  }
  const houses = 4 + Math.floor(rng() * 3)
  const houseTop: number[] = [] // each house's deck top: its door stands there
  const roofs: Placed[] = []
  const houseYaw: number[] = []
  for (const [sa, sb] of slots.slice(0, houses)) {
    const a = sa + (rng() - 0.5) * 2, b = sb + (rng() - 0.5) * 2
    const yaw = Math.floor(rng() * 4) * Math.PI / 2
    const [da, db] = doorDir(a, b)
    const deck = platform(a + da * PORCH, b + db * PORCH, HOUSE_SCALE, yaw)
    const top = put('structure', a, b, yaw, deck.y)
    put('structure-roof', a, b, yaw, top)
    roofs.push(placements[placements.length - 1]!)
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

  // Outside the gate, on the harbor side: a pier running out to sea with a flag at its end, and some cargo.
  const PIER_A = 7
  let pierTop = y0
  for (let i = 0; i < 4; i++) {
    const b = 18.5 + i * 2.5
    pierTop = put('structure-platform-dock', PIER_A, b, alongA)
    solid(PIER_A, b, 1.25, 'dock')
  }
  put('structure-platform-dock-small', PIER_A, 28.4, alongA); solid(PIER_A, 28.4, 1.0, 'dock')
  put('flag-high', PIER_A, 28.4, alongB, pierTop)
  for (const b of [20.5, 25.5]) lamp(PIER_A + 1.1, b, pierTop + 1.8)
  for (const [m, a, b, r] of [['barrel', 10.5, 19, 0.7], ['barrel', 10.5, 21.4, 0.7], ['crate', -7.5, 19, 0.85], ['barrel', -9.5, 18.5, 0.7], ['chest', -6, 21, 0.7]] as const) {
    put(m, a, b, Math.floor(rng() * 4) * Math.PI / 2)
    solid(a, b, r, 'prop')
  }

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
  spot('plaza', 0, 4, y0, 0, -1)
  spot('gate', 0, HALF + 1.8, y0, 0, 1)
  for (const da of [-0.6, 0.6]) spot('pierEnd', PIER_A + da, 28, pierTop, 0, 1)
  for (const a of [10.5, -7.5]) spot('cargo', a, 20.2, y0, 0, -1)
  // The garden (Q292): in a free house slot (or anywhere inside the walls that fits), clear of everything so far and of the walkway (which gets a branch to its gate). The dressing is laid round it: its fence circles are colliders for it, and the stalls use the other free slots.
  const walkBase: [number, number][] = [[PIER_A, 18.5]]
  const garden = gardenOf({
    at, y0, slots: slots.slice(houses), colliders, decks, keepOut: spots,
    floor: (target) => floorOf(seed, at, y0, alongA, housePos, [...walkBase, target]),
  })
  const lightY = lanterns.reduce((sum, l) => sum + l.y, 0) / lanterns.length
  const dressing = dressingOf({ seed, at, y0, pierTop, alongA, alongB, housePos, mats: Math.max(0, houses * TUNING.villagers.perHouse + TUNING.villagers.extra - beds.length), freeSlots: slots.slice(houses).filter(([a, b]) => !garden || at(a, b).every((v, k) => Math.abs(v - (k === 0 ? garden.x : garden.z)) > 0.5)), colliders: garden ? [...colliders, ...garden.colliders] : colliders, decks })
  placements.push(...dressing.placements)
  colliders.push(...dressing.colliders)
  lanterns.push(...dressing.lanterns)
  const spotBase = spots.length
  for (const d of dressing.spots) spots.push({ ...d, id: spots.length })
  for (const m of dressing.mats) beds.push({ id: beds.length, house: -1, x: m.x, y: m.y, z: m.z, face: m.yaw, model: 'nature-bed_floor', spot: spotBase + m.spot })
  decks.push(...dressing.decks)
  placements.push(...platforms, ...bedPlacements)

  // The walkways (Q290) come last, once the stalls and benches exist: from the gate to the central tower, a branch to each house, and an L-shaped branch to each stall, customer and bench, and to the pier's root (7, 18.5).
  const walk: [number, number][] = [...spots.filter((s) => s.kind === 'stall' || s.kind === 'customer' || s.kind === 'bench').map((s): [number, number] => [(s.x - cx) * -hz + (s.z - cz) * hx, (s.x - cx) * hx + (s.z - cz) * hz]), [PIER_A, 18.5]]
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
  placements.unshift(...floorOf(seed, at, y0, alongA, housePos, walk)) // first, as it always was

  const [dxw, dzw] = at(2, 24)
  const [gx, gz] = at(0, HALF + 1.8)
  // The ship's sim heading ψ faces (-sin ψ, -cos ψ): out to sea along the harbor direction.
  const heading = Math.atan2(-hx, -hz)
  return { cx, cz, harbor, houses, placements, colliders, lanterns, lightY, dock: { x: dxw, z: dzw, heading }, gate: { x: gx, z: gz }, berth: berthOf(cx, cz, harbor), spots, beds, roofs, decks, ...(garden ? { garden } : {}) }
}

/** The home village for a seed. */
export const homeVillage = (seed: number): Village => layoutVillage(seed)
