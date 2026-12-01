// The trade ships (Q259, after Q213 stage 1): each one STEERS ITSELF along its route instead of following the clock. A route is only a suggestion:
// the ship keeps a guide point ahead on the route (pure pursuit), turns toward it at a capped rate, and every few ticks looks 4 s ahead on nine headings
// (the guide direction +- 64 degrees) and takes the one that keeps clear of rocks and props (the collision hash), the open-water grid (routes.ts `isOpen`),
// the player and the other ships. A round trip is: wait at a berth, sail the leg, hold 80 m out while another ship is in the berth, ease in, wait, sail back.
// Pure and deterministic: the state is a plain `Traffic`, `stepTraffic` advances it by a fixed dt from the world, the player's position and the tick count
// (no clock, no random numbers after the spawn, which comes from stream(seed, 'ship:i')). Ships far from the player step coarsely (route only).
// Every ship has its own hull (hulls.ts: model, speed, ease, turn rate, solid circles): cargo ships, tow boats and tugs trade, a big liner and a small one
// sail the liner route between anchorages (Q240). The hull is picked at the spawn by one extra draw taken after the ones that place the ship.
// The height, pitch and roll of a drawn ship follow the ground under the hull (`placementAt`); the renderer and the collision hash only read poses.
import { forward, right } from './axes.ts'
import { buried, ignoreBuried, nearby, type BuriedMemory, type Collider, type ColliderHash } from './collision.ts'
import { HULLS, type Hull, type HullKind } from './hulls.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { stream } from './rng.ts'
import { directionAt, pointAt, type Leg, type Route } from './routes.ts'
import { isOpenBoatSteer as isOpen } from './openSteer.ts' // (Q518: NPC boats also keep out of the pirate line's cut-off region; Q238: and of the houseboat villages)
import { heightAt } from './terrain.ts'
import { noteRelocation } from './relocations.ts'
/** Dock slots a trade ship may use (Q338 phase 4, interim): only the gate dock (slot 0), whose lane is the routes' berth line. The side docks get traders when the routes have per-dock legs (phase 5); until then `dock` is always 0 and the slot logic below (from the old row of berths on one line) is inert. */
const TRADE_DOCKS = 1
/** The old row-of-berths spacing on the berth line (m), kept only for the inert slot logic (slot 0 stops at the leg's end). */
const BERTH_GAP = 15.5
import { TUNING } from './tuning.ts'
import { shelterChoice, stormEta, type StormView } from './stormShelter.ts'

/** (Q558 S2: 'hunkered' = standing still while a storm passes. Saved as an index into BEHAVIOURS: append at the END, never reorder.) */
export type Behaviour = 'berthed' | 'departing' | 'cruising' | 'arriving' | 'holding' | 'recovering' | 'hunkered'
const BEHAVIOURS: readonly Behaviour[] = ['berthed', 'departing', 'cruising', 'arriving', 'holding', 'recovering', 'hunkered']

/** What the renderer, the collision hash and the minimap need of a ship. */
export interface ShipPose {
  x: number
  z: number
  /** Sim heading (the ship faces (-sin, -cos)). */
  heading: number
  vx: number
  vz: number
}

export interface Trader extends ShipPose, BuriedMemory {
  id: number
  /** What kind of vessel it is (an entry of HULLS). */
  hull: HullKind
  /** Index into the world's routes, and the leg it is on ('out' goes from -> to); while berthed, the leg it will leave on. */
  route: number
  leg: 'out' | 'back'
  /** Metres along the leg (the point of the route nearest the ship). */
  along: number
  /** Signed speed along the heading (m/s; negative while backing out of a jam). */
  speed: number
  yawRate: number
  behaviour: Behaviour
  /** The dock slot (0 = the home berth, village.ts `Village.docks`) it is bound for on this leg, or lies at while berthed: slot k stops `k * BERTH_GAP` m before the end of the leg it arrives on, on the berth line (the last straight of every leg). Chosen by `pickDock` every step while sailing; liners always use 0. Not saved (recomputed). */
  dock: number
  /** Seconds left of the wait at a berth, or of a recovery. */
  timer: number
  /** Stuck detection: seconds without progress, and the along it is measured from; failed recoveries in a row. */
  stuckT: number
  stuckAlong: number
  recoverTries: number
  /** Q368: seconds spent with less than a metre of the leg left without having berthed (a ship that cannot get within 2.5 m of its stop berths where it stands after TUNING.traffic.arriveGrace). Not saved. */
  arriveT: number
  /** For the debug overlay and the tests: the guide point on the route, the heading the avoidance chose, and the seconds until it predicts a hit on that heading (Infinity: none). */
  guideX: number
  guideZ: number
  chosen: number
  hitT: number
  /** Hysteresis: the heading step (-4..4) chosen last time. */
  turnK: number
  /** Q332: the seconds until a train car crosses the ship's PRESENT heading (Infinity: none). A ship brakes for it like at a level crossing instead of swerving: a big hull turns too slowly to dodge a 14 m/s train. Not saved. */
  trainHitT?: number
  /** Q443 patience (TUNING.traffic.patience*): seconds jammed, where the jam began, what blocked the chosen heading (a ship id, PLAYER_ID or a static), and seconds left of sitting out. Not saved. */
  patienceT: number
  jamX: number
  jamZ: number
  blockedBy?: number
  sitOut: number
  /** Q443: the sit-outs in the current jam; after TUNING.traffic.sitOutTries the ship reverses (a recovery) instead of standing for ever beside a ship its standing does not free. Not saved. */
  sitOuts: number
  /** Q455: seconds the player has held this leaving ship (heldByPlayer), and whether it has hailed in this hold episode. Not saved. */
  heldT: number
  hailed: boolean
  /** Q455: seconds left of 'the player's hull blocked the chosen heading' (set to PLAYER_BLOCK_MEMORY by decide, counts down): the blocker alternates between the player and the quay from decision to decision, a hold must not flicker with it. Not saved. */
  byPlayerT: number
  /** The static colliders round the ship at the last decision (the push-out reads them every tick). Not saved. */
  near: Collider[]
  /** Q558 S2: seconds until the next look for a storm (every second), what it decided for the storm in reach ('carry' on, or 'turn'ed back: not decided again until the storm has gone; undefined: no storm / not decided), and, while berthed, whether the leg ahead is too risky to leave on. Not saved. */
  stormT: number
  shelter?: 'carry' | 'turn'
  /** Q558 S2: the ship has turned back at sea (its leg is the other direction of the route: deckLoaded still goes by the leg it LEFT on). Cleared at berthing. Not saved. */
  turned?: boolean
  stormHold: boolean
}

export interface Traffic {
  ships: Trader[]
  tick: number
}

export interface TrafficCtx {
  seed: number
  routes: readonly Route[]
  /** The player, if there is one: a ship to give way to, and the distance for coarse stepping. */
  player?: { x: number; z: number; vx: number; vz: number; heading?: number; circles?: readonly { off: number; r: number }[] }
  /** Q820: a SECOND place the player is looking at (the ending's flight shows far places while the ship stays parked at the base): "out of view" must hold for it too. Absent in normal play. */
  eye?: { x: number; z: number }
  /** Everything solid (villages and streamed props), WITHOUT the ships' own hull circles. */
  hash?: ColliderHash
  /** The skiffs near the player (the traders steer round them like round each other); omitted: none. */
  skiffs?: readonly (ShipPose & { hull: HullKind })[]
  /** Q368: the Ridge Line's runners near the player (trains.ts `runnerPoses`): steered round like a skiff, and a trader touching one is pushed out of it. Omitted: none. */
  runners?: readonly (ShipPose & { hull: HullKind })[]
  /** The train cars near the player as moving discs (Q332, trains.ts `trainDiscs`): steered round like a ship, and a ship touching one is pushed out of it (the trains never yield). Omitted: no trains. */
  trains?: readonly { x: number; z: number; vx: number; vz: number; r: number }[]
  /** How many dock slots each village has built (village index -> 0..DOCK_SLOTS; village.ts `Village.dockLevel`). Omitted: every village has all of them. At 0 no trade ship can berth there: it holds. */
  dockLevel?: (village: number) => number
  /** The player is docking, docked or undocking (Q302, src/sim/dockFlow.ts) at village `village`: the trade berths in `berths` (autodock.ts `blockingBerths`: the ones whose ships would lie across the player's lane) count as held, so a trader bound there takes a slot above them, or holds. Omitted: nobody claims anything. */
  playerDock?: { village: number; berths: readonly number[]; queued?: boolean }
  /** Q558 S2 (Pavel 2026-11-27): the storms, as ships see them (src/sim/stormShelter.ts): a ship carries on, turns back or hunkers down when one is coming, and a berthed ship waits for it to pass. Omitted: no storms (the ships behave as before). */
  storm?: StormView
  /** Q793 (Pavel 2026-11-29: a liner waits at anchor until both of its villages have a dock; src/sim/worldLife.ts `linerIdle`): true for a liner route whose berthed ships stay where they are. A liner at sea finishes its leg first. Omitted: every liner sails as before. Not part of `trafficKey` (nothing respawns when it changes). */
  idleLiner?: (r: Route) => boolean
}

/** The ground-following part: y is the ship's own height (keel sunk like the player's), pitch (nose up positive) and roll (right side down positive) in radians. */
export interface ShipPlacement extends ShipPose {
  y: number
  pitch: number
  roll: number
}

