// Locking onto a moving train (Q312). Pure: no engine, no DOM; the game (src/main.ts) feeds it once per sim tick AFTER the trains were stepped and applies the pose it returns.
//   idle -> prompt (a car is in reach) -> holding (Interact held 2 s, only when the ship MATCHES the train) -> approach (cinematic) -> locked (the train menu; the world is FROZEN) -> undocking (cinematic) -> idle.
//   Q597, riding: locked -> (the menu's Ride) coupling (cinematic: along the train's side behind the car, then in line) -> riding (the boat is a car of the train; the world RUNS; Interact held 2 s leaves)
//   -> uncoupling (cinematic, out to the side) -> idle. While coupling / riding / uncoupling the frame is the train's RIDE SLOT (src/sim/trains.ts `slotFrame`), not the car's.
// Everything is worked out in the CAR'S FRAME: u along the car's direction of travel, w along its outward normal n = (-dz, dx) (the car's RIGHT: steering right turns a heading toward +n; it read 'left' until the Q644 review), psi = the ship's heading relative to the car's. The ship's world pose is
// the car's frame now composed with its relative pose, so a car that turns carries the ship round with it and the ship never needs the train's speed. APPROACH = an eased cubic Hermite path in that frame from where the
// ship is (its velocity relative to the car, rotation included, so there is no jump) to rest at `sideGap` m beside the car; it is checked ahead (every `sample` s, against the car's FUTURE frame) and every tick, and aborted
// ('The train pulled away', a cooldown) if the car jumps, the train sinks or something solid would be touched. LOCKED: nothing moves (world time is frozen by the game: timeFreeze menu flag), the pose is the same every tick.
// CATCHUP (Q639): beside a BUSY train a hold shows a short chase, runs the world (hidden: the lapse) until the train is free, then cuts to the approach's last seconds. UNDOCKING: out to the release gap in the same frame (the world runs again), then handed back at the train's speed with a little outward velocity. The ship is KINEMATIC from the approach's start to the hand-back.
import { carDiscs, carFrame, carHalfWidth, carOffsets, futureCarFrame, futureSlotFrame, slotFrame, trainSpeed, waveOffRunners, type CarFrame, type TrainsState } from './trains.ts'
import { hullAt } from './autodock.ts'
import { menuStep, stepBars, type MenuInput } from './dockFlow.ts'
import { trainFirstEnabled, type TrainRow } from './trainMenu.ts'
import { CONSISTS } from './trains.ts'
import { TUNING } from './tuning.ts'

export type TrainDockPhase = 'idle' | 'prompt' | 'holding' | 'approach' | 'locked' | 'undocking' | 'coupling' | 'riding' | 'uncoupling' | 'catchup'
export type TrainOfferState = 'ok' | 'match' | 'side' | 'busy'
/** Q639: why a train is busy: a runner is booked on that train and side, the other train is near, or the debug time freeze (the cars stand still: nothing to catch up with). */
export type BusyWhy = 'runner' | 'other' | 'frozen'
export interface TrainOffer { train: number; car: number; side: 1 | -1; /** Metres to the side of the car's line. */ dist: number; u: number; w: number; state: TrainOfferState; /** Why, when state is 'busy' (Q639). */ why?: BusyWhy }
export type AbortWhy = 'sink' | 'jump' | 'hit' | 'other'
export interface Pose { x: number; z: number; heading: number }
export interface TrainPose extends Pose { vx: number; vz: number }
/** The ship in a car's frame: along, across (toward the car's left), heading relative to the car's. */
export interface Rel { u: number; w: number; psi: number }
/** A path in the car's frame: from `from` (velocity vFrom) to `to` (velocity vTo) in T s, the heading easing from `from.psi` to `to.psi`; `wMin` = the least |w| it may have. */
export interface RelPath { from: Rel; vFrom: [number, number]; to: Rel; vTo: [number, number]; T: number; wMin: number }

export interface TrainDockState {
  phase: TrainDockPhase
  /** The offered / chosen train, car and side (+1 = the car's right, +n; valid from 'prompt' on). */
  train: number
  car: number
  side: 1 | -1
  /** Seconds Interact has been held (holding). */
  hold: number
  /** A failed start or the end of a lock needs the button released before another try. */
  latch: boolean
  /** Seconds until the next offer after an abort or an undock. */
  cooldown: number
  /** Seconds into the running cinematic, its path, the ship's world place last tick (for the velocity), the car's place last tick (for the jump check), the release gap of this undock, the tick counter. */
  t: number
  path?: RelPath
  prev?: { x: number; z: number }
  /** The velocity of the last pose handed out (a hand-back after an abort goes on at it). */
  v?: { vx: number; vz: number }
  lastCar?: { x: number; z: number }
  gap: number
  tick: number
  bars: number
  menu: { sel: number }
  /** Q597: the boat rides in the train (coupling .. uncoupling): where ('end'; 'behind' a car comes with slice 2), the second leg of the coupling path (in line) and the ship's origin's place along the slot (u: the hull's middle sits on the slot's middle). */
  slot?: 'end' | 'behind'
  next?: RelPath
  centre?: number
  /** Q597: the coupling's seconds done in its earlier leg and its whole length (the camera's progress runs over both legs). */
  span?: { before: number; total: number }
  /** Q639: the hold that is running started on a busy train (it follows the offer's car and side; at its end the catch-up begins, or today's approach when the train has become free). */
  holdCatch?: boolean
  /** Q639: the catch-up: the chase path (car frame), the world seconds lapsed so far, the cap's wave-off done, Skip pressed. */
  catch?: { chase: RelPath; lapse: number; forced: boolean; skip: boolean; /** The train is free but the approach cannot be planned yet (a runner that just finished its transfer is still leaving the place beside the car): wait, the world still running, and try again. */ wait?: boolean; /** The last pose that was clear (a hit after a lapse hands the ship back there when the release gap is not clear either). */ safe?: Pose }
}
export const newTrainDock = (): TrainDockState => ({ phase: 'idle', train: -1, car: -1, side: 1, hold: 0, latch: false, cooldown: 0, t: 0, gap: 0, tick: 0, bars: 0, menu: { sel: 0 } })

export const trainKinematic = (s: TrainDockState): boolean => s.phase === 'approach' || s.phase === 'locked' || s.phase === 'undocking' || s.phase === 'coupling' || s.phase === 'riding' || s.phase === 'uncoupling' || s.phase === 'catchup'
export const trainCinematic = (s: TrainDockState): boolean => s.phase === 'approach' || s.phase === 'catchup' || s.phase === 'undocking' || s.phase === 'coupling' || s.phase === 'uncoupling'
/** Q597: the boat rides along as a car of the train (the world runs, the player looks round; holding Interact leaves). */
export const trainRiding = (s: TrainDockState): boolean => s.phase === 'riding'
/** The world holds still: the train menu is up. */
/** Q639: the hidden lapse is running: the chase is over, the world is being run (by the game, `TrainDockInput.lapse`) until the train is free. */
export const trainLapsing = (s: TrainDockState): boolean => s.phase === 'catchup' && !!s.catch && s.t >= TUNING.trainDock.catchShow
/** Q639: the black of the hidden lapse, one tick: it fades in over `catchFade` s, ending when the chase does (so the lapse's first frames are never seen), and out again after the cut, an abort or a give-up (the phase is no longer 'catchup'). */
export function catchBlackStep(black: number, s: TrainDockState, dt: number): number {
  const K = TUNING.trainDock, up = s.phase === 'catchup' && s.t >= K.catchShow - K.catchFade
  return Math.max(0, Math.min(1, black + (up ? 1 : -1) * dt / Math.max(1e-3, K.catchFade)))
}
export const trainFrozen = (s: TrainDockState): boolean => s.phase === 'locked'

