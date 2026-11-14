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
import { dressingOf } from './villageDressing.ts'
import { faceOf, type Spot, type SpotKind } from './villageSpots.ts'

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
const height = (model: string): number => MODEL_FOOTPRINTS[model]!.size[1]

/** Yaw that turns a model's +X axis to point along (dx, dz). */
const yawFor = (dx: number, dz: number): number => Math.atan2(-dz, dx)

/** Floor grid cell size (m): path_wood at scale FLOOR_SCALE (a hair over 2, so jitter leaves no gap). */
const FLOOR_SCALE = 2.03
const CELL_A = 2, CELL_B = 1.028 // the cell pitch is the tile at scale 2 (the tile is 1.0 x 0.514 m)

/**
 * The wooden floor inside the walls (Q246, Q266): one path_wood tile per grid cell, looking hand-built. Each tile is turned half a turn (never mirrored: a mirrored instance lights differently), jittered a little, and tinted: a main walkway from the gate to the central tower (plus a branch to every house) of clean light planks, weathered planks elsewhere, dusty sand-coloured planks in the corners and along the walls; a few short planks (path_woodEnd / path_woodCorner) are laid over the weathered cells as patches. Its random numbers come from their own stream, so nothing else in the village depends on them. Exported for the tests.
 */
export function floorOf(seed: number, at: (a: number, b: number) => [number, number], y0: number, yaw: number, houses: readonly [number, number][], stalls: readonly [number, number][] = []): Placed[] {
  const rng = stream(seed, 'village:floor')
  const F = TUNING.village
  const out: Placed[] = []
  // Walkway cells (i across, j along the harbor direction): the gate (j = 14) to the tower (0), and from it a row to each house.
  const path = new Set<string>()
  const key = (i: number, j: number): string => `${i},${j}`
  for (let j = 0; j <= 14; j++) path.add(key(0, j))
  for (const [ha, hb] of houses) {
    const hi = Math.round(ha / CELL_A), hj = Math.round(hb / CELL_B)
    for (let i = Math.min(0, hi); i <= Math.max(0, hi); i++) path.add(key(i, hj))
    for (let j = Math.min(0, hj); j <= Math.max(0, hj); j++) path.add(key(0, j))
  }
  const mul = (c: readonly [number, number, number], k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k]
  const ramp = (d: number, reach: number): number => Math.max(0, 1 - d / reach)
  // Q279 (Pavel: planks over every inch is overkill): planks only on the walkways and as the base of the buildings (houses, towers, market stalls); the rest of the pad stays sand.
  const bases: readonly [number, number][] = [...houses, ...stalls, [-HALF, -HALF], [HALF, -HALF], [-HALF, HALF], [HALF, HALF], [0, 0]]
  for (let i = -7; i <= 7; i++) for (let j = -14; j <= 14; j++) {
    const a = i * CELL_A, b = j * CELL_B
    const onPath = path.has(key(i, j))
    if (!onPath && !bases.some(([ba, bb]) => Math.abs(a - ba) <= F.floorBaseReach && Math.abs(b - bb) <= F.floorBaseReach)) continue
    const wall = HALF - Math.max(Math.abs(a), Math.abs(b)), corner = Math.hypot(HALF - Math.abs(a), HALF - Math.abs(b))
    const dusty = !onPath && rng() < Math.max(ramp(wall, F.floorDustWall) * 0.6, ramp(corner, F.floorDustCorner))
    const base: readonly [number, number, number] = onPath ? F.floorPathTint : dusty ? F.floorDustTint : F.floorWeatherTint
    const tint = mul(base, 1 + (rng() - 0.5) * 0.1) // every plank slightly its own shade
    const half = rng() < 0.5 ? Math.PI : 0
    const [x, z] = at(a + (rng() - 0.5) * 0.03, b + (rng() - 0.5) * 0.03)
    out.push({ model: 'nature-path_wood', x, y: y0 + (dusty ? 0.012 : 0.02) + rng() * 0.004, z, yaw: yaw + half + (rng() - 0.5) * 0.05, scale: FLOOR_SCALE, tint })
    if (!onPath && !dusty && Math.abs(i) < 7 && Math.abs(j) < 14 && rng() < F.floorPatch) {
      // A patch of short planks laid over the row, a different way up and a bit darker.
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
  const lanterns: { x: number; y: number; z: number }[] = []
  const lamp = (a: number, b: number, y: number): void => { const [x, z] = at(a, b); lanterns.push({ x, y, z }) }
  const solid = (a: number, b: number, r: number, kind: Collider['kind']): void => {
    const [x, z] = at(a, b)
    colliders.push({ x, z, r, kind })
  }

  // Walls: pieces every 2 m between the corner towers; the harbor wall has the gate in the middle instead.
  const alongA = yawFor(rx, rz), alongB = yawFor(hx, hz)
  for (let k = -13; k <= 13; k += 2) {
    put('castle-wall', k, -HALF, alongA); solid(k, -HALF, 1.4, 'wall')
    put('castle-wall', -HALF, k, alongB); solid(-HALF, k, 1.4, 'wall')
    put('castle-wall', HALF, k, alongB); solid(HALF, k, 1.4, 'wall')
    if (Math.abs(k) >= 3) { put('castle-wall', k, HALF, alongA); solid(k, HALF, 1.4, 'wall') }
  }
  put('castle-gate', 0, HALF, alongA)
  for (const a of [-1.7, 1.7]) solid(a, HALF, 1.3, 'wall') // the gate's two sides: the opening is too narrow for the hull anyway

  // Corner towers, four pieces stacked (base, middle, windows, roof: 9.4 m, the wall is 4.4 m; Q263: the hat roofs used to sit right on the wall tops), and the tall central tower (12.2 m: a base level under the 10.2 m complete tower, Q263).
  for (const [a, b] of [[-HALF, -HALF], [HALF, -HALF], [-HALF, HALF], [HALF, HALF]] as const) {
    const yaw = Math.floor(rng() * 4) * Math.PI / 2
    let y = put('tower-base', a, b, yaw)
    y = put('tower-middle', a, b, yaw, y)
    y = put('tower-middle-windows', a, b, yaw, y)
    lamp(a, b, put('tower-roof', a, b, yaw, y) + 0.5)
    solid(a, b, 1.7, 'tower')
  }
  lamp(0, 0, put('tower-complete-large', 0, 0, 0, put('tower-base', 0, 0, 0)) + 0.5) // one level (a 2 m tower-base) under the complete tower: 12.2 m, taller than the corner towers (9.4 m)
  for (const a of [-3.2, 3.2]) lamp(a, HALF + 1.6, y0 + 3.6)
  solid(0, 0, 1.85, 'tower')

  // Houses (structure + roof) in 4-6 of eight slots round the centre, jittered and turned a quarter turn at a time.
  const slots: [number, number][] = [[-8, -8], [8, -8], [-8, 8], [8, 8], [-8, 0], [8, 0], [0, -8], [-4.5, 5]]
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slots[i], slots[j]] = [slots[j]!, slots[i]!]
  }
  const houses = 4 + Math.floor(rng() * 3)
  for (const [sa, sb] of slots.slice(0, houses)) {
    const a = sa + (rng() - 0.5) * 2, b = sb + (rng() - 0.5) * 2
    const yaw = Math.floor(rng() * 4) * Math.PI / 2
    const top = put('structure', a, b, yaw)
    put('structure-roof', a, b, yaw, top)
    solid(a, b, 1.6, 'house')
    housePos.push([a, b])
  }
  placements.unshift(...floorOf(seed, at, y0, alongA, housePos, slots.slice(houses))) // first, as it always was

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
  housePos.forEach(([a, b], i) => { // 1.9 m from the house centre toward the walkway column (a = 0), or along b when the house sits on it; faces the walkway
    const sa = Math.abs(a) > 0.5 ? -Math.sign(a) : 0, sb = sa === 0 ? -Math.sign(b || 1) : 0
    spot('door', a + sa * 1.9, b + sb * 1.9, y0, sa, sb, i)
  })
  spot('plaza', 0, 4, y0, 0, -1)
  spot('gate', 0, HALF + 1.8, y0, 0, 1)
  for (const da of [-0.6, 0.6]) spot('pierEnd', PIER_A + da, 28, pierTop, 0, 1)
  for (const a of [10.5, -7.5]) spot('cargo', a, 20.2, y0, 0, -1)
  const lightY = lanterns.reduce((sum, l) => sum + l.y, 0) / lanterns.length
  const dressing = dressingOf({ seed, at, y0, pierTop, alongA, alongB, housePos, freeSlots: slots.slice(houses), colliders })
  placements.push(...dressing.placements)
  colliders.push(...dressing.colliders)
  lanterns.push(...dressing.lanterns)
  for (const d of dressing.spots) spots.push({ ...d, id: spots.length })

  const [dxw, dzw] = at(2, 24)
  const [gx, gz] = at(0, HALF + 1.8)
  // The ship's sim heading ψ faces (-sin ψ, -cos ψ): out to sea along the harbor direction.
  const heading = Math.atan2(-hx, -hz)
  return { cx, cz, harbor, houses, placements, colliders, lanterns, lightY, dock: { x: dxw, z: dzw, heading }, gate: { x: gx, z: gz }, berth: berthOf(cx, cz, harbor), spots }
}

/** The home village for a seed. */
export const homeVillage = (seed: number): Village => layoutVillage(seed)