const STEP = 16 * Math.PI / 180
const SAMPLES = [0.8, 1.6, 2.4, 3.2, 4]
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
/** The order hulls are saved in (the saved number is an index into this list: append new kinds at the END, never reorder; a test pins it). */
export const HULL_KINDS: readonly HullKind[] = ['cargoA', 'cargoB', 'tow', 'tug', 'liner', 'linerSmall', 'row', 'speed', 'fishing', 'sail', 'ghost', 'canoe', 'pirateMedium', 'pirateSmall', 'sailboat', 'pirateLarge']
/** The ship's hull entry (model, speed, circles ...). */
export const hullOf = (t: { hull: HullKind }): Hull => HULLS[t.hull]
/** How far the hull's circles reach from the ship's middle (m). */
const reachOf = (h: Hull): number => h.circles.reduce((m, c) => Math.max(m, Math.abs(c.off) + c.r), 0)
const legOf = (r: Route, leg: 'out' | 'back'): Leg => (leg === 'out' ? r.out : r.back)
/** The village a ship on `leg` leaves from / sails to. */
export const originOf = (r: Route, leg: 'out' | 'back'): number => (leg === 'out' ? r.from : r.to)
const destOf = (r: Route, leg: 'out' | 'back'): number => (leg === 'out' ? r.to : r.from)
/** The seconds a ship waits at village `v` of route `r` (the route's fixed share of waitMin..waitMax). */
const waitAt = (r: Route, v: number): number => {
  const W = r.kind === 'liner' ? TUNING.liners : TUNING.traffic
  return W.waitMin + r.wait[v === r.from ? 0 : 1] * (W.waitMax - W.waitMin)
}
/** Constant braking over the last `ease` metres of a leg, from the hull's cruise speed: the stage-1 ease. */
const easeAccel = (h: Hull): number => h.speed ** 2 / (2 * h.ease)

function make(id: number, route: number, leg: 'out' | 'back', along: number, r: Route, hull: HullKind): Trader {
  const l = legOf(r, leg), [x, z] = pointAt(l, along), [dx, dz] = directionAt(l, along), h = headingOf(dx, dz)
  return { id, hull, route, leg, along, dock: 0, x, z, heading: h, vx: 0, vz: 0, speed: 0, yawRate: 0, behaviour: 'cruising', timer: 0, stuckT: 0, stuckAlong: along, recoverTries: 0, arriveT: 0, guideX: x, guideZ: z, chosen: h, hitT: Infinity, turnK: 0, patienceT: 0, jamX: x, jamZ: z, sitOut: 0, sitOuts: 0, heldT: 0, hailed: false, byPlayerT: 0, near: [], stormT: 0, stormHold: false }
}

/** Puts a ship on the leg `along` metres from its start, moving at the speed the ease allows there. */
function setSailing(t: Trader, r: Route): void {
  const l = legOf(r, t.leg), h = hullOf(t), a = easeAccel(h)
  const v = Math.min(h.speed, Math.sqrt(2 * a * t.along), Math.sqrt(2 * a * (l.length - t.along)))
  const [fx, fz] = forward(t.heading)
  t.speed = v; t.vx = fx * v; t.vz = fz * v
}

/** Berths the ship: at the start of the leg it leaves on, with `wait` seconds left. */
function setBerthed(t: Trader, r: Route, wait: number): void {
  const l = legOf(r, t.leg), [x, z] = pointAt(l, 0), [dx, dz] = directionAt(l, 0)
  t.x = x; t.z = z; t.along = 0; t.stuckAlong = 0; t.heading = t.chosen = headingOf(dx, dz); t.speed = 0; t.vx = t.vz = 0; t.yawRate = 0
  t.behaviour = 'berthed'; t.timer = wait; t.patienceT = 0; t.sitOut = 0; t.sitOuts = 0; t.heldT = 0; t.hailed = false; t.byPlayerT = 0
  noteRelocation(t)
}

const TRADE_HULLS: readonly (readonly [HullKind, number])[] = [['cargoA', 3], ['cargoB', 2], ['tow', 2], ['tug', 1]]
/** The trade hull for a draw `u` in [0, 1): cargoA 3, cargoB 2, tow 2, tug 1 (by weight). */
function tradeHull(u: number): HullKind {
  const total = TRADE_HULLS.reduce((a, [, w]) => a + w, 0)
  let x = u * total
  for (const [k, w] of TRADE_HULLS) { if (x < w) return k; x -= w }
  return TRADE_HULLS[0]![0]
}

/** Q793: traders per trade route: `perRoute` (3 after the pirate base, `TUNING.traffic.shipsPerRouteSafe`) or, omitted, `TUNING.traffic.shipsPerRoute`. */
export const perRouteOf = (perRoute?: number): number => Math.max(1, Math.round(perRoute ?? TUNING.traffic.shipsPerRoute))

/** How many ships a route set holds: shipsPerRoute on each trade route, two liners on each liner route. */
export const shipCount = (routes: readonly Route[], perRoute?: number): number => routes.reduce((n, r) => n + (r.kind === 'liner' ? 2 : perRouteOf(perRoute)), 0)

/** Ships per route at different points of its round trip (a share of waiting at each berth, the rest on the legs), a fixed function of the seed: ship i comes from stream(seed, 'ship:i'). Trade routes first (ids in route order), then the liners: two on each liner route, the big one berthed at the `from` anchorage and the small one at the `to` anchorage. */
export function spawnTraffic(seed: number, routes: readonly Route[], dormant?: (r: Route) => boolean, perRoute?: number): Traffic {
  const n = perRouteOf(perRoute), ships: Trader[] = []
  let id = 0
  const taken = new Set<number>() // villages whose berth already holds a waiting ship at the start: a second one there goes on its leg instead (a berth holds one)
  for (const r of routes) {
    if (r.kind === 'liner') continue
    if (dormant?.(r)) { id += n; continue } // (Q338: a route with a village of no built dock at either end has no traders; the ids of the others stay the same)
    for (let j = 0; j < n; j++, id++) {
      const rng = stream(seed, `ship:${id}`)
      const u = (j + 0.2 + 0.6 * rng()) / n // where in the round trip: 0.08 waiting at from, 0.42 out, 0.08 waiting at to, 0.42 back
      const hull = tradeHull(rng()) // (drawn after u: where the ships start does not depend on it)
      let t: Trader
      if (u < 0.08) { t = make(id, r.index, 'out', 0, r, hull); setBerthed(t, r, waitAt(r, r.from) * (1 - u / 0.08)) }
      else if (u < 0.5) { t = make(id, r.index, 'out', (u - 0.08) / 0.42 * r.out.length, r, hull); setSailing(t, r) }
      else if (u < 0.58) { t = make(id, r.index, 'back', 0, r, hull); setBerthed(t, r, waitAt(r, r.to) * (1 - (u - 0.5) / 0.08)) }
      else { t = make(id, r.index, 'back', (u - 0.58) / 0.42 * r.back.length, r, hull); setSailing(t, r) }
      if (t.behaviour === 'berthed') {
        const v = originOf(r, t.leg)
        if (taken.has(v)) { t = make(id, r.index, t.leg, 0.35 * legOf(r, t.leg).length, r, hull); setSailing(t, r) } else taken.add(v)
      }
      // No two ships start within 25 m of each other (routes share lead-ins near a village), and a sailing ship starts at least 60 m from either end of its leg (not on a berth): slide it along its leg until clear.
      if (t.behaviour !== 'berthed') {
        const l = legOf(r, t.leg), lo = Math.min(60, l.length / 3), hi = Math.max(lo, l.length - 60)
        for (let k = 0; k < 40; k++) {
          const a = lo + ((t.along - lo + 30 * k) % Math.max(1, hi - lo))
          const c = make(id, r.index, t.leg, Math.min(hi, Math.max(lo, k === 0 ? t.along : a)), r, hull)
          setSailing(c, r)
          t = c
          if (!ships.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 25)) break
        }
      } else if (ships.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 25)) {
        const l = legOf(r, t.leg); t = make(id, r.index, t.leg, 0.35 * l.length, r, hull); setSailing(t, r)
      }
      ships.push(t)
    }
  }
  for (const r of routes) { // the liners: one anchored at each end of the route, both waiting (no random numbers)
    if (r.kind !== 'liner') continue
    const a = make(id, r.index, 'out', 0, r, 'liner'); setBerthed(a, r, waitAt(r, r.from)); ships.push(a); id++
    const b = make(id, r.index, 'back', 0, r, 'linerSmall'); setBerthed(b, r, waitAt(r, r.to)); ships.push(b); id++
    for (let i = 0; i < ships.length - 2; i++) { // a trade ship that starts within 25 m of an anchored liner slides along its leg until clear (the liners do not move)
      const o = ships[i]!, ro = routes[o.route]!
      if (ro.kind === 'liner' || ![a, b].some((l) => Math.hypot(o.x - l.x, o.z - l.z) < 25)) continue
      const l = legOf(ro, o.leg), lo = Math.min(60, l.length / 3), hi = Math.max(lo, l.length - 60)
      for (let k = 1; k <= 40; k++) {
        const c = make(o.id, o.route, o.leg, lo + ((Math.max(lo, o.along) - lo + 30 * k) % Math.max(1, hi - lo)), ro, o.hull)
        setSailing(c, ro)
        ships[i] = c
        if (!ships.some((q) => q !== c && Math.hypot(q.x - c.x, q.z - c.z) < 25)) break
      }
    }
  }
  return { ships, tick: 0 }
}

/** What a test scene asks for: a ship on `leg` of route `route` (or of the first liner route when `kind` is 'liner'), `fromEnd` metres before its end, of hull `hull` (default: cargoA, or the big liner). */
export interface SpawnSpec { route?: number; leg: 'out' | 'back'; fromEnd: number; hull?: HullKind; kind?: 'trade' | 'liner'; /** Q280: the ship lies at the berth it leaves from on `leg` (the `from` village for 'out', the `to` village for 'back') with this many seconds of waiting left, instead of sailing (ignored for 'liner': a liner waits at its anchorage, not a berth). */ berthed?: number }

/** One ship for a test scene, sailing at the speed the ease allows there. */
export function spawnAt(routes: readonly Route[], spec: SpawnSpec): Traffic {
  const index = spec.kind === 'liner' ? routes.findIndex((r) => r.kind === 'liner') : spec.route ?? 0
  const r = routes[index]
  if (!r) return { ships: [], tick: 0 }
  const t = make(0, index, spec.leg, Math.max(0, legOf(r, spec.leg).length - spec.fromEnd), r, spec.hull ?? (r.kind === 'liner' ? 'liner' : 'cargoA'))
  if (spec.berthed && spec.kind !== 'liner') setBerthed(t, r, spec.berthed)
  else setSailing(t, r)
  return { ships: [t], tick: 0 }
}