/** Any phase -> idle at once (a scene change, a reset, a teleport): the ship stays where it is. */
export function abortTrainDock(s: TrainDockState, st?: TrainsState): void {
  if (s.slot && st?.trains[s.train]) st.trains[s.train]!.ride = undefined // (Q597: no phantom slot left in the train)
  s.slot = undefined; s.next = undefined; s.centre = undefined; s.span = undefined; s.catch = undefined; s.holdCatch = undefined
  s.phase = 'idle'; s.train = s.car = -1; s.hold = 0; s.latch = false; s.cooldown = 0; s.t = 0; s.path = undefined; s.prev = undefined; s.v = undefined; s.lastCar = undefined; s.bars = 0; s.menu.sel = 0
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const smooth = (x: number): number => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }

// ---------- the frame ----------

/** The ship's pose in the car's frame. */
export function relOf(f: CarFrame, p: Pose): Rel {
  const ax = p.x - f.x, az = p.z - f.z
  return { u: ax * f.dx + az * f.dz, w: -ax * f.dz + az * f.dx, psi: wrap(p.heading - f.h) }
}
/** The world pose of a relative pose in the car's frame. */
export function toWorld(f: CarFrame, r: Rel): Pose {
  return { x: f.x + f.dx * r.u - f.dz * r.w, z: f.z + f.dz * r.u + f.dx * r.w, heading: wrap(f.h + r.psi) }
}
/** The ship's velocity relative to the car's frame (the frame moves at `speed` along the car (the train's speed now, Q650) and turns at `omega` x speed / cruise rad/s (`omega` = the train's turn rate at cruise): a point at (u, w) in it moves at that rate x (w f - u n) as well): [along, across]. */
export function relVelocity(f: CarFrame, r: Rel, v: { vx: number; vz: number }, omega: number, speed = TUNING.trains.cruise): [number, number] {
  const w = omega * speed / TUNING.trains.cruise
  return [v.vx * f.dx + v.vz * f.dz - speed - w * r.w, -v.vx * f.dz + v.vz * f.dx + w * r.u]
}
/** The start of a path in the car's frame: where the ship is and its velocity relative to the car. */
export function relativeStart(f: CarFrame, ship: Pose & { vx: number; vz: number }, omega: number, speed = TUNING.trains.cruise): { rel: Rel; v: [number, number] } {
  const rel = relOf(f, ship)
  return { rel, v: relVelocity(f, rel, ship, omega, speed) }
}

/** The relative pose `t` s into a path: a cubic Hermite in (u, w) (the start velocity is the ship's, the end one is `vTo`), the heading easing a little ahead of it, |w| never below `wMin`. */
export function relAt(p: RelPath, t: number): Rel {
  const s = Math.max(0, Math.min(1, t / p.T)), s2 = s * s, s3 = s2 * s
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2
  const u = h00 * p.from.u + h10 * p.T * p.vFrom[0] + h01 * p.to.u + h11 * p.T * p.vTo[0]
  let w = h00 * p.from.w + h10 * p.T * p.vFrom[1] + h01 * p.to.w + h11 * p.T * p.vTo[1]
  const sg = Math.sign(p.to.w || p.from.w) || 1
  if (w * sg < p.wMin) w = sg * p.wMin
  const e = smooth(Math.min(1, s * 1.6))
  return { u, w, psi: p.from.psi + (p.to.psi - p.from.psi) * e }
}

/** The widest hull's half width (m) among car `ci` and its neighbours: the ship lies beside a car, but its ten metres of hull reach over the cars next to it. */
function widest(kind: 'passenger' | 'cargo', ci: number): number {
  const cs = CONSISTS[kind]
  let hw = 0
  for (let i = Math.max(0, ci - 1); i <= Math.min(cs.length - 1, ci + 1); i++) hw = Math.max(hw, carHalfWidth(cs[i]!))
  return hw
}
/** How far (m) from the car's line the ship lies alongside: the widest hull beside it + the ship's half width and a clear gap (TUNING.trainDock.sideClear), at least `sideGap`. */
export function sideGapFor(st: TrainsState, train: number, car: number): number {
  const K = TUNING.trainDock
  return Math.max(K.sideGap, widest(st.trains[train]!.kind, car) + K.sideClear)
}

/** The gap to hand the ship back at: `releaseGap`, `releaseGapTurning` when the train will curve toward the ship's side in the seconds after the hand-back (the car's heading in the undock time + 3 s against now; a positive turn of the heading is toward -n). */
export function releaseGapFor(st: TrainsState, train: number, car: number, side: 1 | -1): number {
  const K = TUNING.trainDock, t = st.trains[train]!, f0 = carFrame(t, car), f1 = futureCarFrame(t, car, K.undockSeconds + 3)
  return -side * wrap(f1.h - f0.h) > 0.25 ? K.releaseGapTurning : K.releaseGap
}

// ---------- the offer ----------

/** The car (of either train) the ship could come alongside, the side it is on and why it can or cannot (the nearest car within `offerRange` m, those inside the ahead / behind window first). 'busy' > 'match' > 'side' > 'ok'. */
/** Q639: is the car busy on that side, and why (a runner is booked on the train and side: it is out to the train or transferring; the other train is within `otherTrainRange` m of the car; `frozen` = the debug time freeze: the cars stand still, the lock-on assumes they cruise)? Precedence: frozen, runner, other. */
export function trainBusy(st: TrainsState, train: number, car: number, side: 1 | -1, frozen = false): BusyWhy | undefined {
  const K = TUNING.trainDock
  if (frozen) return 'frozen'
  if (st.runners.some((r) => (r.ph === 2 || r.ph === 3) && r.btr === train && r.sd === side)) return 'runner'
  const t = st.trains[train], other = st.trains[1 - train]
  if (!t || !other || other.sink >= 0.3) return undefined
  const f = carFrame(t, car)
  return carOffsets(other.kind).some((_c, i) => { const g = carFrame(other, i); return Math.hypot(g.x - f.x, g.z - f.z) < K.otherTrainRange }) ? 'other' : undefined
}
/** Q639: a busy offer worth a catch-up (not under the debug freeze: waiting for it to pass stays). */
export const canCatch = (o: TrainOffer | undefined): boolean => o?.state === 'busy' && o.why !== 'frozen'
/** Q639: is the scene still waiting for the train to be free? Once the cap forced it (the runner out to the train turned home) only a runner already transferring people (phase 3: never interrupted) keeps it busy, the other train no longer does. */
export function trainCatchBusy(s: TrainDockState, st: TrainsState): boolean {
  if (!s.catch || s.train < 0) return false
  return trainCatchHeld(s, st) || (!!s.catch.wait && catchCrowded(s, st))
}
/** Q639: a runner within `catchRunnerClear` m of the lock place on the boat's side of the car (a runner that just finished its transfer leaves at up to 24 m/s along the very side the boat comes in on: the cut waits until it is gone; a runner on the other side, or far off, does not count). */
export function catchCrowded(s: TrainDockState, st: TrainsState): boolean {
  const t = st.trains[s.train]
  if (!t || s.car < 0) return false
  const f = carFrame(t, s.car)
  return st.runners.some((q) => { const r = relOf(f, { x: q.x, z: q.z, heading: q.heading }); return r.w * s.side > -1 && Math.hypot(r.u, r.w - s.side * s.gap) < TUNING.trainDock.catchRunnerClear })
}
/** Q639: should the game's lapse stop now? `extra` = the world seconds it has run already this frame (not yet in `catch.lapse`). Stops when the scene no longer waits, and at the cap `catchMax` (the scene gives up at its next step): the total never passes it by more than a tick. */
export function trainCatchLapseDone(s: TrainDockState, st: TrainsState, extra: number): boolean {
  return !trainCatchBusy(s, st) || (s.catch?.lapse ?? 0) + extra >= TUNING.trainDock.catchMax
}
/** Q639: the train itself is still busy (a runner transferring when the cap forced it; otherwise any busy cause). */
function trainCatchHeld(s: TrainDockState, st: TrainsState): boolean {
  if (!s.catch) return false
  if (s.catch.forced) return st.runners.some((r) => r.ph === 3 && r.btr === s.train && r.sd === s.side)
  return trainBusy(st, s.train, s.car, s.side) !== undefined
}

