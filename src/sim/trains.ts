// The trains of the Ridge Line (Q260; Pavel's final design) and the runners that serve them.
//
// There is NO fixed route and no stations. An express (Q317: a tug at its head pulling houseboats with ferries between them, the watercraft pack's boats linked by ropes) and a freight (a tug at each end, cargo ships and a tow barge with containers and piles) are FREE-STEERING simulated agents that
// wander the map ON A WHIM: each picks its next destination from a seeded, saved rng (a village, a landmark or a random open spot), steers toward it at `cruise` m/s with a limited turn rate
// (never stopping or reversing; Q650: it slows to a slow player ship's top speed while near it, see easeSpeed), and avoids EVERYTHING solid with a look-ahead (src/sim/trainWorld.ts: the world's and the props' colliders, islands, outcrops, forests, rifts, villages, steep
// ground). The head leads along a path; the cars follow the TRAIL the head laid (a long train bends round curves, it is not a rigid line), which also suits a train that rings a village (Q295, backlog).
// If the head is ever blocked it picks another whim; if it stays blocked it is re-spawned at a clear spot.
//
// SCHEDULE: each train BROADCASTS where its middle car will be for the next `horizonHours` game hours (a waypoint every `planStep` s with its ETA), made by forward-simulating the very same steering from the saved
// state (so what is broadcast is what it will do, unless the world changes; a plan is made again at once when the whim changes and every `planEvery` s). A RUNNER (a small fast ship per village: a simulated agent,
// not clock-driven) at its pier reads the schedules of the trains near its village, books a waypoint where the train will pass within its reach (`booking`), departs in time, chases the train, runs alongside it
// for `transferTime` s while people hop between runner and train (the people aboard the runner onto the train, the people on the train bound for that village onto the runner), peels away, sails back and
// unloads onto the pier. A person is always in exactly one place (tested); everything is saved. Pure: no engine, no DOM.
import { actionClip, CIVILIANS, crewPlacement, type CrewClip } from './crew.ts'
import { type BuriedMemory, type Collider } from './collision.ts'
import { cellIndex, type Explored } from './explored.ts'
import { HULLS } from './hulls.ts'
import { getLighthouses } from './lighthouses.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { getOutcrops } from './outcrops.ts'
import { hashString } from './rng.ts'
import { pierSpot } from './skiffs.ts'
import { heightAt } from './terrain.ts'
import { blockedAt, checkRadius, solidsAround, type TrainCtx } from './trainWorld.ts'
import { hullColliders, placementAt } from './traffic.ts'
import { noteRelocation } from './relocations.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'
import { getIslands, islandKeepOut, islandReach } from './islands.ts'
import { type Disc, chooseArc, escapeHeading, headingToward, laneEntry, onLane, pathLength, pushOut, routeVia, segmentCuts, segmentsOpen, turnTo, villageKeepOuts } from './vesselSteer.ts'
import { isOpenSteer as isOpen } from './openSteer.ts' // (Q238: the trains and their runners also keep off the houseboat villages)

export type TrainKind = 'passenger' | 'cargo'

/** A load carried on a car's deck (Q317): a model of the watercraft pack, `bow` m toward the bow from the hull's middle, `up` m above the keel (both in metres of the drawn hull), at `scale`. Several loads of one kind are tinted by their index. */
export interface Load { model: string; bow: number; up: number; scale: number; tint?: number }
/** A car of a consist (Q317, Pavel 2026-11-15: the trains are boats): the watercraft-pack hull (a catalog name), its own drawn `scale`, whether its bow (model +Z) points the other way (a tail tug pushing), the deck loads, the height of the coupling lug above the keel (m) and the height of the headlight (m). Car 0 leads. */
export interface Car { model: string; flip: boolean; scale: number; loads: readonly Load[]; hitch: number; lampUp: number }
const car = (model: string, scale: number, o: { flip?: boolean; loads?: readonly Load[]; hitch?: number; lampUp?: number } = {}): Car => ({ model: `water/${model}`, flip: o.flip ?? false, scale, loads: o.loads ?? [], hitch: o.hitch ?? 1.1, lampUp: o.lampUp ?? 3 })
/** Drawn scales (the pack's boats are 1.8-5 m wide; the old train cars were 10.4-11.2 m long, 5.3-5.5 m wide, and the collision and steering numbers assume a car no wider than BODY_R = 2.8 m half width). */
const HOUSE = 2, TUG = 3, CARGO = 1.25, TOW = 1.8
const house = (v: 'a' | 'b' | 'c' | 'd'): Car => car(`boat-house-${v}`, HOUSE, { lampUp: 2.6 })
/** The express's ferry between the houseboats (the pack has no 'ferry' model): ship-cargo-c, the open deck with a cabin (Pavel's choice 2026-11-15, over the small ocean liner). */
export const FERRY = car('ship-cargo-c', CARGO, { lampUp: 3, hitch: 1.4 })
/** The consists: the express = a tug at its head, houseboats of varied a-d and a ferry between them (a fixed varied pattern); the freight = a tug at each end and cargo ships and a tow barge with their loads of containers and piles. */
export const CONSISTS: Record<TrainKind, Car[]> = {
  passenger: [car('boat-tug-a', TUG, { lampUp: 2.4 }), house('a'), FERRY, house('c'), house('d'), FERRY, house('b')],
  cargo: [
    car('boat-tug-b', TUG, { lampUp: 2.4 }),
    car('ship-cargo-a', CARGO, { hitch: 1.4 }),
    car('ship-cargo-c', CARGO, { hitch: 1.4, loads: [{ model: 'water/cargo-container-b', bow: -4.3, up: 0.8, scale: 1.1, tint: 0 }, { model: 'water/cargo-pile-a', bow: -1.3, up: 0.8, scale: 0.95 }] }),
    car('ship-cargo-b', CARGO, { hitch: 1.4 }),
    car('boat-tow-a', TOW, { hitch: 1.2, loads: [{ model: 'water/cargo-container-c', bow: -0.8, up: 1.4, scale: 1.5, tint: 1 }] }),
    car('boat-tug-c', TUG, { flip: true, lampUp: 3 }),
  ],
}
/** The collider owner ids of the two trains (built once, not per tick). */
const TRAIN_OWNER: readonly string[] = ['train0', 'train1']
/** Every model the trains draw (the catalog loads them): the hulls, the loads and the couplings' buoy and rope. */
export const TRAIN_MODELS: readonly string[] = [...new Set([...CONSISTS.passenger, ...CONSISTS.cargo].flatMap((c) => [c.model, ...c.loads.map((l) => l.model)]).concat(['water/buoy', 'water/cargo-container-a']))]

/** A car's length (m). */
export const carLength = (c: Car): number => MODEL_FOOTPRINTS[c.model]!.size[2] * c.scale
/** A car's half width (m). */
export const carHalfWidth = (c: Car): number => MODEL_FOOTPRINTS[c.model]!.size[0] / 2 * c.scale
/** The whole train's length (m, with the gaps between cars). */
export const trainLength = (kind: TrainKind): number => CONSISTS[kind].reduce((n, c) => n + carLength(c), 0) + TUNING.trains.carGap * (CONSISTS[kind].length - 1)
/** Where each car's middle is behind the head (the front of car 0), along the trail. */
export function carOffsets(kind: TrainKind): { car: Car; model: string; flip: boolean; off: number; len: number; hw: number }[] {
  let at = 0
  return CONSISTS[kind].map((c) => {
    const len = carLength(c), off = at + len / 2
    at += len + TUNING.trains.carGap
    return { car: c, model: c.model, flip: c.flip, off, len, hw: carHalfWidth(c) }
  })
}

/** Q597: the player's boat coupled into a train (a ride): it rides in line behind car `after` (the last car: at the END), `len` m long and `hw` m half wide; the cars behind it drop back by `open` x (len + carGap) (0..1, eased toward `want`; 1 at the end at once). Not saved with the trains: the run save keeps which train the boat rides (src/sim/runState.ts `ride`) and a reload makes the slot again (trainDock `resumeRide`). */
export interface RideSlot { after: number; len: number; hw: number; open: number; want: 0 | 1; /** The boat is in the slot (riding: the ropes are drawn); false while it couples or leaves. */ on?: boolean }
/** `carOffsets` of train `t` with its ride slot: the cars behind the slot are pushed back by its open share (Q597). Every per-train frame, disc and collider uses this, so they see the gap. */
export function trainCars(t: Pick<Train, 'kind' | 'ride'>): ReturnType<typeof carOffsets> {
  const cars = carOffsets(t.kind), r = t.ride
  if (!r) return cars
  const push = r.open * (r.len + TUNING.trains.carGap)
  return cars.map((c, i) => (i > r.after ? { ...c, off: c.off + push } : c))
}
/** The train's length with its ride slot (the boat at the end, or the gap it opens). */
export const bodyLength = (t: Pick<Train, 'kind' | 'ride'>): number => trainLength(t.kind) + (t.ride ? t.ride.open * (t.ride.len + TUNING.trains.carGap) : 0)
/** Where the boat's middle is behind the head (the slot's offset), or undefined without a ride. */
export function slotOffset(t: Pick<Train, 'kind' | 'ride'>): number | undefined {
  const r = t.ride, c = r ? carOffsets(t.kind)[r.after] : undefined
  return r && c ? c.off + c.len / 2 + TUNING.trains.carGap + r.len / 2 : undefined
}
/** Q597: room on the trail for a coupled boat behind the longest train (the trail is kept this much longer, so a boat at the end follows the curves too). */
const RIDE_ROOM = 40

/** The broadcast schedule: for every `planStep` s from `t0` (world time of the trains' clock), `[time, x, z, heading]` of the train's middle (sim heading: forward = (-sin, -cos)). */
export interface Plan { t0: number; pts: number[] }

/** A train: its head (the front of car 0) and the state of its steering, saved. `trail` = the points the head passed, newest first, flat [x0, z0, x1, z1, ...], `trailAcc` metres since the last one. */
export interface Train {
  /** Q331: each village's demand when the current schedule was made (pickVillage weights the village whims by it; not saved: a reload starts uniform until the next schedule). */
  dem?: number[]
  kind: TrainKind
  x: number
  z: number
  /** The head's heading (sim convention: forward = (-sin, -cos)) and the turn rate it is steering at (rad/s), the steps taken (decision every TUNING.trains.decide) and its own xorshift32. */
  h: number
  omega: number
  tick: number
  rng: number
  /** The whim: where it is going, how long it has been going there (s) and how long it has been blocked (s). */
  wx: number
  wz: number
  age: number
  blockedT: number
  trail: number[]
  trailAcc: number
  /** Sinking into the sand and rising again (a blocked head in view): 0 = fully up .. 1 = hidden, and which way it is going (1 down, -1 up, 0 neither). Never an instant pop. */
  sink: number
  sinkDir: -1 | 0 | 1
  /** The broadcast schedule (not saved: made again at once after a load) and the plan being made. */
  plan?: Plan
  job?: PlanJob
  /** Set when the whim changed: the schedule must be made again. */
  replan: boolean
  /** Q597: the player's boat coupled into this train (not saved). */
  ride?: RideSlot
  /** Q650: the train's speed now (m/s; undefined = cruise) and whether it is slowing for the player's slow ship (saved in the trains save's optional `speeds` field). */
  v?: number
  slow?: boolean
}
/** Q650: a train's speed now (m/s): cruise unless it slowed for the player (src/sim/trains.ts easeSpeed). `omega` stays the turn rate AT CRUISE (omega / cruise = the curvature of its path), so a slowed train follows the same path, only slower. */
export const trainSpeed = (t: Pick<Train, 'v'>): number => t.v ?? TUNING.trains.cruise

interface PlanJob { core: Train; t0: number; pts: number[]; steps: number; every: number; others: Circle[] }

/** A runner's phase: 0 docked, 1 loading (the waiting villagers hop aboard), 2 out (chasing the booked train), 3 alongside (transfer), 4 back, 5 unloading. */
export type RunnerPhase = 0 | 1 | 2 | 3 | 4 | 5
export interface Runner {
  /** The village (index into the world's list) it serves. */
  vi: number
  ph: RunnerPhase
  /** Place, the sim's heading (forward = (-sin, -cos)) and speed (m/s). */
  x: number
  z: number
  heading: number
  v: number
  /** Seconds in the phase (out: chasing so far; alongside: the transfer so far; loading / unloading: waited for the hops). */
  t: number
  /** Seconds left to wait docked. */
  wait: number
  /** Its own xorshift32 state. */
  rng: number
  /** The booking: the train (0 | 1, -1 none), the clock time it will be met at, the clock time to leave, and the side of the train to run on (+1 left / -1 right of its heading). */
  btr: number
  bt: number
  dep: number
  sd: 1 | -1
}

/** A person: 0 waits at village `at`, 1 aboard the runner of village `at`, 2 aboard train `tr`, 3 hopping (after `d` s of delay, `t` s to go) to `to` (0 | 1 | 2). `dest` = the village they want to go to. Aboard a train (2), `t` counts the seconds of the ride (riderGiveUp, Q331). */
export interface Person {
  loc: 0 | 1 | 2 | 3 | 4; at: number; dest: number; tr: number; to: 0 | 1 | 2; d: number; t: number; rng: number; model: string
  /** Q621: the traveller of the Q550 pool this person is (a stranded traveller's site id, src/sim/stranded.ts): their `dest` is their home and never changes; they are taken out when they get there (src/sim/folk.ts). Absent for the pool's own six villagers. */
  site?: number
  /** Q621: aboard a trade ship (loc 4, src/sim/folk.ts): `tr` = the ship's id, `rt` = its route, `hv` = the village it is bound for. */
  rt?: number
  hv?: number
  /** Q621: the villages this person was at lately (the last three, newest last): a person with no home to go to picks a place they have not been at lately (pickDest). */
  rv?: number[]
}

