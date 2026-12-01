// Skiffs (Q214): small boats (rowing, speed, fishing, sail boats and paddled canoes) that live only in a bubble round the player and are not saved. They moor at village piers,
// visit the big ships that lie at a berth or an anchorage (stopping alongside on the starboard side, or the port side when a pier or rock is on the starboard one, Q534), and nose up to island shores. Each one is a plain
// `Skiff` (a ShipPose plus a hull, a behaviour and a target); `stepSkiffs` advances them by a fixed dt and is pure and deterministic: every random number comes from
// stream(seed, 'skiff:<serial>') (the spawn) or stream(seed, 'skiff:<id>:<n>') (the n-th decision of a skiff), and the only inputs are the world pieces in `SkiffCtx`,
// the player and the tick count.
// A trip is free pursuit (no route search) with the same nine-heading, four-second look-ahead avoidance the trade ships use; it is only accepted if the open-water grid
// (`isOpen`, routes.ts) holds every 8 m along the straight line from where the skiff is to where it is going. Count: up to TUNING.skiffs.count within `bubble` metres of
// the player; one that gets beyond `despawn` metres is removed; new ones appear only 200-500 m from the player.
import { stormEta, type StormView } from './stormShelter.ts'
import { forward, right } from './axes.ts'
import { buried, ignoreBuried, nearby, type BuriedMemory, type Collider, type ColliderHash } from './collision.ts'
import { HULLS, type HullKind } from './hulls.ts'
import { islandKeepOut, islandReach, type Island } from './islands.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { heightAt } from './terrain.ts'
import { stream } from './rng.ts'
import { getMarinas, marinaDist, toWorld, type Marina } from './marinas.ts'
import { isOpenBoatSteer } from './openSteer.ts' // (Q518: NPC boats also keep out of the pirate line's cut-off region; Q238: and of the houseboat villages)
import { isOpenBoat } from './routes.ts'
import { hullColliders, placementAt, type ShipPlacement, type ShipPose } from './traffic.ts'
import { TUNING } from './tuning.ts'
import type { Village } from './village.ts'

export type SkiffHull = 'row' | 'speed' | 'fishing' | 'sail' | 'canoe'
type Pt = { x: number; z: number }
/** A planned trip: the target, the villages next to its ends, the houseboat village / lighthouse zone it may use (`ma`, `kz`) and, for a lighthouse, the waypoint to sail round the island by. */
type Trip = { target: SkiffTarget; va: number; vb: number; ma: number; kz?: Pt; via?: Pt[] }
export type SkiffBehaviour = 'moored' | 'travelling' | 'alongside' | 'recovering'
/** Where a skiff is moored / going: a spot on a village pier, the side of a big ship, a point off an island shore, or just where it floats ('sea', after a failed trip). */
export type SkiffTarget =
  | { kind: 'pier'; village: number; spot: number; x: number; z: number; heading: number }
  | { kind: 'ship'; ship: number; x: number; z: number; /** Q534: the side it lies on, 1 = starboard (the default), -1 = port: the one clear of piers and rocks (`alongsideSide`). */ side?: 1 | -1 }
  | { kind: 'shore'; x: number; z: number; heading: number }
  /** Q238 slice 4: an errand to a houseboat village: the berth at the end of its quay (`spot` 0 / 1 = the -v / +v end, `marinaTip`). */
  | { kind: 'marina'; marina: number; spot: number; x: number; z: number; heading: number }
  /** Q799: a supply errand to the keeper of a lighthouse (Otto / Walter stay at their towers): the mooring by the tower's work spot (`keeperMoor`); `village` = the keeper's village (the way home). Not saved (skiffs never are). */
  | { kind: 'keeper'; tower: number; village: number; x: number; z: number; heading: number }
  | { kind: 'sea'; x: number; z: number }

export interface Skiff extends ShipPose, BuriedMemory {
  /** The serial it was spawned with (unique for the life of the `Skiffs` state; the key of its random stream). */
  id: number
  hull: SkiffHull
  behaviour: SkiffBehaviour
  target: SkiffTarget
  /** Signed speed along the heading (m/s) and the yaw rate (rad/s). */
  speed: number
  yawRate: number
  /** Seconds left of the stay (moored, alongside) or of backing out (recovering). */
  timer: number
  /** Stuck detection: seconds without getting nearer, the best distance to the target so far; failed recoveries in a row. */
  stuckT: number
  stuckD: number
  recoverTries: number
  /** The villages next to where it started / is going (indices; -1 none): open water for `isOpen` includes their own pier area. */
  va: number
  vb: number
  /** Q238 slice 4: the houseboat village (index) whose quay-side approach this skiff may sail into on its present trip (an errand there, or leaving it): -1 / undefined none. Not saved. */
  marina?: number
  /** Failed attempts to sail on from a quay end in a row (after `TUNING.skiffs.marinaGiveUp` it motors out along the lane). Not saved. */
  quayTries?: number
  /** Q238 slice 4: motoring out to a lane point after giving up at a quay end: on arrival it plans again at once (it never lies on the player's approach lane). */
  quayOut?: boolean
  /** Q799: the work spot of the lighthouse whose neighbourhood (`TUNING.skiffs.keeperZone`) is open water to this skiff on its present trip (an errand to the keeper, or leaving: the spot lies inside the open-water grid's island circle). Not saved. */
  kz?: { x: number; z: number }
  /** Q799: a waypoint to sail round the island by on the way to / from a lighthouse (cleared on reaching it, 12 m). Not saved. */
  via?: Pt[]
  /** Decisions taken so far (the key of the next decision's random stream). */
  trips: number
  /** Avoidance state: the heading step chosen last time, the heading it chose, the static colliders round it at the last decision. Not saved. */
  turnK: number
  chosen: number
  hitT: number
  near: Collider[]
}

export interface Skiffs {
  skiffs: Skiff[]
  /** The serial the next spawn attempt uses (a failed attempt uses one up too). */
  serial: number
}

/** A big ship a skiff may visit: a liner or trader lying at an anchorage or berth (the caller lists the ones that are; moving ones are ignored, `speed` < 1 m/s only). */
export interface BigShip { id: number; hull: HullKind; x: number; z: number; heading: number; vx: number; vz: number; /** Q368: a trader under way (the skiffs steer round it and are pushed out of it, but never pick it as a place to tie up). Omitted: it lies still. */ moving?: boolean }

export interface SkiffCtx {
  seed: number
  /** Q820: a SECOND place the player is looking at (the ending's flight shows far places while the ship stays parked): nothing appears, and no stuck skiff is dropped, within sight of it. Absent in normal play. */
  eye?: { x: number; z: number }
  /** The villages by index (the world's `villages[i].village`): where the piers are. */
  villages: readonly Pick<Village, 'cx' | 'cz' | 'harbor'>[]
  /** The islands (shore targets). */
  islands: readonly Island[]
  bigShips: readonly BigShip[]
  player: { x: number; z: number; vx: number; vz: number }
  /** Everything static and solid (village, props), WITHOUT ships. */
  hash?: ColliderHash
  tick: number
  /** The train cars near the player as moving discs (Q332, trains.ts `trainDiscs`): steered round, and pushed out of (the trains never yield). Omitted: no trains. */
  trains?: readonly { x: number; z: number; vx: number; vz: number; r: number }[]
  /** Q558 S2 (Pavel 2026-11-27): the storms (src/sim/stormShelter.ts): a moored skiff does not set out while a storm is at, or reaching, its mooring (it looks again every second). Omitted: no storms. */
  storm?: StormView
  /** Q368: the Ridge Line's runners near the player (trains.ts `runnerPoses`): vessels the skiffs steer round and are pushed out of, like the big ships. Omitted: none. */
  runners?: readonly (ShipPose & { hull: HullKind })[]
  /** Q799: the lighthouses whose keeper stays at the tower (Otto at the rebuilt one, Walter at the Night Watch): `tower` = the lighthouse id, `village` = the keeper's village (index), (x, z) = the work spot where the player's ship stops, (tx, tz) = the tower. Skiffs bring them supplies: see `TUNING.skiffs.keeperChance`. Omitted: none (every skiff behaves as before). */
  keepers?: readonly SkiffKeeper[]
  /** Q793 (Pavel 2026-11-29: traffic follows the docks the player has built, src/sim/worldLife.ts `skiffCount`): how many skiffs live in the bubble. Omitted: `TUNING.skiffs.count`, exactly as before. */
  count?: number
  /** Q793: the villages (indices) whose piers a skiff may moor at or sail to (the ones with a dock built, or all of them after the base). Omitted: every village's piers, exactly as before. A skiff already moored at an unserved pier keeps its place until its next trip. */
  served?: ReadonlySet<number>
}
export interface SkiffKeeper { tower: number; village: number; x: number; z: number; tx: number; tz: number }