export function trainOffer(st: TrainsState, ship: Pose & { vx: number; vz: number }, frozen = false): TrainOffer | undefined {
  const K = TUNING.trainDock
  let best: (TrainOffer & { score: number }) | undefined
  for (let ti = 0; ti < st.trains.length; ti++) {
    const t = st.trains[ti]!
    if (t.sink > 0.3 || Math.hypot(t.x - ship.x, t.z - ship.z) > 400) continue
    for (let ci = 0; ci < carOffsets(t.kind).length; ci++) {
      const f = carFrame(t, ci), r = relOf(f, ship), d = Math.hypot(r.u, r.w)
      if (d > K.offerRange) continue
      const inWindow = r.u <= K.aheadAllow && r.u >= -K.behindAllow && Math.abs(r.w) >= K.minSide
      const score = d + (inWindow ? 0 : 1000)
      if (best && score >= best.score) continue
      best = { train: ti, car: ci, side: r.w >= 0 ? 1 : -1, dist: Math.abs(r.w), u: r.u, w: r.w, state: inWindow ? 'ok' : 'side', score }
    }
  }
  if (!best) return undefined
  const { score: _s, ...o } = best
  const t = st.trains[o.train]!, f = carFrame(t, o.car), cruise = trainSpeed(t) // (Q650: the train's speed NOW: a slowed train is matched at its slower speed)
  const why = trainBusy(st, o.train, o.car, o.side, frozen)
  if (why) { o.state = 'busy'; o.why = why }
  else if (Math.abs(Math.hypot(ship.vx, ship.vz) - cruise) > K.matchSpeed || Math.abs(wrap(ship.heading - f.h)) > K.matchAngle) o.state = 'match'
  return o
}

// ---------- paths ----------

/** The approach path from the ship's pose now to rest at the side gap, or undefined when `clearAt` says a pose along it (against the car's future frame, every `sample` s) would touch something. */
export function planApproach(st: TrainsState, train: number, car: number, side: 1 | -1, ship: Pose & { vx: number; vz: number }, clearAt: (p: Pose) => boolean = () => true): RelPath | undefined {
  const K = TUNING.trainDock, t = st.trains[train]!, f = carFrame(t, car), { rel, v } = relativeStart(f, ship, t.omega, trainSpeed(t)), gap = sideGapFor(st, train, car)
  const to: Rel = { u: 0, w: side * gap, psi: 0 }
  const dist = Math.hypot(rel.u - to.u, rel.w - to.w), T = Math.max(K.approachMin, Math.min(K.approachMax, dist / K.approachRate))
  const path: RelPath = { from: rel, vFrom: v, to, vTo: [0, 0], T, wMin: Math.min(Math.abs(rel.w), gap) }
  if (hullHitsTrains(st, train, car, ship)) return undefined // (a start the running cinematic would abort on its first tick: no room, said up front)
  return predictClear(st, train, car, path, 0, clearAt) ? path : undefined
}
/** The undock path: from the lock (u 0, |w| = gap) out to the release gap, outward `releaseOut` m/s at its end, the bow turned away by `releaseYaw` (a positive turn of the heading is toward -n, so away from the ship's side is -side). */
export function undockPath(gap: number, side: 1 | -1, release: number): RelPath {
  const K = TUNING.trainDock
  return { from: { u: 0, w: side * gap, psi: 0 }, vFrom: [0, 0], to: { u: 0, w: side * release, psi: -side * K.releaseYaw }, vTo: [0, side * K.releaseOut], T: K.undockSeconds, wMin: gap }
}

/** Is the ship's pose clear all along `path` from time `from` to its end, with the car at its predicted frame (`futureCarFrame`, every `sample` s)? */
export function predictClear(st: TrainsState, train: number, car: number, path: RelPath, from: number, clearAt: (p: Pose) => boolean, slot = false): boolean {
  const t = st.trains[train]!, K = TUNING.trainDock
  for (let tau = 0; tau <= path.T - from + 1e-9; tau += K.sample) {
    const f = slot ? (tau === 0 ? slotFrame(t) : futureSlotFrame(t, tau)) : tau === 0 ? carFrame(t, car) : futureCarFrame(t, car, tau) // (Q597: `slot` = in the ride slot's frame)
    if (!f) return false
    if (!clearAt(toWorld(f, relAt(path, from + tau)))) return false
  }
  return true
}

/** Does the ship's hull at `p` touch a car of the train (the target car and its neighbours: the ship's length reaches over them), or come within `otherTrainHit` m of the other train's cars? */
function hullHitsTrains(st: TrainsState, train: number, car: number, p: Pose): AbortWhy | undefined {
  const K = TUNING.trainDock, C = TUNING.collision, own = st.trains[train]!, other = st.trains[1 - train], circles = hullAt(p)
  for (let i = Math.max(0, car - 1); i <= Math.min(carOffsets(own.kind).length - 1, car + 1); i++)
    for (const [dx, dz, r] of carDiscs(own, i)) for (const [cx, cz] of circles) if (Math.hypot(cx - dx, cz - dz) < C.hullRadius + r + 0.1) return 'hit'
  if (other && other.sink < 0.3 && Math.hypot(other.x - p.x, other.z - p.z) < 200)
    for (let i = 0; i < carOffsets(other.kind).length; i++) for (const [dx, dz, r] of carDiscs(other, i)) for (const [cx, cz] of circles) if (Math.hypot(cx - dx, cz - dz) < C.hullRadius + r + K.otherTrainHit) return 'other'
  return undefined
}