/** Does a trade ship lie at village `vi`'s berth now (Q292: the docker then loads the garden's goods onto it; only the home dock, slot 0, counts: the other slots just receive ships)? A liner at its anchorage does not count. */
export const berthedAt = (tr: Traffic, routes: readonly Route[], vi: number): boolean =>
  tr.ships.some((t) => t.behaviour === 'berthed' && t.dock === 0 && routes[t.route]?.kind === 'trade' && originOf(routes[t.route]!, t.leg) === vi)

/** Q455: is this trade ship leaving its berth (not berthed, within 60 m of its leg's start) and held by the player's boat for its whole patience (jammed now, and the player's hull is what blocks it)? */
export function heldByPlayer(t: Trader, routes: readonly Route[]): boolean {
  return t.behaviour !== 'berthed' && routes[t.route]?.kind === 'trade' && t.along < 60 && t.byPlayerT > 0 && !(t.blockedBy !== undefined && t.blockedBy >= 0) && patienceShare(t) >= 1 && t.hitT <= SAMPLES[0]! && Math.abs(t.speed) < TUNING.traffic.patienceSpeed
}

/** Q443: a trade ship leaving village `vi`'s berth that the waiting player's boat has kept from sailing for the whole of its patience (heldByPlayer), or undefined. */
export function waitsForPlayer(tr: Traffic, routes: readonly Route[], vi: number): Trader | undefined {
  return tr.ships.find((t) => heldByPlayer(t, routes) && originOf(routes[t.route]!, t.leg) === vi)
}

/** Q455: a leaving ship the player has held for TUNING.traffic.hailAfter s that has not yet hailed in this hold episode: it is marked as hailed and returned (the caller shows the caption), or undefined. Never while `queued` (the player is in line to dock: making way handles it) or `busy` (a dock cinematic runs); a hold that ends (the ship leaves or the player moves) starts a new episode that can hail again. */
export function takeHail(tr: Traffic, routes: readonly Route[], queued: boolean, busy = false): Trader | undefined {
  if (queued || busy) return undefined
  const t = tr.ships.find((o) => !o.hailed && o.heldT >= TUNING.traffic.hailAfter && heldByPlayer(o, routes))
  if (t) t.hailed = true
  return t
}

/** Q455: the dock slot (0..TRADE_DOCKS-1) a ship leaving a berth lies in or came from: how far it is behind its leg's start (a ship's `dock` is re-picked for the village it sails to). */
function leavingSlot(t: Trader, routes: readonly Route[]): number {
  const l = legOf(routes[t.route]!, t.leg), [dx, dz] = directionAt(l, 0)
  return clamp(Math.round(-((t.x - l.x[0]!) * dx + (t.z - l.z[0]!) * dz) / BERTH_GAP), 0, TRADE_DOCKS - 1)
}

/** Q443: the circles of the way a leaving ship needs: its hull and its leg for the next 40 m (a point every 4 m, as wide as its widest circle). */
export function leavingLane(t: Trader, routes: readonly Route[]): { x: number; z: number; r: number }[] {
  const h = hullOf(t), [fx, fz] = forward(t.heading), out = h.circles.map((c) => ({ x: t.x + fx * c.off, z: t.z + fz * c.off, r: c.r }))
  const w = h.circles.reduce((m, c) => Math.max(m, c.r), 0), leg = legOf(routes[t.route]!, t.leg)
  for (let s = t.along; s <= Math.min(leg.length, t.along + 40); s += 4) { const [x, z] = pointAt(leg, s); out.push({ x, z, r: w }) }
  return out
}

/** The dock slots of village `vi` a trade ship holds or is about to hold (Q302: the auto-dock offer never takes a dock whose trade berth crosses its lane while one of these is taken): a ship lying there, one still leaving it (within 60 m of the leg's start) and one arriving with less than `near` m of its leg left (its `dock`; Q368: by default the hold range plus 6 m, the ships that hold farther out leave the player's dock free, they wait for it anyway). A ship holding at the hold point has no slot yet and counts for none; one holding inside it (the berth was taken after it came in) does. */
export function berthClaims(tr: Traffic, routes: readonly Route[], vi: number, near = TUNING.traffic.holdRange + 6): Set<number> {
  const out = new Set<number>()
  for (const t of tr.ships) {
    const r = routes[t.route]
    if (!r || r.kind !== 'trade') continue
    // (Q368 review: a ship holding at the hold point, 80 m out, has no slot yet and counts for none; one that holds INSIDE the hold range (the berth was taken after it came in) keeps dock 0 and stands in the approach lane: it counts)
    if (t.behaviour === 'holding' && !(destOf(r, t.leg) === vi && legOf(r, t.leg).length - t.along < TUNING.traffic.holdRange - 3)) continue
    if (t.behaviour === 'berthed') { if (originOf(r, t.leg) === vi) out.add(t.dock); continue }
    if (originOf(r, t.leg) === vi && t.along < 60) out.add(t.dock)
    else if (destOf(r, t.leg) === vi && legOf(r, t.leg).length - t.along < near) out.add(t.dock)
  }
  return out
}

/** Q365 (Pavel, 2026-11-17: "if things start to take too long, skip to the last 5 seconds of docking. if this involves removing a stuck ship and having the player ship dock, that's fine"): clears the trade berths `berths` of village `vi` for a player whose wait in line ran out. A ship lying there, or still within 60 m of leaving one, is put `out` m (or more) along the leg it leaves on (departing); a ship coming in for one within `near` m is put back at the hold point (holding there: the player holds the dock) or behind it. Each is put at the first spot, stepping `gap` m farther out, that is `gap` m from every other ship and from `avoid` (the player; `avoidR` m): never on top of another hull. Declared relocations (noteRelocation). Returns how many ships moved. */
export function clearBerths(tr: Traffic, routes: readonly Route[], vi: number, berths: readonly number[], avoid?: { x: number; z: number }, near = TUNING.traffic.holdRange + 6, out = 70, gap = 26, avoidR = 20): number {
  let moved = 0
  const free = (t: Trader, x: number, z: number): boolean => (!avoid || Math.hypot(avoid.x - x, avoid.z - z) >= avoidR) && tr.ships.every((o) => o === t || Math.hypot(o.x - x, o.z - z) >= gap)
  const put = (t: Trader, leg: Leg, from: number, dir: 1 | -1): void => {
    let s = from
    for (let k = 0; k < 12; k++) { const c = Math.max(0, Math.min(leg.length - 1, from + dir * k * gap)), [px, pz] = pointAt(leg, c); s = c; if (free(t, px, pz)) break }
    const [px, pz] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
    t.x = px; t.z = pz; t.along = s; t.heading = t.chosen = headingOf(dx, dz); t.speed = 0; t.yawRate = 0; t.vx = t.vz = 0
    t.stuckT = 0; t.stuckAlong = s; t.recoverTries = 0; t.arriveT = 0; t.patienceT = 0; t.sitOut = 0; t.sitOuts = 0; t.heldT = 0; t.hailed = false; t.byPlayerT = 0
    noteRelocation(t); moved++
  }
  for (const t of tr.ships) {
    const r = routes[t.route]
    if (!r || r.kind !== 'trade' || !berths.includes(t.dock)) continue
    const leg = legOf(r, t.leg)
    if (originOf(r, t.leg) === vi && (t.behaviour === 'berthed' || t.along < 60)) { put(t, leg, Math.max(t.along, out), 1); t.behaviour = 'departing'; t.timer = 0 }
    else if (destOf(r, t.leg) === vi && t.behaviour !== 'berthed' && leg.length - t.along < near) { put(t, leg, Math.max(0, leg.length - TUNING.traffic.holdRange), -1); t.behaviour = 'holding' } // (exactly at the hold point: it holds there at once, no creeping back into the claim range)
  }
  return moved
}

/** Does the ship carry its deck load (a tow boat's container)? On the out leg, and while berthed at the from end before it leaves; the back leg is empty (a berthed ship's `leg` is the leg it will leave on). */
export function deckLoaded(t: Trader, _routes?: readonly Route[]): boolean {
  return !!hullOf(t).deck && ((t.leg === 'out') !== !!t.turned) // (Q558 S2: a ship that turned back at sea keeps the load it left with: its leg is flipped, `turned` says so)
}

/** The point of the leg nearest the ship, searched from a window round its last `along` (the whole leg if it has been pushed far from the lane): every 3 m, then refined to 0.5 m. */
export function nearestAlong(leg: Leg, x: number, z: number, along: number): number {
  const search = (from: number, to: number, step: number): { s: number; d: number } => {
    let best = from, bd = Infinity
    for (let k = 0, n = Math.max(1, Math.ceil((to - from) / step)); k <= n; k++) { // (the last sample is `to` itself)
      const s = Math.min(to, from + k * step), [px, pz] = pointAt(leg, s), d = (px - x) ** 2 + (pz - z) ** 2
      if (d < bd) { bd = d; best = s }
    }
    return { s: best, d: Math.sqrt(bd) }
  }
  let r = search(Math.max(0, along - 10), Math.min(leg.length, along + 40), 3)
  if (r.d > 40) { const w = search(0, leg.length, 8); if (w.d < r.d) r = w }
  return search(Math.max(0, r.s - 3), Math.min(leg.length, r.s + 3), 0.5).s
}

