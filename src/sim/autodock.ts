// Auto-dock geometry and autopilot (Q302). Pure: no engine, no DOM. A village's dock has a MOOR pose (the player's ship lies beside the pier,
// at `Dock.x / z`) and a LANE: the straight line from the moor point out along the harbor direction. BOW FIRST (Pavel, 2026-11-15; it was reverse-in):
// the ship moors facing IN, toward the village (`DockFrame.moor.heading` = the dock's own heading + PI). It sails a Dubins curve (dubins.ts) to a lead-in pose on the lane,
// `turnOut` m out and facing in, and drives straight in, bow first, to the moor. The gaps between the piers (15 m) are too narrow to turn the hull in, so UNDOCKING backs
// straight out along the lane (stern first) to `backOut` m, pauses, then makes a U-turn (a Dubins curve to a pose beside the lane, facing out) in the open water beyond
// the piers and hands control back sailing out. Every path is checked against the static colliders before it starts (`pathClear`); other ships are handled at run time by yielding (`yieldBlocked`).
// All headings are the game's psi (forward = (-sin psi, -cos psi)).
import { buried, nearby, type ColliderHash } from './collision.ts'
import { dubinsAll, dubinsPose, psiOf, thetaOf, type DubinsPath } from './dubins.ts'
import { HULLS } from './hulls.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { forward } from './axes.ts'
import type { Village } from './village.ts'

type Pose = { x: number; z: number; heading: number }
type Circle = { x: number; z: number; r: number }
type Frame = Pick<Village, 'harbor' | 'docks'>

export interface DockFrame {
  vi: number
  slot: number
  moor: { x: number; z: number; heading: number }
  /** The harbor direction h (out to sea) and the across axis r = (-hz, hx). */
  out: [number, number]
  across: [number, number]
}

/** The frame of village `vi`'s built dock `slot` (undefined when that slot is not built). The moor pose faces IN (bow first docking): the dock's own heading, which faces out to sea, turned half a circle. */
export function dockFrame(v: Frame, vi: number, slot: number): DockFrame | undefined {
  const d = v.docks.find((k) => k.slot === slot)
  if (!d) return undefined
  const [hx, hz] = v.harbor
  return { vi, slot, moor: { x: d.x, z: d.z, heading: d.heading + Math.PI }, out: [hx, hz], across: [-hz, hx] }
}

/** The point `out` metres from the moor along the lane (out to sea). */
export const lanePoint = (f: DockFrame, out: number): { x: number; z: number } => ({ x: f.moor.x + f.out[0] * out, z: f.moor.z + f.out[1] * out })

/** How far (m) the widest trade hull reaches from its middle along its length (the cargo ships: 8.0). */
export const TRADE_REACH = Math.max(...Object.values(HULLS).filter((h) => h.role === 'trade').flatMap((h) => h.circles.map((c) => Math.abs(c.off) + c.r)))

/** The trade berths whose ship would lie across the lane of dock `slot` (a trade hull in berth j covers the across range of its circles, on the line the lane crosses): while the player uses the dock, those berths are not free for traders, and the dock is not offered while a trader holds one of them. Sorted slot numbers of the built docks. */
export function blockingBerths(v: Pick<Village, 'harbor' | 'docks'>, slot: number): number[] {
  const mine = v.docks.find((d) => d.slot === slot)
  if (!mine) return []
  const [hx, hz] = v.harbor, rx = -hz, rz = hx
  const laneA = mine.x * rx + mine.z * rz, C = TUNING.collision, out: number[] = []
  for (const d of v.docks) {
    const berthA = d.berth.x * rx + d.berth.z * rz
    let hit = false
    for (const h of Object.values(HULLS)) if (h.role === 'trade') for (const c of h.circles) for (const sign of [-1, 1]) if (Math.abs(laneA - (berthA + sign * c.off)) < c.r + C.hullRadius + TUNING.dock.clearance) hit = true
    if (hit) out.push(d.slot)
  }
  return out.sort((a, b) => a - b)
}

export type LegKind = 'curve' | 'in' | 'reverse'
export interface PathLeg {
  kind: LegKind
  length: number
  /** The ship's pose `s` metres along the leg (game heading psi). */
  pose(s: number): Pose
  /** Top speed, acceleration, braking and the speed to end the leg at (m/s, m/s^2). */
  speed: number
  accel: number
  decel: number
  endSpeed: number
}
export interface DockPlan {
  frame: DockFrame
  legs: PathLeg[]
  /** Seconds to stand still after each leg. */
  pauseAfter: number[]
  length: number
  /** Undocking only: no U-turn fits (something is in the way): the plan is a plain back-out along the lane (leadOut m, shortened to the clear part, at least leadOutMin) and control returns with the ship still facing in. */
  blocked?: boolean
}
export type PlanFail = 'blocked' | 'tooLong'