export interface TrainsState {
  v: 3
  /** Identifies the world the state belongs to (its villages): another drops the save. */
  key: string
  /** The trains' clock (s of simulated play time): the schedules' time axis. */
  clock: number
  trains: Train[]
  runners: Runner[]
  pass: Person[]
}

export const stateKey = (ctx: TrainCtx): string => `${ctx.world.villages.length}`

function next(r: { rng: number }): number {
  let x = r.rng | 0
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5
  r.rng = x >>> 0 || 1
  return r.rng / 4294967296
}
const seedOf = (text: string): number => (hashString(text) | 1) >>> 0
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const headingTo = (dx: number, dz: number): number => Math.atan2(-dx, -dz)

const placesCache = new Map<number, ReturnType<typeof placeVillages>>()
/** The villages' places of a seed (cached: the runners ask every tick). */
const placesOf = (seed: number): ReturnType<typeof placeVillages> => { let p = placesCache.get(seed); if (!p) { p = placeVillages(seed); if (placesCache.size > 16) placesCache.clear(); placesCache.set(seed, p) } return p }

/** The runner's dock: beside the +a end of the gate dock's quay (Q338; village frame: a across, b toward the harbour; the skiffs moor at the -a end), nose toward the village. */
export function runnerDock(seed: number, vi: number): { x: number; z: number; heading: number } {
  const p = placesOf(seed)[vi]!, [hx, hz] = p.harbor, b = 32 + (p.spec.front - 14)
  return { x: p.cx + 10 * -hz + b * hx, z: p.cz + 10 * hx + b * hz, heading: pierSpot({ ...p, front: p.spec.front }, 0).heading }
}
/** The runner is a ship: its hull. */
export const RUNNER_HULL = 'speed' as const

// ---------- the head, the trail, the body ----------

/** Moves the head `dist` m along its current arc (turn rate `omega`), laying trail points every `trailStep` m. Exact on arcs: the same path whatever the step. */
function advance(t: Train, dist: number): void {
  const K = TUNING.trains, v = K.cruise, k = t.omega / v
  let left = dist
  while (left > 1e-9) {
    const ds = Math.min(0.5, left)
    if (Math.abs(k) < 1e-9) { t.x += -Math.sin(t.h) * ds; t.z += -Math.cos(t.h) * ds } else { t.x += (Math.cos(t.h + k * ds) - Math.cos(t.h)) / k; t.z += -(Math.sin(t.h + k * ds) - Math.sin(t.h)) / k }
    t.h = wrapAngle(t.h + k * ds)
    left -= ds
    t.trailAcc += ds
    if (t.trailAcc >= K.trailStep) { t.trailAcc -= K.trailStep; t.trail.unshift(t.x, t.z) }
  }
  const keep = Math.ceil((Math.max(trainLength('passenger'), trainLength('cargo')) + 30 + RIDE_ROOM) / K.trailStep) * 2 // (Q597: room for a boat at the end)
  if (t.trail.length > keep) t.trail.length = keep
}

/** The point `d` m behind the head along the trail (the head, then the trail points; beyond the end, straight on), and the direction of travel there. */
export function bodyPoint(t: Train, d: number): { x: number; z: number; dx: number; dz: number } {
  const o = { x: 0, z: 0, dx: 0, dz: 0 }
  bodyInto(t, d, o)
  return o
}
/** `bodyPoint` writing into `o` (no allocation: the colliders ask for dozens of points every tick). */
function bodyInto(t: Train, d: number, o: { x: number; z: number; dx: number; dz: number }): void {
  let px = t.x, pz = t.z, cum = 0
  const tr = t.trail
  let dx = -Math.sin(t.h), dz = -Math.cos(t.h)
  for (let i = 0; i <= tr.length; i += 2) {
    const qx = i < tr.length ? tr[i]! : px - dx * 1e6, qz = i < tr.length ? tr[i + 1]! : pz - dz * 1e6
    const seg = Math.hypot(px - qx, pz - qz)
    if (seg > 1e-9) { dx = (px - qx) / seg; dz = (pz - qz) / seg }
    if (cum + seg >= d) { const f = (d - cum) / (seg || 1); o.x = px + (qx - px) * f; o.z = pz + (qz - pz) * f; o.dx = dx; o.dz = dz; return }
    cum += seg; px = qx; pz = qz
  }
  o.x = px; o.z = pz; o.dx = dx; o.dz = dz
}

/** The middle of the train: place and the sim heading there. */
function midOf(t: Train): { x: number; z: number; dx: number; dz: number } {
  const half = trainLength(t.kind) / 2, a = bodyPoint(t, half - 4), b = bodyPoint(t, half + 4), m = bodyPoint(t, half), l = Math.hypot(a.x - b.x, a.z - b.z) || 1
  return { x: m.x, z: m.z, dx: (a.x - b.x) / l, dz: (a.z - b.z) / l }
}

// ---------- steering ----------

/** True while a plan is being simulated: the future has no viewer (the schedule is the same whoever looks). */
let PLANNING = false
/** Is (x, z) within `viewRange` of the player (false while planning or with no viewer)? */
const seen = (ctx: TrainCtx, x: number, z: number): boolean => !PLANNING && ((!!ctx.viewer && Math.hypot(x - ctx.viewer.x, z - ctx.viewer.z) < TUNING.trains.viewRange) || (!!ctx.eye && Math.hypot(x - ctx.eye.x, z - ctx.eye.z) < TUNING.trains.viewRange)) // (Q820: the camera's view counts too)

/** A disc a head must keep clear of: the other train's body. */
interface Circle { x: number; z: number; r: number }
/** What the train being steered must also avoid: the OTHER train (its whole body along its trail and the next `predict` m of its path), set by the caller around each decision (steering is synchronous). */
let AVOID: Circle[] = []
/** Q331 (b) (Pavel, 2026-11-17): how much each village needs a train now: people waiting on its pier plus riders bound for it (set by stepTrains; copied to a train when its
 *  schedule is made). A train's village whim is weighted by 1 + demandWeight x this, so trains favour the villages whose runners are left with people waiting (Rusthaven got few trips). */
let DEMAND: number[] = []
/** The village a whim draw `u` (0..1) picks: weighted by demand (all equal without any: the old uniform pick). Exported for tests. */
export function pickVillage(u: number, n: number, demand: readonly number[], weight = TUNING.trains.demandWeight): number {
  let total = 0
  for (let i = 0; i < n; i++) total += 1 + weight * (demand[i] ?? 0)
  let acc = 0
  for (let i = 0; i < n; i++) { acc += (1 + weight * (demand[i] ?? 0)) / total; if (u < acc) return i }
  return n - 1
}

/** The discs of train `o`: a car-width disc every 4 m along its whole body (head to tail along the trail) and along the next `predict` m of its present arc, so that a head sees where the other train IS and where it is going. */
function circlesOf(o: Train, predict: number): Circle[] {
  const K = TUNING.trains, out: Circle[] = [], len = bodyLength(o), k = o.omega / K.cruise // (Q597: a boat riding at the end is part of the body the other train keeps clear of)
  for (let d = 0; d <= len + 4; d += 4) { const p = bodyPoint(o, d); out.push({ x: p.x, z: p.z, r: BODY_R }) }
  let x = o.x, z = o.z, h = o.h
  for (let s = 4; s <= predict; s += 4) {
    if (Math.abs(k) < 1e-9) { x -= Math.sin(h) * 4; z -= Math.cos(h) * 4 } else { x += (Math.cos(h + k * 4) - Math.cos(h)) / k; z -= (Math.sin(h + k * 4) - Math.sin(h)) / k }
    h = wrapAngle(h + k * 4)
    out.push({ x, z, r: BODY_R })
  }
  return out
}
/** Half the widest car (m): the radius of the discs standing for a train's body. */
const BODY_R = 2.8 // (Q317: every hull of the consists is at most 2.7 m half width: test/trains.test.ts)
const hitsAvoid = (x: number, z: number, R: number): boolean => { for (const c of AVOID) if (Math.hypot(c.x - x, c.z - z) < R + c.r) return true; return false }

const OMEGAS = [-1, -0.7, -0.35, 0, 0.35, 0.7, 1]
/** The cheap first set of arcs (fractions of turnRate) a decision looks at; the other two of OMEGAS are only looked at when the best of these is not clear (lazy: the cost of a plan is the samples of the arcs). */
const CORE_OMEGAS = [-1, -0.35, 0, 0.35, 1]
const EXTRA_OMEGAS = [-0.7, 0.7]

/** How far (m, up to lookAhead) a head at (x, z, h) can go along an arc of turn rate `omega` before the body's swept disc would touch anything; and the place and heading where the check ended. */
export function freeAlong(ctx: TrainCtx, x: number, z: number, h: number, omega: number, look = TUNING.trains.lookAhead, R = checkRadius()): { free: number; x: number; z: number; h: number } {
  const K = TUNING.trains, k = omega / K.cruise
  let free = 0
  for (let s = K.sampleStep; s <= look + 1e-9; s += K.sampleStep) {
    let nx: number, nz: number
    if (Math.abs(k) < 1e-9) { nx = x - Math.sin(h) * K.sampleStep; nz = z - Math.cos(h) * K.sampleStep } else { nx = x + (Math.cos(h + k * K.sampleStep) - Math.cos(h)) / k; nz = z - (Math.sin(h + k * K.sampleStep) - Math.sin(h)) / k }
    if (blockedAt(ctx, nx, nz, R) || hitsAvoid(nx, nz, R)) break
    x = nx; z = nz; h = wrapAngle(h + k * K.sampleStep); free = s
  }
  return { free, x, z, h }
}

/** Where a train goes on a village whim: 130 m out along the harbour (+ the whim's jitter `jx`, `jz`); when that is blocked, the first clear point further out (to 250 m) and turned up to 75 degrees either way round
 *  the village. (Q443: seed 2's village 4 faces an island 42 m past the 130 m point: every whim for it was thrown away, no train ever came within its runner's reach, its people waited for ever.) */
export function villageWhim(ctx: TrainCtx, p: { cx: number; cz: number; harbor: readonly number[] }, jx: number, jz: number, R: number): [number, number] | undefined {
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth - 100, base = Math.atan2(p.harbor[1]!, p.harbor[0]!)
  for (const s of [130, 170, 210, 250]) for (const turn of [0, 25, -25, 50, -50, 75, -75]) {
    const b = base + turn * Math.PI / 180, x = p.cx + Math.cos(b) * s + jx, z = p.cz + Math.sin(b) * s + jz
    if (Math.max(Math.abs(x), Math.abs(z)) <= lim && !blockedAt(ctx, x, z, R)) return [x, z]
  }
  return undefined
}

/** A destination on a whim (seeded): a village's harbour side, a landmark (a lighthouse or a rock village), or a random open spot `whimMin`..`whimMax` m away; the first that is clear. */
function pickWhim(ctx: TrainCtx, t: Train): void {
  const K = TUNING.trains, places = placesOf(ctx.seed), R = checkRadius()
  for (let tries = 0; tries < 14; tries++) {
    const kind = next(t)
    let x: number, z: number
    if (kind < 0.3) {
      const p = places[pickVillage(next(t), places.length, t.dem ?? [])]!, a = next(t) * Math.PI * 2, q = villageWhim(ctx, p, Math.cos(a) * 30, Math.sin(a) * 30, R)
      if (!q) continue
      x = q[0]; z = q[1]
    }
    else if (kind < 0.5) {
      const marks = [...getLighthouses(ctx.seed).map((l) => ({ x: l.x, z: l.z })), ...getOutcrops(ctx.seed).map((o) => ({ x: o.x, z: o.z }))]
      if (!marks.length) continue
      const m = marks[Math.floor(next(t) * marks.length)]!, a = next(t) * Math.PI * 2, d = 70 + next(t) * 40
      x = m.x + Math.cos(a) * d; z = m.z + Math.sin(a) * d
    } else { const a = next(t) * Math.PI * 2, d = K.whimMin + next(t) * (K.whimMax - K.whimMin); x = t.x + Math.cos(a) * d; z = t.z + Math.sin(a) * d }
    if (Math.hypot(x - t.x, z - t.z) < 100 || blockedAt(ctx, x, z, R) || Math.max(Math.abs(x), Math.abs(z)) > TUNING.world.size / 2 - TUNING.world.rimWidth - 100) continue // (a whim near the rim lures a head along the wall)
    t.wx = x; t.wz = z; t.age = 0; t.replan = true
    return
  }
  t.wx = t.x - Math.sin(t.h) * 300; t.wz = t.z - Math.cos(t.h) * 300; t.age = 0; t.replan = true // nothing found: straight on
}

/** The cost of an arc that is clear for `deficit` m less than the whole look-ahead. Steep on purpose: a head must curve away from a wall or a forest edge while it still can (its turning circle is cruise / turnRate = 50 m across, so a wall seen at 40 m is already too late: arcs clear for the whole look-ahead beat any arc that runs out sooner, however well it points at the whim). */
const shortfall = (deficit: number): number => deficit <= 0 ? 0 : 20 + deficit * 3