/** The highest dock slot of the village `t` is sailing to that another ship holds (it lies there, or is on its way in ahead of `t`), or -1. Liners (one anchorage) count every other liner as slot 0. */
function highestClaim(t: Trader, ships: readonly Trader[], routes: readonly Route[], ctx: TrafficCtx): number {
  const r = routes[t.route]!, dest = destOf(r, t.leg), mine = legOf(r, t.leg).length - t.along
  let m = -1
  for (const o of ships) {
    if (o === t) continue
    const ro = routes[o.route]!
    if (ro.kind !== r.kind) continue // (a liner anchorage and a trade berth in the same village do not block each other)
    const d = r.kind === 'liner' ? 0 : o.dock
    if (r.kind === 'trade' && originOf(ro, o.leg) === dest && heldByPlayer(o, routes)) { m = Math.max(m, leavingSlot(o, routes)); continue } // (Q455: a ship the player holds at its berth still occupies its slot: arrivals take another one)
    if (o.behaviour === 'berthed') { if (originOf(ro, o.leg) === dest) m = Math.max(m, d); continue }
    if (o.behaviour === 'hunkered') continue // (Q558 S2: a ship standing out of the storm has no place in line: the ones that can still berth go first)
    if (destOf(ro, o.leg) === dest && legOf(ro, o.leg).length - o.along < mine) m = Math.max(m, d)
  }
  if (r.kind === 'trade' && ctx.playerDock?.village === dest && !(ctx.playerDock.queued && mine < TUNING.traffic.holdRange - 3)) for (const b of ctx.playerDock.berths) m = Math.max(m, b) // (Q365: a player waiting in line lets the ships already inside the hold range go first: they were in line before it, and stopped there they would stand in its lane) // (the player is docked here, or on its way in: the trade berths that cross its lane are taken)
  return m
}

/** The dock slot a trade ship takes (Pavel 2026-11-14: three docks per village). The ships arrive along the berth line from -a and slot k lies k * BERTH_GAP before the home berth, so to reach a slot a ship passes the slots with higher numbers: it takes the first slot after the highest one held (0 if none; the docks fill 0, 1, 2 in order, a free low slot behind a held one stays empty), and undefined when the built docks are all behind a held one (it holds 80 m out). Ships leave toward +a, so a ship in slot k waits for the ones in lower slots to go first (stepOne). */
function pickDock(t: Trader, ships: readonly Trader[], routes: readonly Route[], ctx: TrafficCtx): number | undefined {
  const r = routes[t.route]!, built = r.kind === 'liner' ? 1 : Math.min(TRADE_DOCKS, ctx.dockLevel ? ctx.dockLevel(destOf(r, t.leg)) : TRADE_DOCKS)
  let k = highestClaim(t, ships, routes, ctx) + 1
  // The reservation: a slot another ship of this village already holds (it lies there, or its `dock` is that slot and it is within SLOT_NEAR m of arriving no later than `t` plus a margin) is never handed out a second time. Two routes that arrive at once, one overtaking the other, would otherwise both end up in the same slot: the overtaker's pick drops to a lower one while the overtaken one cannot brake for a higher one. The overtaker then keeps its higher slot for a tick or two, until the other ship has moved on.
  const dest = destOf(r, t.leg), mine = legOf(r, t.leg).length - t.along
  while (k < built && r.kind === 'trade' && ships.some((o) => {
    if (o === t) return false
    const ro = routes[o.route]!
    if (ro.kind !== 'trade' || o.dock !== k) return false
    if (o.behaviour === 'berthed') return originOf(ro, o.leg) === dest
    if (o.behaviour === 'departing' || o.behaviour === 'holding' || o.behaviour === 'hunkered' || destOf(ro, o.leg) !== dest) return false
    return legOf(ro, o.leg).length - o.along < mine + (k > 0 ? SLOT_NEAR : 0) // (Q368: the margin only for the slots above the first: for slot 0 a ship BEHIND `t` that reserved it made `t` hold while `t`, stopped at the hold point, blocked it: both waited for ever)
  })) k++
  return k < built ? k : undefined
}
/** A ship that is bound for a dock slot reserves it against ships that arrive up to this many metres (of leg left) behind it. */
const SLOT_NEAR = 40
// (With the one trade slot there is no higher slot to overtake into: the protection against two ships arriving at once is the inner hold (stepOne: a ship inside the hold range whose berth is taken stops where it is); the margin above only matters when the routes get per-dock legs, Q338 phase 5.)

/** Is every dock `t` could use in the village it is sailing to taken (so it must hold)? */
const berthTaken = (t: Trader, ships: readonly Trader[], routes: readonly Route[], ctx: TrafficCtx): boolean => pickDock(t, ships, routes, ctx) === undefined

/** Where on its leg a ship bound for dock slot `dock` stops (m): the leg's end for the home berth, BERTH_GAP per slot before it. */
const stopOf = (leg: Leg, dock: number): number => leg.length - dock * BERTH_GAP

interface Threat { x: number; z: number; vx: number; vz: number; r: number; id?: number; fixed?: boolean }

/** Q443: the id the player's threat carries in `blockedBy`, and the one for rocks, props, the quay and the open-water grid. */
export const PLAYER_ID = -1
/** Q455: how long (s) a ship remembers that the player's hull blocked it (see Trader.byPlayerT). */
const PLAYER_BLOCK_MEMORY = 3
const STATIC_ID = -2
/** Q443: how far through its patience a jammed ship is (0 .. 1): 0 until patienceDelay s, then up to 1 over patienceRamp s. */
export const patienceShare = (t: Trader): number => clamp((t.patienceT - TUNING.traffic.patienceDelay) / TUNING.traffic.patienceRamp, 0, 1)

/** Looks 4 s ahead on nine headings round the guide direction and keeps the best: the one nearest the guide that predicts no overlap (the hull's circles against rocks and props, against the player's circle and the other ships' own circles, the centre against the open-water grid). Sets `chosen` and `hitT`. */
function decide(t: Trader, ctx: TrafficCtx, ships: readonly Trader[], desired: number, full: boolean, r: Route): void {
  const T = TUNING.traffic, hull = hullOf(t), own = hull.circles, myReach = reachOf(hull), ground = (x: number, z: number): number => heightAt(ctx.seed, x, z)
  const v = Math.max(Math.abs(t.speed), 3), R = 30 + v * 4.5
  t.near = full && ctx.hash ? nearby(ctx.hash, t.x, t.z, R).filter((c) => c.kind !== 'ship' && !ignoreBuried(t, c, buried(c, ground, c.x, c.z), Math.hypot(c.x - t.x, c.z - t.z) < c.r + myReach)) : [] // (a rock under a high dune is not solid, like for the player; Q681: nor one coming out of the sand under the hull)
  const threats: Threat[] = []
  if (ctx.player && full && Math.hypot(ctx.player.x - t.x, ctx.player.z - t.z) < R + 5 + myReach) { const o = ctx.player
    if (o.heading !== undefined && o.circles) { const [pfx, pfz] = forward(o.heading); for (const c of o.circles) threats.push({ x: o.x + pfx * c.off, z: o.z + pfz * c.off, vx: o.vx, vz: o.vz, r: c.r, id: PLAYER_ID }) } // (Q443: the real hull, when the caller gives it)
    else threats.push({ x: o.x, z: o.z, vx: o.vx, vz: o.vz, r: 5, id: PLAYER_ID }) } // (the player's hull is 8.4 m long: a circle of 5 m from its middle covers it)
  for (const o of ships) {
    if (o === t) continue
    // A ship berthing in dock slot k stops BERTH_GAP behind the ones in lower slots on the same line: they are where it is going, not in its way (the stop logic keeps it short of them; `separate` is the net).
    if (o.behaviour === 'berthed' && r.kind === 'trade' && t.dock > o.dock && ctx.routes[o.route]!.kind === 'trade' && originOf(ctx.routes[o.route]!, o.leg) === destOf(r, t.leg) && t.behaviour !== 'departing' && t.behaviour !== 'berthed') continue
    // far from the player only the ship ahead on the same leg counts (head-on ships there pass through each other: nobody sees it)
    if (!full && !(o.route === t.route && o.leg === t.leg && o.along > t.along)) continue
    const oh = hullOf(o)
    if (Math.hypot(o.x - t.x, o.z - t.z) >= R + myReach + reachOf(oh)) continue
    const [ofx, ofz] = forward(o.heading)
    for (const c of oh.circles) threats.push({ x: o.x + ofx * c.off, z: o.z + ofz * c.off, vx: o.vx, vz: o.vz, r: c.r, id: o.id })
  }
  const trainFrom = threats.length
  if (full) for (const d of ctx.trains ?? []) if (Math.hypot(d.x - t.x, d.z - t.z) < R + myReach + d.r + Math.hypot(d.vx, d.vz) * SAMPLES[SAMPLES.length - 1]!) threats.push({ ...d, r: d.r + T.trainClearance, fixed: true }) // (Q332: a train car is a ship that never gives way; it is fast, so it is looked for as far as it goes in the look-ahead, and given room)
  const trainTo = threats.length
  const small = (list: TrafficCtx['skiffs']): void => { for (const k of list ?? []) { // skiffs are small but a trader must not run one down; nor a runner (Q368)
    const kh = HULLS[k.hull]
    if (Math.hypot(k.x - t.x, k.z - t.z) >= R + myReach + reachOf(kh)) continue
    const [kfx, kfz] = forward(k.heading)
    for (const c of kh.circles) threats.push({ x: k.x + kfx * c.off, z: k.z + kfz * c.off, vx: k.vx, vz: k.vz, r: c.r })
  } }
  if (full) { small(ctx.skiffs); small(ctx.runners) }
  { // Q332: brake for a train only when sailing on would meet it and standing still would not (or later): a car coming at the side, the stern or the bow is met whatever the ship does, and stopping would hold it in the train's path (the steering's hitT, which sees the trains too, picks the way out then)
    const cars = threats.slice(trainFrom, trainTo), go = trainHit(t, own, v, cars), stay = go < Infinity ? trainHit(t, own, 0, cars) : Infinity
    t.trainHitT = go < stay ? go : Infinity
  }
  const l = legOf(r, t.leg), nearEnd = t.along < 70 || l.length - t.along < 70, base = nearEnd ? 0 : T.clearance
  const p = patienceShare(t), margin = base + (T.patienceStaticMin - base) * p, shipM = 1 + (T.patienceShipMin - 1) * p // (Q443: a jammed ship gives less room, gradually)
  const playerM = ctx.player?.circles && ctx.player.heading !== undefined && t.along < 60 ? 1 + (T.patiencePlayerMin - 1) * p : 1 // (only a ship leaving its berth squeezes by the player's real hull)
  const a = originOf(r, t.leg), b = destOf(r, t.leg)
  const openHere = full ? isOpen(ctx.seed, t.x, t.z, a, b, -6) : false
  const pick = (noPlayer: boolean): { k: number; hit: number; by: number | undefined } => {
  let best = -Infinity, bestK = 0, bestHit = Infinity, bestBy: number | undefined
  for (let k = -4; k <= 4; k++) {
    const h = desired + k * STEP, [fx, fz] = forward(h)
    let pen = 0, hit = Infinity, by: number | undefined
    for (let i = 0; i < SAMPLES.length; i++) {
      const ts = SAMPLES[i]!, px = t.x + fx * v * ts, pz = t.z + fz * v * ts
      let blocked = false, who: number | undefined
      for (const m of threats) { // the whole hull sweeps (the three circles), against the threat's own circle moved on at its velocity
        if (noPlayer && m.id === PLAYER_ID) continue
        const mx = m.x + m.vx * ts, mz = m.z + m.vz * ts
        const mm = m.fixed ? 1 : m.id === PLAYER_ID ? playerM : shipM
        for (const c of own) { const rr = c.r + m.r + mm; if ((px + fx * c.off - mx) ** 2 + (pz + fz * c.off - mz) ** 2 < rr * rr) { blocked = true; break } }
        if (blocked) { who = m.id ?? STATIC_ID; break }
      }
      if (!blocked && t.near.length)
        for (const oc of own) {
          const cx = px + fx * oc.off, cz = pz + fz * oc.off
          for (const c of t.near) { const rr = oc.r + c.r + margin; if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < rr * rr) { blocked = true; who = STATIC_ID; break } }
          if (blocked) break
        }
      if (!blocked && openHere && !isOpen(ctx.seed, px, pz, a, b, -6)) { blocked = true; who = STATIC_ID }
      if (blocked) { pen += 1.2 - 0.2 * i; if (ts < hit) { hit = ts; by = who } }
    }
    if (k === 0 && pen === 0) return { k: 0, hit: Infinity, by: undefined } // (Q533: the way to the guide point is clear: take it. Without this, the starboard bias below (0.05) beat cos(STEP) on the very first decision and the keep-your-side bonus (0.15) then held it: every trader sailed one STEP to starboard of its guide for good, about 5 m off its line, and at seed 2's village 3 that ran every arriving trader along the quay)
    const score = Math.cos(k * STEP) - 2 * pen + (k === t.turnK ? 0.15 : 0) - (k * t.turnK < 0 ? 0.4 : 0) + (k < 0 ? 0.05 : 0) // (k < 0 = to starboard: head-on ships pass port to port; changing sides costs 0.4: no dithering in front of an obstacle)
    if (score > best) { best = score; bestK = k; bestHit = hit; bestBy = by }
  }
  return { k: bestK, hit: bestHit, by: bestBy }
  }
  const { k: bestK, hit: bestHit, by: bestBy } = pick(false)
  t.turnK = bestK; t.chosen = wrapAngle(desired + bestK * STEP); t.hitT = bestHit; t.blockedBy = bestBy
  // Q455: is the player what holds it? The blocker alternates between the player and the quay from one decision to the next, so ask: with the player's hull taken away, would the ship be free? (Only for a ship at its full patience leaving its berth, near the player.)
  if (bestBy === PLAYER_ID) t.byPlayerT = PLAYER_BLOCK_MEMORY
  else if (p >= 1 && playerM < 1 && (bestBy === undefined || bestBy < 0) && bestHit <= SAMPLES[0]! && pick(true).hit > SAMPLES[0]!) t.byPlayerT = PLAYER_BLOCK_MEMORY
}