/** What the renderer takes (structurally the same as render/traffic.ts FleetItem). */
export interface SkiffItem { id: number; hull: SkiffHull; loaded: false; p: ShipPlacement }

export const newSkiffs = (): Skiffs => ({ skiffs: [], serial: 0 })

const SKIFF_HULLS: readonly (readonly [SkiffHull, number])[] = [['row', 3], ['fishing', 3], ['sail', 2], ['speed', 2], ['canoe', 2]]
/** Mooring spots by a village's gate dock, in the village's local frame (a across, b toward the harbor; legacy front 14): off the +a end of the quay, on the sand short of it (Q338: the quay runs a -6.25..6.25 at b = front + 15.75..18.25; the runner lies further out, beside the quay's end), a hull circle (1.7 m) clear of every dock tile, 3.5 m apart. (Moving them to the -a end made skiffs graze the quay: the traders come in from -a.) */
export const PIER_SPOTS: readonly (readonly [number, number])[] = [[10, 24.3], [10, 27.8]]
/** Trip legs: nearer than MIN_TRIP is not worth sailing, farther than MAX_TRIP (pier to pier: MAX_PIER_TRIP) is not tried. */
const MIN_TRIP = 40, MAX_TRIP = 500, MAX_PIER_TRIP = 450
/** Every trip line is checked every LINE_STEP m with this slack on the open-water grid (the shore points lie 5 m outside the island's blocked circle: 12 m margin - 8). */
const LINE_STEP = 8, SLACK = -8, SHORE_OFFSET = 5
/** The hard limit of the steering: never into the island's own slope (the limit minus 12 m margin), whatever the soft limit says. */
const HARD_SLACK = -12
/** What the skiffs steer through: `isOpenBoatSteer`, except that a skiff on an errand to (or away from) houseboat village `ma` may use the quay-side approach, the ground within `zoneMargin` m of the footprint on the quay's side of the walkway (local u <= `zoneU`), where a marina is otherwise solid (the quay's and the houseboats' own circles still hold it off). */
function isOpen(seed: number, x: number, z: number, a = -1, b = -1, slack = 0, ma = -1, kz?: { x: number; z: number }): boolean {
  if (kz && Math.hypot(x - kz.x, z - kz.z) <= TUNING.skiffs.keeperZone) return isOpenBoatSteer(seed, x, z, a, b, slack - TUNING.skiffs.keeperRelax) // (Q799: the keeper's work spot, inside the island circle)
  return ma >= 0 && inZone(seed, ma, x, z) ? isOpenBoat(seed, x, z, a, b, slack) : isOpenBoatSteer(seed, x, z, a, b, slack)
}
const STEP = 16 * Math.PI / 180
const SAMPLES = [0.8, 1.6, 2.4, 3.2, 4]
const ACCEL = 2.5, BRAKE = 4
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const reachOf = (h: SkiffHull): number => HULLS[h].circles.reduce((m, c) => Math.max(m, Math.abs(c.off) + c.r), 0)
/** The largest reach of any skiff hull (a mooring point must be clear for whichever hull comes). */
const MAX_REACH = Math.max(...SKIFF_HULLS.map(([h]) => reachOf(h)))
const cruiseOf = (h: SkiffHull): number => Math.min(HULLS[h].speed, TUNING.skiffs.speed)
const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)

/** The world position and mooring heading (nose toward the village, the way a boat arriving from the sea lies) of pier spot `spot` of village `v` (measured from its gate wall: `front`, Q300). */
export function pierSpot(v: Pick<Village, 'cx' | 'cz' | 'harbor'> & { front?: number }, spot: number): { x: number; z: number; heading: number } {
  const [hx, hz] = v.harbor, [a, b0] = PIER_SPOTS[spot]!, b = b0 + ((v.front ?? 14) - 14)
  return { x: v.cx + a * -hz + b * hx, z: v.cz + a * hx + b * hz, heading: Math.atan2(hx, hz) }
}

/** Metres from a big ship's middle to the point a skiff lies at beside it: the model's half width + 3, but always clear of the hull circles and the skiff's own. */
export function alongsideOffset(ship: { hull: HullKind }): number {
  const h = HULLS[ship.hull], halfW = MODEL_FOOTPRINTS[h.model]!.size[0] * h.scale / 2, circle = h.circles.reduce((m, c) => Math.max(m, c.r), 0)
  return Math.max(halfW + 3, circle + 1.7 + 0.5)
}
/** The point beside the big ship's starboard side (`side` 1) or port side (-1) where a skiff lies alongside. */
export function alongsidePoint(ship: BigShip, side: 1 | -1 = 1): [number, number] {
  const [rx, rz] = right(ship.heading), k = alongsideOffset(ship) * side
  return [ship.x + rx * k, ship.z + rz * k]
}
/** Q534: true when a skiff of reach `reach` lying at (x, z), any way round, would touch a static solid that is not buried (a pier, a rock, a house...). */
function onSolid(ctx: Pick<SkiffCtx, 'seed' | 'hash'>, x: number, z: number, reach: number): boolean {
  if (!ctx.hash) return false
  const ground = (gx: number, gz: number): number => heightAt(ctx.seed, gx, gz)
  return nearby(ctx.hash, x, z, reach + 1).some((o) => o.kind !== 'ship' && !buried(o, ground, o.x, o.z) && Math.hypot(o.x - x, o.z - z) < o.r + reach)
}
/** Q534 (measured 2026-11-27): every skiff 'dock' graze of the vesselSolids soak was a skiff lying ALONGSIDE a ship berthed by a pier, on the pier side. The side a skiff lies on: starboard when a skiff there is clear of solids, else port; 0 when neither is (the ship is not offered). */
export function alongsideSide(ctx: Pick<SkiffCtx, 'seed' | 'hash'>, ship: BigShip): 1 | -1 | 0 {
  for (const sd of [1, -1] as const) { const [x, z] = alongsidePoint(ship, sd); if (!onSolid(ctx, x, z, MAX_REACH + 0.3)) return sd }
  return 0
}
/** Where a skiff moored to an island shore lies: SHORE_OFFSET m outside the island's blocked circle, on the side toward (x, z). */
export function shorePoint(isl: Island, x: number, z: number): { x: number; z: number; heading: number } {
  const r = Math.max(islandReach(isl), islandKeepOut(isl)) + SHORE_OFFSET, dx = x - isl.x, dz = z - isl.z, d = Math.hypot(dx, dz) || 1
  const nx = dx / d, nz = dz / d
  return { x: isl.x + nx * r, z: isl.z + nz * r, heading: headingOf(-nz, nx) } // (along the shore)
}

/** Local u of the world point (x, z) in the marina's frame (along the walkway, 0 at the quay). */
const localU = (m: Pick<Marina, 'x' | 'z' | 'yaw'>, x: number, z: number): number => (x - m.x) * Math.cos(m.yaw) + (z - m.z) * Math.sin(m.yaw)
/** Local v of the world point (x, z) in the marina's frame (across the walkway). */
const localV = (m: Pick<Marina, 'x' | 'z' | 'yaw'>, x: number, z: number): number => -(x - m.x) * Math.sin(m.yaw) + (z - m.z) * Math.cos(m.yaw)
/** Is (x, z) in marina `mi`'s quay-side approach (see `isOpen`)? */
function inZone(seed: number, mi: number, x: number, z: number): boolean {
  const m = getMarinas(seed)[mi], K = TUNING.skiffs
  return !!m && localU(m, x, z) <= K.marinaZoneU && marinaDist(m, x, z) <= K.marinaZoneMargin
}

/** Q238 slice 4: where a skiff lies at the end of a houseboat village's quay: `marinaTipV` m out along the quay's line (past its end at 6.25 m, off the mooring lane the player's ship uses 5 m out from the quay: the lane's widest hull, a trader's, spans u -7.8 to -2.2), `marinaTipU` m toward the walkway, nose out (away from the quay's middle). `side` is the sign of local v (1: the +v end). */
export function marinaTip(m: Pick<Marina, 'x' | 'z' | 'yaw'>, side: 1 | -1): { x: number; z: number; heading: number } {
  const K = TUNING.skiffs, [x, z] = toWorld(m, K.marinaTipU, side * K.marinaTipV)
  return { x, z, heading: headingOf(-Math.sin(m.yaw) * side, Math.cos(m.yaw) * side) } // (nose OUT along the quay's line, away from the berth: it leaves straight ahead and turns beyond the berth's box; a nose-in skiff drifted ahead along the quay toward the player's ship while it turned)
}