/** The centres of the three hull circles of a ship at `p`. */
export function hullAt(p: Pose): [number, number][] {
  const [fx, fz] = forward(p.heading), sp = TUNING.collision.hullSpacing
  return [sp, 0, -sp].map((o): [number, number] => [p.x + fx * o, p.z + fz * o])
}

/** Is the hull at `p` clear of the world's rim and of every static collider (the body of `pathClear`'s loop; ships are ignored, palms are solid, buried rocks do not count)? */
export function poseClear(hash: ColliderHash | undefined, seed: number, p: Pose): boolean {
  const D = TUNING.dock, C = TUNING.collision, lim = TUNING.world.size / 2 - TUNING.world.rimWidth
  for (const [cx, cz] of hullAt(p)) {
    if (Math.max(Math.abs(cx), Math.abs(cz)) > lim) return false
    if (!hash) continue
    for (const o of nearby(hash, cx, cz, C.hullRadius + D.clearance + 4)) {
      if (o.kind === 'ship') continue
      const rr = C.hullRadius + o.r + D.clearance
      if ((cx - o.x) ** 2 + (cz - o.z) ** 2 >= rr * rr) continue
      if (buried(o, (x, z) => heightAt(seed, x, z), cx, cz)) continue
      return false
    }
  }
  return true
}

/** Is the hull clear along a path of `length` m? Every `sample` m (and at the end) each hull circle must keep `clearance` m from every static collider (ships are ignored: they are yielded to at run time; palms are solid: the autopilot is slow), and no centre may be in the world's rim. */
export function pathClear(hash: ColliderHash | undefined, seed: number, pose: (s: number) => Pose, length: number): boolean {
  const n = Math.max(1, Math.ceil(length / TUNING.dock.sample - 1e-9))
  for (let i = 0; i <= n; i++) if (!poseClear(hash, seed, pose(Math.min(length, (i / n) * length)))) return false
  return true
}

const straightLeg = (f: DockFrame, kind: 'in' | 'reverse', from: number, to: number, speed: number, accel: number, decel: number, endSpeed: number): PathLeg => {
  // `from` / `to`: metres out from the moor where the leg starts and ends. The heading is the moor's (facing in) the whole way: an 'in' leg moves bow first, a 'reverse' leg backs out stern first.
  const len = Math.abs(to - from), dir = Math.sign(to - from)
  return { kind, length: len, pose: (s) => { const q = lanePoint(f, s >= len ? to : from + dir * s); return { x: q.x, z: q.z, heading: f.moor.heading } }, speed, accel, decel, endSpeed }
}

const curveLeg = (p: DubinsPath, speed: number, endSpeed: number): PathLeg => ({
  kind: 'curve', length: p.length,
  pose: (s) => { const q = dubinsPose(p, s); return { x: q.x, z: q.z, heading: psiOf(q.theta) } },
  speed, accel: TUNING.dock.accel, decel: TUNING.dock.decel, endSpeed,
})

/** The docking plan from the ship's pose: the shortest clear curve to a lead-in pose on the lane (facing in) + the straight run in, bow first, or why there is none. A ship already at the moor docks at once (no legs). The curve ends at the run's speed and the run follows without a stop. */
export function planDocking(ship: Pose & { speed: number }, f: DockFrame, hash: ColliderHash | undefined, seed: number): DockPlan | PlanFail {
  const direct = planDirect(ship, f, hash, seed)
  if (typeof direct !== 'string') return direct
  return planBackOff(ship, f, hash, seed) ?? direct
}

/**
 * The fallback when no curve fits from here (Pavel's report 2026-11-15: stopped beside the piers, 'Hold to dock' showed and nothing happened): drive straight along the ship's own heading, backwards or forwards,
 * the shortest `backOffs` distance after which a direct plan exists, pause `turnPause` s, then dock as usual. Only for ships within the piers' reach: from open water a direct plan always exists.
 */
function planBackOff(ship: Pose & { speed: number }, f: DockFrame, hash: ColliderHash | undefined, seed: number): DockPlan | undefined {
  for (const L of TUNING.dock.backOffs) for (const dir of [-1, 1] as const) {
    const plan = backOffCandidate(ship, f, hash, seed, L, dir)
    if (plan) return plan
  }
  return undefined
}