/** Q332: the first look-ahead time (s) at which the hull, sailing on at its PRESENT heading at `v` m/s (0: standing still), would touch one of the train discs `discs` (moved on at their velocity), or Infinity. */
function trainHit(t: Trader, own: readonly { off: number; r: number }[], v: number, discs: readonly Threat[]): number {
  if (!discs.length) return Infinity
  const [fx, fz] = forward(t.heading)
  for (const ts of SAMPLES) {
    const px = t.x + fx * v * ts, pz = t.z + fz * v * ts
    for (const m of discs) {
      const mx = m.x + m.vx * ts, mz = m.z + m.vz * ts
      for (const c of own) { const rr = c.r + m.r + 1; if ((px + fx * c.off - mx) ** 2 + (pz + fz * c.off - mz) ** 2 < rr * rr) return ts }
    }
  }
  return Infinity
}

/** Advances one ship by `dt` (a fixed 1/60 s, or a coarse step for a far ship: `full` false = the route only). */
function stepOne(t: Trader, tr: Traffic, ctx: TrafficCtx, dt: number, full: boolean): void {
  const T = TUNING.traffic, r = ctx.routes[t.route]!, hull = hullOf(t)
  if (t.behaviour === 'berthed') {
    t.timer -= dt
    // A queue is waiting for this berth (ships holding 80 m out, bound for the village it leaves from): leave soon instead of finishing the wait (home hubs have 4-5 routes).
    if (t.timer > T.queueLeave && tr.ships.some((o) => o.behaviour === 'holding' && ctx.routes[o.route]!.kind === r.kind && destOf(ctx.routes[o.route]!, o.leg) === originOf(r, t.leg))) t.timer = T.queueLeave
    if (t.timer > 0) return
    if (r.kind === 'liner' && ctx.idleLiner?.(r)) { t.timer = 0; return } // (Q793: a liner stays at anchor until both of its villages have a dock)
    if (stormHolds(t, ctx, r, dt)) { t.timer = 0; return } // (Q558 S2: a storm is at the berth or coming to it and the ship could not sail its whole leg before it: it waits at the berth)
    // A ship in dock slot k leaves toward +a past the slots below k: it waits (timer 0) until the ships lying there have gone.
    if (t.dock > 0 && tr.ships.some((o) => o !== t && o.behaviour === 'berthed' && o.dock < t.dock && ctx.routes[o.route]!.kind === r.kind && originOf(ctx.routes[o.route]!, o.leg) === originOf(r, t.leg))) return
    t.behaviour = 'departing'; t.stuckT = 0; t.stuckAlong = 0; t.recoverTries = 0; t.patienceT = 0; t.sitOut = 0; t.sitOuts = 0; t.heldT = 0; t.hailed = false; t.byPlayerT = 0
  }
  if (stormStep(t, ctx, r, hull, dt, full)) return // (Q558 S2: carry on / turn back / hunker down; true = standing still this tick)
  const leg = legOf(r, t.leg), len = leg.length
  t.along = nearestAlong(leg, t.x, t.z, t.along)
  // The dock slot it is bound for (liners: the anchorage). A better (lower) slot is taken as soon as one frees up; a higher one only while the ship is still well short of its stop.
  if (r.kind === 'trade') {
    const k = pickDock(t, tr.ships, ctx.routes, ctx)
    if (k !== undefined && k !== t.dock && (k < t.dock || t.along + Math.max(0, t.speed) ** 2 / (2 * T.brake) + 4 < stopOf(leg, k))) t.dock = k // (a higher, farther slot only if the ship can still brake to its stop: another ship overtook it on the way in)
  }
  const stop = stopOf(leg, t.dock)
  const behindStart = t.along < 1 && (t.x - leg.x[0]!) * directionAt(leg, 0)[0] + (t.z - leg.z[0]!) * directionAt(leg, 0)[1] < -1
  const remaining = stop - t.along
  const [gx, gz] = pointAt(leg, Math.min(len, t.along + T.lookBase + T.lookSpeed * Math.max(0, t.speed)))
  t.guideX = gx; t.guideZ = gz
  let desired = headingOf(gx - t.x, gz - t.z)
  // Arrived: at the end of the leg, within a metre or two of the berth point. It stops where it is (no snapping: the next leg's pursuit takes it from there), waits, and leaves on the other leg.
  const [ex, ez] = pointAt(leg, stop)
  const toStop = Math.hypot(ex - t.x, ez - t.z)
  if (remaining < 1) t.arriveT += dt
  else if (remaining > 4) t.arriveT = 0 // (hysteresis: a ship that rocks between 0.9 and 1.1 m of leg left keeps its time)
  // Q368: a ship that has crawled in the last metre for arriveGrace seconds without getting within 2.5 m (it came in turned or off to one side: the guide point is clamped to the leg's end, so it turns at a crawl and the look-ahead then sees the quay or a neighbour) berths where it stands, if that is within arriveSlack m of the stop and it lies within arriveTurn rad of the berth's heading (it keeps turning at a crawl until it does).
  const berthH = headingOf(...directionAt(leg, len)), settle = remaining < 1 && t.arriveT >= T.arriveGrace && toStop < T.arriveSlack // (Q368: the ship has crawled in the last metre for arriveGrace s: it now turns on the spot to the berth's heading and berths there, within arriveTurn of it, or after 4 x arriveGrace whatever its heading)
  if (settle) desired = berthH
  if (remaining < 1 && ((toStop < 2.5 || (t.dock > 0 && Math.abs(t.speed) < 1) || settle)) && (Math.abs(wrapAngle(t.heading - berthH)) < T.arriveTurn || t.arriveT >= 4 * T.arriveGrace)) { // (a farther slot lies where the leg starts to bend away from the line: a crawling ship counts as arrived at its stop, wherever it drifted)
    const here = destOf(r, t.leg)
    t.leg = t.leg === 'out' ? 'back' : 'out'
    t.behaviour = 'berthed'; t.timer = waitAt(r, here); t.along = t.stuckAlong = 0; t.speed = 0; t.vx = t.vz = 0; t.yawRate = 0; t.stuckT = 0; t.arriveT = 0; t.patienceT = 0; t.sitOut = 0; t.sitOuts = 0; t.heldT = 0; t.hailed = false; t.byPlayerT = 0; t.shelter = undefined; t.turned = false; t.stormHold = false; t.stormT = 0
    return
  }
  if (!full || (tr.tick + t.id) % T.decideTicks === 0) decide(t, ctx, tr.ships, desired, full, r) // 10 times a second, not 60 (ships are staggered by id)
  else t.chosen = wrapAngle(desired + t.turnK * STEP) // between decisions the same step round the (moving) guide direction
  // The speed wanted: cruise, eased over the last `ease` metres (from cruise: constant braking), held 80 m out while the berth is taken, slowed for what is ahead.
  const a = easeAccel(hull)
  const toGo = remaining < 1 && toStop >= T.arriveSlack ? toStop : remaining // (Q368: a ship that ended up beside the stop, or past it, with the leg's end nearest, still has the way to the stop to go: it does not crawl 24 m sideways at 0.3 m/s)
  let v0 = Math.min(hull.speed, Math.sqrt(2 * a * Math.max(0, toGo - 0.3)) + 0.3), holding = false
  const hold = len - T.holdRange
  if (t.along < hold + 6 && berthTaken(t, tr.ships, ctx.routes, ctx)) {
    v0 = Math.min(v0, Math.sqrt(2 * a * Math.max(0, hold - t.along)))
    holding = t.along > hold - 3 && v0 < 0.3
  } else if (t.along >= hold + 6 && t.along > 20 && berthTaken(t, tr.ships, ctx.routes, ctx)) { // Q368: the berth was taken after the ship came inside the hold range (another ship berthed first, or the player's dock): it stops where it is instead of driving into the occupied berth, and counts as holding (a berthed ship then leaves sooner)
    v0 = 0; holding = true
  }
  { // slow for a tight bend just ahead (the route may turn 90 degrees in a few metres, the hull cannot): the heading change over the next 16 m must fit the yaw rate with some to spare
    const [ax, az] = directionAt(leg, Math.min(len, t.along + 2)), [bx, bz] = directionAt(leg, Math.min(len, t.along + 18))
    const bend = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz))
    if (bend > 0.05) v0 = Math.min(v0, Math.max(2.5, 0.7 * hull.maxYawRate * 16 / bend))
  }
  if (settle) v0 = 0
  if (t.sitOut > 0) { t.sitOut = Math.max(0, t.sitOut - dt); v0 = 0; holding = true } // (Q443: sitting out for a ship it blocks: it stands, 'holding')
  const planned = v0 // (what the route alone asks for: a crawl into the berth or a hold is not a jam)
  if (t.hitT < Infinity) v0 *= clamp((t.hitT - SAMPLES[0]!) / 2, 0, 1)
  if (full && (t.trainHitT ?? Infinity) < Infinity) v0 *= clamp((t.trainHitT! - SAMPLES[0]!) / 2, 0, 1) // (Q332: a train crossing ahead: wait for it)
  if (t.behaviour === 'recovering') {
    v0 = -T.reverseSpeed
    t.timer -= dt
    if (t.timer <= 0) { t.behaviour = 'cruising'; t.stuckT = 0; t.stuckAlong = t.along; t.recoverTries++ }
  }
  t.speed = v0 > t.speed ? Math.min(v0, t.speed + a * dt) : Math.max(v0, t.speed - T.brake * dt)
  // Turn toward the chosen heading at a capped, smoothed rate (it can creep round from rest, at a quarter of the rate).
  const cap = hull.maxYawRate * clamp(Math.abs(t.speed) / 2, 0.25, 1), want = clamp(wrapAngle(t.chosen - t.heading) * 1.5, -cap, cap)
  t.yawRate += clamp(want - t.yawRate, -T.yawAccel * dt, T.yawAccel * dt)
  t.heading = wrapAngle(t.heading + t.yawRate * dt)
  const [fx, fz] = forward(t.heading)
  t.x += fx * t.speed * dt; t.z += fz * t.speed * dt
  t.vx = fx * t.speed; t.vz = fz * t.speed
  if (full) { // (the static solids last: a car never leaves a ship inside a rock)
    const sx = t.x, sz = t.z
    pushOutOfTrains(t, ctx.trains); pushOutOfSmall(t, ctx.skiffs, ctx.runners); pushOutOfPlayer(t, ctx.player); pushOut(t)
    // Q316 #2 (Pavel 2026-11-30): a ship squeezed between a runner (or skiff, train car) and a pier post cannot be clear of both: the pushes out of the moving vessels and the static push fought, and the ship lay 0.5-1.5 m inside the post for several ticks (3 traders a route made it common, 75 an hour at the piers). The piers win: it stays where its own step put it (overlapping the vessel, which gives way) and is only pushed out of the statics.
    if (t.near.length && staticDepth(t) > 0.05) { t.x = sx; t.z = sz; pushOut(t) }
  }
  if (full) updatePatience(t, tr, ctx, dt, planned, holding || settle)
  // Stuck: too little progress along the leg for too long (not while holding or backing out): back out; after several failures far from the player, jump ahead.
  if (holding || settle || (planned < 1 && remaining >= 1 && t.behaviour !== 'recovering')) { t.behaviour = holding ? 'holding' : 'arriving'; t.stuckT = 0; t.stuckAlong = t.along } // (Q368: a crawl in the last metre does not reset the stuck timer any more: no progress there still reaches the recovery)
  else if (full && (t.trainHitT ?? Infinity) < Infinity && t.behaviour !== 'recovering') { t.stuckT = 0; t.stuckAlong = t.along } // (Q332: waiting for a train to pass is not being stuck: no reversing, no jump ahead)
  else {
    if (t.behaviour !== 'recovering') t.behaviour = remaining < T.holdRange ? 'arriving' : t.along < 2 * hull.ease && t.speed < hull.speed - 0.5 ? 'departing' : 'cruising'
    if (t.along - t.stuckAlong >= T.stuckGain) { t.stuckT = 0; t.stuckAlong = t.along; t.recoverTries = 0 }
    else if (t.behaviour !== 'recovering' && !behindStart) { // (a ship leaving a higher slot drives up to the leg's start first: along stays 0)
      t.stuckT += dt
      if (t.stuckT >= T.stuckTime) {
        const far = (!ctx.player || Math.hypot(t.x - ctx.player.x, t.z - ctx.player.z) > T.viewRange) && (!ctx.eye || Math.hypot(t.x - ctx.eye.x, t.z - ctx.eye.z) > T.viewRange) // (Q820: out of view of the camera too)
        if (t.recoverTries >= T.recoverTries && far) { // jammed for good where nobody sees it: skip the jam
          const s = Math.min(len - 1, t.along + T.teleport), [px, pz] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
          t.x = px; t.z = pz; t.along = s; t.heading = t.chosen = headingOf(dx, dz); t.speed = 0; t.yawRate = 0
          t.stuckT = 0; t.stuckAlong = s; t.recoverTries = 0; t.patienceT = 0; t.sitOut = 0; t.sitOuts = 0; t.heldT = 0; t.hailed = false; t.byPlayerT = 0
          noteRelocation(t)
        } else { t.behaviour = 'recovering'; t.timer = T.recoverTime; t.patienceT = 0 } // Q443: a recovery gives the room back
      }
    }
  }
}