/** Does the straight line (x0, z0) -> (x1, z1) pass through marina `mi`'s berth box (local u from -13 to -0.5, |v| up to 11.5: the player's ship at the mooring lane, whatever its hull, and a margin a turning skiff needs round it)? A skiff's errand line never does: it neither sails across the player's berth nor takes it. */
function crossesBerth(seed: number, mi: number, x0: number, z0: number, x1: number, z1: number): boolean {
  const m = getMarinas(seed)[mi]
  if (!m) return false
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2))
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, u = localU(m, x, z), v = localV(m, x, z)
    if (u >= -13 && u <= -0.5 && Math.abs(v) <= 11.5) return true
  }
  return false
}

/** Is the straight line from the skiff to (tx, tz) free of the static solids (walls, houses, rocks, the quay and the houseboats) for the first `look` m and the last `look` m, by a hull circle's width? The errands to a houseboat village ask it (a skiff at a village pier whose line to the quay's end ran through the village's own wall sat there and backed out for ever); the older trips do not, so their random draws and the soak's baseline stay as they were. */
export function lineClearOfSolids(ctx: SkiffCtx, s: Pick<Skiff, 'x' | 'z' | 'hull'>, tx: number, tz: number, look = 60): boolean {
  if (!ctx.hash) return true
  const len = Math.hypot(tx - s.x, tz - s.z), n = Math.max(1, Math.ceil(len / 3)), r = reachOf(s.hull) + 0.3, ground = (x: number, z: number): number => heightAt(ctx.seed, x, z)
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * len
    if (d > look && len - d > look) continue
    const x = s.x + (tx - s.x) * (d / len || 0), z = s.z + (tz - s.z) * (d / len || 0)
    for (const c of nearby(ctx.hash, x, z, r)) if (c.kind !== 'ship' && !buried(c, ground, c.x, c.z) && Math.hypot(c.x - x, c.z - z) < c.r + r) return false
  }
  return true
}

/** The index of the village within 160 m of the point (its pier area is open water for the trip), or -1. */
function villageNear(ctx: SkiffCtx, x: number, z: number): number {
  let best = -1, bd = 160
  ctx.villages.forEach((v, i) => { const d = Math.hypot(v.cx - x, v.cz - z); if (d < bd) { bd = d; best = i } })
  return best
}

/** Is the straight line from (x0, z0) to (x1, z1) open water at every 8 m (villages `a` and `b` own their areas)? */
export function lineOpen(seed: number, x0: number, z0: number, x1: number, z1: number, a: number, b: number, ma = -1, kz?: { x: number; z: number }): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / LINE_STEP))
  for (let i = 1; i <= n; i++) {
    const t = i / n
    if (!isOpen(seed, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, a, b, SLACK, ma, kz)) return false
  }
  return true
}

type Kind = 'pier' | 'ship' | 'shore' | 'marina'
interface Candidate { kind: Kind; target: SkiffTarget }

/** Every place a skiff could go (or spawn) at the moment, within [lo, hi] metres of (ox, oz): free pier spots, big ships nobody is at, island shores (the point nearest (sx, sz)). */
function candidates(st: Skiffs, ctx: SkiffCtx, self: Skiff | undefined, ox: number, oz: number, sx: number, sz: number, lo: number, hi: number, kinds: ReadonlySet<Kind>): Candidate[] {
  const out: Candidate[] = []
  const inRange = (x: number, z: number): boolean => { const d = Math.hypot(x - ox, z - oz); return d >= lo && d <= hi }
  const others = st.skiffs.filter((s) => s !== self)
  if (kinds.has('pier'))
    ctx.villages.forEach((v, i) => {
      if (ctx.served && !ctx.served.has(i)) return // (Q793: no skiffs at a village without a dock)
      for (let j = 0; j < PIER_SPOTS.length; j++) {
        if (others.some((s) => s.target.kind === 'pier' && s.target.village === i && s.target.spot === j)) continue
        const p = pierSpot(v, j)
        if (inRange(p.x, p.z)) out.push({ kind: 'pier', target: { kind: 'pier', village: i, spot: j, ...p } })
      }
    })
  if (kinds.has('marina'))
    getMarinas(ctx.seed).forEach((m, i) => { // Q238 slice 4: one skiff at a houseboat village at a time; the end of the quay on the skiff's own side of it (never the way past the player's berth in the middle)
      if (others.some((s) => (s.target.kind === 'marina' && s.target.marina === i) || [1, -1].some((sd) => { const q = marinaTip(m, sd as 1 | -1); return Math.hypot(s.x - q.x, s.z - q.z) < TUNING.skiffs.marinaClaimRange }))) return // (a skiff lying at an end, whatever it is heading for, still holds the village)
      const v = localV(m, sx, sz)
      if (Math.abs(v) < TUNING.skiffs.marinaMinSide) return
      const side: 1 | -1 = v > 0 ? 1 : -1, p = marinaTip(m, side)
      if (inRange(p.x, p.z)) out.push({ kind: 'marina', target: { kind: 'marina', marina: i, spot: side === 1 ? 1 : 0, ...p } })
    })
  if (kinds.has('ship'))
    for (const b of ctx.bigShips) {
      if (b.moving || Math.hypot(b.vx, b.vz) >= 1 || others.some((s) => s.target.kind === 'ship' && s.target.ship === b.id)) continue
      const side = alongsideSide(ctx, b)
      if (!side) continue // (Q534: both sides against a pier or a rock: not a place to lie)
      const [x, z] = alongsidePoint(b, side)
      if (inRange(x, z)) out.push({ kind: 'ship', target: { kind: 'ship', ship: b.id, x, z, side } })
    }
  if (kinds.has('shore'))
    for (const isl of ctx.islands) {
      if (others.some((s) => s.target.kind === 'shore' && dist(s.target, shorePoint(isl, ox, oz)) < 6)) continue
      const p = shorePoint(isl, sx, sz) // (Q534: not one inside a rock: seed 5 has one, and a skiff moored there lay 5 m into it)
      if (inRange(p.x, p.z) && !onSolid(ctx, p.x, p.z, MAX_REACH + 0.3)) out.push({ kind: 'shore', target: { kind: 'shore', ...p } })
    }
  return out
}

/** The weights of the next trip by what the skiff is at now (plan: pier -> big ship 35, big ship -> pier 25, pier -> pier 15, pier or ship -> shore 25). */
const tripWeights = (origin: SkiffTarget['kind']): Partial<Record<Kind, number>> => {
  switch (origin) {
    case 'pier': return { ship: 35, pier: 15, shore: 25 }
    case 'ship': return { pier: 25, shore: 25 }
    case 'keeper': return { pier: 80, ship: 10, shore: 10 } // (Q799: from a lighthouse a skiff goes home; `keeperHome` tries the keeper's own village first)
    case 'marina': return { pier: 60, ship: 15, shore: 15 } // (Q238 slice 4: from a quay's end a skiff mostly sails home)
    default: return { ship: 35, pier: 25, shore: 10 } // shore and sea
  }
}

/** Picks the next target for a skiff at (x, z) that is at `origin`: a weighted kind, a candidate, and the straight line must be open; up to 8 tries. */
function pickTrip(st: Skiffs, ctx: SkiffCtx, self: Skiff, origin: SkiffTarget['kind'], rng: () => number): Trip | undefined {
  const W = tripWeights(origin)
  const kinds = new Set<Kind>(Object.keys(W) as Kind[])
  const all = candidates(st, ctx, self, self.x, self.z, self.x, self.z, MIN_TRIP, MAX_TRIP, kinds)
  const pool = all.filter((c) => c.kind !== 'pier' || origin !== 'pier' || Math.hypot(c.target.x - self.x, c.target.z - self.z) <= MAX_PIER_TRIP)
  const kz = zoneOf(self), va = villageNear(ctx, self.x, self.z), here = (self.marina ?? -1) >= 0 ? self.marina! : -1 // (here: a skiff on an errand or leaving a houseboat village's quay, also when it replans after getting stuck there, may use its approach; any other skiff has marina -1 and steers as it always did)
  for (let tries = 0; tries < 8 && pool.length; tries++) {
    const present = (['pier', 'ship', 'shore'] as Kind[]).filter((k) => pool.some((c) => c.kind === k) && (W[k] ?? 0) > 0)
    if (!present.length) return undefined
    let u = rng() * present.reduce((n, k) => n + W[k]!, 0), kind = present[0]!
    for (const k of present) { if (u < W[k]!) { kind = k; break } u -= W[k]! }
    const of = pool.filter((c) => c.kind === kind), c = of[Math.floor(rng() * of.length)]!
    const vb = villageNear(ctx, c.target.x, c.target.z)
    const ma = here
    if (ma >= 0 && crossesBerth(ctx.seed, ma, self.x, self.z, c.target.x, c.target.z)) continue
    if (ma >= 0 && !lineClearOfSolids(ctx, self, c.target.x, c.target.z)) continue
    if (lineOpen(ctx.seed, self.x, self.z, c.target.x, c.target.z, va, vb, ma, kz)) return { target: c.target, va, vb, ma, ...(kz ? { kz } : {}) }
  }
  return undefined
}