/** One back-off candidate: `L` m straight along the ship's heading (dir -1 = backwards, 1 = forwards) and then a direct plan, or undefined when the line is blocked or no direct plan follows. */
function backOffCandidate(ship: Pose & { speed: number }, f: DockFrame, hash: ColliderHash | undefined, seed: number, L: number, dir: -1 | 1): DockPlan | undefined {
  const D = TUNING.dock, [fx, fz] = forward(ship.heading)
  const line = (s: number): Pose => ({ x: ship.x + fx * dir * Math.min(s, L), z: ship.z + fz * dir * Math.min(s, L), heading: ship.heading })
  if (!pathClear(hash, seed, line, L)) return undefined
  const end = line(L), sub = planDirect({ ...end, speed: 0 }, f, hash, seed)
  if (typeof sub === 'string' || L + sub.length > D.maxPath) return undefined
  const leg: PathLeg = { kind: dir < 0 ? 'reverse' : 'in', length: L, pose: line, speed: D.backSpeed, accel: D.backAccel, decel: D.backAccel, endSpeed: 0 }
  return { frame: f, legs: [leg, ...sub.legs], pauseAfter: [D.turnPause, ...sub.pauseAfter], length: L + sub.length }
}

/** 'Is there a docking plan from here?' as a job that runs a little at a time (the availability check of the offer must not cost 10 ms in one frame): `step(n)` does at most `n` units of work (the direct plan, or one back-off candidate each) and returns the answer once known, else undefined. Same answer as `planDocking` gives (a string = no). */
export function feasibilityJob(ship: Pose & { speed: number }, f: DockFrame, hash: ColliderHash | undefined, seed: number): { step: (n: number) => boolean | undefined } {
  const gen = (function* (): Generator<void, boolean> {
    if (typeof planDirect(ship, f, hash, seed) !== 'string') return true
    yield
    for (const L of TUNING.dock.backOffs) for (const dir of [-1, 1] as const) {
      if (backOffCandidate(ship, f, hash, seed, L, dir)) return true
      yield
    }
    return false
  })()
  return { step(n) { for (let i = 0; i < n; i++) { const r = gen.next(); if (r.done) return r.value } return undefined } }
}

function planDirect(ship: Pose & { speed: number }, f: DockFrame, hash: ColliderHash | undefined, seed: number): DockPlan | PlanFail {
  const D = TUNING.dock
  const dh = Math.atan2(Math.sin(ship.heading - f.moor.heading), Math.cos(ship.heading - f.moor.heading))
  if (Math.hypot(ship.x - f.moor.x, ship.z - f.moor.z) < D.instantDist && Math.abs(dh) < D.instantAngle) return { frame: f, legs: [], pauseAfter: [], length: 0 }
  // Already on the lane, facing in, between the piers (a reload while docked, a hold started right beside the moor): a curve cannot turn the hull there, so drive straight in (a small snap of the heading, as the instant dock does).
  const rel = [ship.x - f.moor.x, ship.z - f.moor.z], outD = rel[0]! * f.out[0] + rel[1]! * f.out[1], lat = rel[0]! * f.across[0] + rel[1]! * f.across[1]
  if (outD > 0 && outD <= D.turnOut[0]! && Math.abs(lat) <= D.laneTol && Math.abs(dh) <= D.laneAngle) {
    const run = straightLeg(f, 'in', outD, 0, D.inSpeed, D.inAccel, D.inAccel, 0)
    if (pathClear(hash, seed, run.pose, run.length)) return { frame: f, legs: [run], pauseAfter: [0], length: outD }
  }
  const start = { x: ship.x, z: ship.z, theta: thetaOf(ship.heading) }
  const cand: { total: number; path: DubinsPath; out: number }[] = []
  for (const out of D.turnOut) {
    const t = lanePoint(f, out), T = { x: t.x, z: t.z, theta: thetaOf(f.moor.heading) }
    for (const r of D.turnRadii) for (const path of dubinsAll(start, T, r)) if (path.length + out <= D.maxPath) cand.push({ total: path.length + out, path, out })
  }
  if (!cand.length) return 'tooLong'
  cand.sort((a, b) => a.total - b.total)
  const runOk = new Map<number, boolean>()
  for (const c of cand) {
    let ok = runOk.get(c.out)
    const run = straightLeg(f, 'in', c.out, 0, D.inSpeed, D.inAccel, D.inAccel, 0)
    if (ok === undefined) { ok = pathClear(hash, seed, run.pose, run.length); runOk.set(c.out, ok) }
    if (!ok) continue
    const curve = curveLeg(c.path, D.cruise, D.inSpeed)
    if (!pathClear(hash, seed, curve.pose, curve.length)) continue
    return { frame: f, legs: [curve, run], pauseAfter: [0, 0], length: c.total }
  }
  return 'blocked'
}