/** The best turn rate now: the arc (of OMEGAS x turnRate) that stays clear the longest and ends pointing most nearly at the whim; picks another whim when blocked; re-spawns the train when it stays blocked. */
function decide(ctx: TrainCtx, t: Train): void {
  const K = TUNING.trains
  let repick = Math.hypot(t.wx - t.x, t.wz - t.z) < K.arrive || t.age > K.whimTime
  if (repick) pickWhim(ctx, t)
  const evaluate = (): { omega: number; free: number } => {
    let best = { omega: 0, free: -1 }, bestCost = Infinity, anyClear = false
    const full = K.lookAhead - 1e-6
    const arcs: { omega: number; r: ReturnType<typeof freeAlong> }[] = []
    const consider = (fracs: number[]): void => {
      for (const f of fracs) { const omega = f * K.turnRate, r = freeAlong(ctx, t.x, t.z, t.h, omega); arcs.push({ omega, r }); if (r.free >= full) anyClear = true }
      best = { omega: 0, free: -1 }; bestCost = Infinity
      for (const { omega, r } of arcs) { // an arc clear for the whole look-ahead exists: the head takes one of those, whatever the whim says (it curves away from a forest edge or a wall while it still can)
        if (anyClear && r.free < full) continue
        const err = Math.abs(wrapAngle(headingTo(t.wx - r.x, t.wz - r.z) - r.h))
        const cost = err * 40 + shortfall(K.lookAhead - r.free) + Math.abs(omega - t.omega) * 4
        if (cost < bestCost) { bestCost = cost; best = { omega, free: r.free } }
      }
    }
    consider(CORE_OMEGAS)
    const fb = best.omega / K.turnRate // then only the extra arcs next to the best of the five (the cost is unimodal in the turn rate while an arc is clear); all of them when nothing is clear
    const extra = anyClear ? EXTRA_OMEGAS.filter((f) => Math.abs(f - fb) < 0.5) : EXTRA_OMEGAS
    if (extra.length) consider(extra)
    return best
  }
  let best = evaluate()
  if (best.free < BLOCKED_FREE && !repick) { pickWhim(ctx, t); repick = true; best = evaluate() } // blocked: another whim (the arcs are the same, but another aim may pick another)
  t.blockedT = best.free < BLOCKED_FREE ? t.blockedT + K.decide / 60 : 0
  let omega = best.omega, free = best.free
  if (free < ESCALATE) { // escalate IN PLACE (no jump, ever, in view): three times the turn rate with a shorter look-ahead, then the margin a little smaller too
    for (const [mul, look, R] of [[3, 70, checkRadius()], [3, 45, checkRadius() - 0.5]] as const) {
      let bf = -1e9, bo = 0, found = false
      for (const f of OMEGAS) { const r = freeAlong(ctx, t.x, t.z, t.h, f * K.turnRate * mul, look, R), err = Math.abs(wrapAngle(headingTo(t.wx - r.x, t.wz - r.z) - r.h)); const score = r.free - err; if (r.free >= Math.min(MIN_FREE, look * 0.6) && (free < MIN_FREE || r.free > free) && score > bf) { bf = score; bo = f * K.turnRate * mul; found = true } }
      if (found) { omega = bo; free = Math.max(free, MIN_FREE); break }
    }
  }
  if (free < MIN_FREE && seen(ctx, t.x, t.z)) { // in view: a train NEVER stops (Pavel 2026-11-15: "a train stopped and descended into the ground"): drive on along the least bad arc, first treating the other train as passable (it is only a moving disc; the world's solids still count), shorter and shorter looks
    for (const [ignoreOther, look, R, need] of [[false, 30, checkRadius() - 1, 10], [true, 70, checkRadius() - 0.5, MIN_FREE], [true, 30, checkRadius() - 1, 10], [true, 15, checkRadius() - 1.5, 5], [true, 10, 3, 5]] as const) {
      const saved = AVOID; if (ignoreOther) AVOID = []
      let bf = -1e9, bo = 0, found = false
      for (const f of OMEGAS) for (const mul of need <= 5 ? [1, 3, 6] : [1, 3]) { const o = f * K.turnRate * mul, r = freeAlong(ctx, t.x, t.z, t.h, o, look, R), score = r.free - Math.abs(wrapAngle(headingTo(t.wx - r.x, t.wz - r.z) - r.h)); if (r.free >= need && score > bf) { bf = score; bo = o; found = true } }
      AVOID = saved
      if (found) { omega = bo; free = MIN_FREE; squeezes++; break }
    }
  }
  if (free < MIN_FREE && seen(ctx, t.x, t.z)) { // the very last resort, still in view (Pavel 2026-11-15, second report, a forest): wedged so that no arc of the ladder is long enough. NEVER stop: drive on at cruise along the arc that stays clear the longest with the thinnest margin (it may graze a tree's circle), counted in `lastResorts`
    let bf = 0, bo = 0, found = false
    const saved = AVOID; AVOID = []
    for (const f of OMEGAS) for (const mul of [1, 3, 6]) { const o = f * K.turnRate * mul, r = freeAlong(ctx, t.x, t.z, t.h, o, 20, 1), score = r.free - Math.abs(wrapAngle(headingTo(t.wx - r.x, t.wz - r.z) - r.h)); if (r.free > 0 && (!found || r.free + score * 0.1 > bf)) { bf = r.free + score * 0.1; bo = o; found = true } }
    AVOID = saved
    if (!found) { // no arc has any clear run (the head is past the rim, in the margin of a forest or an island, on a steep mound, even inside a collider): keep driving along the arc with the fewest blocked points in the next 20 m, never a stop or a sink (it leaves, or leaves the player's view and is re-spawned)
      let bn = 99, tx = t.wx, tz = t.wz
      scan: for (const rr of [15, 30, 50, 80, 120]) for (let a = 0; a < 16; a++) { // aim for the nearest open ground (not the whim, which flips every decision here)
        const x = t.x + Math.cos(a * Math.PI / 8) * rr, z = t.z + Math.sin(a * Math.PI / 8) * rr
        if (!blockedAt(ctx, x, z, 3)) { tx = x; tz = z; break scan }
      }
      for (const f of OMEGAS) for (const mul of [1, 3, 6]) {
        const o = f * K.turnRate * mul, k = o / K.cruise
        let x = t.x, z = t.z, h = t.h, n = 0
        for (let d = 4; d <= 20; d += 4) { x -= Math.sin(h) * 4; z -= Math.cos(h) * 4; h = wrapAngle(h + k * 4); if (blockedAt(ctx, x, z, 1)) n++ }
        const err = Math.abs(wrapAngle(headingTo(tx - x, tz - z) - h))
        if (n + err * 0.1 < bn) { bn = n + err * 0.1; bo = o; found = true }
      }
    }
    if (found) { omega = bo; free = MIN_FREE; lastResorts++; t.blockedT = Math.min(t.blockedT, K.stuckTime) }
  }
  if (free < MIN_FREE || (t.blockedT > K.stuckTime && !seen(ctx, t.x, t.z))) {
    if (seen(ctx, t.x, t.z)) { t.sinkDir = 1; sinks++; return } // nowhere to go and the player can see it: it sinks into the sand (the head does not move meanwhile), then is re-spawned out of sight
    respawn(ctx, t); return // out of sight: a clear spot and a new whim: the head NEVER enters a blocked place
  }
  if (t.blockedT > K.stuckTime) { pickWhim(ctx, t); t.blockedT = 0 } // circling in a pocket in view: another whim, no jump
  t.omega = omega
}

/** The shortest clear run (m) a head must have ahead: less than this and it is re-spawned at once (the next decision is 2.3 m away, the samples 5 m apart). */
const MIN_FREE = 22
/** Below this clear run (m) the head already escalates: a turning circle of 50 m cannot clear a wall seen at less than about this, so the 3 x turn rate must start while there is still room, not at MIN_FREE (the second forest report, 2026-11-15). */
const ESCALATE = 50
/** A best arc with less clear run than this (m) counts as blocked (another whim, the stuck timer runs). */
const BLOCKED_FREE = 42

/** Counters for the debug line / tests: how often a head in view had to drive on along a poor arc (`squeezes`, per decision) and how often it had to sink (`sinks`: the last resort, expected to be 0). */
export let squeezes = 0
export let sinks = 0
/** How often a head in view was wedged beyond even the squeeze ladder and drove on along its best arc with a thin margin (it may graze a collider's circle, but never stops): expected 0 on normal seeds. */
export let lastResorts = 0
export const resetTrainCounters = (): void => { squeezes = 0; sinks = 0; lastResorts = 0 }

/** Gives the train a straight trail behind its head and puts the head at (x, z) heading `h`. */
function place(t: Train, x: number, z: number, h: number): void {
  t.x = x; t.z = z; t.h = h; t.omega = 0; t.trailAcc = 0; t.blockedT = 0
  const n = Math.ceil((Math.max(trainLength('passenger'), trainLength('cargo')) + 30 + RIDE_ROOM) / TUNING.trains.trailStep)
  t.trail = []
  for (let i = 1; i <= n; i++) t.trail.push(x + Math.sin(h) * i * TUNING.trains.trailStep, z + Math.cos(h) * i * TUNING.trains.trailStep)
}

/** Is the ground straight behind a head at (x, z, h) clear for the whole length of the longest train (where its cars will lie)? */
export function tailClear(ctx: TrainCtx, x: number, z: number, h: number): boolean {
  const R = checkRadius(), len = Math.max(trainLength('passenger'), trainLength('cargo')) + 10
  for (let d = 5; d <= len; d += 5) if (blockedAt(ctx, x + Math.sin(h) * d, z + Math.cos(h) * d, R) || hitsAvoid(x + Math.sin(h) * d, z + Math.cos(h) * d, R)) return false
  return true
}

/** A clear spot to put the train: near a village (first spawn) or round its present place (a re-spawn), with the road ahead clear; then a new whim. Keeps drawing from the train's rng until one is found. */
function respawn(ctx: TrainCtx, t: Train, nearVillages = false): void {
  const K = TUNING.trains, places = placesOf(ctx.seed), R = checkRadius()
  for (let tries = 0; tries < 400; tries++) {
    let cx: number, cz: number, d: number
    if (nearVillages || tries > 200) { const p = places[Math.floor(next(t) * places.length)]!; cx = p.cx; cz = p.cz; d = 180 + next(t) * 260 }
    else { cx = t.x; cz = t.z; d = 60 + next(t) * 340 * (1 + tries / 100) }
    const a = next(t) * Math.PI * 2, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, h = next(t) * Math.PI * 2
    if (blockedAt(ctx, x, z, R) || hitsAvoid(x, z, R) || seen(ctx, x, z)) continue // (never into the player's view)
    if (freeAlong(ctx, x, z, h, 0).free < K.lookAhead || !tailClear(ctx, x, z, h)) continue
    place(t, x, z, h)
    noteRelocation(t)
    pickWhim(ctx, t)
    return
  }
}

/** One decision-step of the steering: decide, then move the head `decide` ticks' worth. (The live sim calls `stepTrain` every tick and decides every `decide` ticks: the same law.) */
function stepTrain(ctx: TrainCtx, t: Train, dt: number): void {
  const K = TUNING.trains
  if (t.sinkDir === 1) { // sinking: it holds still (it could not go on), then is re-spawned hidden and rises
    t.tick++; t.age += dt; t.sink = Math.min(1, t.sink + dt / K.fade)
    if (t.sink >= 1) { respawn(ctx, t); t.sinkDir = -1 }
    return
  }
  if (t.sinkDir === -1) { t.sink = Math.max(0, t.sink - dt / K.fade); if (t.sink <= 0) t.sinkDir = 0 }
  if (t.tick % K.decide === 0) decide(ctx, t)
  t.tick++
  t.age += dt
  if ((t.sinkDir as number) === 1) return // (decide just started a sink)
  advance(t, trainSpeed(t) * dt)
}

/** Q650: eases the train's speed toward cruise, or toward the player's top speed (ctx.slowFor) while its body is within slowNear m of the player (released beyond slowFar m). A change of mind, and the end of an ease, make the schedule again (it is made at the speed of that moment). */
function easeSpeed(ctx: TrainCtx, t: Train, dt: number, ti: number): void {
  const K = TUNING.trains, top = ctx.slowFor, p = ctx.viewer
  if (ti === ctx.holdTrain) return // (a train flow is running on it: its speed stays as it was, Q650 review)
  let slow = false
  if (top !== undefined && top < K.cruise && p && t.sinkDir === 0) {
    let d = Infinity
    for (const c of trainCars(t)) { bodyInto(t, c.off, SPEED_PT); d = Math.min(d, Math.hypot(SPEED_PT.x - p.x, SPEED_PT.z - p.z) - c.len / 2) }
    slow = d < (t.slow ? K.slowFar : K.slowNear)
  }
  if (slow !== !!t.slow) { t.slow = slow || undefined; t.replan = true }
  const want = slow ? Math.max(0, top!) : K.cruise, v = trainSpeed(t), next = v + Math.max(-K.slowAccel * dt, Math.min(K.slowAccel * dt, want - v))
  if (v !== want && next === want) t.replan = true // (the ease is over: the schedule again, at the speed it now keeps; review)
  t.v = Math.abs(next - K.cruise) < 1e-9 ? undefined : next
}
const SPEED_PT = { x: 0, z: 0, dx: 0, dz: 0 }

// ---------- the broadcast schedule ----------

/** The schedule horizon in seconds of the trains' clock. */
export const horizonSeconds = (): number => TUNING.trains.horizonHours / 24 * TUNING.day.length

const cloneTrain = (t: Train): Train => ({ ...t, ...(t.ride ? { ride: { ...t.ride } } : {}), trail: t.trail.slice(), plan: undefined, job: undefined, replan: false, sink: 0, sinkDir: 0 }) // (Q650: the schedule is made at the train's speed NOW (the copy is never eased: runPlan steps it without easeSpeed), so a train held slow for a ride keeps to it)

function startPlan(st: TrainsState, t: Train): void {
  t.dem = DEMAND.slice() // (Q331: the demand the whims weigh is fixed when the schedule is made, so the schedule and the live train pick the same whims)
  t.job = { core: cloneTrain(t), t0: st.clock, pts: [], steps: 0, every: Math.max(1, Math.round(TUNING.trains.planStep * 60 / TUNING.trains.decide)), others: st.trains.filter((o) => o !== t).flatMap((o) => circlesOf(o, TUNING.trains.lookAhead / 2)) }
  t.replan = false
}