function pickHull(u: number): SkiffHull {
  const total = SKIFF_HULLS.reduce((a, [, w]) => a + w, 0)
  let x = u * total
  for (const [k, w] of SKIFF_HULLS) { if (x < w) return k; x -= w }
  return SKIFF_HULLS[0]![0]
}

const between = (rng: () => number, [lo, hi]: readonly [number, number]): number => lo + rng() * (hi - lo)

function blank(id: number, hull: SkiffHull, target: SkiffTarget, x: number, z: number, heading: number): Skiff {
  return { id, hull, x, z, heading, vx: 0, vz: 0, behaviour: 'moored', target, speed: 0, yawRate: 0, timer: 0, stuckT: 0, stuckD: Infinity, recoverTries: 0, va: -1, vb: -1, trips: 0, turnK: 0, chosen: heading, hitT: Infinity, near: [] }
}

interface SpawnRange { lo: number; hi: number; midTrip: boolean }

/** One spawn attempt (always uses up a serial): a hull, then an endpoint (pier spot 3, big ship 2, island shore 2 by weight) between lo and hi metres from the player; with `midTrip` half of them start on a trip instead. Returns the skiff or undefined. */
function spawnOne(st: Skiffs, ctx: SkiffCtx, range: SpawnRange): Skiff | undefined {
  const id = st.serial++
  const rng = stream(ctx.seed, `skiff:${id}`)
  const hull = pickHull(rng())
  const p = ctx.player
  const e = ctx.eye, all = candidates(st, ctx, undefined, p.x, p.z, p.x, p.z, range.lo, range.hi, new Set<Kind>(['pier', 'ship', 'shore'])).filter((c) => !e || Math.hypot(c.target.x - e.x, c.target.z - e.z) > TUNING.skiffs.spawnMin) // (Q820: not into the camera's view either)
  const W: Record<Kind, number> = { pier: 3, ship: 2, shore: 2, marina: 0 }
  const present = (['pier', 'ship', 'shore'] as Kind[]).filter((k) => all.some((c) => c.kind === k))
  if (!present.length) return undefined
  let u = rng() * present.reduce((n, k) => n + W[k], 0), kind = present[0]!
  for (const k of present) { if (u < W[k]) { kind = k; break } u -= W[k] }
  const of = all.filter((c) => c.kind === kind), c = of[Math.floor(rng() * of.length)]!
  const t = c.target
  const heading = t.kind === 'ship' ? (ctx.bigShips.find((b) => b.id === t.ship)?.heading ?? 0) : t.kind === 'sea' ? 0 : t.heading
  const s = blank(id, hull, t, t.x, t.z, heading)
  s.va = s.vb = villageNear(ctx, t.x, t.z)
  const b = t.kind === 'ship' ? ctx.bigShips.find((q) => q.id === t.ship) : undefined
  if (b) { s.vx = b.vx; s.vz = b.vz }
  s.behaviour = t.kind === 'ship' ? 'alongside' : 'moored'
  s.timer = between(rng, t.kind === 'ship' ? TUNING.skiffs.alongside : TUNING.skiffs.pierWait)
  if (t.kind === 'ship') { /* alongside keeps its full stay */ } else if (!range.midTrip) s.timer = Math.min(s.timer, 1 + 3 * rng()) // a skiff that appears (200+ m away) soon sets off: nothing sits still for half a minute the moment it is seen
  else if (rng() < 0.7) s.timer = 0.5 + 2 * rng() // so do most of the first fill
  // Not on top of anything: the hull circles clear the other skiffs and the big ships.
  const mine = hullColliders(s, hull)
  const clash = (cols: Collider[]): boolean => cols.some((a) => mine.some((m) => Math.hypot(a.x - m.x, a.z - m.z) < a.r + m.r))
  if (st.skiffs.some((o) => clash(hullColliders(o, o.hull))) || ctx.bigShips.some((o) => clash(hullColliders(o, o.hull)))) return undefined
  if (range.midTrip && rng() < 0.75) {
    const trip = pickTrip(st, ctx, s, t.kind, rng)
    if (trip) {
      const f = 0.15 + 0.7 * rng(), x = s.x + (trip.target.x - s.x) * f, z = s.z + (trip.target.z - s.z) * f, d = Math.hypot(x - p.x, z - p.z)
      const solid = onSolid(ctx, x, z, reachOf(hull)) // (a point part-way along the line may lie inside a house or rock: then it stays at its start)
      if (d >= range.lo && d <= range.hi && !solid) {
        s.x = x; s.z = z; s.target = trip.target; s.va = trip.va; s.vb = trip.vb; s.marina = trip.ma; s.behaviour = 'travelling'
        s.heading = s.chosen = headingOf(trip.target.x - x, trip.target.z - z)
        s.speed = cruiseOf(hull)
        const [fx, fz] = forward(s.heading)
        s.vx = fx * s.speed; s.vz = fz * s.speed
        s.stuckD = Math.hypot(trip.target.x - x, trip.target.z - z)
        s.trips = 1
      }
    }
  }
  st.skiffs.push(s)
  return s
}

/** Test hook / staging (Q238 slice 4): a skiff of `hull` already lying at the `side` end of houseboat village `mi`'s quay for `timer` s (a scene's picture); undefined when the world has no such village. */
export function moorAtMarina(st: Skiffs, seed: number, mi: number, side: 1 | -1, hull: SkiffHull = 'sail', timer = 600): Skiff | undefined {
  const m = getMarinas(seed)[mi]
  if (!m) return undefined
  const t = marinaTip(m, side), s = blank(st.serial++, hull, { kind: 'marina', marina: mi, spot: side === 1 ? 1 : 0, ...t }, t.x, t.z, t.heading)
  s.timer = timer; s.marina = mi
  st.skiffs.push(s)
  return s
}

/** Test hook / staging (Q799): a skiff of `hull` already lying at keeper `k`'s mooring for `timer` s (a scene's picture); undefined when no mooring is clear. */
export function moorAtKeeper(st: Skiffs, ctx: Pick<SkiffCtx, 'seed' | 'hash'>, k: SkiffKeeper, hull: SkiffHull = 'sail', timer = 600): Skiff | undefined {
  const m = keeperMoor(ctx, k)
  if (!m) return undefined
  const s = blank(st.serial++, hull, { kind: 'keeper', tower: k.tower, village: k.village, ...m }, m.x, m.z, m.heading)
  s.timer = timer; s.kz = { x: k.x, z: k.z }
  st.skiffs.push(s)
  return s
}

/** The first fill at world / scene start: up to TUNING.skiffs.count skiffs 60 m to `bubble` m from the player, some of them mid-trip (deterministic from the seed). */
export function fillSkiffs(seed: number, ctx: SkiffCtx): Skiffs {
  const st = newSkiffs()
  const c = { ...ctx, seed }, n = ctx.count ?? TUNING.skiffs.count
  for (let k = 0; k < n * 4 && st.skiffs.length < n; k++) spawnOne(st, c, { lo: 60, hi: TUNING.skiffs.bubble, midTrip: true })
  return st
}