/** Q597: does the hull at `p` come within `otherTrainHit` m of the OTHER train's cars (its own train carries it)? */
function hitsOtherTrain(st: TrainsState, train: number, p: Pose): boolean {
  const K = TUNING.trainDock, C = TUNING.collision, other = st.trains[1 - train], circles = hullAt(p)
  if (!other || other.sink >= 0.3 || Math.hypot(other.x - p.x, other.z - p.z) > 200) return false
  for (let i = 0; i < carOffsets(other.kind).length; i++) for (const [dx, dz, r] of carDiscs(other, i)) for (const [cx, cz] of circles) if (Math.hypot(cx - dx, cz - dz) < C.hullRadius + r + K.otherTrainHit) return true
  return false
}
/** Q597: the boat's length and the place of the ship's origin along it (the hull's middle is at `centre` m ahead of the origin), from its hull circles' offsets along the heading and their radius. */
export function boatFit(offs: readonly number[], radius: number): { len: number; centre: number } {
  const lo = Math.min(...offs), hi = Math.max(...offs)
  return { len: hi - lo + 2 * radius, centre: (hi + lo) / 2 }
}

/** Q597: couples the boat (locked beside car `s.car`) into the train at its END: the slot opens behind the last car, and the coupling cinematic takes the boat along the side to behind the last car, then in line.
 *  `boat` = its length, half width and the origin's offset (boatFit). Undefined (nothing changes) when the path is not clear. */
export function beginCouple(s: TrainDockState, st: TrainsState, boat: { len: number; hw: number; centre: number }, ship: Pose, clearAt: (p: Pose) => boolean = () => true): TrainDockEvent | undefined {
  const t = st.trains[s.train]
  if (s.phase !== 'locked' || !t) return undefined
  const last = carOffsets(t.kind).length - 1, R = TUNING.trainRide
  t.ride = { after: last, len: boat.len, hw: boat.hw, open: 1, want: 1 } // (at the end nothing has to make room: open at once)
  const f = slotFrame(t)!, side = s.side, gap = Math.max(s.gap || 0, sideGapFor(st, s.train, last)), u = -boat.centre
  // the coupling starts BESIDE THE LAST CAR (the boat jumps there along the train's side, under a camera cut, unless it already lies there: a long trip along the cars would only be waiting, and a straight line in the slot's frame would cut across a curving train), then runs along the side to behind it and in line
  const lc = carFrame(t, last), from: Rel = { u: relOf(f, { x: lc.x, z: lc.z, heading: lc.h }).u, w: side * gap, psi: 0 }
  const leg1: RelPath = { from, vFrom: [0, 0], to: { u, w: side * gap, psi: 0 }, vTo: [0, 0], T: Math.max(1.5, Math.abs(from.u - u) / R.coupleRate), wMin: 0 }
  const leg2: RelPath = { from: { u, w: side * gap, psi: 0 }, vFrom: [0, 0], to: { u, w: 0, psi: 0 }, vTo: [0, 0], T: R.inSeconds, wMin: 0 }
  if (!predictClear(st, s.train, s.car, leg1, 0, clearAt, true)) { t.ride = undefined; return undefined }
  s.slot = 'end'; s.centre = boat.centre; s.gap = gap; s.phase = 'coupling'; s.path = leg1; s.next = leg2; s.span = { before: 0, total: leg1.T + leg2.T }; s.t = 0; s.v = undefined; s.lastCar = undefined; s.hold = 0; s.latch = true // (latched: the Cross that chose Ride is still down)
  const p = toWorld(f, from), moved = Math.hypot(p.x - ship.x, p.z - ship.z) > 1
  s.prev = { x: p.x, z: p.z }
  return moved ? { type: 'coupleStart', jumped: p } : { type: 'coupleStart' }
}
/** Q597 (Pavel 2026-11-22: "a reload should put me back to riding in the same car"; a scene that starts riding): puts the boat straight into the ride at the END of train `train`, coming in on `side`: no menu, no coupling scene, no world check (a riding boat is never checked against the world).
 *  Returns its pose, or undefined (nothing changes) when the train is missing or sinking. Latched: a button still held does not start the leave. */
export function resumeRide(s: TrainDockState, st: TrainsState, train: number, side: 1 | -1, boat: { len: number; hw: number; centre: number }): TrainPose | undefined {
  const t = st.trains[train]
  if (!t || t.sink > 0 || t.sinkDir !== 0) return undefined
  const last = carOffsets(t.kind).length - 1, c = trainSpeed(t)
  t.ride = { after: last, len: boat.len, hw: boat.hw, open: 1, want: 1, on: true }
  s.train = train; s.car = last; s.side = side; s.slot = 'end'; s.centre = boat.centre; s.gap = sideGapFor(st, train, last); s.phase = 'riding'; s.path = undefined; s.next = undefined; s.span = undefined; s.t = 0; s.hold = 0; s.latch = true; s.bars = 0; s.v = undefined
  const f = slotFrame(t)!, p = toWorld(f, { u: -boat.centre, w: 0, psi: 0 })
  s.prev = { x: p.x, z: p.z }; s.lastCar = { x: f.x, z: f.z }
  return { ...p, vx: f.dx * c, vz: f.dz * c }
}
/** Q640 (the main menu's Ride a train): puts the boat into the ride at the end of `train`, wherever the boat was; when the state was already riding ANOTHER train (a reload resumed it before the menu), that train's ride (its open gap and ropes) is cleared first. Undefined (nothing changes) when the train cannot take it. */
export function switchRide(s: TrainDockState, st: TrainsState, train: number, side: 1 | -1, boat: { len: number; hw: number; centre: number }): TrainPose | undefined {
  const t = st.trains[train]
  if (!t || t.sink > 0 || t.sinkDir !== 0) return undefined
  if (s.phase === 'riding' && s.train !== train) { const old = st.trains[s.train]; if (old) old.ride = undefined }
  return resumeRide(s, st, train, side, boat)
}
/** Q644 (Pavel 2026-11-23: "if the player holds the move stick to the side, detach to that side ... and if the stick isn't being held, pick a side to detach towards, maybe the side that puts the boat further away from the train?"):
 *  the side the boat leaves the ride at the END toward. `steer` = the move stick's steering axis when the leave hold completes (-1 left .. 1 right, the boat's own left / right, the way the stick steers it; the boat
 *  faces along the train there): past `TUNING.trainDock.leaveSteer` that side (steering right turns the heading toward +n, so right = +1). Else the side the train is NOT about to curve toward (its heading over the
 *  uncoupling + 3 s, as `releaseGapFor` looks; a positive turn of the heading is toward -n, so it then leaves on +n): the train swings away from the boat. On straight track (under `leaveCurve` rad) the side it came in on. */