/** Runs up to `slice` decisions of the plan being made; when it has reached the horizon it becomes the train's schedule. */
function runPlan(ctx: TrainCtx, t: Train, slice: number): void {
  const job = t.job
  if (!job) return
  const K = TUNING.trains, dt = K.decide / 60, horizon = horizonSeconds()
  for (let i = 0; i < slice; i++) {
    PLANNING = true
    AVOID = job.steps * dt < K.planSeesOther ? job.others : [] // the other train as it was when the plan began, for the first seconds (after that it is somewhere else)
    if (job.steps % job.every === 0) { const m = midOf(job.core); job.pts.push(job.t0 + job.steps * dt, m.x, m.z, headingTo(m.dx, m.dz)) }
    for (let k = 0; k < K.decide; k++) stepTrain(ctx, job.core, 1 / 60)
    job.steps++
    if (job.steps * dt >= horizon) { t.plan = { t0: job.t0, pts: job.pts }; t.job = undefined; AVOID = []; PLANNING = false; return }
  }
  AVOID = []
  PLANNING = false
}

/** The metres from (x, z) to the schedule's nearest waypoint at or after `from` (the maps and the runners read the schedules). */
export function planWaypoints(plan: Plan): { t: number; x: number; z: number; h: number }[] {
  const out: { t: number; x: number; z: number; h: number }[] = []
  for (let i = 0; i + 3 < plan.pts.length; i += 4) out.push({ t: plan.pts[i]!, x: plan.pts[i + 1]!, z: plan.pts[i + 2]!, h: plan.pts[i + 3]! })
  return out
}

// ---------- the state ----------

/** A fresh state: the express and the freight spawned at clear spots near villages with a whim each, a runner docked at every village, the people spread over the villages. */
export function newTrains(ctx: TrainCtx): TrainsState {
  const seed = ctx.seed, n = ctx.world.villages.length
  const made: Train[] = []
  const trains: Train[] = (['passenger', 'cargo'] as const).map((kind): Train => {
    const t: Train = { kind, x: 0, z: 0, h: 0, omega: 0, tick: 0, rng: seedOf(`${seed}:train:${kind}`), wx: 0, wz: 0, age: 0, blockedT: 0, trail: [], trailAcc: 0, sink: 0, sinkDir: 0, replan: true }
    AVOID = made.flatMap((o) => circlesOf(o, 0))
    respawn(ctx, t, true)
    AVOID = []
    made.push(t)
    return t
  })
  const runners = ctx.world.villages.map((_, vi): Runner => {
    const d = runnerDock(seed, vi), r: Runner = { vi, ph: 0, x: d.x, z: d.z, heading: d.heading, v: 0, t: 0, wait: 0, rng: seedOf(`${seed}:runner:${vi}`), btr: -1, bt: 0, dep: 0, sd: 1 }
    r.wait = TUNING.trains.dockMin + next(r) * (TUNING.trains.dockMax - TUNING.trains.dockMin)
    return r
  })
  const pass = Array.from({ length: TUNING.trains.passengers }, (_, i): Person => {
    const at = i % n, p: Person = { loc: 0, at, dest: at, tr: 0, to: 0, d: 0, t: 0, rng: seedOf(`${seed}:rails:${i}`), model: CIVILIANS[hashString(`${seed}:rails:${i}`) % CIVILIANS.length]! }
    p.dest = pickDest(p, n, at, [], ctx.served)
    return p
  })
  return { v: 3, key: stateKey(ctx), clock: 0, trains, runners, pass }
}

/** A destination for a person at village `at`: another village, and one they have not been at lately (`recent`, Q621: Pavel 2026-11-22, "a random spot they haven't recently visited") unless every other village is recent. One draw, whatever the lists: with none recent it is the old pick. */
export function pickDest(p: { rng: number }, villages: number, at: number, recent: readonly number[] = [], served?: ReadonlySet<number>): number {
  if (villages < 2) return at
  let ok: number[] = []
  const live = (v: number): boolean => !served || served.has(v) // (Q793: only the villages whose runner works; with none to choose from the old choice stands)
  for (let v = 0; v < villages; v++) if (v !== at && !recent.includes(v) && live(v)) ok.push(v)
  if (!ok.length) for (let v = 0; v < villages; v++) if (v !== at && live(v)) ok.push(v)
  if (!ok.length) for (let v = 0; v < villages; v++) if (v !== at && !recent.includes(v)) ok.push(v)
  if (!ok.length) { ok = []; for (let v = 0; v < villages; v++) if (v !== at) ok.push(v) }
  return ok[Math.floor(next(p) * ok.length)]!
}
/** A person who has reached the village they wanted picks the next place to go (Q621: nobody settles): the villages they were at lately are remembered (the last three) and avoided. */
export function wander(p: Person, villages: number, served?: ReadonlySet<number>): number {
  p.rv = [...(p.rv ?? []).filter((v) => v !== p.at), p.at].slice(-3)
  return pickDest(p, villages, p.at, p.rv, served)
}

// ---------- the pure maths of meeting a train ----------

/** The smallest t >= 0 at which a runner starting at (rx, rz) and going straight at speed `speed` meets a target at (tx, tz) moving at (vx, vz): |target + v t - runner| = speed t. Undefined when it never does. */
export function interceptTime(rx: number, rz: number, speed: number, tx: number, tz: number, vx: number, vz: number): number | undefined {
  const dx = tx - rx, dz = tz - rz, a = vx * vx + vz * vz - speed * speed, b = 2 * (dx * vx + dz * vz), c = dx * dx + dz * dz
  if (c < 1e-9) return 0
  if (Math.abs(a) < 1e-9) return b < 0 ? -c / b : undefined
  const disc = b * b - 4 * a * c
  if (disc < 0) return undefined
  const sq = Math.sqrt(disc), t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a), lo = Math.min(t1, t2), hi = Math.max(t1, t2)
  return lo >= 0 ? lo : hi >= 0 ? hi : undefined
}

/** Q639 (Pavel 2026-11-23, answer 6: at the cap the runner still on its way out to the train "turns back home", its passengers waiting for another train): every runner out to `train` on `side` (phase 2) goes home (phase 4, the `giveUp` transition); a runner already transferring people (phase 3) is never touched. Returns how many turned back. */
export function waveOffRunners(st: TrainsState, train: number, side: 1 | -1): number {
  let n = 0
  for (const r of st.runners) if (r.ph === 2 && r.btr === train && r.sd === side) { r.ph = 4; r.t = 0; r.btr = -1; n++ }
  return n
}

/** Where the transfer door is, m behind the head: the middle of the car nearest the train's middle. */
export function doorOffset(kind: TrainKind): number {
  const half = trainLength(kind) / 2
  let door = carOffsets(kind)[0]!.off
  for (const c of carOffsets(kind)) if (Math.abs(c.off - half) < Math.abs(door - half)) door = c.off
  return door
}
/** The runner's place alongside a train: `side` m to its left (sd = 1) or right (-1) of the DOOR car (doorOffset), and the train's direction there. Beside the door, not the train's middle (Q335): on a cargo train the door car is 6.7 m from the middle, which made the hop too long. */
export function alongsidePoint(t: Train, sd: 1 | -1): { x: number; z: number; dx: number; dz: number } {
  const off = doorOffset(t.kind), a = bodyPoint(t, off - 4), b = bodyPoint(t, off + 4), m = bodyPoint(t, off), l = Math.hypot(a.x - b.x, a.z - b.z) || 1, s = TUNING.trains.side * sd
  const dx = (a.x - b.x) / l, dz = (a.z - b.z) / l
  return { x: m.x - dz * s, z: m.z + dx * s, dx, dz }
}

// ---------- stepping ----------

/** Does anybody want the runner of village `vi`: a villager waiting there, or a person on a train bound for it? */
function wanted(st: TrainsState, vi: number): boolean {
  return st.pass.some((p) => (p.loc === 0 && p.at === vi) || (p.loc === 2 && p.dest === vi))
}

/** Sets the hops of the transfer: the people aboard the runner hop onto the booked train, the people on that train bound for the runner's village hop onto the runner. */
function startTransfer(st: TrainsState, r: Runner): void {
  const K = TUNING.trains
  for (const p of st.pass) {
    const gaveUp = p.loc === 2 && p.tr === r.btr && p.t >= K.riderGiveUp // (Q331: a rider whose own village's runner never met this train gets off with any runner that does; since Q621 they keep their wish and set off again from there)
    const hopTo = p.loc === 1 && p.at === r.vi ? 2 : p.loc === 2 && p.tr === r.btr && (p.dest === r.vi || gaveUp) ? 1 : 0
    if (hopTo === 0) continue
    p.loc = 3; p.to = hopTo as 1 | 2; p.tr = r.btr; p.at = r.vi; p.d = next(p) * Math.max(0.1, K.transferTime - K.hopTime - 1); p.t = K.hopTime
  }
}

/** Advances every train, runner and person by `dt` seconds (0 = frozen: nothing changes). */
export function stepTrains(st: TrainsState, ctx: TrainCtx, dt: number): void {
  if (!(dt > 0)) return
  const K = TUNING.trains
  st.clock += dt
  RUNNERS = st.runners
  if (DEMAND.length !== ctx.world.villages.length) DEMAND = new Array<number>(ctx.world.villages.length)
  DEMAND.fill(0)
  for (const p of st.pass) { if (p.loc === 0) DEMAND[p.at] = (DEMAND[p.at] ?? 0) + 1; else if (p.loc === 2) DEMAND[p.dest] = (DEMAND[p.dest] ?? 0) + 1 }
  for (const [ti, t] of st.trains.entries()) {
    if (t.ride) { const r = t.ride; r.open = r.want === 1 ? Math.min(1, r.open + dt / TUNING.trainRide.open) : Math.max(0, r.open - dt / TUNING.trainRide.open); if (r.want === 0 && r.open <= 0) t.ride = undefined } // (Q597: the gap for a coupled boat opens and closes smoothly)
    AVOID = t.tick % K.decide === 0 ? st.trains.filter((o) => o !== t).flatMap((o) => circlesOf(o, K.lookAhead / 2)) : []
    easeSpeed(ctx, t, dt, ti)
    stepTrain(ctx, t, dt)
    AVOID = []
    if ((t.replan || !t.plan || st.clock - t.plan.t0 > K.planEvery) && (!t.job || t.replan) && t.tick % K.decide === 0) startPlan(st, t) // (only on a decision tick: the plan's steps are the live ticks' blocks)
    if (t.job) runPlan(ctx, t, K.planSlice)
  }
  for (const r of st.runners) stepRunner(st, ctx, r, dt)
  const sv = ctx.served
  for (const p of st.pass) {
    if (sv && sv.size >= 2 && p.loc === 0 && p.site === undefined && sv.has(p.at) && !sv.has(p.dest)) p.dest = pickDest(p, st.runners.length, p.at, p.rv, sv) // (Q793: somebody who wanted an undocked village, where no runner would meet them, wants a docked one)
    if (p.loc === 2) { p.t += dt; continue } // a rider: `t` counts the ride (for riderGiveUp)
    if (p.loc !== 3) continue
    if (p.d > 0) { p.d = Math.max(0, p.d - dt); continue }
    p.t = Math.max(0, p.t - dt)
    if (p.t <= 0) {
      p.loc = p.to; p.t = 0; p.d = 0
      // (Q621, Pavel 2026-11-22/23: nobody settles. A rider who gave up (Q331) gets off with the runner that met the train but KEEPS the village they want to reach: on landing at the pier p.dest is still not p.at, so they stand there waiting for the next way onward -- the runner's next trip to a train -- and try again, indefinitely. Only a person who has reached the village they wanted (dest = at) picks a new wish.)
      if (p.to === 0 && p.site === undefined && p.dest === p.at) p.dest = wander(p, st.runners.length, ctx.served) // arrived at the village they wanted: wants to go somewhere else
    }
  }
}

/** What a runner's planned way goes round (book): the villages' keep-out discs and, since Q331, the islands' (reach or rock wall + the traffic margin): a harbour that faces an island 80 m out (seed 5, Rusthaven) planned its way straight across it, and those bookings failed the open-water check. */
const islandDiscCache = new Map<number, Disc[]>()
function runnerDiscs(ctx: TrainCtx, margin: number): Disc[] {
  let isl = islandDiscCache.get(ctx.seed)
  if (!isl) { isl = getIslands(ctx.seed).map((i) => ({ x: i.x, z: i.z, r: Math.max(islandReach(i), islandKeepOut(i)) + TUNING.traffic.islandMargin })); islandDiscCache.set(ctx.seed, isl) }
  return [...villageKeepOuts(ctx.world, margin), ...isl]
}
/** Looks through the schedules of the trains near the runner's village for the first waypoint it can reach in time, within its reach, along open water; books it. The way is: back out of the pier `runnerBack` m, to the lane entry `runnerLane` m out, then round the villages' keep-out discs (its own too: a train on the land side is met by sailing round the village, never through it) to the place alongside. `only`: just these trains (Q331: going out for a rider who gave up). */
function book(st: TrainsState, ctx: TrainCtx, r: Runner, dock: { x: number; z: number }, only?: ReadonlySet<number>): boolean {
  const K = TUNING.trains, discs = runnerDiscs(ctx, K.runnerKeepOut), E = laneEntry(dock, ctx.world.villages[r.vi]!.village.harbor, K.runnerLane)
  for (let i = 0; i < st.trains.length; i++) {
    const t = st.trains[i]!
    if ((only && !only.has(i)) || !t.plan || Math.hypot(t.x - dock.x, t.z - dock.z) > K.planRange) continue
    for (const w of planWaypoints(t.plan)) {
      if (w.t < st.clock + 2) continue
      const fx = -Math.sin(w.h), fz = -Math.cos(w.h), sd: 1 | -1 = ((dock.x - w.x) * -fz + (dock.z - w.z) * fx) >= 0 ? 1 : -1
      const px = w.x - fz * K.side * sd, pz = w.z + fx * K.side * sd
      if (Math.hypot(px - dock.x, pz - dock.z) > K.runnerReach) continue // (cheap first: the route's length is never shorter)
      const via = routeVia(E.x, E.z, px, pz, discs), D = K.runnerLane + pathLength(E.x, E.z, via)
      if (D > K.runnerReach) continue
      const T = K.runnerBack / K.runnerBackSpeed + (K.runnerLane - K.runnerBack) / K.runnerHarbourSpeed + (D - K.runnerLane) / K.runnerSpeed + 3 + 2
      if (T > w.t - st.clock) continue
      if (blockedAt(ctx, px, pz, 2) || !segmentsOpen(ctx.seed, E.x, E.z, via, r.vi, -1)) continue
      let ax = E.x, az = E.z, cuts = false
      for (const [vx, vz] of via) { if (segmentCuts(ax, az, vx, vz, discs)) { cuts = true; break } ax = vx; az = vz }
      if (cuts) continue
      r.btr = i; r.bt = w.t; r.dep = w.t - T; r.sd = sd
      return true
    }
  }
  return false
}