/** Looks 4 s ahead on nine headings round `desired` and keeps the best one: nearest the desired heading that predicts no overlap (the hull's circles against rocks, props, the player, the other skiffs and the big ships, the middle against the open-water grid). Samples beyond the target are ignored (a skiff nosing into a mooring). */
function decide(s: Skiff, st: Skiffs, ctx: SkiffCtx, desired: number, toTarget: number, ignoreShip: number): void {
  const own = HULLS[s.hull].circles, v = Math.max(Math.abs(s.speed), 3), R = 20 + v * 4, reach = reachOf(s.hull)
  s.near = ctx.hash ? nearby(ctx.hash, s.x, s.z, R).filter((c) => c.kind !== 'ship' && !ignoreBuried(s, c, buried(c, (x, z) => heightAt(ctx.seed, x, z), c.x, c.z), Math.hypot(c.x - s.x, c.z - s.z) < c.r + reach)) : [] // (Q681: nor one coming out of the sand under the hull)
  const threats: { x: number; z: number; vx: number; vz: number; r: number }[] = []
  const pl = ctx.player
  if (Math.hypot(pl.x - s.x, pl.z - s.z) < R + 5 + reach) threats.push({ x: pl.x, z: pl.z, vx: pl.vx, vz: pl.vz, r: 5 })
  for (const o of st.skiffs) {
    if (o === s || Math.hypot(o.x - s.x, o.z - s.z) >= R + reach + 3) continue
    for (const c of hullColliders(o, o.hull)) threats.push({ x: c.x, z: c.z, vx: o.vx, vz: o.vz, r: c.r })
  }
  for (const o of ctx.bigShips) {
    if (o.id === ignoreShip || Math.hypot(o.x - s.x, o.z - s.z) >= R + reach + 25) continue
    for (const c of hullColliders(o, o.hull)) threats.push({ x: c.x, z: c.z, vx: o.vx, vz: o.vz, r: c.r })
  }
  for (const o of ctx.runners ?? []) { // (Q368: a runner is a vessel like a big ship)
    if (Math.hypot(o.x - s.x, o.z - s.z) >= R + reach + 10) continue
    for (const c of hullColliders(o, o.hull)) threats.push({ x: c.x, z: c.z, vx: o.vx, vz: o.vz, r: c.r })
  }
  for (const d of ctx.trains ?? []) if (Math.hypot(d.x - s.x, d.z - s.z) < R + reach + d.r + Math.hypot(d.vx, d.vz) * SAMPLES[SAMPLES.length - 1]!) threats.push({ ...d, r: d.r + TUNING.traffic.trainClearance }) // (Q332: fast, so looked for as far as it goes in the look-ahead, and given room)
  const ma = s.marina ?? -1, kz = s.kz, openHere = isOpen(ctx.seed, s.x, s.z, s.va, s.vb, SLACK, ma, kz)
  let best = -Infinity, bestK = 0, bestHit = Infinity
  for (let k = -4; k <= 4; k++) {
    const h = desired + k * STEP, [fx, fz] = forward(h)
    let pen = 0, hit = Infinity
    for (let i = 0; i < SAMPLES.length; i++) {
      const ts = SAMPLES[i]!
      if (v * ts > toTarget + 0.5) break
      const px = s.x + fx * v * ts, pz = s.z + fz * v * ts
      let blocked = false
      for (const m of threats) {
        const mx = m.x + m.vx * ts, mz = m.z + m.vz * ts
        for (const c of own) { const rr = c.r + m.r + 0.5; if ((px + fx * c.off - mx) ** 2 + (pz + fz * c.off - mz) ** 2 < rr * rr) { blocked = true; break } }
        if (blocked) break
      }
      if (!blocked)
        for (const oc of own) {
          const cx = px + fx * oc.off, cz = pz + fz * oc.off
          for (const c of s.near) { const rr = oc.r + c.r; if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < rr * rr) { blocked = true; break } }
          if (blocked) break
        }
      if (!blocked && ((openHere && !isOpen(ctx.seed, px, pz, s.va, s.vb, SLACK, ma, kz)) || !isOpen(ctx.seed, px, pz, s.va, s.vb, HARD_SLACK, ma, kz))) blocked = true
      if (blocked) { pen += 1.2 - 0.2 * i; hit = Math.min(hit, ts) }
    }
    if (k === 0 && pen === 0) { bestK = 0; bestHit = Infinity; break }
    const score = Math.cos(k * STEP) - 2 * pen + (k === s.turnK ? 0.15 : 0) - (k * s.turnK < 0 ? 0.4 : 0) + (k < 0 ? 0.05 : 0)
    if (score > best) { best = score; bestK = k; bestHit = hit }
  }
  s.turnK = bestK; s.chosen = wrapAngle(desired + bestK * STEP); s.hitT = bestHit
}

/** The safety net: the hull's circles are pushed out of the static colliders near the skiff and of the big ships' circles close by (a few passes), and the speed into them is lost. */
function pushOut(s: Skiff, ctx: SkiffCtx): void {
  const cols: Collider[] = [...s.near]
  for (const b of ctx.bigShips) if (Math.hypot(b.x - s.x, b.z - s.z) < 30) cols.push(...hullColliders(b, b.hull))
  for (const o of ctx.runners ?? []) if (Math.hypot(o.x - s.x, o.z - s.z) < 30) cols.push(...hullColliders(o, o.hull))
  for (const d of ctx.trains ?? []) if (Math.hypot(d.x - s.x, d.z - s.z) < 15 + d.r) cols.push({ x: d.x, z: d.z, r: d.r, kind: 'ship', vx: d.vx, vz: d.vz }) // (Q332: a train car shoves a skiff aside)
  if (!cols.length) return
  const circles = HULLS[s.hull].circles
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    const [fx, fz] = forward(s.heading)
    for (const oc of circles) {
      const cx = s.x + fx * oc.off, cz = s.z + fz * oc.off
      for (const c of cols) {
        const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz), need = oc.r + c.r
        if (d >= need) continue
        const nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
        s.x += nx * (need - d); s.z += nz * (need - d)
        if (s.vx * nx + s.vz * nz < 0) { s.speed *= 0.5; s.vx *= 0.5; s.vz *= 0.5 }
        moved = true
        break
      }
    }
    if (!moved) break
  }
}

/** Q729: true when backing out (recovering) would bring the skiff's hull within 0.5 m of a big ship's or a runner's hull circle it is not already further into (other skiffs: `separate` keeps them apart): the boat checks astern before it backs. */
function sternBlocked(s: Skiff, ctx: SkiffCtx, fx: number, fz: number): boolean {
  const back = 1.5 * 0.25 // (a quarter second of backing at 1.5 m/s)
  const others: Collider[] = []
  for (const b of ctx.bigShips) if (Math.hypot(b.x - s.x, b.z - s.z) < 40) others.push(...hullColliders(b, b.hull))
  for (const o of ctx.runners ?? []) if (Math.hypot(o.x - s.x, o.z - s.z) < 40) others.push(...hullColliders(o, o.hull))
  if (!others.length) return false
  for (const oc of HULLS[s.hull].circles) {
    const cx = s.x + fx * oc.off, cz = s.z + fz * oc.off, nx = cx - fx * back, nz = cz - fz * back
    for (const c of others) {
      const now = Math.hypot(cx - c.x, cz - c.z), next = Math.hypot(nx - c.x, nz - c.z)
      if (next < oc.r + c.r + 0.5 && next < now) return true
    }
  }
  return false
}

/** Two skiffs never overlap: touching hull circles are pushed apart (a moored one stays put). */
function separate(skiffs: readonly Skiff[]): void {
  for (let i = 0; i < skiffs.length; i++)
    for (let j = i + 1; j < skiffs.length; j++) {
      const a = skiffs[i]!, b = skiffs[j]!
      const reach = reachOf(a.hull) + reachOf(b.hull)
      if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= reach * reach) continue
      const wa = a.behaviour === 'moored' ? 0 : b.behaviour === 'moored' ? 1 : 0.5
      for (const ha of hullColliders(a, a.hull))
        for (const hb of hullColliders(b, b.hull)) {
          const dx = ha.x - hb.x, dz = ha.z - hb.z, d = Math.hypot(dx, dz), need = ha.r + hb.r
          if (d >= need) continue
          const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, pen = need - d
          a.x += nx * pen * wa; a.z += nz * pen * wa
          b.x -= nx * pen * (1 - wa); b.z -= nz * pen * (1 - wa)
        }
    }
}

/** Q238 slice 4: does this skiff go on an errand to a houseboat village now? A roll of its OWN stream (`skiff-marina:<id>:<n>`, drawn before the old weighted choice, which is then made exactly as it always was when no errand is taken): `TUNING.skiffs.marinaChance`; then up to 4 tries at the villages in range whose line is clear. */
function pickErrand(st: Skiffs, ctx: SkiffCtx, self: Skiff, n: number): Trip | undefined {
  if (self.target.kind === 'marina' || TUNING.skiffs.marinaChance <= 0) return undefined
  const rng = stream(ctx.seed, `skiff-marina:${self.id}:${n}`)
  if (rng() >= TUNING.skiffs.marinaChance) return undefined
  const pool = candidates(st, ctx, self, self.x, self.z, self.x, self.z, MIN_TRIP, MAX_TRIP, new Set<Kind>(['marina'])), va = villageNear(ctx, self.x, self.z)
  for (let tries = 0; tries < 4 && pool.length; tries++) {
    const c = pool[Math.floor(rng() * pool.length)]!, t = c.target
    if (t.kind !== 'marina') continue
    if (crossesBerth(ctx.seed, t.marina, self.x, self.z, t.x, t.z) || !lineClearOfSolids(ctx, self, t.x, t.z) || !lineOpen(ctx.seed, self.x, self.z, t.x, t.z, va, villageNear(ctx, t.x, t.z), t.marina)) continue
    return { target: t, va, vb: villageNear(ctx, t.x, t.z), ma: t.marina }
  }
  return undefined
}