/** Q558 S2: a berthed ship that has waited out its time: should it stay? Once a second it asks when a storm reaches its berth and, if one does (or is there), whether it could sail its whole leg before that (shelterChoice 'carry'): if not it stays. Without storm data it never stays. */
function stormHolds(t: Trader, ctx: TrafficCtx, r: Route, dt: number): boolean {
  const S = ctx.storm
  if (!S) return false
  t.stormT -= dt
  if (t.stormT <= 0) {
    t.stormT = 1
    const a = stormEta(S, t.x, t.z)
    t.stormHold = a !== Infinity && shelterChoice(legOf(r, t.leg).length, 0, hullOf(t).speed, a) !== 'carry'
  }
  return t.stormHold
}

/** Q558 S2 (Pavel 2026-11-27): a ship under way looks for a storm once a second. Seeing one in reach it decides ONCE (`shelter`) with shelterChoice: carry on, turn back (the leg is flipped: the village it left becomes its destination) or hunker (behaviour 'hunkered': it brakes to a stop and stands). A hunkered ship sails on ('cruising') when the storm has passed it, or when there is no storm data. Returns true while it stands still (the caller skips the rest of the step). */
function stormStep(t: Trader, ctx: TrafficCtx, r: Route, hull: Hull, dt: number, full: boolean): boolean {
  const S = ctx.storm, hunkered = t.behaviour === 'hunkered'
  if (!S) { if (hunkered) { t.behaviour = 'cruising'; t.stuckT = 0; t.stuckAlong = t.along } t.shelter = undefined; return false }
  if (t.behaviour === 'recovering') return false
  t.stormT -= dt
  if (t.stormT <= 0) {
    t.stormT = 1
    const a = stormEta(S, t.x, t.z)
    if (a === Infinity) { t.shelter = undefined; if (hunkered) { t.behaviour = 'cruising'; t.stuckT = 0; t.stuckAlong = t.along; return false } }
    else if (!hunkered && t.shelter === undefined) {
      const len = legOf(r, t.leg).length, o = legOf(r, t.leg === 'out' ? 'back' : 'out') // (the way home is the OTHER leg, which can be a different length)
      const toOrigin = o.length - nearestAlong(o, t.x, t.z, clamp(o.length - t.along, 0, o.length)), c = shelterChoice(len - t.along, toOrigin, hull.speed, a)
      if (c === 'hunker') { t.behaviour = 'hunkered'; t.patienceT = 0; t.sitOut = 0; t.stuckT = 0; t.heldT = 0; t.hailed = false; t.byPlayerT = 0 }
      else { t.shelter = c; if (c === 'turn') turnBack(t, r) }
    }
  }
  if (t.behaviour !== 'hunkered') return false
  const [fx, fz] = forward(t.heading)
  t.speed = Math.max(0, t.speed - TUNING.traffic.brake * dt); t.yawRate = 0
  t.x += fx * t.speed * dt; t.z += fz * t.speed * dt; t.vx = fx * t.speed; t.vz = fz * t.speed
  if (full) { pushOutOfTrains(t, ctx.trains); pushOutOfSmall(t, ctx.skiffs, ctx.runners); pushOutOfPlayer(t, ctx.player); pushOut(t) } // (a standing ship is still solid: trains, skiffs and the player push it clear)
  t.stuckT = 0; t.stuckAlong = t.along
  return true
}