/** Q793 (Pavel 2026-11-30: "if there's no working dock at their home village, the villager cannot get home. keep them traveling around the world"): a rescued traveller (Q550, `site`) standing at an undocked village still gets out by that village's runner (so they keep travelling); nobody can land at an undocked home, so they ride on until a dock is built there. */
const siteNeeds = (st: TrainsState, vi: number): boolean => st.pass.some((p) => p.site !== undefined && p.loc === 0 && p.at === vi)
function stepRunner(st: TrainsState, ctx: TrainCtx, r: Runner, dt: number): void {
  const K = TUNING.trains, dock = runnerDock(ctx.seed, r.vi)
  VESSELS = r.ph !== 3; GHOST_PLAYER = false // (alongside a train, phase 3, the runner is placed by the choreography: no vessel shoves it off its place; on its pier lane with the player parked within 15 m of the pier, phase 4, it passes the player's hull: a player parked there must not keep it from its pier for ever)
  switch (r.ph) {
    case 0: {
      r.v = 0; r.x = dock.x; r.z = dock.z; r.heading = dock.heading
      if (r.wait > 0) { r.wait = Math.max(0, r.wait - dt); return }
      if (ctx.served && (ctx.served.size < 2 || !ctx.served.has(r.vi)) && r.btr < 0 && !siteNeeds(st, r.vi)) { r.wait = K.dockMin; return } // (Q793: no dock here yet: the runner idles at its pier, unless a rescued traveller waits here and must travel on)
      if (r.btr >= 0) { // booked: leave in time
        if (st.clock > r.bt + 8) { r.btr = -1; r.wait = K.dockMin; return }
        if (st.clock >= r.dep) { r.ph = 1; r.t = 0; for (const p of st.pass) if (p.loc === 0 && p.at === r.vi) { p.loc = 3; p.to = 1; p.d = next(p) * 1.5; p.t = K.hopTime } }
        return
      }
      const stray = new Set(st.pass.filter((p) => p.loc === 2 && p.t >= K.riderGiveUp).map((p) => p.tr)) // (Q331: trains carrying a rider who gave up on its own village: any runner near one goes out to meet it)
      if (!(wanted(st, r.vi) ? book(st, ctx, r, dock) : stray.size > 0 && book(st, ctx, r, dock, stray))) { r.wait = K.dockMin; return }
      return
    }
    case 1: { // loading: leave when everyone is aboard
      r.t += dt
      if (!st.pass.some((p) => p.loc === 3 && p.at === r.vi && p.to === 1) && r.t > 1) { r.ph = 2; r.t = 0 }
      return
    }
    case 2: { // out: back out of the pier, then pursue the place alongside the booked train
      const t = st.trains[r.btr]!, a = alongsidePoint(t, r.sd), dx = a.x - r.x, dz = a.z - r.z, V = ctx.world.villages[r.vi]!.village
      r.t += dt
      if (r.t <= K.runnerBack / K.runnerBackSpeed) { // reversing out of the pier along the harbour axis (nose still toward the village; never sweeps the piers beside it)
        r.v = 0; r.x += V.harbor[0] * K.runnerBackSpeed * dt; r.z += V.harbor[1] * K.runnerBackSpeed * dt
        finish(ctx, r); return
      }
      if (Math.hypot(dx, dz) <= K.catchRange) { r.ph = 3; r.t = 0; r.v = trainSpeed(t); startTransfer(st, r); return }
      if (r.t > K.giveUp) { r.ph = 4; r.t = 0; r.btr = -1; return } // it could not catch the train (it changed course): back with whoever is aboard
      const own = villageKeepOuts(ctx.world, K.runnerKeepOut)[r.vi]!
      if (Math.hypot(r.x - own.x, r.z - own.z) < own.r) { const E = laneEntry(dock, V.harbor, K.runnerLane); sail(ctx, r, dt, E.x, E.z, K.runnerSpeed, true) } // still in its own village's disc: out along the lane first
      else {
        // Q443: far off it aims up to 20 m BEHIND its place (so it comes up from behind, not head-on); within 30 m it keeps station: it aims 12 m ahead (of itself, when it is ahead of its place) along the place's line (so it lies parallel
        // to the train) and sets its speed by how far it is ahead of or behind its place (the train's speed + 1 m/s per metre behind, slower when ahead). (Before: full speed straight at the place;
        // head-on it shot past a place 5 m away, then had it behind it and circled on its 15 m turning circle until it gave up: seed 3's village 4 never met a train.)
        const d = Math.hypot(dx, dz), along = -dx * a.dx - dz * a.dz // (metres the runner is ahead of its place, along the train's way)
        const near = d < 30, k = near ? -(Math.max(0, along) + 12) : Math.min(20, d * 0.6), // (near: 12 m ahead of whichever is further on, the runner or its place: a runner already ahead never aims behind itself)
        aim = routeAim(ctx, r, dt, a.x - a.dx * k, a.z - a.dz * k, 0.5)
        const cap = near ? Math.max(3, Math.min(K.runnerSpeed, trainSpeed(t) - along)) : K.runnerSpeed
        sail(ctx, r, dt, aim[0], aim[1], cap, true)
      }
      return
    }
    case 3: { // alongside: locked on, then the transfer runs its time
      const t = st.trains[r.btr]!, a = alongsidePoint(t, r.sd)
      if (Math.hypot(a.x - r.x, a.z - r.z) > K.catchRange * 4) { // the train jumped away from its runner (a re-spawn out of view), or a solid pushed the runner off its place: the runner lets go and goes home, the hops in flight are undone (Q306: it must not zip 100-300 m in half a second)
        for (const p of st.pass) if (p.loc === 3 && p.at === r.vi) { p.loc = p.to === 1 ? 2 : 1; p.t = 0; p.d = 0 }
        r.ph = 4; r.t = 0; r.btr = -1; return
      }
      const f = Math.min(1, dt * 8) // eases onto the place alongside (it arrives within catchRange of it: no pop)
      r.x += (a.x - r.x) * f; r.z += (a.z - r.z) * f; r.heading = wrapAngle(r.heading + wrapAngle(headingTo(a.dx, a.dz) - r.heading) * f); r.t += dt
      finish(ctx, r)
      r.v = trainSpeed(t) // (after the push-out, which halves the speed of a hull heading into a solid: alongside, the runner moves with the train whatever it grazes; Q443: a run that grazed a rock read 7 m/s)
      if (r.t >= K.transferTime && !st.pass.some((p) => p.loc === 3 && p.at === r.vi)) { r.ph = 4; r.t = 0; r.btr = -1 }
      return
    }
    case 4: { // back to the pier: round the villages to the lane entry, then straight in along the lane
      const V = ctx.world.villages[r.vi]!.village, ln = onLane(r.x, r.z, dock, V.harbor), dx = dock.x - r.x, dz = dock.z - r.z, dist = Math.hypot(dx, dz)
      r.t += dt
      if (dist <= 0.6) { arrive(st, r, dock); return }
      if (r.t > K.runnerHomeTimeout && !seen(ctx, r.x, r.z) && !seen(ctx, dock.x, dock.z)) { arrive(st, r, dock); noteRelocation(r); return } // stuck for good where nobody sees it (neither the boat nor its pier): a declared relocation; in view it never relocates, it keeps escaping (`sail`)
      let cap = Math.min(K.runnerSpeed, 2.5 + dist * 1.2) // slows down into the dock (no snap from speed)
      // The lane is a FUNNEL (Q316 fix: a strict 3 m lane made a fast boat that overshot the entry circle it for good): wide at the entry, 3 m at its pier.
      const wide = ln.out > 14 ? 3 + 0.3 * ln.out : 3
      if (ln.out > 0 && ln.out <= K.runnerLane + 12 && Math.abs(ln.across) < wide) { // on the lane: aim 8 m nearer the dock; the last 12 m straight in (the piers are beside it)
        GHOST_PLAYER = !!ctx.player && Math.hypot(ctx.player.x - dock.x, ctx.player.z - dock.z) < 15 // (a player parked at its pier: it comes in through the player's hull, the player's own collision shoves the player aside)
        const o = Math.max(ln.out - 8, 0), ax = dock.x + V.harbor[0] * o, az = dock.z + V.harbor[1] * o
        sail(ctx, r, dt, ax, az, handling(r, cap, ax, az), ln.out > 12 && r.t <= K.runnerHomeTimeout)
      } else {
        const E = laneEntry(dock, V.harbor, K.runnerLane), aim = routeAim(ctx, r, dt, E.x, E.z, 3)
        sail(ctx, r, dt, aim[0], aim[1], handling(r, cap, aim[0], aim[1]), r.t <= K.runnerHomeTimeout) // (past the timeout in view: drive on, the push-out slides it round what it touches)
      }
      return
    }
    case 5: { // unloading
      r.t += dt
      if (!st.pass.some((p) => p.loc === 3 && p.at === r.vi)) { r.ph = 0; r.t = 0; r.btr = -1; r.wait = K.dockMin + next(r) * (K.dockMax - K.dockMin) }
      return
    }
  }
}

/** Docked at the pier: the people aboard hop onto it. */
function arrive(st: TrainsState, r: Runner, dock: { x: number; z: number; heading: number }): void {
  const K = TUNING.trains
  r.ph = 5; r.t = 0; r.v = 0; r.x = dock.x; r.z = dock.z; r.heading = dock.heading
  NAVS.delete(r) // a relocation must not carry a half-finished escape/route into the next trip
  for (const p of st.pass) if (p.loc === 1 && p.at === r.vi) { p.loc = 3; p.to = 0; p.d = next(p) * 1.5; p.t = K.hopTime }
}

/** The safety net after a move (phases 2 to 4): pushed out of every solid the hull overlaps (Q316: a runner never lies in a wall, a pier, a rock or a rift). */
function finish(ctx: TrainCtx, r: Runner): void {
  pushOut(r, HULLS[RUNNER_HULL].circles, runnerSolids(ctx, r, 12))
}

/** A runner's steering memory (not saved: a restored runner starts fresh): the route round the villages, the progress watch, the escape from a wedge and (Q722) the rocks it lay over while the sand buried them. */
interface Nav extends BuriedMemory { route?: [number, number][]; ri: number; rt: number; gx: number; gz: number; px: number; pz: number; acc: number; esc: number; escH: number; lastH: number; since: number }
const NAVS = new WeakMap<Runner, Nav>()
function navOf(r: Runner): Nav {
  let n = NAVS.get(r)
  if (!n) { n = { ri: 0, rt: 0, gx: 0, gz: 0, px: r.x, pz: r.z, acc: 0, esc: 0, escH: 0, lastH: NaN, since: 99 }; NAVS.set(r, n) }
  return n
}
const AIM: [number, number] = [0, 0]
/** Where to steer for the goal (gx, gz): the next way point of the route round the villages' keep-out discs, the live goal on the last leg. The route is made again every `every` s (or when the goal moved more than 40 m), not every tick, and a way point is passed within 10 m: no flipping between two sides of a disc. */
function routeAim(ctx: TrainCtx, r: Runner, dt: number, gx: number, gz: number, every: number): readonly [number, number] {
  const n = navOf(r)
  n.rt -= dt
  if (!n.route || n.rt <= 0 || Math.hypot(gx - n.gx, gz - n.gz) > 40) { n.route = routeVia(r.x, r.z, gx, gz, villageKeepOuts(ctx.world, TUNING.trains.runnerKeepOut)); n.ri = 0; n.rt = every; n.gx = gx; n.gz = gz }
  const rt = n.route
  while (n.ri < rt.length - 1 && Math.hypot(rt[n.ri]![0] - r.x, rt[n.ri]![1] - r.z) < 10) n.ri++
  if (n.ri >= rt.length - 1) { AIM[0] = gx; AIM[1] = gz; return AIM }
  return rt[n.ri]!
}
/** The speed cap toward an aim point: no flying past it on a turning circle (v / `runnerTurn`) wider than the way left, when it needs a real turn. */
function handling(r: Runner, cap: number, ax: number, az: number): number {
  const err = Math.abs(turnTo(r.heading, headingToward(ax - r.x, az - r.z)))
  return err > 0.5 ? Math.min(cap, 3 + 0.8 * Math.hypot(ax - r.x, az - r.z)) : cap
}

let BSEED = 1, BVI = 0
/** The open-water grid test of the arcs (a module function: no closure per tick). */
const blockedOpen = (x: number, z: number): boolean => !isOpen(BSEED, x, z, BVI, -1, -8)