// ---- Q799: supply skiffs to the lighthouses whose keeper stays (src/sim/lighthouseRepair.ts work spots; main.ts builds `SkiffCtx.keepers`) ----

/** The keeper zone the skiff is still in or near (its trip may start inside it), else none. */
function zoneOf(s: Pick<Skiff, 'x' | 'z' | 'kz'>): { x: number; z: number } | undefined {
  return s.kz && Math.hypot(s.x - s.kz.x, s.z - s.kz.z) <= TUNING.skiffs.keeperZone + 30 ? s.kz : undefined
}
/** A mooring is never within this many metres of the player (the biggest hull reaches about 12 m from its middle, plus a skiff's own reach). */
const KEEPER_PLAYER_CLEAR = 16
/** Where a supply skiff lies at keeper `k`'s tower: `keeperSide` m (then 4 and 8 m further) beside the ship's work spot along the tower's foot (never on the spot: the player's ship parks there), on whichever side is clear of the static solids and open water by the zone's rule; nose toward the tower. Undefined when no such place. */
export function keeperMoor(ctx: Pick<SkiffCtx, 'seed' | 'hash'> & { player?: SkiffCtx['player'] }, k: SkiffKeeper): { x: number; z: number; heading: number } | undefined {
  const dx = k.x - k.tx, dz = k.z - k.tz, d = Math.hypot(dx, dz) || 1, tx = -dz / d, tz = dx / d, spot = { x: k.x, z: k.z }
  for (const off of [0, 4, 8]) for (const sd of [1, -1]) {
    const x = k.x + tx * (TUNING.skiffs.keeperSide + off) * sd, z = k.z + tz * (TUNING.skiffs.keeperSide + off) * sd
    if ((ctx.player && Math.hypot(ctx.player.x - x, ctx.player.z - z) < KEEPER_PLAYER_CLEAR) || onSolid(ctx, x, z, MAX_REACH + 0.3) || !isOpen(ctx.seed, x, z, -1, -1, HARD_SLACK, -1, spot)) continue
    return { x, z, heading: headingOf(k.tx - x, k.tz - z) }
  }
  return undefined
}
/** Is keeper `k`'s tower free for a supply skiff (none heading there or lying within `keeperClaimRange` m of the mooring)? */
function keeperFree(st: Skiffs, self: Skiff | undefined, k: SkiffKeeper, m: { x: number; z: number }): boolean {
  return !st.skiffs.some((o) => o !== self && ((o.target.kind === 'keeper' && o.target.tower === k.tower) || Math.hypot(o.x - m.x, o.z - m.z) < TUNING.skiffs.keeperClaimRange))
}
/** Is the leg a -> b fit for a skiff of `hull` bound to / from keeper `k`'s tower (clear of solids at both ends, open water every 8 m by the zone's rule)? */
function legOk(ctx: SkiffCtx, hull: SkiffHull, k: SkiffKeeper, a: Pt, b: Pt): boolean {
  return lineClearOfSolids(ctx, { x: a.x, z: a.z, hull }, b.x, b.z) && lineOpen(ctx.seed, a.x, a.z, b.x, b.z, villageNear(ctx, a.x, a.z), villageNear(ctx, b.x, b.z), -1, { x: k.x, z: k.z })
}
/** The waypoints on the way from `from` to `to` (one of them the mooring), `[]` = straight, undefined = no fit way. Tried in turn: straight; by the village pier's seaward point (`pier.e`: `keeperExit`, 60 m out along the harbor: a village's own wall lies across the line from a pier to most of the compass); by a waypoint `keeperVia` m from the work spot on the open side (straight out from the tower, then 30, 60 and 90 degrees to either side: round the island); both. No more than `keeperTrip` m in all. */
function keeperRoute(ctx: SkiffCtx, hull: SkiffHull, k: SkiffKeeper, from: Pt, to: Pt, pier?: { e: Pt; at: 'from' | 'to' }): Pt[] | undefined {
  const base = Math.atan2(k.z - k.tz, k.x - k.tx), vias: Pt[] = []
  const tries: Pt[][] = [[]]
  if (pier) tries.push([pier.e])
  for (const deg of [0, 30, -30, 60, -60, 90, -90]) {
    const a = base + deg * Math.PI / 180, via = { x: k.x + Math.cos(a) * TUNING.skiffs.keeperVia, z: k.z + Math.sin(a) * TUNING.skiffs.keeperVia }
    if (isOpen(ctx.seed, via.x, via.z, -1, -1, SLACK)) vias.push(via)
  }
  for (const v of vias) tries.push([v])
  if (pier) for (const v of vias) tries.push(pier.at === 'from' ? [pier.e, v] : [v, pier.e])
  for (const mid of tries) {
    const pts = [from, ...mid, to]
    let len = 0, ok = true
    for (let i = 1; i < pts.length && ok; i++) { len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z); ok = len <= TUNING.skiffs.keeperTrip && legOk(ctx, hull, k, pts[i - 1]!, pts[i]!) }
    if (ok) return mid
  }
  return undefined
}
/** The point `keeperExit` m seaward of village `vi`'s pier spot `spot` (the waypoint a skiff leaves the village by). */
const keeperExit = (ctx: SkiffCtx, vi: number, spot: Pt): Pt => { const h = ctx.villages[vi]?.harbor ?? [0, 0]; return { x: spot.x + h[0] * 60, z: spot.z + h[1] * 60 } }
/** The trip of skiff `self` to keeper `k`'s tower, or undefined when the tower is held, no mooring is clear, it is nearer than MIN_TRIP or farther than `keeperTrip`, or there is no fit way (straight or by a waypoint). */
function keeperTrip(st: Skiffs, ctx: SkiffCtx, self: Skiff, k: SkiffKeeper): Trip | undefined {
  const m = keeperMoor(ctx, k)
  if (!m || !keeperFree(st, self, k, m)) return undefined
  const d = Math.hypot(m.x - self.x, m.z - self.z)
  if (d < MIN_TRIP || d > TUNING.skiffs.keeperTrip) return undefined
  const at = self.target.kind === 'pier' ? { e: keeperExit(ctx, k.village, self), at: 'from' as const } : undefined
  const r = keeperRoute(ctx, self.hull, k, self, m, at)
  return r ? { target: { kind: 'keeper', tower: k.tower, village: k.village, ...m }, va: villageNear(ctx, self.x, self.z), vb: villageNear(ctx, m.x, m.z), ma: -1, kz: { x: k.x, z: k.z }, ...(r.length ? { via: r } : {}) } : undefined
}
/** Does this skiff, moored at a pier of a keeper's village, go to the keeper's tower now? A roll of its OWN stream (`skiff-keeper:<id>:<n>`, drawn before the houseboat roll and the old weighted choice, which follow exactly as they did when no errand is taken): `TUNING.skiffs.keeperChance`. */
function pickKeeperErrand(st: Skiffs, ctx: SkiffCtx, self: Skiff, n: number): Trip | undefined {
  const tgt = self.target, ks = ctx.keepers
  if (!ks?.length || tgt.kind !== 'pier' || TUNING.skiffs.keeperChance <= 0) return undefined
  const mine = ks.filter((k) => k.village === tgt.village)
  if (!mine.length) return undefined
  const rng = stream(ctx.seed, `skiff-keeper:${self.id}:${n}`)
  if (rng() >= TUNING.skiffs.keeperChance) return undefined
  return keeperTrip(st, ctx, self, mine[Math.floor(rng() * mine.length)]!)
}
/** A skiff lying at a keeper's tower goes home: a pier of the keeper's village first (up to `keeperTrip` m, a free spot, a fit way), else the usual choice (`pickTrip`), else (the caller) out to the open side. */
function keeperHome(st: Skiffs, ctx: SkiffCtx, self: Skiff, rng: () => number): ReturnType<typeof pickTrip> {
  const tgt = self.target, k = tgt.kind === 'keeper' ? ctx.keepers?.find((q) => q.tower === tgt.tower) : undefined
  if (tgt.kind !== 'keeper') return undefined
  const pool = candidates(st, ctx, self, self.x, self.z, self.x, self.z, MIN_TRIP, TUNING.skiffs.keeperTrip, new Set<Kind>(['pier'])).filter((c) => c.target.kind === 'pier' && c.target.village === tgt.village), va = villageNear(ctx, self.x, self.z)
  for (let tries = 0; tries < 4 && pool.length && k; tries++) {
    const c = pool[Math.floor(rng() * pool.length)]!, r = keeperRoute(ctx, self.hull, k, self, c.target, { e: keeperExit(ctx, tgt.village, c.target), at: 'to' })
    if (r) return { target: c.target, va, vb: villageNear(ctx, c.target.x, c.target.z), ma: -1, kz: { x: k.x, z: k.z }, ...(r.length ? { via: r } : {}) }
  }
  return pickTrip(st, ctx, self, 'keeper', rng)
}
/** Out to the open side of the island (no home trip fits): a point `keeperVia` m from the work spot where the grid is open water, from which it plans again at once (`quayOut`). */
function keeperOut(ctx: SkiffCtx, self: Skiff): Pt | undefined {
  const tgt = self.target, k = tgt.kind === 'keeper' ? ctx.keepers?.find((q) => q.tower === tgt.tower) : undefined
  if (!k) return undefined
  const base = Math.atan2(k.z - k.tz, k.x - k.tx)
  for (const deg of [0, 30, -30, 60, -60, 90, -90]) {
    const a = base + deg * Math.PI / 180, via = { x: k.x + Math.cos(a) * TUNING.skiffs.keeperVia, z: k.z + Math.sin(a) * TUNING.skiffs.keeperVia }
    if (isOpen(ctx.seed, via.x, via.z, -1, -1, SLACK) && legOk(ctx, self.hull, k, self, via)) return via
  }
  return undefined
}
/** Once a second (tick % 60 === 30), for each keeper whose tower is within `bubble` m of the player and free: a roll of its own stream (`skiff-keeper-arrive:<tower>:<s>`) against `keeperArrive`; a skiff then appears under way on the road from a free pier of the keeper's village (200-450 m from the tower, 200+ m from the player: the villages' piers can lie beyond where skiffs live), or, when no fit way leads from the pier, on the open side. */
function spawnKeeperArrival(st: Skiffs, ctx: SkiffCtx): void {
  const K = TUNING.skiffs, p = ctx.player
  for (const k of ctx.keepers ?? []) {
    if (K.keeperArrive <= 0 || Math.hypot(p.x - k.x, p.z - k.z) > K.bubble) continue
    const rng = stream(ctx.seed, `skiff-keeper-arrive:${k.tower}:${Math.floor(ctx.tick / 60)}`)
    if (rng() >= K.keeperArrive) continue
    const m = keeperMoor(ctx, k), v = ctx.villages[k.village]
    if (!m || !v || !keeperFree(st, undefined, k, m)) continue
    const id = st.serial++, hull = pickHull(rng()), kz = { x: k.x, z: k.z }, dd = 200 + 250 * rng()
    const spots = [0, 1].filter((j) => !st.skiffs.some((o) => o.target.kind === 'pier' && o.target.village === k.village && o.target.spot === j))
    const pier = spots.length ? pierSpot(v, spots[Math.floor(rng() * spots.length)]!) : undefined, pd = pier ? Math.hypot(pier.x - m.x, pier.z - m.z) : Infinity
    // the road: [pier, (via,) mooring]; the skiff starts `dd` m (along the road) from the mooring, or at the pier when the road is shorter
    let road: Pt[] | undefined
    if (pier && pd <= K.keeperTrip) { const r = keeperRoute(ctx, hull, k, pier, m, { e: keeperExit(ctx, k.village, pier), at: 'from' }); if (r) road = [pier, ...r, m] }
    if (!road) { // no fit way from the pier: out on the open side, as far as the grid is open
      const base = Math.atan2(k.z - k.tz, k.x - k.tx)
      out: for (const r of [dd, 200, 300, 450]) for (const deg of [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180]) { const a = base + deg * Math.PI / 180, o = { x: m.x + Math.cos(a) * r, z: m.z + Math.sin(a) * r }; if (isOpen(ctx.seed, o.x, o.z, -1, -1, SLACK) && legOk(ctx, hull, k, o, m)) { road = [o, m]; break out } }
    }
    if (!road) continue
    let left = dd, x = road[0]!.x, z = road[0]!.z, via: Pt[] = road.slice(1, -1)
    for (let i = road.length - 1; i > 0; i--) { // walks back from the mooring along the road: the skiff starts on the leg road[i - 1] -> road[i] and still has the waypoints road[i..] (not the mooring) ahead
      const a = road[i]!, b = road[i - 1]!, len = Math.hypot(b.x - a.x, b.z - a.z)
      if (left <= len) { x = a.x + (b.x - a.x) * (left / len); z = a.z + (b.z - a.z) * (left / len); via = road.slice(i, -1); break }
      left -= len
    }
    const dp = Math.hypot(x - p.x, z - p.z)
    if (dp < K.spawnMin || dp > K.bubble + 50) continue
    const aim = via[0] ?? m, s = blank(id, hull, { kind: 'keeper', tower: k.tower, village: k.village, ...m }, x, z, headingOf(aim.x - x, aim.z - z))
    const mine = hullColliders(s, hull)
    const clash = (cols: Collider[]): boolean => cols.some((a) => mine.some((q) => Math.hypot(a.x - q.x, a.z - q.z) < a.r + q.r))
    if (st.skiffs.some((o) => clash(hullColliders(o, o.hull))) || ctx.bigShips.some((o) => clash(hullColliders(o, o.hull))) || onSolid(ctx, x, z, reachOf(hull))) continue
    s.va = villageNear(ctx, x, z); s.vb = villageNear(ctx, m.x, m.z); s.kz = kz; s.via = via.length ? via : undefined; s.behaviour = 'travelling'; s.speed = cruiseOf(hull); s.chosen = s.heading
    const [fx, fz] = forward(s.heading)
    s.vx = fx * s.speed; s.vz = fz * s.speed; s.stuckD = Math.hypot(aim.x - x, aim.z - z); s.trips = 1
    st.skiffs.push(s)
  }
}