/** Q558 S2: the ship sails back to the village it left: its leg flips to the other direction of the route, and `along` follows to the same spot of the new leg. */
function turnBack(t: Trader, r: Route): void {
  const was = t.along // (metres from the village it left; on the other leg that village is the END, so the same spot is nl.length - was)
  t.leg = t.leg === 'out' ? 'back' : 'out'
  const nl = legOf(r, t.leg)
  t.along = nearestAlong(nl, t.x, t.z, clamp(nl.length - was, 0, nl.length))
  t.turned = !t.turned
  t.dock = 0; t.turnK = 0; t.stuckT = 0; t.stuckAlong = t.along; t.recoverTries = 0; t.arriveT = 0; t.patienceT = 0; t.sitOut = 0; t.sitOuts = 0; t.heldT = 0; t.hailed = false; t.byPlayerT = 0
  t.behaviour = 'cruising'
}

/** Q443: counts the seconds a ship has been jammed (blocked in the first look-ahead sample and crawling), and after sitOutAfter s lets it sit out for the ship that blocks it. Restores its room once it is patienceClear m from where the jam began. */
function updatePatience(t: Trader, tr: Traffic, ctx: TrafficCtx, dt: number, planned: number, still: boolean): void {
  const T = TUNING.traffic
  t.byPlayerT = Math.max(0, t.byPlayerT - dt)
  if (heldByPlayer(t, ctx.routes)) t.heldT += dt // (Q455: a hold episode ends once the ship is no longer blocked by the player's hull, or has left)
  else if ((t.heldT > 0 || t.hailed) && (t.byPlayerT <= 0 || t.along >= 60)) { t.heldT = 0; t.hailed = false }
  const jammed = !still && t.behaviour !== 'recovering' && planned >= 1 && t.hitT <= SAMPLES[0]! && Math.abs(t.speed) < T.patienceSpeed && (t.trainHitT ?? Infinity) === Infinity
  if (jammed) {
    if (t.patienceT === 0) { t.jamX = t.x; t.jamZ = t.z }
    t.patienceT += dt
    if (t.patienceT >= T.sitOutAfter) maybeSitOut(t, tr, ctx.routes, T.patienceSpeed)
  } else if ((t.patienceT > 0 || t.sitOuts > 0) && Math.hypot(t.x - t.jamX, t.z - t.jamZ) >= T.patienceClear) { t.patienceT = 0; t.sitOuts = 0 } // (a sit-out zeroes patienceT: the count still clears once the ship is 12 m on)
}

/** Q443: does the ship that blocks `t` (a ship, not the player or a rock) stand nearly still and is `t` the one to give way? Then `t` sits out TUNING.traffic.sitOut s. */
function maybeSitOut(t: Trader, tr: Traffic, routes: readonly Route[], slow: number): boolean {
  const id = t.blockedBy
  const o = id !== undefined && id >= 0 ? tr.ships.find((x) => x.id === id) : undefined
  if (t.sitOuts >= TUNING.traffic.sitOutTries || !o || o.sitOut !== 0 || Math.abs(o.speed) >= slow || !(o.patienceT > 0 || o.blockedBy === t.id) || !yields(t, o, routes)) return false // (only for a blocker that is itself jammed: one stopped for another reason would not move for the sit-out)
  t.sitOut = TUNING.traffic.sitOut; t.sitOuts++; t.patienceT = 0; t.stuckT = 0; t.stuckAlong = t.along
  return true
}

/** Q443: which of two jammed ships gives way: one arriving (inside the hold range, past 60 m of its leg) yields to one that is not; else the higher id. */
function yields(t: Trader, o: Trader, routes: readonly Route[]): boolean {
  const arriving = (s: Trader): boolean => legOf(routes[s.route]!, s.leg).length - s.along < TUNING.traffic.holdRange && s.along > 60
  const at = arriving(t), ao = arriving(o)
  if (at !== ao) return at
  return t.id > o.id
}

/** The safety net: the hull's circles are pushed out of every static collider round the ship (a few passes), and the speed into it is lost. */
/** How deep (m) the ship's hull lies in the deepest static solid of its last look (`near`): 0 when clear. */
function staticDepth(t: Trader): number {
  const [fx, fz] = forward(t.heading)
  let worst = 0
  for (const oc of hullOf(t).circles) {
    const cx = t.x + fx * oc.off, cz = t.z + fz * oc.off
    for (const c of t.near) worst = Math.max(worst, oc.r + c.r - Math.hypot(cx - c.x, cz - c.z))
  }
  return worst
}

function pushOut(t: Trader): void {
  if (!t.near.length) return
  const circles = hullOf(t).circles
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    const [fx, fz] = forward(t.heading)
    for (const oc of circles) {
      const cx = t.x + fx * oc.off, cz = t.z + fz * oc.off
      for (const c of t.near) {
        const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz), reach = oc.r + c.r
        if (d >= reach) continue
        const nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
        t.x += nx * (reach - d); t.z += nz * (reach - d)
        const vn = t.vx * nx + t.vz * nz
        if (vn < 0) { t.speed *= 0.5; t.vx *= 0.5; t.vz *= 0.5 }
        moved = true
        break
      }
    }
    if (!moved) break
  }
}

/** Q332: a ship that a train car touches is pushed clear of it (the trains never yield, like for the player), and loses the speed it had into the car. */
function pushOutOfTrains(t: Trader, discs: TrafficCtx['trains']): void {
  if (!discs?.length) return
  const circles = hullOf(t).circles, reach = reachOf(hullOf(t))
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    const [fx, fz] = forward(t.heading)
    for (const d of discs) {
      if (Math.abs(d.x - t.x) > reach + d.r || Math.abs(d.z - t.z) > reach + d.r) continue
      for (const oc of circles) {
        const cx = t.x + fx * oc.off, cz = t.z + fz * oc.off, dx = cx - d.x, dz = cz - d.z, dist = Math.hypot(dx, dz), need = oc.r + d.r
        if (dist >= need) continue
        const nx = dist > 1e-6 ? dx / dist : -fx, nz = dist > 1e-6 ? dz / dist : -fz
        t.x += nx * (need - dist); t.z += nz * (need - dist)
        if ((t.vx - d.vx) * nx + (t.vz - d.vz) * nz < 0) { t.speed *= 0.5; t.vx *= 0.5; t.vz *= 0.5 }
        moved = true
        break
      }
    }
    if (!moved) break
  }
}

/** Q368: a trader whose hull touches a skiff or a runner is pushed half the overlap out of a skiff (its own step pushes the rest) and all of it out of a runner (a runner lies still at its pier), and loses the speed it had into it. */
function pushOutOfSmall(t: Trader, skiffs: TrafficCtx['skiffs'], runners: TrafficCtx['runners']): void {
  if (!skiffs?.length && !runners?.length) return
  pushOutOfList(t, skiffs, 0.5)
  pushOutOfList(t, runners, 1) // (a runner lies still at its pier and is never pushed by a trader: the trader gives way all the way)
}
function pushOutOfList(t: Trader, list: readonly (ShipPose & { hull?: HullKind; circles?: readonly { off: number; r: number }[] })[] | undefined, share: number): void {
  const circles = hullOf(t).circles, reach = reachOf(hullOf(t))
  {
    for (const k of list ?? []) {
      const kc = k.circles ?? HULLS[k.hull!].circles, kr = kc.reduce((m, c) => Math.max(m, Math.abs(c.off) + c.r), 0)
      if (Math.abs(k.x - t.x) > reach + kr || Math.abs(k.z - t.z) > reach + kr) continue
      const [kfx, kfz] = forward(k.heading)
      for (let pass = 0; pass < 2; pass++) {
        let moved = false
        const [fx, fz] = forward(t.heading)
        for (const oc of circles) {
          const cx = t.x + fx * oc.off, cz = t.z + fz * oc.off
          for (const c of kc) {
            const dx = cx - (k.x + kfx * c.off), dz = cz - (k.z + kfz * c.off), dist = Math.hypot(dx, dz), need = oc.r + c.r
            if (dist >= need) continue
            const nx = dist > 1e-6 ? dx / dist : -fx, nz = dist > 1e-6 ? dz / dist : -fz
            t.x += nx * (need - dist) * share; t.z += nz * (need - dist) * share
            if ((t.vx - k.vx) * nx + (t.vz - k.vz) * nz < 0) { t.speed *= 0.5; t.vx *= 0.5; t.vz *= 0.5 }
            moved = true
            break
          }
        }
        if (!moved) break
      }
    }
  }
}

/** Q443: a trader whose hull touches the player's real hull (the circles `ctx.player` gives) is pushed all the way out of it (the player is never moved by the traffic), and loses the speed it had into it. A player given as a bare point has no hull to touch. */
function pushOutOfPlayer(t: Trader, p: TrafficCtx['player']): void {
  if (!p?.circles || p.heading === undefined) return
  pushOutOfList(t, [{ x: p.x, z: p.z, heading: p.heading, vx: p.vx, vz: p.vz, circles: p.circles }], 1)
}

/** Is `t` coming in to a dock slot above the one `o` lies in, in the same village (so the two lie nose to tail on the berth line)? */
function neighbours(t: Trader, o: Trader, routes: readonly Route[]): boolean {
  if (o.behaviour !== 'berthed' || t.behaviour === 'berthed' || t.behaviour === 'departing' || t.dock <= o.dock) return false
  const rt = routes[t.route]!, ro = routes[o.route]!
  return rt.kind === 'trade' && ro.kind === 'trade' && destOf(rt, t.leg) === originOf(ro, o.leg)
}