/**
 * The undocking plan: back out straight along the lane (stern first) to the shortest `backOut` distance from which a U-turn (the shortest Dubins curve of a radius in `turnRadii`, to a pose `2 r` beside the
 * lane and `uTurnExtra` m further out, facing out, either side) is clear, pause `turnPause` s, turn and sail out at `outSpeed`. If no U-turn fits: a plain back-out to the largest clear distance (`blocked`).
 */
export function planUndocking(f: DockFrame, hash: ColliderHash | undefined, seed: number, ships: readonly Circle[] = []): DockPlan {
  const D = TUNING.dock
  const cand: { total: number; path: DubinsPath; out: number }[] = []
  for (const out of D.backOut) {
    const t = lanePoint(f, out), T = { x: t.x, z: t.z, theta: thetaOf(f.moor.heading) }
    for (const r of D.turnRadii) for (const side of [-1, 1]) {
      const E = { x: t.x + f.across[0] * side * 2 * r + f.out[0] * D.uTurnExtra, z: t.z + f.across[1] * side * 2 * r + f.out[1] * D.uTurnExtra, theta: thetaOf(f.moor.heading + Math.PI) }
      const path = dubinsAll(T, E, r)[0]
      if (path) cand.push({ total: out + path.length, path, out })
    }
  }
  cand.sort((a, b) => a.total - b.total)
  const backOk = new Map<number, boolean>()
  for (const c of cand) {
    const back = straightLeg(f, 'reverse', 0, c.out, D.backSpeed, D.backAccel, D.backAccel, 0)
    let ok = backOk.get(c.out)
    if (ok === undefined) { ok = pathClear(hash, seed, back.pose, back.length); backOk.set(c.out, ok) }
    if (!ok) continue
    const curve = curveLeg(c.path, D.cruise, D.outSpeed)
    if (!pathClear(hash, seed, curve.pose, curve.length)) continue
    if (!clearOfShips(curve.pose, curve.length, ships)) continue // (a berthed trader beside the U-turn: another radius / side / distance, or the plain back-out)
    return { frame: f, legs: [back, curve], pauseAfter: [D.turnPause, 0], length: c.total }
  }
  let L = D.leadOut
  for (;; L -= 2) {
    if (L < D.leadOutMin) { L = D.leadOutMin; break }
    if (pathClear(hash, seed, straightLeg(f, 'reverse', 0, L, D.backSpeed, D.backAccel, D.backAccel, D.backSpeed).pose, L)) break
  }
  const leg = straightLeg(f, 'reverse', 0, L, D.backSpeed, D.backAccel, D.backAccel, D.backSpeed)
  return { frame: f, legs: [leg], pauseAfter: [0], length: L, blocked: true }
}

/** Is the hull clear of every ship circle at `p`? (The end pose of a cinematic, checked before the ship is moved there at once.) */
export function poseClearOfShips(p: Pose, ships: readonly Circle[]): boolean {
  for (const [cx, cz] of hullAt(p)) for (const o of ships) {
    const rr = TUNING.collision.hullRadius + o.r + TUNING.dock.clearance
    if ((cx - o.x) ** 2 + (cz - o.z) ** 2 < rr * rr) return false
  }
  return true
}

/** Is the hull clear of the ship circles all along a path of `length` m (sampled every `sample` m)? */
export function clearOfShips(pose: (s: number) => Pose, length: number, ships: readonly Circle[]): boolean {
  if (!ships.length) return true
  const n = Math.max(1, Math.ceil(length / TUNING.dock.sample - 1e-9))
  for (let i = 0; i <= n; i++) if (!poseClearOfShips(pose(Math.min(length, (i / n) * length)), ships)) return false
  return true
}

/** The pose a finished plan leaves the ship in. */
export function planEnd(plan: DockPlan): Pose {
  const last = plan.legs[plan.legs.length - 1]
  return last ? last.pose(last.length) : { ...plan.frame.moor }
}

export interface PathRun { leg: number; s: number; v: number; wait: number; blockedT: number }
export const newRun = (_plan: DockPlan, v0: number): PathRun => ({ leg: 0, s: 0, v: v0, wait: 0, blockedT: 0 })

const CREEP = 0.1