/** Gives the skiff its next trip (from what it is at now), or leaves it idle where it floats for a few seconds (at a quay's end it keeps its claim on the village and tries again every 4 s, and after `marinaGiveUp` tries motors out along the lane). */
function replan(s: Skiff, st: Skiffs, ctx: SkiffCtx): void {
  const n = s.trips, rng = stream(ctx.seed, `skiff:${s.id}:${s.trips++}`)
  const trip = pickKeeperErrand(st, ctx, s, n) ?? pickErrand(st, ctx, s, n) ?? (s.target.kind === 'keeper' ? keeperHome(st, ctx, s, rng) : pickTrip(st, ctx, s, s.target.kind, rng))
  if (!trip) {
    if (s.target.kind === 'marina') {
      s.quayTries = (s.quayTries ?? 0) + 1
      const m = getMarinas(ctx.seed)[s.target.marina]
      if (m && s.quayTries >= TUNING.skiffs.marinaGiveUp) { // the declared fallback: no trip will do from here, so it motors out along the lane (the way the flood reaches, open water 50 m on) and plans again from there
        const out = localV(m, s.x, s.z) > 0 ? m.harbor.exit : m.harbor.entry
        s.target = { kind: 'sea', x: out.x, z: out.z }; s.behaviour = 'travelling'; s.quayOut = true; s.quayTries = 0; s.stuckT = 0; s.stuckD = Math.hypot(out.x - s.x, out.z - s.z)
        return
      }
      s.behaviour = 'moored'; s.timer = 4; s.vx = s.vz = 0; s.speed = 0
      return
    }
    if (s.target.kind === 'keeper') { // Q799: no way home fits from the tower: out to the open side, and plan again from there (it never lies at the tower for good)
      const out = keeperOut(ctx, s)
      if (out) { s.target = { kind: 'sea', x: out.x, z: out.z }; s.behaviour = 'travelling'; s.quayOut = true; s.stuckT = 0; s.stuckD = Math.hypot(out.x - s.x, out.z - s.z); return }
    }
    s.target = { kind: 'sea', x: s.x, z: s.z }; s.marina = -1; s.kz = undefined; s.via = undefined; s.behaviour = 'moored'; s.timer = 4; s.vx = s.vz = 0; s.speed = 0; return
  }
  s.quayTries = 0
  s.target = trip.target; s.va = trip.va; s.vb = trip.vb; s.marina = trip.ma; s.kz = trip.kz; s.via = trip.via
  s.behaviour = 'travelling'; s.stuckT = 0; s.stuckD = Math.hypot((trip.via?.[0] ?? trip.target).x - s.x, (trip.via?.[0] ?? trip.target).z - s.z)
}

/** Leaves a ship that is gone / a trip that cannot go on: floats for a moment, then plans again. */
const goSea = (s: Skiff): void => { s.marina = -1; s.via = undefined; s.kz = undefined; s.target = { kind: 'sea', x: s.x, z: s.z }; s.behaviour = 'moored'; s.timer = 0; s.speed = 0; s.vx = s.vz = 0 }