export function uncoupleSide(s: TrainDockState, st: TrainsState, steer = 0): 1 | -1 {
  const K = TUNING.trainDock
  if (Math.abs(steer) >= K.leaveSteer) return steer > 0 ? 1 : -1
  const t = st.trains[s.train], f0 = t ? slotFrame(t) : undefined, f1 = t ? futureSlotFrame(t, K.undockSeconds + 3) : undefined
  if (!f0 || !f1) return s.side
  const dh = wrap(f1.h - f0.h)
  return Math.abs(dh) < K.leaveCurve ? s.side : dh > 0 ? 1 : -1
}
/** Q597: starts the uncoupling (holding Interact while riding; the screenshot hook): out to `uncoupleSide` (Q644: the stick's side, else away from the coming curve, else the side the boat came in on), or the other side when that one is not clear. */
export function beginUncouple(s: TrainDockState, st: TrainsState, clearAt: (p: Pose) => boolean = () => true, steer = 0): TrainDockEvent | undefined {
  if (s.phase !== 'riding' || !s.slot) return undefined
  const K = TUNING.trainDock, u = -(s.centre ?? 0)
  const pathFor = (side: 1 | -1): RelPath => ({ from: { u, w: 0, psi: 0 }, vFrom: [0, 0], to: { u, w: side * K.releaseGap, psi: -side * K.releaseYaw }, vTo: [0, side * K.releaseOut], T: K.undockSeconds, wMin: 0 })
  let side = uncoupleSide(s, st, steer), path = pathFor(side)
  if (!predictClear(st, s.train, s.car, path, 0, clearAt, true)) { const o = (-side) as 1 | -1, p2 = pathFor(o); if (predictClear(st, s.train, s.car, p2, 0, clearAt, true)) { side = o; path = p2 } }
  const rd = st.trains[s.train]?.ride; if (rd) rd.on = false // (the ropes are cast off)
  s.side = side; s.path = path; s.next = undefined; s.span = undefined; s.t = 0; s.phase = 'uncoupling'; s.prev = undefined; s.v = undefined; s.lastCar = undefined; s.hold = 0
  return { type: 'uncoupleStart' }
}

// ---------- the state machine ----------

export interface TrainDockInput {
  offer: TrainOffer | undefined
  /** Interact held (pad Cross, E / Enter, the touch TRAIN button), play mode only. */
  holdDown: boolean
  /** A boarding or landing walk, or the village dock flow, is in progress: no new hold. */
  busy: boolean
  skip: boolean
  menu: MenuInput
  rows: readonly TrainRow[]
  trains: TrainsState
  /** Is the ship's hull clear of every static solid and other ship (not the trains) at this pose? Omitted: always clear. */
  clearAt?: (p: Pose) => boolean
  ship: Pose & { vx: number; vz: number }
  dt: number
  /** Q639: the world seconds the game ran ahead this frame (the hidden lapse of a catch-up; 0 otherwise). */
  lapse?: number
  /** Q644: the move stick's steering axis (-1 left .. 1 right): read when the leave hold completes, it picks the side the boat leaves the ride toward (`uncoupleSide`). */
  steer?: number
}
export type TrainDockEvent =
  | { type: 'holdStart' } | { type: 'holdCancel' } | { type: 'planFail' }
  | { type: 'approachStart'; train: number; car: number; jumped?: Pose; /** Q639: the approach that follows a catch-up (the camera is already on the train's side: it cuts to the closing shot). */ fromCatch?: boolean }
  /** Q639: the catch-up began (the chase), and the one that gave up (the train stayed busy: the ship goes on at the train's velocity). */
  | { type: 'catchStart'; train: number; car: number } | { type: 'catchGiveUp'; vx: number; vz: number }
  | { type: 'locked'; train: number; car: number }
  | { type: 'row'; row: TrainRow['id'] }
  | { type: 'undockStart' } | { type: 'undocked'; vx: number; vz: number }
  | { type: 'skipped' } | { type: 'aborted'; why: AbortWhy; vx: number; vz: number; /** The train it was (Q597 review: the right message when it sank). */ train?: number }
  /** Q597: the coupling began / the boat is in the train / the leave hold started or was let go / the uncoupling began / the ride ended against the player's will (the train sank or jumped: the boat is left where it is, at rest). */
  | { type: 'coupleStart'; jumped?: Pose } | { type: 'coupled' } | { type: 'leaveStart' } | { type: 'leaveCancel' } | { type: 'uncoupleStart' } | { type: 'rideEnded'; why: AbortWhy }

/** Puts the ship straight into the locked state at car `car` of train `train` on `side` (a scene that starts at the train menu, the screenshot hook): returns the pose. */
export function lockAt(s: TrainDockState, st: TrainsState, train: number, car: number, side: 1 | -1, rows: readonly TrainRow[]): TrainPose {
  s.train = train; s.car = car; s.side = side; s.hold = 0; s.phase = 'locked'; s.path = undefined; s.t = 0; s.bars = 0; s.menu.sel = trainFirstEnabled(rows)
  s.gap = sideGapFor(st, train, car)
  const p = toWorld(carFrame(st.trains[train]!, car), { u: 0, w: side * s.gap, psi: 0 })
  s.prev = { x: p.x, z: p.z }
  return { ...p, vx: 0, vz: 0 }
}

/** The pose to save: the ship at the release gap beside the car at the train's speed (a reload never lands in the cinematic or the menu; the flow is not saved), or undefined when no lock is on. */
export function trainSavePose(s: TrainDockState, st: TrainsState): TrainPose | undefined {
  if (!trainKinematic(s) || !st.trains[s.train]) return undefined
  const f = (s.slot ? slotFrame(st.trains[s.train]!) : undefined) ?? carFrame(st.trains[s.train]!, s.car), p = toWorld(f, { u: 0, w: s.side * TUNING.trainDock.releaseGap, psi: 0 }), c = trainSpeed(st.trains[s.train]!)
  return { ...p, vx: f.dx * c, vz: f.dz * c }
}

/** Starts the undocking (the menu's Undock row; the screenshot hook): the cinematic out along the car's frame to the release gap. */
export function beginUndock(s: TrainDockState, st: TrainsState): TrainDockEvent {
  s.gap = s.gap || sideGapFor(st, s.train, s.car)
  s.path = undockPath(s.gap, s.side, releaseGapFor(st, s.train, s.car, s.side)); s.t = 0; s.phase = 'undocking'; s.prev = undefined; s.v = undefined; s.lastCar = undefined; s.menu.sel = 0
  return { type: 'undockStart' }
}

/** Where an approach of `T` s starts: only its last TUNING.cine.last seconds are shown (the ship jumps there in the car's frame; the whole path was checked clear). */
const lastStart = (T: number): number => Math.max(0, T - TUNING.cine.last)
/** The approach start event; a late start (lastStart) carries the world pose the ship jumps to (the game applies it under a camera cut, a declared relocation), and `prev` is set to it, so the first tick's velocity is the train's plus the path's, not the jump (an abort before then hands the ship back at its own velocity). */
function approachEvent(s: TrainDockState, st: TrainsState, ship: { vx: number; vz: number }, always = false): TrainDockEvent {
  if ((!(s.t > 0) && !always) || !s.path) return { type: 'approachStart', train: s.train, car: s.car }
  const p = toWorld(carFrame(st.trains[s.train]!, s.car), relAt(s.path, s.t))
  s.prev = { x: p.x, z: p.z }; s.v = { vx: ship.vx, vz: ship.vz } // (the ship is put at p this tick: the next tick's velocity is measured from there)
  return { type: 'approachStart', train: s.train, car: s.car, jumped: p }
}