const STUCK_WINDOW = 3, STUCK_MOVE = 2, ESC_TIME = 4
/** Wedged (it moved less than `STUCK_MOVE` m in `STUCK_WINDOW` s while sailing): turn to the heading with the longest clear run and creep along it, `ESC_TIME` s, with no arcs; the next escape within 20 s picks another way. */
function escape(ctx: TrainCtx, r: Runner, dt: number, n: Nav): void {
  const K = TUNING.trains, err = turnTo(r.heading, n.escH)
  r.heading = wrapAngle(r.heading + Math.max(-K.runnerTurn, Math.min(K.runnerTurn, err / dt)) * dt)
  r.v = Math.abs(err) < 0.6 ? Math.min(3, r.v + K.runnerAccel * dt) : 0
  r.x += -Math.sin(r.heading) * r.v * dt
  r.z += -Math.cos(r.heading) * r.v * dt
  n.esc -= dt
  if (n.esc <= 0) { n.px = r.x; n.pz = r.z; n.acc = 0 }
  finish(ctx, r)
}

/** Q368: what a runner's hull can hit within `reach` m: the world's solids, the other vessels' circles (`ctx.ships`: traders, skiffs, the player) and the other runners that are not alongside a train (those are placed by the choreography). */
let VESSELS = true, GHOST_PLAYER = false // (set by stepRunner for the runner being stepped)
let RUNNERS: readonly Runner[] = [] // (the runners of the state being stepped: set by stepTrains)
const RUNNER_REACH = HULLS[RUNNER_HULL].circles.reduce((m, c) => Math.max(m, Math.abs(c.off) + c.r), 0) // (how far the hull reaches from its centre: overlapping a rock, for the buried memory)
function runnerSolids(ctx: TrainCtx, r: Runner, reach: number): Collider[] {
  const out = solidsAround(ctx, r.x, r.z, reach, undefined, VESSELS, navOf(r), RUNNER_REACH)
  if (!VESSELS) return out
  const pl = ctx.player
  if (pl && !GHOST_PLAYER && Math.abs(pl.x - r.x) <= reach + pl.r && Math.abs(pl.z - r.z) <= reach + pl.r) out.push(pl)
  for (const o of RUNNERS) if (o !== r && o.ph !== 3 && Math.abs(o.x - r.x) < reach + 6 && Math.abs(o.z - r.z) < reach + 6) out.push(...hullColliders({ x: o.x, z: o.z, heading: o.heading, vx: -Math.sin(o.heading) * o.v, vz: -Math.cos(o.heading) * o.v }, RUNNER_HULL))
  return out
}

/** One tick of sailing toward (ax, az) at up to `cap` m/s: with `arcs` the turn rate is the one whose swept hull stays clear of every solid for the next `runnerLook` s (slowing down when the clear run is short, never above `runnerHarbourSpeed` near the village), without it a plain pursuit. Then the push-out. A wedge (no progress) triggers an escape. */
function sail(ctx: TrainCtx, r: Runner, dt: number, ax: number, az: number, cap: number, arcs: boolean): void {
  const K = TUNING.trains, hull = HULLS[RUNNER_HULL], n = navOf(r)
  n.since += dt
  if (n.esc > 0) { escape(ctx, r, dt, n); return }
  n.acc += dt
  if (n.acc >= STUCK_WINDOW) {
    if (Math.hypot(r.x - n.px, r.z - n.pz) < STUCK_MOVE) { // no progress: the arcs all say blocked (a cluster of rock spires) or it circles
      n.escH = escapeHeading(r.x, r.z, hull.circles, runnerSolids(ctx, r, 30), 0.15, ax, az, n.since < 20 ? n.lastH : NaN)
      n.lastH = n.escH; n.since = 0; n.esc = ESC_TIME; n.route = undefined
      escape(ctx, r, dt, n); return
    }
    n.px = r.x; n.pz = r.z; n.acc = 0
  }
  const own = villageKeepOuts(ctx.world)[r.vi]!, want = turnTo(r.heading, headingToward(ax - r.x, az - r.z))
  if (Math.hypot(r.x - own.x, r.z - own.z) < own.r + K.runnerKeepOut + 20) cap = Math.min(cap, K.runnerHarbourSpeed)
  let omega = Math.max(-K.runnerTurn, Math.min(K.runnerTurn, want / dt)), speed = cap
  if (arcs) {
    const look = K.runnerLook, sweep = Math.max(3, Math.min(cap, r.v + K.runnerAccel * 0.5))
    const solids = runnerSolids(ctx, r, sweep * look[look.length - 1]! + 8)
    BSEED = ctx.seed; BVI = r.vi
    const open = isOpen(ctx.seed, r.x, r.z, r.vi, -1, -8)
    const arc = chooseArc({ x: r.x, z: r.z, heading: r.heading, speed: sweep, maxYaw: K.runnerTurn, aimX: ax, aimZ: az, circles: hull.circles, solids, margin: K.runnerMargin, looks: look, prefer: Math.max(-K.runnerTurn, Math.min(K.runnerTurn, want * 2.5)), blocked: open ? blockedOpen : undefined })
    omega = arc.omega
    if (arc.hitT !== Infinity) speed = cap * Math.max(0.1, Math.min(1, (arc.hitT - 0.4) / 2))
  }
  r.heading = wrapAngle(r.heading + omega * dt)
  r.v = Math.min(speed, r.v + K.runnerAccel * dt)
  r.x += -Math.sin(r.heading) * r.v * dt
  r.z += -Math.cos(r.heading) * r.v * dt
  pushOut(r, hull.circles, runnerSolids(ctx, r, 12)) // (asked again at the new place, not the sweep's list: a list drops the rocks a dune buries where it was asked, and on a dune's slope a rock buried under the old place can stand clear of the sand under the new one; seed 1's runners sailed through one, the soak of 2026-11-25)
}

/** Where the people are: waiting in the villages, aboard the runners, aboard the trains, hopping. The categories always add up to the pool. */
export function census(st: TrainsState): { waiting: number; runner: number; train: number; hopping: number } {
  const c = { waiting: 0, runner: 0, train: 0, hopping: 0 }
  for (const p of st.pass) c[p.loc === 0 ? 'waiting' : p.loc === 1 ? 'runner' : p.loc === 2 ? 'train' : 'hopping']++ // (loc 4, aboard a trade ship, counts with the hoppers: not in a village, not on a runner or train)
  return c
}

// ---------- drawing ----------

/** A car's pose on the ground: the middle's place, the ground height there (a little sunk in), and the model's turn (rad, the engine's Euler angles: rotX tips the bow down) from the ground between its two ends: it pitches with the slope along it and follows the trail's direction there. */
export interface CarPose { x: number; y: number; z: number; rotX: number; rotY: number; model: string; flip: boolean; train: number; car: number; fx: number; fz: number; len: number; hw: number }

/** The pose of car `ci` of train `ti` (`t`), see `carPoses`. Q630: the look-around's tug eye reads it too. */
export function carPoseOf(t: Train, ti: number, ci: number, seed: number): CarPose {
  const c = trainCars(t)[ci]!
  const h = c.len * 0.4, a = bodyPoint(t, c.off - h), b = bodyPoint(t, c.off + h), m = bodyPoint(t, c.off)
  const ha = heightAt(seed, a.x, a.z), hb = heightAt(seed, b.x, b.z), hm = heightAt(seed, m.x, m.z)
  const dx = a.x - b.x, dz = a.z - b.z, run = Math.hypot(dx, dz) || 1, sg = c.flip ? -1 : 1
  return { x: m.x, y: Math.max(hm, (ha + hb) / 2) - 0.6 - t.sink * 9, z: m.z, rotX: -Math.atan2((ha - hb) * sg, run), rotY: Math.atan2(dx * sg, dz * sg), model: c.model, flip: c.flip, train: ti, car: ci, fx: dx / run, fz: dz / run, len: c.len, hw: c.hw }
}

/** The poses of every car of every train (every car rides the terrain: y from `heightAt`; each follows the head's trail). */
export function carPoses(st: TrainsState, seed: number): CarPose[] {
  const out: CarPose[] = []
  st.trains.forEach((t, ti) => {
    trainCars(t).forEach((_c, ci) => out.push(carPoseOf(t, ti, ci, seed)))
  })
  return out
}

/** The runners as vessels to draw: id, hull and pose (vx, vz from the speed and heading). */
export function runnerPoses(st: TrainsState): { id: string; hull: typeof RUNNER_HULL; x: number; z: number; heading: number; vx: number; vz: number }[] {
  return st.runners.map((r) => ({ id: `run${r.vi}`, hull: RUNNER_HULL, x: r.x, z: r.z, heading: r.heading, vx: -Math.sin(r.heading) * r.v, vz: -Math.cos(r.heading) * r.v }))
}

/** A person to draw: a stable key, the model, the world pose (rotY: the engine's yaw, facing the way the character looks) and the clip. */
export interface PersonPose { key: string; model: string; x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; clip: CrewClip }

/** Where villagers wait: on the pier, `k`-th of the people there. */
function waitingSpot(seed: number, vi: number, k: number): { x: number; z: number; face: number } {
  const p = placesOf(seed)[vi]!, [hx, hz] = p.harbor, b = 21 + (k % 4) * 1.3
  return { x: p.cx + 7 * -hz + b * hx, z: p.cz + 7 * hx + b * hz, face: Math.atan2(hx, hz) }
}
/** Where a person stands on the runner's deck: `k`-th of the people aboard (ship metres: bow, side). */
const DECK: readonly (readonly [number, number])[] = [[-0.4, 0], [-1.3, 0.5], [-1.3, -0.5], [-2.2, 0], [-0.4, 0.8], [-0.4, -0.8]]

/** The people that are visible: those waiting on a pier, those on a runner's deck (the runner's own pose), and those hopping (a straight line with an arc between where they were and where they go). */
export function personPoses(st: TrainsState, seed: number, now: number): PersonPose[] {
  const K = TUNING.trains, out: PersonPose[] = []
  const runnerOf = (vi: number): Runner | undefined => st.runners.find((r) => r.vi === vi)
  const deckPos = (r: Runner, k: number): { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number } => {
    const p = placementAt(seed, { x: r.x, z: r.z, heading: r.heading, vx: 0, vz: 0 }, RUNNER_HULL), [bow, side] = DECK[k % DECK.length]!
    return crewPlacement(p, { bow, side, up: 0.9, yaw: 0 })
  }
  const trainDoor = (tr: number, r: Runner): { x: number; y: number; z: number } => {
    const t = st.trains[tr]!, door = doorOffset(t.kind) // the door: the car nearest the train's middle (the runner lies alongside it: a hop stays a few metres)
    const a = bodyPoint(t, door), s = (K.side - 7) * r.sd // the door side: where the runner runs, 2.5 m out
    const q = { x: a.x - a.dz * s, z: a.z + a.dx * s }
    return { x: q.x, z: q.z, y: heightAt(seed, q.x, q.z) + 2.2 }
  }
  st.pass.forEach((p, i) => {
    if (p.loc === 2 || p.loc === 4 || (p.site !== undefined && p.loc === 0)) return // (Q621: a traveller of the Q550 pool waiting at a village is drawn by main.ts with the others waiting there; anybody of the pool aboard a trade ship, by main.ts too, on the deck spots after Q550's riders)
    const key = p.site !== undefined ? `rails:s${p.site}` : `rails:${i}`, idle = actionClip('chat', key, now), r = runnerOf(p.at)
    if (p.loc === 0) {
      const w = waitingSpot(seed, p.at, i)
      out.push({ key, model: p.model, x: w.x, y: heightAt(seed, w.x, w.z), z: w.z, rotX: 0, rotY: w.face, rotZ: 0, clip: idle })
      return
    }
    if (p.loc === 1 && r) {
      out.push({ key, model: p.model, ...deckPos(r, i), clip: { name: 'sit', loop: true } })
      return
    }
    if (p.loc === 3 && r) {
      const pier = waitingSpot(seed, p.at, i), deck = deckPos(r, i), door = trainDoor(p.tr, r)
      const pierPos = { x: pier.x, y: heightAt(seed, pier.x, pier.z), z: pier.z }
      const fromTrain = p.to === 1 && r.ph === 3, fromPier = p.to === 1 && r.ph === 1, toTrain = p.to === 2, toPier = p.to === 0
      const A = fromTrain ? door : fromPier ? pierPos : deck, B = toTrain ? door : toPier ? pierPos : deck
      if (p.d > 0) { // waiting for its turn to hop: stands where it was (a person leaving the train is still inside it)
        if (fromTrain) return
        out.push({ key, model: p.model, x: A.x, y: A.y, z: A.z, rotX: 0, rotY: 0, rotZ: 0, clip: idle })
        return
      }
      const u = 1 - Math.max(0, Math.min(1, p.t / K.hopTime))
      out.push({ key, model: p.model, x: A.x + (B.x - A.x) * u, y: A.y + (B.y - A.y) * u + Math.sin(u * Math.PI) * 1.6, z: A.z + (B.z - A.z) * u, rotX: 0, rotY: Math.atan2(B.x - A.x, B.z - A.z), rotZ: 0, clip: { name: 'jump', loop: true } })
    }
  })
  return out
}