function stepOne(s: Skiff, st: Skiffs, ctx: SkiffCtx, dt: number): void {
  const hull = HULLS[s.hull], cruise = cruiseOf(s.hull), tgt = s.target
  let ship: BigShip | undefined
  if (tgt.kind === 'ship') {
    ship = ctx.bigShips.find((b) => b.id === tgt.ship)
    if (!ship || ship.moving) { goSea(s); return } // (gone, or under way: Q368 lists the moving traders too, for the steering only)
    ;[tgt.x, tgt.z] = alongsidePoint(ship, tgt.side)
  }
  if (s.behaviour === 'moored') {
    s.timer -= dt
    s.speed = 0; s.vx = s.vz = 0
    if (tgt.kind === 'pier' || tgt.kind === 'shore' || tgt.kind === 'marina' || tgt.kind === 'keeper') { // settles onto the exact spot (it arrives within 2.5 m of it)
      const k = Math.min(1, 3 * dt)
      s.x += (tgt.x - s.x) * k; s.z += (tgt.z - s.z) * k
      s.heading = wrapAngle(s.heading + wrapAngle(tgt.heading - s.heading) * k)
    }
    if (s.timer <= 0) {
      if (ctx.storm && tgt.kind !== 'sea' && stormEta(ctx.storm, s.x, s.z) !== Infinity) { s.timer = 1; return } // (Q558 S2: no trip into a storm from a pier, shore or marina mooring: stays moored, asks again in a second; a skiff adrift at sea (goSea) still heads home)
      replan(s, st, ctx)
    }
    return
  }
  if (s.behaviour === 'alongside' && ship) { // holds the point beside the ship, moving with it
    const k = Math.min(1, 4 * dt), dx = (tgt.x - s.x) * k, dz = (tgt.z - s.z) * k
    s.x += dx; s.z += dz
    s.vx = ship.vx + dx / dt; s.vz = ship.vz + dz / dt
    s.speed = Math.hypot(ship.vx, ship.vz)
    s.heading = wrapAngle(s.heading + wrapAngle(ship.heading - s.heading) * k)
    s.timer -= dt
    if (s.timer <= 0) { s.target = { kind: 'ship', ship: ship.id, x: s.x, z: s.z }; replan(s, st, ctx) }
    return
  }
  if (s.behaviour === 'recovering') {
    const [fx, fz] = forward(s.heading)
    if (sternBlocked(s, ctx, fx, fz)) { s.speed = 0; s.vx = s.vz = 0; s.target = { kind: 'sea', x: s.x, z: s.z }; s.stuckT = 0; replan(s, st, ctx); return } // (Q729: backing blind put a fishing skiff 0.9 m into a stopped trader beside a pier, seed 2: a vessel astern ends the backing at once)
    s.speed = -1.5
    s.x += fx * s.speed * dt; s.z += fz * s.speed * dt; s.vx = fx * s.speed; s.vz = fz * s.speed
    pushOut(s, ctx)
    s.timer -= dt
    if (s.timer <= 0) { s.target = { kind: 'sea', x: s.x, z: s.z }; s.stuckT = 0; replan(s, st, ctx) }
    return
  }
  // Travelling: pursuit of the target with avoidance.
  if (s.via && Math.hypot(s.via[0]!.x - s.x, s.via[0]!.z - s.z) < 12) { s.via = s.via.length > 1 ? s.via.slice(1) : undefined; s.stuckD = Infinity; s.stuckT = 0 } // (Q799: a waypoint on the way to / from a lighthouse is passed)
  const aim = s.via?.[0] ?? tgt, dx = aim.x - s.x, dz = aim.z - s.z, d = Math.hypot(dx, dz)
  if (!s.via && (tgt.kind === 'ship' ? d < 3 : d < 2.5)) {
    s.speed = 0; s.vx = s.vz = 0; s.yawRate = 0; s.stuckT = 0; s.recoverTries = 0
    if (tgt.kind === 'ship') { s.behaviour = 'alongside'; s.timer = between(stream(ctx.seed, `skiff:${s.id}:${s.trips++}`), TUNING.skiffs.alongside) }
    else { s.behaviour = 'moored'; s.timer = between(stream(ctx.seed, `skiff:${s.id}:${s.trips++}`), tgt.kind === 'marina' ? TUNING.skiffs.marinaWait : tgt.kind === 'keeper' ? TUNING.skiffs.keeperWait : TUNING.skiffs.pierWait); if (s.quayOut) { s.timer = 0; s.quayOut = false } } // (the give-up's lane point: replan at once, off the player's approach)
    return
  }
  const desired = headingOf(dx, dz)
  if ((ctx.tick + s.id) % TUNING.traffic.decideTicks === 0) decide(s, st, ctx, desired, d, tgt.kind === 'ship' && d < 25 ? tgt.ship : -1)
  else s.chosen = wrapAngle(desired + s.turnK * STEP)
  let v0 = Math.min(cruise, Math.sqrt(2 * ACCEL * Math.max(0, d - 0.5)) + 0.4)
  if (s.hitT < Infinity) v0 *= clamp((s.hitT - SAMPLES[0]!) / 2, 0, 1)
  v0 *= clamp(1.5 - Math.abs(wrapAngle(s.chosen - s.heading)), 0.1, 1) // a boat that has to turn round first crawls (it turns almost on the spot: no swinging wide into a shore)
  s.speed = v0 > s.speed ? Math.min(v0, s.speed + ACCEL * dt) : Math.max(v0, s.speed - BRAKE * dt)
  const cap = hull.maxYawRate * clamp(Math.abs(s.speed) / 1.5, 0.6, 1), want = clamp(wrapAngle(s.chosen - s.heading) * 2, -cap, cap)
  s.yawRate += clamp(want - s.yawRate, -2 * dt, 2 * dt)
  s.heading = wrapAngle(s.heading + s.yawRate * dt)
  const [fx, fz] = forward(s.heading)
  const sx = ship && d < 15 ? ship.vx : 0, sz = ship && d < 15 ? ship.vz : 0 // within 15 m of a ship: moves with it
  s.vx = fx * s.speed + sx; s.vz = fz * s.speed + sz
  s.x += s.vx * dt; s.z += s.vz * dt
  pushOut(s, ctx)
  if (d < s.stuckD - 1.5) { s.stuckD = d; s.stuckT = 0 }
  else {
    s.stuckT += dt
    if (s.stuckT >= 8) { s.behaviour = 'recovering'; s.timer = 3; s.recoverTries++; s.stuckT = 0; s.stuckD = Infinity }
  }
}

/** Advances every skiff by `dt` (1/60 s): moves, removes the ones beyond TUNING.skiffs.despawn from the player (and the hopelessly stuck ones out of sight) and, once a second, adds one (200-500 m from the player) if fewer than `count` are alive in all. */
export function stepSkiffs(st: Skiffs, ctx: SkiffCtx, dt: number): void {
  const T = TUNING.skiffs, p = ctx.player, cap = ctx.count ?? T.count
  st.skiffs = st.skiffs.filter((s) => dist(s, p) <= T.despawn && !(s.recoverTries >= 4 && dist(s, p) > 250 && (!ctx.eye || dist(s, ctx.eye) > 250)))
  for (const s of st.skiffs) stepOne(s, st, ctx, dt)
  separate(st.skiffs)
  if (ctx.tick % 60 === 0 && st.skiffs.length < cap) spawnOne(st, ctx, { lo: T.spawnMin, hi: T.bubble + 50, midTrip: false })
  if (ctx.keepers?.length && ctx.tick % 60 === 30 && st.skiffs.length < cap) spawnKeeperArrival(st, ctx) // (Q799)
}

/** The skiffs' hull circles as colliders for the collision hash (kind 'ship', with their velocity unless `moving` is false: frozen time), only those within TUNING.traffic.collideRange of (px, pz). */
export function skiffColliders(st: Skiffs, px: number, pz: number, moving = true): Collider[] {
  const out: Collider[] = []
  for (const s of st.skiffs) if (Math.hypot(s.x - px, s.z - pz) < TUNING.traffic.collideRange) out.push(...hullColliders(s, s.hull, moving))
  return out
}

/** The skiffs ready to draw (pose from the ground under the hull): pass them to the fleet view with the trade ships. */
export function skiffPlacements(st: Skiffs, seed: number): SkiffItem[] {
  return st.skiffs.map((s) => ({ id: s.id, hull: s.hull, loaded: false as const, p: placementAt(seed, s, s.hull) }))
}