/** Q639 (Pavel 2026-11-23: "maybe show us following the train from the current point, then camera cut to pulling up closer, and then the conversation menu"): starts the catch-up beside a BUSY train: the chase path in the car's frame from where the ship is to a place `catchOut`..`catchOutMax` m beyond the side gap, at least `catchBack` m behind the car's middle ("following"), at most `catchFarBack`, in `catchShow` s. Undefined (nothing changes) when the train is gone or sinking. */
export function beginCatch(s: TrainDockState, st: TrainsState, train: number, car: number, side: 1 | -1, ship: Pose & { vx: number; vz: number }): TrainDockEvent | undefined {
  const t = st.trains[train], K = TUNING.trainDock
  if (!t || t.sink > 0 || t.sinkDir !== 0) return undefined
  const f = carFrame(t, car), { rel, v } = relativeStart(f, ship, t.omega, trainSpeed(t)), gap = sideGapFor(st, train, car), clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x))
  // (a runner booked on this train and side sails in a lane `trains.side` m out and keeps station there: the carried boat stays OUTSIDE it, `lane` = the lane + the runner's and the ship's half widths + a clear gap, or it would be steered round / pushed out of, and the pose would not be clear once the runner is alongside)
  const booked = st.runners.some((r) => (r.ph === 2 || r.ph === 3) && r.btr === train && r.sd === side), lane = TUNING.trains.side + 2 * TUNING.collision.hullRadius + K.catchLaneClear
  const to: Rel = { u: clamp(Math.min(rel.u, -K.catchBack), -K.catchFarBack, K.aheadAllow), w: side * Math.max(clamp(Math.abs(rel.w), gap + K.catchOut, gap + K.catchOutMax), booked ? lane : 0), psi: 0 }
  const chase: RelPath = { from: rel, vFrom: v, to, vTo: [0, 0], T: K.catchShow, wMin: Math.min(Math.abs(rel.w), gap) }
  s.train = train; s.car = car; s.side = side; s.gap = gap; s.phase = 'catchup'; s.t = 0; s.catch = { chase, lapse: 0, forced: false, skip: false }
  s.path = undefined; s.prev = undefined; s.v = undefined; s.lastCar = undefined; s.hold = 0; s.holdCatch = false
  return { type: 'catchStart', train, car }
}

/** Starts the approach at once (the hold is skipped; the screenshot hook): the path from the ship's pose now, or undefined when it is not clear. */
export function beginApproach(s: TrainDockState, st: TrainsState, train: number, car: number, side: 1 | -1, ship: Pose & { vx: number; vz: number }, clearAt: (p: Pose) => boolean = () => true): TrainDockEvent | undefined {
  const path = planApproach(st, train, car, side, ship, clearAt)
  if (!path) return undefined
  s.train = train; s.car = car; s.side = side; s.hold = 0; s.phase = 'approach'; s.path = path; s.t = lastStart(path.T); s.prev = undefined; s.v = undefined; s.lastCar = undefined; s.gap = sideGapFor(st, train, car)
  return approachEvent(s, st, ship)
}