/** A glow to draw at night: a headlight (the bow lamp of the head, the stern lamp of the last car). */
export interface TrainGlow { x: number; y: number; z: number; size: number; kind: 'head'; /** The train's index (Q760: a hidden train's lamps go with its cars). */ train: number; /** The way the lamp faces (unit, on the ground plane): out of the train's end (Q630, Pavel 2026-11-23: "can the torch be directional and just illuminate forward?"). */ dx: number; dz: number }
/** How strongly a headlight's glow shows to a viewer at (x, y, z), 0..1: full straight ahead of the lamp, fading toward the side (0.05 square on), none from behind (the tug's own deck, the look-around TUG view: Pavel 2026-11-23, "it's blinding"). ((cos + 0.3) / 1.3)^2 of the angle between the lamp's facing and the line to the viewer. */
export function glowFacing(g: TrainGlow, x: number, y: number, z: number): number {
  const vx = x - g.x, vy = y - g.y, vz = z - g.z, d = Math.hypot(vx, vy, vz)
  if (d < 1e-6) return 0
  const c = (vx * g.dx + vz * g.dz) / d, k = Math.max(0, (c + 0.3) / 1.3)
  return k * k
}
/** Q641 (Pavel 2026-11-23): where the ridden train's headlamp lights the sand: TUNING.trains.poolAhead m ahead of the head lamp along its facing, poolUp m over the ground there (undefined for a sinking train). */
export function headPool(t: Train, seed: number): { x: number; y: number; z: number } | undefined {
  if (t.sink > 0.5) return undefined
  const T = TUNING.trains, f = bodyPoint(t, -0.5), b = bodyPoint(t, 4), l = Math.hypot(f.x - b.x, f.z - b.z) || 1
  const x = f.x + (f.x - b.x) / l * T.poolAhead, z = f.z + (f.z - b.z) / l * T.poolAhead
  return { x, y: heightAt(seed, x, z) + T.poolUp, z }
}
/** Q641: the pool light's on-share 0..1 eased toward `want` over TUNING.trains.poolFade s (linear: no pop at the coupling's end or the leaving's start). */
export const poolStep = (on: number, want: boolean, dt: number): number => Math.max(0, Math.min(1, on + (want ? 1 : -1) * dt / TUNING.trains.poolFade))
/** The ends' headlights (the leading end bright, the other dim), each at the lamp height of the hull there, facing out of its end. */
export function trainGlows(st: TrainsState, seed: number): TrainGlow[] {
  const T = TUNING.trains, out: TrainGlow[] = []
  for (let ti = 0; ti < st.trains.length; ti++) {
    const t = st.trains[ti]!
    if (t.sink > 0.5) continue
    const ro = trainLength(t.kind) + 0.5 + (t.ride && t.ride.after < CONSISTS[t.kind].length - 1 ? t.ride.open * (t.ride.len + TUNING.trains.carGap) : 0)
    const front = bodyPoint(t, -0.5), rear = bodyPoint(t, ro), cars = CONSISTS[t.kind]
    const fb = bodyPoint(t, 4), rb = bodyPoint(t, ro - 4.5), fl = Math.hypot(front.x - fb.x, front.z - fb.z) || 1, rl = Math.hypot(rear.x - rb.x, rear.z - rb.z) || 1 // (the facing: out of each end along the body)
    out.push({ x: front.x, y: heightAt(seed, front.x, front.z) + cars[0]!.lampUp, z: front.z, size: T.headlight, kind: 'head', train: ti, dx: (front.x - fb.x) / fl, dz: (front.z - fb.z) / fl })
    if (t.ride && t.ride.after >= cars.length - 1) continue // (Q630: a boat riding at the END is the train's end: no tail lamp between the last car and it, facing it)
    out.push({ x: rear.x, y: heightAt(seed, rear.x, rear.z) + cars[cars.length - 1]!.lampUp, z: rear.z, size: T.headlight * 0.35, kind: 'head', train: ti, dx: (rear.x - rb.x) / rl, dz: (rear.z - rb.z) / rl })
  }
  return out
}

/** Vessels for the sand spray, wake and furrow code (src/sim/shipFx.ts, sandTrails.ts): every car of a train and every runner within `fxRange` m of (px, pz). Heading as the ship's (forward = (-sin, -cos)). */
export function trainVessels(st: TrainsState, seed: number, px: number, pz: number, moving = true): { id: string; x: number; z: number; heading: number; vx: number; vz: number; halfLength: number; halfWidth: number }[] {
  const out: { id: string; x: number; z: number; heading: number; vx: number; vz: number; halfLength: number; halfWidth: number }[] = []
  for (const c of carPoses(st, seed)) {
    if (Math.hypot(c.x - px, c.z - pz) > TUNING.trains.fxRange) continue
    out.push({ id: `train${c.train}:${c.car}`, x: c.x, z: c.z, heading: headingTo(c.fx, c.fz), vx: moving ? c.fx * trainSpeed(st.trains[c.train]!) : 0, vz: moving ? c.fz * trainSpeed(st.trains[c.train]!) : 0, halfLength: c.len / 2, halfWidth: c.hw })
  }
  const hull = HULLS[RUNNER_HULL], fp = MODEL_FOOTPRINTS[hull.model]!.size
  for (const r of st.runners) if (r.v > 0.5 && Math.hypot(r.x - px, r.z - pz) <= TUNING.trains.fxRange) out.push({ id: `run${r.vi}`, x: r.x, z: r.z, heading: r.heading, vx: moving ? -Math.sin(r.heading) * r.v : 0, vz: moving ? -Math.cos(r.heading) * r.v : 0, halfLength: fp[2] / 2 * hull.scale, halfWidth: fp[0] / 2 * hull.scale })
  return out
}

// ---------- a car's frame (Q312: the ship locks onto a car) ----------

/** A car's frame: its middle, the direction of travel (dx, dz: the same as the drawn car's, from the ground ahead of and behind it) and the heading that is (sim convention forward = (-sin, -cos)). The outward normal is n = (-dz, dx): the car's RIGHT (heading 0: forward is -z, n is +x, the right in the right-handed Y-up view; steering right turns a heading toward +n; it read 'LEFT' until the Q644 review). */
export interface CarFrame { x: number; z: number; dx: number; dz: number; h: number }
const frameOf = (x: number, z: number, dx: number, dz: number): CarFrame => { const l = Math.hypot(dx, dz) || 1; return { x, z, dx: dx / l, dz: dz / l, h: Math.atan2(-dx, -dz) } }

/** The frame of car `ci` of train `t` now (centre and direction as `carPoses` draws it, so a ship in this frame rides on the drawn hull's line). */
export function carFrame(t: Train, ci: number): CarFrame {
  const c = trainCars(t)[ci]!
  return frameAt(t, c.off, c.len)
}
/** The frame of a body part `len` m long whose middle is `off` m behind the head. */
function frameAt(t: Train, off: number, len: number): CarFrame {
  const h = len * 0.4, a = bodyPoint(t, off - h), b = bodyPoint(t, off + h), m = bodyPoint(t, off)
  return frameOf(m.x, m.z, a.x - b.x, a.z - b.z)
}
/** Q597: the coupled boat's bow and stern lugs (for the ropes to the cars beside it in line; `inset` m inside the hull, `up` m above the ground), or undefined without a ride. */
export function slotLugs(t: Train, seed: number, inset: number, up: number): { bow: { x: number; y: number; z: number }; stern: { x: number; y: number; z: number } } | undefined {
  const off = slotOffset(t)
  if (off === undefined) return undefined
  const a = bodyPoint(t, off - t.ride!.len / 2 + inset), b = bodyPoint(t, off + t.ride!.len / 2 - inset)
  return { bow: { x: a.x, y: heightAt(seed, a.x, a.z) + up, z: a.z }, stern: { x: b.x, y: heightAt(seed, b.x, b.z) + up, z: b.z } }
}
/** Q597: the frame of the ride slot (the coupled boat's middle, in line with the cars), or undefined without a ride. */
export function slotFrame(t: Train): CarFrame | undefined {
  const off = slotOffset(t)
  return off === undefined ? undefined : frameAt(t, off, t.ride!.len)
}
/** Q597: where the ride slot will be in `tau` s (as `futureCarFrame`). */
export function futureSlotFrame(t: Train, tau: number): CarFrame | undefined {
  const off = slotOffset(t)
  return off === undefined ? undefined : futureFrameAt(t, off, t.ride!.len, tau)
}

/** The point `a` m AHEAD of the head along its present arc (turn rate `omega`), and the direction there. */
function pointAhead(t: Train, a: number, o: { x: number; z: number; dx: number; dz: number }): void {
  const k = t.omega / TUNING.trains.cruise
  if (Math.abs(k) < 1e-9) { o.x = t.x - Math.sin(t.h) * a; o.z = t.z - Math.cos(t.h) * a; o.dx = -Math.sin(t.h); o.dz = -Math.cos(t.h); return }
  o.x = t.x + (Math.cos(t.h + k * a) - Math.cos(t.h)) / k; o.z = t.z - (Math.sin(t.h + k * a) - Math.sin(t.h)) / k
  o.dx = -Math.sin(t.h + k * a); o.dz = -Math.cos(t.h + k * a)
}

/** Q630 slice 2: the point `a` m ahead of the head along its present arc, and the direction there (the look-around's trackside shots beyond the broadcast path). */
export function aheadOfHead(t: Train, a: number): { x: number; z: number; dx: number; dz: number } {
  const o = { x: 0, z: 0, dx: 0, dz: 0 }
  pointAhead(t, a, o)
  return o
}

/** Where car `ci` will be (frame) in `tau` seconds, the head carrying on along its present arc at its speed now (trainSpeed): exact on the part of the path already laid as trail, an arc extrapolation beyond the head (a new decision may bend it: the caller re-checks every tick). */
export function futureCarFrame(t: Train, ci: number, tau: number): CarFrame {
  const c = trainCars(t)[ci]!
  return futureFrameAt(t, c.off, c.len, tau)
}
function futureFrameAt(t: Train, off: number, len: number, tau: number): CarFrame {
  const c = { off, len }, reach = trainSpeed(t) * tau, h = c.len * 0.4
  const at = (off: number, o: { x: number; z: number; dx: number; dz: number }): void => { const s = off - reach; if (s >= 0) bodyInto(t, s, o); else pointAhead(t, -s, o) }
  const a = { x: 0, z: 0, dx: 0, dz: 0 }, b = { x: 0, z: 0, dx: 0, dz: 0 }, m = { x: 0, z: 0, dx: 0, dz: 0 }
  at(c.off - h, a); at(c.off + h, b); at(c.off, m)
  return frameOf(m.x, m.z, a.x - b.x, a.z - b.z)
}

/** The discs of car `ci` (the same ones `trainColliders` puts in the hash): [x, z, r] triples. */
export function carDiscs(t: Train, ci: number): [number, number, number][] {
  const c = trainCars(t)[ci]!, r = c.hw * 0.9, m = Math.max(1, Math.ceil(c.len / (1.7 * r))), out: [number, number, number][] = [], o = { x: 0, z: 0, dx: 0, dz: 0 }
  for (let j = 0; j < m; j++) { bodyInto(t, c.off - c.len / 2 + (j + 0.5) * c.len / m, o); out.push([o.x, o.z, r]) }
  return out
}

/** The distance (m) from (x, z) to the nearest train car's middle, or Infinity (the audio's rumble reads it). */
export function nearestTrain(st: TrainsState, x: number, z: number): number {
  let best = Infinity
  for (const t of st.trains) for (const c of trainCars(t)) { const p = bodyPoint(t, c.off); best = Math.min(best, Math.hypot(p.x - x, p.z - z)) }
  return best
}

/** The trains whose fog cell is explored, for the maps: the middle's place and direction. */
export function trainMarks(st: TrainsState, ex: Explored): { x: number; z: number; dx: number; dz: number; kind: TrainKind }[] {
  const out: { x: number; z: number; dx: number; dz: number; kind: TrainKind }[] = []
  for (const t of st.trains) {
    const m = midOf(t)
    if (ex.bits[cellIndex(ex, m.x, m.z)] === 1) out.push({ x: m.x, z: m.z, dx: m.dx, dz: m.dz, kind: t.kind })
  }
  return out
}

/** The broadcast schedules of the explored trains as dots (a waypoint every `every` s), for the maps: [x, z] pairs. Empty when TUNING.trains.showPlan is off. */
export function planDots(st: TrainsState, ex: Explored, every = 5): [number, number][] {
  const out: [number, number][] = []
  if (!TUNING.trains.showPlan) return out
  for (const t of st.trains) {
    const m = midOf(t)
    if (!t.plan || ex.bits[cellIndex(ex, m.x, m.z)] !== 1) continue
    const w = planWaypoints(t.plan), step = Math.max(1, Math.round(every / TUNING.trains.planStep))
    for (let i = 0; i < w.length; i += step) if (w[i]!.t >= st.clock) out.push([w[i]!.x, w[i]!.z])
  }
  return out
}

/** The stats for the debug line. */
export function trainStats(st: TrainsState): string {
  const c = census(st), horizon = horizonSeconds()
  return `trains ${st.trains.map((t) => `${t.kind} (${t.x.toFixed(0)}, ${t.z.toFixed(0)}) -> (${t.wx.toFixed(0)}, ${t.wz.toFixed(0)}) plan ${t.plan ? `${t.plan.pts.length / 4} pts` : t.job ? '...' : 'none'}`).join('; ')} (horizon ${horizon.toFixed(0)} s); runners ${st.runners.map((r) => `v${r.vi}:${['dock', 'load', 'out', 'along', 'back', 'unload'][r.ph]}`).join(' ')}; people waiting ${c.waiting}, runner ${c.runner}, train ${c.train}, hopping ${c.hopping}; in-view squeezes ${squeezes}, last resorts ${lastResorts}, sinks ${sinks}`
}

// ---------- the trains are solid for the player's ship ----------

/** The pool of circles handed out each tick (grown once, then reused: no allocation per tick). */
const POOL: Collider[] = []
const SCRATCH = { x: 0, z: 0, dx: 0, dz: 0 }