/** One fixed tick of the autopilot: the speed law (ease in and out, continuous), the pose, the velocity (the pose's finite difference, so a reverse leg has a backward velocity) and whether the plan is finished. `blocked`: stop and wait (a ship in the way). */
export function stepRun(plan: DockPlan, run: PathRun, dt: number, blocked: boolean): { pose: Pose; vx: number; vz: number; done: boolean } {
  const leg = plan.legs[run.leg]
  if (!leg) return { pose: planEnd(plan), vx: 0, vz: 0, done: true }
  const before = leg.pose(run.s)
  if (run.wait > 0) { // standing still at the end of the leg before
    run.wait -= dt
    if (run.wait <= 0) { run.wait = 0; run.leg++; run.s = 0; run.v = 0 }
    return { pose: before, vx: 0, vz: 0, done: false }
  }
  if (blocked) { run.v = Math.max(0, run.v - 2 * leg.decel * dt); run.blockedT += dt }
  else {
    run.blockedT = 0
    const remain = leg.length - run.s, target = Math.min(leg.speed, Math.sqrt(leg.endSpeed ** 2 + 2 * leg.decel * remain))
    run.v = run.v < target ? Math.min(target, run.v + leg.accel * dt) : Math.max(target, run.v - 2 * leg.decel * dt)
    run.v = Math.max(run.v, CREEP)
  }
  let finished = false
  if (run.v > 0) {
    run.s += run.v * dt
    if (run.s >= leg.length) { run.s = leg.length; finished = true }
  }
  const after = leg.pose(run.s), vx = (after.x - before.x) / dt, vz = (after.z - before.z) / dt
  if (!finished) return { pose: after, vx, vz, done: false }
  const pause = plan.pauseAfter[run.leg] ?? 0
  if (run.leg === plan.legs.length - 1) { run.v = leg.endSpeed; return { pose: after, vx, vz, done: true } }
  if (pause > 0) { run.v = 0; run.wait = pause } // (a leg that ends with a pause stops; one without hands its end speed to the next leg: the bow first run follows its curve without a stop)
  else { run.leg++; run.s = 0 }
  return { pose: after, vx, vz, done: false }
}

/** Is another ship's circle in the way of the next `yieldAhead` m of the current leg? `pose(s)` is the leg's pose, `s` the distance along it. */
export function yieldBlocked(pose: (s: number) => Pose, s: number, legLength: number, others: readonly { x: number; z: number; r: number }[]): boolean {
  if (!others.length) return false
  const D = TUNING.dock, end = Math.min(legLength, s + D.yieldAhead)
  for (let a = s; ; a = Math.min(end, a + 1)) {
    for (const [cx, cz] of hullAt(pose(a))) for (const o of others) {
      const rr = TUNING.collision.hullRadius + o.r + D.clearance
      if ((cx - o.x) ** 2 + (cz - o.z) ** 2 < rr * rr) return true
    }
    if (a >= end) return false
  }
}

export type DockOfferState = 'ok' | 'tooFast' | 'busy' | 'noPath' | 'taken'
export interface DockOffer { vi: number; slot: number; dist: number; state: DockOfferState }
/** The built dock of a FOUND village nearest the ship (ship to moor point) within offerRange, none of whose blocking berths is claimed by a trader (`claimed(vi)`); 'tooFast' above offerSpeed. When every dock in range is claimed, the nearest one is offered as 'taken' (the HUD says the dock is in use instead of going silent). */
export function offerDock(villages: readonly { vi: number; found: boolean; village: Pick<Village, 'harbor' | 'docks'> }[], ship: { x: number; z: number; vx: number; vz: number }, claimed: (vi: number) => ReadonlySet<number>): DockOffer | undefined {
  const D = TUNING.dock
  let best: DockOffer | undefined, taken1: DockOffer | undefined
  for (const e of villages) {
    if (!e.found) continue
    let taken: ReadonlySet<number> | undefined
    for (const d of e.village.docks) {
      const dist = Math.hypot(ship.x - d.x, ship.z - d.z)
      if (dist > D.offerRange) continue
      taken ??= claimed(e.vi)
      if (blockingBerths(e.village, d.slot).some((j) => taken!.has(j))) { if (!taken1 || dist < taken1.dist) taken1 = { vi: e.vi, slot: d.slot, dist, state: 'taken' }; continue }
      if (best && dist >= best.dist) continue
      best = { vi: e.vi, slot: d.slot, dist, state: Math.hypot(ship.vx, ship.vz) > D.offerSpeed ? 'tooFast' : 'ok' }
    }
  }
  return best ?? taken1
}