export function stepTrainDock(s: TrainDockState, i: TrainDockInput): { pose?: TrainPose; events: TrainDockEvent[] } {
  const K = TUNING.trainDock, D = TUNING.dock, ev: TrainDockEvent[] = [], st = i.trains, clearAt = i.clearAt ?? (() => true)
  let pose: TrainPose | undefined
  s.cooldown = Math.max(0, s.cooldown - i.dt)
  if (!i.holdDown && !trainCinematic(s)) s.latch = false // (Q597 review: a scene's controls read no Interact at all: the Cross that chose Ride along stays latched through the coupling)
  s.tick++
  const frameNow = (): CarFrame => (s.slot ? slotFrame(st.trains[s.train]!) : undefined) ?? carFrame(st.trains[s.train]!, s.car) // (Q597: riding, the frame is the ride slot's)
  /** The pose of the relative pose `r` in the car's frame now, with the velocity from the last tick's place (the first tick: the ship's own). Not handed out yet: `commit` does that (a check may abort first). */
  const place = (r: Rel): TrainPose => {
    const f = frameNow(), p = toWorld(f, r), q = s.prev ?? { x: i.ship.x, z: i.ship.z }
    return { ...p, vx: (p.x - q.x) / i.dt, vz: (p.z - q.z) / i.dt }
  }
  const commit = (p: TrainPose): TrainPose => { s.prev = { x: p.x, z: p.z }; s.v = { vx: p.vx, vz: p.vz }; return p }
  const lockedPose = (): TrainPose => commit({ ...toWorld(frameNow(), { u: 0, w: s.side * s.gap, psi: 0 }), vx: 0, vz: 0 })
  const endLock = (): void => { s.catch = undefined; s.holdCatch = undefined; const rd = s.slot ? st.trains[s.train]?.ride : undefined; if (rd) { rd.want = 0; rd.on = false } s.slot = undefined; s.span = undefined; s.next = undefined; s.centre = undefined; s.phase = 'idle'; s.path = undefined; s.prev = undefined; s.v = undefined; s.lastCar = undefined; s.latch = true; s.hold = 0; s.cooldown = K.cooldown; s.train = s.car = -1 }
  const abort = (why: AbortWhy): void => {
    const v = s.v ?? { vx: i.ship.vx, vz: i.ship.vz } // (the ship is handed back where it is, at the velocity it had)
    ev.push({ type: 'aborted', why, vx: v.vx, vz: v.vz, train: s.train })
    pose = undefined
    endLock(); s.cooldown = K.cooldown
  }
  const toLocked = (): void => {
    s.phase = 'locked'; s.path = undefined; s.t = 0; s.menu.sel = trainFirstEnabled(i.rows)
    pose = lockedPose(); ev.push({ type: 'locked', train: s.train, car: s.car })
  }
  const startUndock = (): void => { ev.push(beginUndock(s, st)) }
  const finishUndock = (): void => {
    const f = frameNow(), r = s.path!.to, p = toWorld(f, r), c = trainSpeed(st.trains[s.train]!), o = s.side * K.releaseOut
    pose = { ...p, vx: f.dx * c - f.dz * o, vz: f.dz * c + f.dx * o }
    ev.push({ type: 'undocked', vx: pose.vx, vz: pose.vz }); endLock()
  }
  /** The checks of a running cinematic: sink, jump, touch. Returns the reason, or undefined. */
  const check = (p: Pose): AbortWhy | undefined => {
    const t = st.trains[s.train]
    if (!t || t.sink > 0 || t.sinkDir !== 0) return 'sink'
    const f = frameNow()
    if (s.lastCar && Math.hypot(f.x - s.lastCar.x, f.z - s.lastCar.z) > K.jumpAbort) return 'jump'
    s.lastCar = { x: f.x, z: f.z }
    const h = hullHitsTrains(st, s.train, s.car, p)
    if (h) return h
    if (!clearAt(p)) return 'hit'
    if (s.tick % 6 === 0 && s.path && s.phase === 'approach' && !predictClear(st, s.train, s.car, s.path, s.t, clearAt)) return 'hit'
    return undefined
  }
  switch (s.phase) {
    case 'idle': case 'prompt': {
      const o = i.offer
      if (!o || s.cooldown > 0) { s.phase = 'idle'; s.train = s.car = -1; s.hold = 0; break }
      s.phase = 'prompt'; s.train = o.train; s.car = o.car; s.side = o.side
      if (i.holdDown && (o.state === 'ok' || canCatch(o)) && !i.busy && !s.latch) { s.phase = 'holding'; s.hold = 0; s.holdCatch = o.state !== 'ok'; ev.push({ type: 'holdStart' }) } // (Q639: a busy train too: the hold ends in a catch-up)
      break
    }
    case 'holding': {
      const o = i.offer
      // (Q639: a hold that began on a busy train follows the offer's car as it changes (the train goes by the stopped ship), and goes on as the train turns free)
      const holds = !!o && o.train === s.train && i.holdDown && s.cooldown <= 0 && ((o.state === 'ok' && (o.car === s.car || !!s.holdCatch)) || canCatch(o))
      if (!o || !holds) {
        ev.push({ type: 'holdCancel' }); s.hold = 0; s.holdCatch = undefined
        if (o) { s.phase = 'prompt'; s.train = o.train; s.car = o.car; s.side = o.side } else { s.phase = 'idle'; s.train = s.car = -1 }
        break
      }
      s.side = o.side
      if (canCatch(o)) s.holdCatch = true
      if (s.holdCatch) s.car = o.car
      s.hold += i.dt
      if (s.hold >= D.holdSeconds && o.state !== 'ok') { // Q639: the train is still busy: catch up with it
        s.hold = 0
        const e = beginCatch(s, st, s.train, s.car, s.side, i.ship)
        if (e) ev.push(e); else { ev.push({ type: 'planFail' }); s.latch = true; s.phase = 'prompt' }
        s.holdCatch = undefined
        break
      }
      if (s.hold >= D.holdSeconds) {
        s.holdCatch = undefined
        const path = planApproach(st, s.train, s.car, s.side, i.ship, clearAt) // fresh pose
        s.hold = 0
        if (!path) { ev.push({ type: 'planFail' }); s.latch = true; s.phase = 'prompt'; break }
        s.phase = 'approach'; s.path = path; s.t = lastStart(path.T); s.prev = undefined; s.v = undefined; s.lastCar = undefined; s.gap = sideGapFor(st, s.train, s.car)
        ev.push(approachEvent(s, st, i.ship))
      }
      break
    }
    case 'approach': {
      const path = s.path!
      if (i.skip) { const e = toWorld(frameNow(), { u: 0, w: s.side * s.gap, psi: 0 }); if (clearAt(e) && !hullHitsTrains(st, s.train, s.car, e)) { ev.push({ type: 'skipped' }); toLocked(); break } } // (not clear at the lock pose: the skip is ignored, the approach goes on)
      s.t += i.dt
      const cand = place(relAt(path, s.t)), why = check(cand)
      if (why) { abort(why); break }
      pose = commit(cand)
      if (s.t >= path.T) toLocked()
      break
    }
    case 'catchup': { // Q639: the chase (catchShow s at normal speed), then the hidden lapse until the train is free, then the cut to the approach. The ship is carried at the chase's end place (|w| beyond the side gap, behind the car); the game runs the world `lapse` s ahead of this step.
      const c = s.catch!, t = st.trains[s.train], lapse = i.lapse ?? 0, cruise = t ? trainSpeed(t) : TUNING.trains.cruise
      /** An abort of the catch-up: the ship was carried unchecked through the lapse, so it is never handed back at a colliding pose: the release gap beside the car (either side), else the last clear pose. */
      const abortCatch = (why: AbortWhy): void => {
        const train = s.train, tt = st.trains[train], car = s.car, side = s.side, clearHere = (p: Pose): boolean => clearAt(p) && !hullHitsTrains(st, train, car, p)
        abort(why)
        if (c.lapse <= 0 || !tt || clearHere(i.ship)) return
        const f = carFrame(tt, car), cr = trainSpeed(tt)
        for (const sd of [side, -side] as const) {
          const p = toWorld(f, { u: 0, w: sd * K.releaseGap, psi: 0 })
          if (clearHere(p)) { pose = { ...p, vx: f.dx * cr, vz: f.dz * cr }; s.prev = { x: p.x, z: p.z }; return }
        }
        if (c.safe && clearHere(c.safe)) pose = { ...c.safe, vx: f.dx * cr, vz: f.dz * cr } // (the last clear pose may be far behind the train after a lapse, and the world has moved on: only if it is clear NOW; else the ship is left where it is, never moved onto a blocked spot)
      }
      s.t += i.dt; c.lapse += lapse // (before the sink check: abortCatch sees a lapse on its first frame)
      if (!t || t.sink > 0 || t.sinkDir !== 0) { abortCatch('sink'); break }
      const f = frameNow()
      if (s.lastCar && Math.hypot(f.x - s.lastCar.x, f.z - s.lastCar.z) > K.jumpAbort + TUNING.trains.cruise * lapse) { abortCatch('jump'); break } // (the car moved by what the lapse ran, not by a jump)
      s.lastCar = { x: f.x, z: f.z }
      /** The cap (Skip, or the scene's `cine.max` s): the runner still out to the train turns home, a runner already transferring is never interrupted. */
      const force = (): void => { if (c.forced) return; c.forced = true; waveOffRunners(st, s.train, s.side) }
      if (i.skip) { c.skip = true; force() }
      if (s.t >= TUNING.cine.max) force()
      // the lock-on's pose, when the approach cannot be planned (or Skip): straight to the menu if that is clear
      const lockDirect = (): void => {
        const e = toWorld(frameNow(), { u: 0, w: s.side * s.gap, psi: 0 })
        s.catch = undefined
        if (clearAt(e) && !hullHitsTrains(st, s.train, s.car, e)) { ev.push({ type: 'skipped' }); toLocked() } else abortCatch('hit')
      }
      const cut = (ship: TrainPose): void => {
        const path = c.skip ? undefined : planApproach(st, s.train, s.car, s.side, ship, clearAt)
        const crowded = !c.skip && catchCrowded(s, st)
        if ((!path || crowded) && !c.skip && s.t < TUNING.cine.max + 4 && c.lapse < K.catchMax) { c.wait = true; return } // (not clear yet, e.g. the runner is still leaving its place: the world runs on, tried again every tick)
        if (!path) { lockDirect(); return }
        s.catch = undefined; s.phase = 'approach'; s.path = path; s.t = Math.max(0, path.T - K.catchIn); s.lastCar = undefined; s.hold = 0
        const e = approachEvent(s, st, ship, true)
        ev.push({ ...e, fromCatch: true } as TrainDockEvent)
        pose = undefined // (the ship is put at the event's pose: a declared relocation under the camera cut)
      }
      const chase = c.chase
      let cand: TrainPose
      if (s.t < chase.T) cand = place(relAt(chase, s.t))
      else cand = { ...toWorld(f, chase.to), vx: f.dx * cruise, vz: f.dz * cruise } // (never the lapse-inflated difference: the dust, the wake and the rumble read it)
      let why = hullHitsTrains(st, s.train, s.car, cand) ?? (clearAt(cand) ? undefined : 'hit' as AbortWhy)
      if (why && s.t >= chase.T) { // Q642: the carried boat is hidden under the black, so when the train's run brings rock / shore onto its parking place, slide the place (further out / in, ahead / back) to the nearest clear one instead of aborting; sticky (c.chase.to moves)
        const booked = st.runners.some((r) => (r.ph === 2 || r.ph === 3) && r.btr === s.train && r.sd === s.side), wMin = Math.max(s.gap + K.catchOut, booked ? TUNING.trains.side + 2 * TUNING.collision.hullRadius + K.catchLaneClear : 0)
        search: for (let w = wMin; w <= Math.max(wMin, s.gap + K.catchOutMax + 6); w += 1.5) for (const du of [0, -3, 3, -6, 6, -10, 10]) { // (nearest the train first: a boat carried out in a tight turn goes faster the further out it sits)
          const u = chase.to.u + du
          if (u < -K.catchFarBack || u > -K.catchBack * 0.5) continue
          const q: TrainPose = { ...toWorld(f, { u, w: s.side * w, psi: 0 }), vx: f.dx * cruise, vz: f.dz * cruise }
          if (!hullHitsTrains(st, s.train, s.car, q) && clearAt(q)) { c.chase = { ...chase, to: { u, w: s.side * w, psi: 0 } }; cand = q; why = undefined; break search }
        }
      }
      if (why) {
        force()
        if (trainCatchBusy(s, st)) { abortCatch(why); break }
        lockDirect(); break // (the carried pose touches something and the train is free: the lock pose if it is clear, else handed back clear)
      }
      pose = commit(cand); c.safe = { x: cand.x, z: cand.z, heading: cand.heading }
      c.wait = false
      if (!trainCatchHeld(s, st) && (s.t >= K.catchShow || c.skip)) { cut(cand); if (s.phase !== 'catchup') break } // (waiting for a runner to leave: on to the give-up check below)
      if (c.lapse >= K.catchMax || s.t >= 2 * TUNING.cine.max) {
        ev.push({ type: 'catchGiveUp', vx: f.dx * cruise, vz: f.dz * cruise }); endLock(); break
      }
      break
    }
    case 'locked': {
      pose = lockedPose()
      const r = menuStep(s.menu.sel, i.rows, i.menu) // (Q584: the game runs the train menu as a hold list in src/main.ts and feeds no menu input here; this press-to-choose step stays for the tests and hooks)
      s.menu.sel = r.sel
      if (r.choose !== undefined) { const row = i.rows[r.choose]!.id; if (row === 'undock') startUndock(); else ev.push({ type: 'row', row }) }
      break
    }
    case 'coupling': { // Q597: along the side to behind the last car, then in line (two legs); checks: the train sinking / jumping, the other train, the static world
      const t = st.trains[s.train]
      if (!t || !t.ride || t.sink > 0 || t.sinkDir !== 0) { abort('sink'); break }
      if (i.skip) { const e = toWorld(frameNow(), { u: -(s.centre ?? 0), w: 0, psi: 0 }); ev.push({ type: 'skipped' }); s.phase = 'riding'; s.path = s.next = undefined; s.t = 0; t.ride.on = true; pose = commit({ ...e, vx: frameNow().dx * trainSpeed(t), vz: frameNow().dz * trainSpeed(t) }); ev.push({ type: 'coupled' }); break }
      s.t += i.dt
      const cand = place(relAt(s.path!, s.t)), f = frameNow()
      if (s.lastCar && Math.hypot(f.x - s.lastCar.x, f.z - s.lastCar.z) > K.jumpAbort) { abort('jump'); break }
      s.lastCar = { x: f.x, z: f.z }
      if (hitsOtherTrain(st, s.train, cand) ) { abort('other'); break }
      if (s.path!.to.w !== 0 && !clearAt(cand)) { abort('hit'); break } // (the side leg checks the world; the leg in line is on the train's own track)
      pose = commit(cand)
      if (s.t >= s.path!.T) { if (s.next) { if (s.span) s.span.before += s.path!.T; s.path = s.next; s.next = undefined; s.t = 0 } else { s.phase = 'riding'; s.path = undefined; s.t = 0; t.ride.on = true; ev.push({ type: 'coupled' }) } }
      break
    }
    case 'riding': { // Q597: the boat is a car: its pose is the slot's every tick, at the train's speed. Interact held (after a release) for the dock hold time leaves.
      const t = st.trains[s.train]
      const f = t?.ride ? slotFrame(t) : undefined
      if (!t || !f || t.sink > 0 || t.sinkDir !== 0 || (s.lastCar && Math.hypot(f.x - s.lastCar.x, f.z - s.lastCar.z) > K.jumpAbort)) {
        ev.push({ type: 'rideEnded', why: !t || !f || t.sink > 0 || t.sinkDir !== 0 ? 'sink' : 'jump' }); pose = undefined; endLock(); break // (the boat stays where it is, at rest)
      }
      s.lastCar = { x: f.x, z: f.z }
      const c = trainSpeed(t)
      pose = commit({ ...toWorld(f, { u: -(s.centre ?? 0), w: 0, psi: 0 }), vx: f.dx * c, vz: f.dz * c })
      if (i.holdDown && !s.latch) {
        if (s.hold === 0) ev.push({ type: 'leaveStart' })
        s.hold += i.dt
        if (s.hold >= D.holdSeconds) { const e = beginUncouple(s, st, clearAt, i.steer ?? 0); if (e) ev.push(e) }
      } else if (s.hold > 0) { s.hold = 0; ev.push({ type: 'leaveCancel' }) }
      break
    }
    case 'uncoupling': {
      const path = s.path!
      if (i.skip) { const e = toWorld(frameNow(), path.to); if (clearAt(e)) { ev.push({ type: 'skipped' }); finishUndock(); break } }
      s.t += i.dt
      if (s.t >= path.T) { finishUndock(); break }
      const t = st.trains[s.train]
      if (!t || t.sink > 0 || t.sinkDir !== 0) { abort('sink'); break }
      const cand = place(relAt(path, s.t))
      if (!clearAt(cand) || hitsOtherTrain(st, s.train, cand)) { const v = s.v ?? { vx: i.ship.vx, vz: i.ship.vz }; ev.push({ type: 'undocked', vx: v.vx, vz: v.vz }); endLock(); break } // (something in the way: handed back where it is, as an undocking)
      pose = commit(cand)
      break
    }
    case 'undocking': {
      const path = s.path!
      if (i.skip) { const e = toWorld(frameNow(), path.to); if (clearAt(e)) { ev.push({ type: 'skipped' }); finishUndock(); break } }
      s.t += i.dt
      if (s.t >= path.T) { finishUndock(); break }
      const cand = place(relAt(path, s.t)), why = check(cand)
      if (why === 'hit') { const v = s.v ?? { vx: i.ship.vx, vz: i.ship.vz }; ev.push({ type: 'undocked', vx: v.vx, vz: v.vz }); endLock(); break } // something in the way: hand the ship back where it is, the cinematic has done its job
      if (why) { abort(why); break }
      pose = commit(cand)
      break
    }
  }
  s.bars = stepBars(s.bars, trainCinematic(s), i.dt)
  return pose ? { pose, events: ev } : { events: ev }
}