/** Puts the circles of the cars near (px, pz) (within `collideRange` m of it) into `out` as moving colliders (kind 'ship', with the train's velocity, like the traders' hulls: `moving` false = frozen time, no velocity). Each car is several discs as wide as the car's real footprint (0.9 x its half width, spaced so that they overlap). The trains NEVER yield: the ship is the one the collision resolver pushes out. Returns how many were added. */
export function trainColliders(st: TrainsState, px: number, pz: number, out: Collider[], moving = true): number {
  const K = TUNING.trains
  let n = 0
  for (let ti = 0; ti < st.trains.length; ti++) {
    const t = st.trains[ti]!
    if (t.sink > 0.3 || Math.hypot(t.x - px, t.z - pz) > K.collideRange + bodyLength(t)) continue
    for (const c of trainCars(t)) {
      const r = c.hw * 0.9, m = Math.max(1, Math.ceil(c.len / (1.7 * r)))
      for (let j = 0; j < m; j++) {
        bodyInto(t, c.off - c.len / 2 + (j + 0.5) * c.len / m, SCRATCH)
        if (Math.hypot(SCRATCH.x - px, SCRATCH.z - pz) > K.collideRange) continue
        const o = POOL[n] ?? (POOL[n] = { x: 0, z: 0, r: 0, kind: 'ship', vx: 0, vz: 0 })
        o.x = SCRATCH.x; o.z = SCRATCH.z; o.r = r; o.vx = moving ? SCRATCH.dx * trainSpeed(t) : 0; o.vz = moving ? SCRATCH.dz * trainSpeed(t) : 0; o.owner = TRAIN_OWNER[ti] ?? `train${ti}`
        out.push(o)
        n++
      }
    }
  }
  return n
}

/** A moving disc of a train car (Q332): where it is, its velocity and its radius. */
export interface TrainDisc { x: number; z: number; vx: number; vz: number; r: number }
/** The cars' discs (the same as `trainColliders`: 0.9 x each hull's half width, one every 1.7 radii) of every car within `range` m of (px, pz), with the train's velocity unless `moving` is false (Q332: the trade ships and the skiffs steer round them and are pushed out of them; the trains never yield). */
export function trainDiscs(st: TrainsState, px: number, pz: number, range: number, moving = true): TrainDisc[] {
  const out: TrainDisc[] = [], o = { x: 0, z: 0, dx: 0, dz: 0 }
  for (const t of st.trains) {
    if (t.sink > 0.3 || Math.hypot(t.x - px, t.z - pz) > range + bodyLength(t)) continue
    for (const c of trainCars(t)) {
      const r = c.hw * 0.9, m = Math.max(1, Math.ceil(c.len / (1.7 * r)))
      for (let j = 0; j < m; j++) {
        bodyInto(t, c.off - c.len / 2 + (j + 0.5) * c.len / m, o)
        if (Math.hypot(o.x - px, o.z - pz) > range) continue
        out.push({ x: o.x, z: o.z, vx: moving ? o.dx * trainSpeed(t) : 0, vz: moving ? o.dz * trainSpeed(t) : 0, r })
      }
    }
  }
  return out
}

// ---------- saving ----------

export const trainsKey = (seed: number): string => `shifting-sands:trains:v3:seed${seed}`

export function encodeTrains(st: TrainsState): string {
  const r3 = (v: number): number => +v.toFixed(3)
  return JSON.stringify({
    v: 3, key: st.key, clock: r3(st.clock),
    trains: st.trains.map((t) => [t.kind === 'passenger' ? 0 : 1, r3(t.x), r3(t.z), +t.h.toFixed(5), +t.omega.toFixed(5), t.tick, t.rng, r3(t.wx), r3(t.wz), r3(t.age), r3(t.blockedT), r3(t.trailAcc), t.trail.map(r3), r3(t.sink), t.sinkDir]),
    runners: st.runners.map((r) => [r.vi, r.ph, r3(r.x), r3(r.z), r3(r.heading), r3(r.v), r3(r.t), r3(r.wait), r.rng, r.btr, r3(r.bt), r3(r.dep), r.sd]),
    // (Q621: `pass` stays exactly the pool's six villagers as 9-field tuples, loc 0-3, tr 0 | 1, so a copy of the game from before the merge (0.7.0, the Version row) still reads the save; what is new rides in separate optional fields it ignores, like `speeds`: `px` = [index, loc, tr, rt, hv, recent villages] of a villager aboard a trade ship or with recent villages (its tuple says loc 0, waiting where it boarded), `folk` = the Q550 travellers of the pool, in full)
    pass: st.pass.filter((p) => p.site === undefined).map((p) => [p.loc === 4 ? 0 : p.loc, p.at, p.dest, p.loc === 4 ? 0 : p.tr, p.to, r3(p.d), r3(p.t), p.rng, p.model]),
    ...(st.pass.some((p) => p.site === undefined && (p.loc === 4 || p.rv?.length)) ? { px: st.pass.filter((p) => p.site === undefined).flatMap((p, i) => (p.loc === 4 || p.rv?.length ? [[i, p.loc, p.tr, p.rt ?? -1, p.hv ?? -1, p.rv ?? []]] : [])) } : {}),
    ...(st.pass.some((p) => p.site !== undefined) ? { folk: st.pass.filter((p) => p.site !== undefined).map((p) => [p.loc, p.at, p.dest, p.tr, p.to, r3(p.d), r3(p.t), p.rng, p.model, p.site, p.rt ?? -1, p.hv ?? -1, p.rv ?? []]) } : {}),
    ...(st.trains.some((t) => t.v !== undefined) ? { speeds: st.trains.map((t) => [r3(trainSpeed(t)), t.slow ? 1 : 0]) } : {}), // (Q650 review: a slowed train goes on at its speed after a load; a separate field, so an older copy of the game reading this save ignores it)
  })
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** A saved state, or undefined for anything missing, malformed, of another version, or of another world (`key`). */
export function decodeTrains(text: string | null | undefined, ctx: TrainCtx): TrainsState | undefined {
  if (!text) return undefined
  try {
    const a = JSON.parse(text) as { v?: unknown; key?: unknown; clock?: unknown; trains?: unknown; runners?: unknown; pass?: unknown; speeds?: unknown; px?: unknown; folk?: unknown }
    const n = ctx.world.villages.length
    if (a.v !== 3 || a.key !== stateKey(ctx) || !isNum(a.clock) || a.clock < 0 || !Array.isArray(a.trains) || !Array.isArray(a.runners) || !Array.isArray(a.pass) || a.trains.length !== 2 || a.runners.length !== n || a.pass.length !== TUNING.trains.passengers) return undefined
    const lim = TUNING.world.size
    const trains: Train[] = []
    for (const r of a.trains as unknown[]) {
      if (!Array.isArray(r) || r.length !== 15 || !r.slice(0, 12).every(isNum) || !isNum(r[13]) || !isNum(r[14]) || r[13] < 0 || r[13] > 1 || ![-1, 0, 1].includes(r[14]) || !Array.isArray(r[12]) || !(r[12] as unknown[]).every(isNum) || (r[12] as number[]).length % 2 !== 0 || (r[12] as number[]).length > 400) return undefined
      const [k, x, z, h, omega, tick, rng, wx, wz, age, blockedT, trailAcc] = r as number[]
      if ((k !== 0 && k !== 1) || Math.abs(x!) > lim || Math.abs(z!) > lim || Math.abs(wx!) > lim * 2 || Math.abs(wz!) > lim * 2 || age! < 0 || blockedT! < 0 || trailAcc! < 0 || tick! < 0 || rng! <= 0 || rng! > 4294967295) return undefined
      trains.push({ kind: k === 0 ? 'passenger' : 'cargo', x: x!, z: z!, h: h!, omega: omega!, tick: tick!, rng: rng! >>> 0, wx: wx!, wz: wz!, age: age!, blockedT: blockedT!, trail: r[12] as number[], trailAcc: trailAcc!, sink: r[13] as number, sinkDir: r[14] as -1 | 0 | 1, replan: true })
    }
    if (Array.isArray(a.speeds)) (a.speeds as unknown[]).forEach((q, i) => { const t = trains[i]; if (t && Array.isArray(q) && isNum(q[0]) && q[0] >= 0 && q[0] < TUNING.trains.cruise) { t.v = q[0]; if (q[1] === 1) t.slow = true } }) // (Q650: tolerant: anything odd = cruise)
    const runners: Runner[] = []
    for (const r of a.runners as unknown[]) {
      if (!Array.isArray(r) || r.length !== 13 || !r.every(isNum)) return undefined
      const [vi, ph, x, z, heading, v, t, wait, rng, btr, bt, dep, sd] = r as number[]
      if (vi! < 0 || vi! >= n || ![0, 1, 2, 3, 4, 5].includes(ph!) || v! < 0 || t! < 0 || wait! < 0 || rng! <= 0 || rng! > 4294967295 || ![-1, 0, 1].includes(btr!) || ((ph === 2 || ph === 3) && btr! < 0) || (sd !== 1 && sd !== -1)) return undefined
      runners.push({ vi: vi!, ph: ph as RunnerPhase, x: x!, z: z!, heading: heading!, v: v!, t: t!, wait: wait!, rng: rng! >>> 0, btr: btr!, bt: bt!, dep: dep!, sd: sd as 1 | -1 })
    }
    if (new Set(runners.map((r) => r.vi)).size !== runners.length) return undefined
    const pass: Person[] = []
    for (const r of a.pass as unknown[]) {
      if (!Array.isArray(r) || r.length !== 9 || !r.slice(0, 8).every(isNum) || typeof r[8] !== 'string') return undefined
      const [loc, at, dest, tr, to, d, t, rng] = r as number[]
      if (![0, 1, 2, 3].includes(loc!) || at! < 0 || at! >= n || dest! < 0 || dest! >= n || ![0, 1].includes(tr!) || ![0, 1, 2].includes(to!) || d! < 0 || t! < 0 || rng! <= 0 || rng! > 4294967295 || !CIVILIANS.includes(r[8])) return undefined
      pass.push({ loc: loc as 0 | 1 | 2 | 3, at: at!, dest: dest!, tr: tr!, to: to as 0 | 1 | 2, d: d!, t: t!, rng: rng! >>> 0, model: r[8] })
    }
    const recent = (v: unknown): number[] => (Array.isArray(v) ? (v as unknown[]).filter((q): q is number => Number.isInteger(q) && (q as number) >= 0 && (q as number) < n).slice(-3) : [])
    if (Array.isArray(a.px)) for (const q of a.px as unknown[]) { // (Q621, tolerant: anything odd is ignored)
      if (!Array.isArray(q) || q.length !== 6 || !q.slice(0, 5).every(isNum)) continue
      const p = pass[q[0] as number], rv = recent(q[5])
      if (!p) continue
      if (q[1] === 4 && p.loc === 0 && Number.isInteger(q[2]) && (q[2] as number) >= 0 && Number.isInteger(q[3]) && (q[3] as number) >= 0 && Number.isInteger(q[4]) && (q[4] as number) >= 0 && (q[4] as number) < n) { p.loc = 4; p.tr = q[2] as number; p.rt = q[3] as number; p.hv = q[4] as number }
      if (rv.length) p.rv = rv
    }
    if (Array.isArray(a.folk)) for (const r of (a.folk as unknown[]).slice(0, 64)) { // (Q621: the Q550 travellers of the pool, tolerant)
      if (!Array.isArray(r) || r.length !== 13 || !r.slice(0, 8).every(isNum) || typeof r[8] !== 'string' || !isNum(r[9]) || !isNum(r[10]) || !isNum(r[11])) continue
      const [loc, at, dest, tr, to, d, t, rng, , site, rt, hv] = r as number[]
      if (![0, 1, 2, 3, 4].includes(loc!) || at! < 0 || at! >= n || dest! < 0 || dest! >= n || tr! < 0 || ![0, 1, 2].includes(to!) || d! < 0 || t! < 0 || rng! <= 0 || rng! > 4294967295 || !CIVILIANS.includes(r[8]) || !Number.isInteger(site) || site! < 0 || pass.some((p) => p.site === site)) continue
      if (loc === 4 ? !(rt! >= 0 && hv! >= 0 && hv! < n) : loc === 2 || loc === 3 ? tr! > 1 : false) continue
      const rv = recent(r[12])
      pass.push({ loc: loc as 0 | 1 | 2 | 3 | 4, at: at!, dest: dest!, tr: tr!, to: to as 0 | 1 | 2, d: d!, t: t!, rng: rng! >>> 0, model: r[8], site, ...(loc === 4 ? { rt, hv } : {}), ...(rv.length ? { rv } : {}) })
    }
    return { v: 3, key: stateKey(ctx), clock: a.clock, trains, runners, pass }
  } catch {
    return undefined
  }
}

// ---------- the scenes (src/sim/testScenes.ts) ----------

/** Puts the head of a train at (x, z) heading `h` with a straight trail behind it and a whim `ahead` m straight on (the first clear one at `ahead` or shorter, else a random whim). */
export function placeTrain(ctx: TrainCtx, t: Train, x: number, z: number, h: number, ahead = 700): void {
  place(t, x, z, h)
  t.omega = 0; t.tick = 0; t.age = 0
  for (let a = ahead; a >= 150; a -= 100) {
    const wx = x - Math.sin(h) * a, wz = z - Math.cos(h) * a
    if (!blockedAt(ctx, wx, wz, checkRadius())) { t.wx = wx; t.wz = wz; t.replan = true; return }
  }
  pickWhim(ctx, t)
}
/** Is the road straight ahead of (x, z, h) clear for the whole look-ahead? */
export const roadClear = (ctx: TrainCtx, x: number, z: number, h: number): boolean => !blockedAt(ctx, x, z, checkRadius()) && freeAlong(ctx, x, z, h, 0).free >= TUNING.trains.lookAhead && tailClear(ctx, x, z, h)