/** Two ships never overlap: hull circles that touch are pushed apart, silently (the player is never pushed here; a berthed ship does not move). */
function separate(ships: readonly Trader[], routes: readonly Route[], moved: Trader[]): void {
  for (let i = 0; i < ships.length; i++)
    for (let j = i + 1; j < ships.length; j++) {
      const a = ships[i]!, b = ships[j]!
      if (a.behaviour === 'berthed' && b.behaviour === 'berthed') continue
      if (neighbours(a, b, routes) || neighbours(b, a, routes)) continue // (berths 15.5 m apart: a cargo ship's circles overlap its neighbour's by half a metre; the stop logic keeps the arriving ship at its slot)
      const reachAll = reachOf(hullOf(a)) + reachOf(hullOf(b))
      if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= reachAll * reachAll) continue
      const wa = a.behaviour === 'berthed' ? 0 : b.behaviour === 'berthed' ? 1 : 0.5
      for (let pass = 0; pass < 2; pass++)
        for (const ha of hullColliders(a, a.hull))
          for (const hb of hullColliders(b, b.hull)) {
            const dx = ha.x - hb.x, dz = ha.z - hb.z, d = Math.hypot(dx, dz), reach = ha.r + hb.r
            if (d >= reach) continue
            const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, pen = reach - d
            if (!moved.includes(a)) moved.push(a)
            if (!moved.includes(b)) moved.push(b)
            a.x += nx * pen * wa; a.z += nz * pen * wa
            b.x -= nx * pen * (1 - wa); b.z -= nz * pen * (1 - wa)
            ha.x += nx * pen * wa; ha.z += nz * pen * wa
            hb.x -= nx * pen * (1 - wa); hb.z -= nz * pen * (1 - wa)
          }
    }
}

/** Whether a ship is stepped in full this tick (each tick, with avoidance): within TUNING.traffic.fullRange of the player, or with no player. Farther away ships move in coarse lumps (Q818 S2: the view draws only the ones stepped in full, until Q819 smooths the far ones). */
export const steppedInFull = (t: { x: number; z: number }, player?: { x: number; z: number }): boolean => !player || Math.hypot(t.x - player.x, t.z - player.z) <= TUNING.traffic.fullRange

/** Advances every ship by `dt` (1/60 s): near the player (TUNING.traffic.fullRange) each tick with avoidance, farther away once every coarseTicks ticks along the route only. */
export function stepTraffic(tr: Traffic, ctx: TrafficCtx, dt: number): void {
  const T = TUNING.traffic
  tr.tick++
  for (const t of tr.ships) {
    const near = steppedInFull(t, ctx.player)
    if (near) stepOne(t, tr, ctx, dt, true)
    else if ((tr.tick + t.id) % T.coarseTicks === 0) stepOne(t, tr, ctx, dt * T.coarseTicks, false)
  }
  MOVED.length = 0
  separate(tr.ships, ctx.routes, MOVED)
  for (const t of MOVED) if (t.near.length && staticDepth(t) > 0.05) pushOut(t) // (Q316 #2: the push between two ships must not leave either inside a pier post or a palm: the statics win)
}
const MOVED: Trader[] = []

/** Length of the hull's model as drawn (m). */
export const shipLength = (hull: HullKind): number => MODEL_FOOTPRINTS[HULLS[hull].model]!.size[2] * HULLS[hull].scale

/** The pose with height, pitch and roll from the ground under the hull (`seed` for `heightAt`). */
export function placementAt(seed: number, p: ShipPose, hull: HullKind): ShipPlacement {
  const [fx, fz] = forward(p.heading), [rx, rz] = right(p.heading), h = HULLS[hull]
  const half = shipLength(hull) * 0.4, side = MODEL_FOOTPRINTS[h.model]!.size[0] * h.scale * 0.45
  const hb = heightAt(seed, p.x + fx * half, p.z + fz * half), hs = heightAt(seed, p.x - fx * half, p.z - fz * half)
  const hr = heightAt(seed, p.x + rx * side, p.z + rz * side), hl = heightAt(seed, p.x - rx * side, p.z - rz * side)
  const c = (v: number): number => Math.max(-0.35, Math.min(0.35, v))
  return { x: p.x, z: p.z, heading: p.heading, vx: p.vx, vz: p.vz, y: (hb + hs + hr + hl) / 4 - (h.sink ?? TUNING.ship.sink), pitch: c(Math.atan2(hb - hs, 2 * half)) * (h.tilt ?? 1), roll: c(Math.atan2(hl - hr, 2 * side)) * (h.tilt ?? 1) }
}

/** Q316: the solid circles of the liners lying at anchor (`berthed`; they never move while there): what a train steers round (`TrainCtx.anchored`, src/sim/trainWorld.ts). Fills and returns `out`. */
export function anchoredLiners(tr: { ships: readonly Trader[] }, routes: readonly Route[], out: Collider[] = []): Collider[] {
  out.length = 0
  for (const t of tr.ships) if (t.behaviour === 'berthed' && routes[t.route]?.kind === 'liner') for (const c of hullColliders(t, t.hull, false)) out.push(c)
  return out
}

/** The hull's circles as colliders (kind 'ship', carrying the ship's velocity), for the collision hash while it is near the player. `moving` false (the time is frozen) gives them no velocity: a static object. */
export function hullColliders(p: ShipPose, hull: HullKind, moving = true): Collider[] {
  const [fx, fz] = forward(p.heading), vx = moving ? p.vx : 0, vz = moving ? p.vz : 0
  return HULLS[hull].circles.map((c): Collider => ({ x: p.x + fx * c.off, z: p.z + fz * c.off, r: c.r, kind: 'ship', vx, vz }))
}

// --- Saving the ships in free sailing (src/mapStore.ts keeps the string) ---

export const trafficStorageKey = (seed: number): string => `shifting-sands:traffic:v2:seed${seed}`

/** Everything the saved positions depend on: a different seed, route set (trade and liner routes) or ship count means a different world, and the save is dropped. */
export const trafficKey = (seed: number, routes: readonly Route[], dormant?: (r: Route) => boolean, perRoute?: number): string =>
  `${seed}|${perRouteOf(perRoute)}|${routes.map((r) => `${r.kind === 'liner' ? 'L' : ''}${dormant?.(r) ? 'z' : ''}${r.from}-${r.to}:${Math.round(r.out.length)}/${Math.round(r.back.length)}`).join(',')}` // (a dormant route is marked 'z': a dock built or lost spawns the ships afresh)

/** Q338: is this trade route dormant (one of its villages has no built dock, so no trader can berth there)? Liners anchor offshore and never are. */
export const dormantRoute = (dockLevel: (vi: number) => number) => (r: Route): boolean => r.kind === 'trade' && (dockLevel(r.from) <= 0 || dockLevel(r.to) <= 0)

const r2 = (v: number): number => Math.round(v * 100) / 100

export function encodeTraffic(tr: Traffic, key: string): string {
  return JSON.stringify({ v: 2, key, ships: tr.ships.map((t) => [t.route, t.leg === 'out' ? 0 : 1, r2(t.along), r2(t.x), r2(t.z), r2(t.heading), r2(t.speed), BEHAVIOURS.indexOf(t.behaviour), r2(t.timer), HULL_KINDS.indexOf(t.hull)]) })
}

/** The ids `spawnTraffic` gives its ships, in its order: shipsPerRoute per trade route (a dormant route's ids are skipped, Q338), then two per liner route. A save lists its ships in this order. */
export function shipIds(routes: readonly Route[], dormant?: (r: Route) => boolean, perRoute?: number): number[] {
  const n = perRouteOf(perRoute), out: number[] = []
  let id = 0
  for (const r of routes) { if (r.kind === 'liner') continue; for (let j = 0; j < n; j++, id++) if (!dormant?.(r)) out.push(id) }
  for (const r of routes) { if (r.kind !== 'liner') continue; out.push(id++, id++) }
  return out
}

/** The saved ships, or undefined when the string is missing, unreadable, from another version, for another world or has another number of ships (the caller spawns afresh). `dormant` must be the one the save was spawned with (it is part of `key`): it gives the ships' ids. */
export function decodeTraffic(text: string | null, key: string, routes: readonly Route[], dormant?: (r: Route) => boolean, perRoute?: number): Traffic | undefined {
  if (!text) return undefined
  try {
    const d = JSON.parse(text) as { v?: unknown; key?: unknown; ships?: unknown }
    const ids = shipIds(routes, dormant, perRoute)
    if (d.v !== 2 || d.key !== key || !Array.isArray(d.ships) || d.ships.length !== ids.length) return undefined
    const ships: Trader[] = []
    for (const [i, e] of (d.ships as unknown[]).entries()) {
      const id = ids[i]!
      if (!Array.isArray(e) || e.length !== 10 || !e.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
      const [route, leg, along, x, z, heading, speed, beh, timer, hullIx] = e as number[]
      const r = routes[route!]
      if (!r || (leg !== 0 && leg !== 1) || !BEHAVIOURS[beh!] || !HULL_KINDS[hullIx!]) return undefined
      if ((HULLS[HULL_KINDS[hullIx!]!].role === 'liner') !== (r.kind === 'liner') || HULLS[HULL_KINDS[hullIx!]!].role === 'skiff' || HULLS[HULL_KINDS[hullIx!]!].role === 'ghost' || HULLS[HULL_KINDS[hullIx!]!].role === 'pirate' || HULLS[HULL_KINDS[hullIx!]!].role === 'player') return undefined // a hull that does not belong on this route: a changed table or a corrupt save
      const t = make(id, route!, leg === 0 ? 'out' : 'back', clamp(along!, 0, legOf(r, leg === 0 ? 'out' : 'back').length), r, HULL_KINDS[hullIx!]!)
      t.x = x!; t.z = z!; t.heading = t.chosen = heading!; t.speed = speed!; t.timer = timer!
      const [fx, fz] = forward(t.heading)
      t.vx = fx * t.speed; t.vz = fz * t.speed
      t.behaviour = BEHAVIOURS[beh!] === 'recovering' ? 'cruising' : BEHAVIOURS[beh!]!
      if (t.behaviour === 'berthed' && r.kind === 'trade') { // the dock slot it lies in: how far it is behind the leg's start (BERTH_GAP per slot)
        const l = legOf(r, t.leg), [dx, dz] = directionAt(l, 0)
        t.dock = clamp(Math.round(-((t.x - l.x[0]!) * dx + (t.z - l.z[0]!) * dz) / BERTH_GAP), 0, TRADE_DOCKS - 1)
      }
      ships.push(t)
    }
    return { ships, tick: 0 }
  } catch {
    return undefined
  }
}
