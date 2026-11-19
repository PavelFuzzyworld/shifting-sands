// Auto-dock geometry and autopilot (Q302, forward-only since Q338). Pure: no engine, no DOM. A dock (village.ts `Dock`) is a pier out of the wall and a quay parallel to it; its LANE
// runs along the wall, DOCK_LANE m out, past the quay. FORWARD ONLY (Pavel, 2026-11-16): the ship pulls up along the lane, stops beside the quay, and leaves by driving on along the lane;
// it never reverses and may come from either end. Docking sails a Dubins curve (dubins.ts) to a lead-in pose on the lane `turnOut` m before the quay (whichever end gives the shorter clear
// path), then drives straight on to the stop. Undocking drives straight on `leadOut` m and hands control back. Every path is checked against the static colliders before it starts
// (`pathClear`); other ships are handled at run time by yielding (`yieldBlocked`).
// All headings are the game's psi (forward = (-sin psi, -cos psi)).
import { buried, nearby, type ColliderHash } from './collision.ts'
import { dubinsAll, dubinsPose, psiOf, thetaOf, type DubinsPath } from './dubins.ts'
import { HULLS } from './hulls.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { forward } from './axes.ts'
import type { Village } from './village.ts'

export type Pose = { x: number; z: number; heading: number }
type Circle = { x: number; z: number; r: number }
type Frame = Pick<Village, 'harbor' | 'docks'>

export interface DockFrame {
  vi: number
  slot: number
  /** Where the ship lies beside the quay, and the way it faces (it arrived that way and leaves that way). */
  moor: { x: number; z: number; heading: number }
  /** The ship's forward direction at the moor (along the lane), and the direction out of the wall (the lane's open side). */
  out: [number, number]
  across: [number, number]
}

/** The frame of village `vi`'s built dock `slot` (undefined when that slot is not built), the ship lying the dock's canonical way (`dir` 1, along +t) or the other (-1). */
export function dockFrame(v: Frame, vi: number, slot: number, dir: 1 | -1 = 1): DockFrame | undefined {
  const d = v.docks.find((k) => k.slot === slot)
  if (!d) return undefined
  const [fx, fz] = forward(d.heading), [wx, wz] = [d.x - d.pier.x, d.z - d.pier.z], wl = Math.hypot(wx, wz) || 1
  const f: DockFrame = { vi, slot, moor: { x: d.x, z: d.z, heading: d.heading }, out: [fx, fz], across: [wx / wl, wz / wl] }
  return dir === 1 ? f : flipFrame(f)
}
/** The same dock with the ship lying the other way. */
export const flipFrame = (f: DockFrame): DockFrame => ({ ...f, moor: { ...f.moor, heading: f.moor.heading + Math.PI }, out: [-f.out[0], -f.out[1]] })

/** The point `s` metres from the moor along the lane, the way the ship faces (negative: behind it, where it comes from). */
export const lanePoint = (f: DockFrame, s: number): { x: number; z: number } => ({ x: f.moor.x + f.out[0] * s, z: f.moor.z + f.out[1] * s })

/** How far (m) the widest trade hull reaches from its middle along its length (the cargo ships: 8.0). */
export const TRADE_REACH = Math.max(...Object.values(HULLS).filter((h) => h.role === 'trade').flatMap((h) => h.circles.map((c) => Math.abs(c.off) + c.r)))

/** The trade berths a player using dock `slot` takes from the traders (Q338: every dock has its own lane, so just its own; none for a slot that is not built). The dock is not offered while a trader holds it. */
export function blockingBerths(v: Pick<Village, 'docks'>, slot: number): number[] {
  return v.docks.some((d) => d.slot === slot) ? [slot] : []
}

export type LegKind = 'curve' | 'in' | 'out' | 'reverse'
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
  /** Undocking only: the full lead-out along the lane is not clear: the run is shortened to the clear part (at least leadOutMin). */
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

const straightLeg = (f: DockFrame, kind: 'in' | 'out', from: number, to: number, speed: number, accel: number, decel: number, endSpeed: number): PathLeg => {
  // `from` / `to`: metres along the lane from the moor (negative: before it) where the leg starts and ends, `from` < `to`. The heading is the moor's the whole way: the ship moves bow first.
  const len = to - from
  return { kind, length: len, pose: (s) => { const q = lanePoint(f, Math.min(to, from + s)); return { x: q.x, z: q.z, heading: f.moor.heading } }, speed, accel, decel, endSpeed }
}

const curveLeg = (p: DubinsPath, speed: number, endSpeed: number): PathLeg => ({
  kind: 'curve', length: p.length,
  pose: (s) => { const q = dubinsPose(p, s); return { x: q.x, z: q.z, heading: psiOf(q.theta) } },
  speed, accel: TUNING.dock.accel, decel: TUNING.dock.decel, endSpeed,
})

/** The docking plan from the ship's pose: the shortest clear curve to a lead-in pose on the lane before the quay (either end: the frame is turned to the way the ship will lie) + the straight run on to the stop, or why there is none. A ship already at the moor docks at once (no legs). The curve ends at the run's speed and the run follows without a stop. */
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
  // (the frame is the one the direct plan picked: it may be the flipped one, the way the ship will lie; Q443: returning `f` here left the plan facing the other way)
  return { frame: sub.frame, legs: [leg, ...sub.legs], pauseAfter: [D.turnPause, ...sub.pauseAfter], length: L + sub.length }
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

/** The direct plan to dock `f` from `ship`, trying both ways the ship can lie there (`f` and `flipFrame(f)`): instant, a straight run (already on the lane before the quay, facing along it), or curve + run, the shortest clear one. */
function planDirect(ship: Pose & { speed: number }, f0: DockFrame, hash: ColliderHash | undefined, seed: number): DockPlan | PlanFail {
  const D = TUNING.dock, frames = [f0, flipFrame(f0)]
  const cand: { total: number; f: DockFrame; path?: DubinsPath; out: number }[] = []
  for (const f of frames) {
    const dh = Math.atan2(Math.sin(ship.heading - f.moor.heading), Math.cos(ship.heading - f.moor.heading))
    if (Math.hypot(ship.x - f.moor.x, ship.z - f.moor.z) < D.instantDist && Math.abs(dh) < D.instantAngle) return { frame: f, legs: [], pauseAfter: [], length: 0 }
    // Already on the lane before the quay, facing along it: drive straight on (a small snap of the heading, as the instant dock does).
    const rel = [ship.x - f.moor.x, ship.z - f.moor.z], along = rel[0]! * f.out[0] + rel[1]! * f.out[1], lat = rel[0]! * f.across[0] + rel[1]! * f.across[1]
    if (along < 0 && -along <= D.turnOut[D.turnOut.length - 1]! && Math.abs(lat) <= D.laneTol && Math.abs(dh) <= D.laneAngle) cand.push({ total: -along, f, out: -along })
    const start = { x: ship.x, z: ship.z, theta: thetaOf(ship.heading) }
    for (const out of D.turnOut) {
      const t = lanePoint(f, -out), T = { x: t.x, z: t.z, theta: thetaOf(f.moor.heading) }
      for (const r of D.turnRadii) for (const path of dubinsAll(start, T, r)) if (path.length + out <= D.maxPath) cand.push({ total: path.length + out, f, path, out })
    }
  }
  if (!cand.length) return 'tooLong'
  cand.sort((a, b) => a.total - b.total)
  const runOk = new Map<string, boolean>()
  for (const c of cand) {
    const key = `${c.f === frames[0] ? 0 : 1}:${c.out}`
    const run = straightLeg(c.f, 'in', -c.out, 0, D.inSpeed, D.inAccel, D.inAccel, 0)
    let ok = runOk.get(key)
    if (ok === undefined) { ok = pathClear(hash, seed, run.pose, run.length); runOk.set(key, ok) }
    if (!ok) continue
    if (!c.path) return { frame: c.f, legs: [run], pauseAfter: [0], length: c.out }
    const curve = curveLeg(c.path, D.cruise, D.inSpeed)
    if (!pathClear(hash, seed, curve.pose, curve.length)) continue
    return { frame: c.f, legs: [curve, run], pauseAfter: [0, 0], length: c.total }
  }
  return 'blocked'
}

/**
 * The undocking plan (forward only, Q338): drive straight on along the lane, the way the ship lies, `leadOut` m (shortened by 2 m at a time to the clear part, at least `leadOutMin`: `blocked`), ending at `outSpeed`, and hand
 * control back. Other ships on the way are yielded to at run time. (`ships` is kept for the caller's signature: the forward run has no U-turn to fit round them.)
 */
export function planUndocking(f: DockFrame, hash: ColliderHash | undefined, seed: number, _ships: readonly Circle[] = []): DockPlan {
  const D = TUNING.dock
  let L = D.leadOut, blocked = false
  for (;; L -= 2) {
    if (L < D.leadOutMin) { L = D.leadOutMin; blocked = true; break }
    if (pathClear(hash, seed, straightLeg(f, 'out', 0, L, D.outSpeed, D.inAccel, D.inAccel, D.outSpeed).pose, L)) { blocked = L < D.leadOut; break }
  }
  const leg = straightLeg(f, 'out', 0, L, D.outSpeed, D.inAccel, D.inAccel, D.outSpeed)
  return { frame: f, legs: [leg], pauseAfter: [0], length: L, ...(blocked ? { blocked: true } : {}) }
}

/** Is the hull clear of every ship circle at `p`? (The end pose of a cinematic, checked before the ship is moved there at once.) */
export function poseClearOfShips(p: Pose, ships: readonly Circle[], clearance: number = TUNING.dock.clearance): boolean {
  for (const [cx, cz] of hullAt(p)) for (const o of ships) {
    const rr = TUNING.collision.hullRadius + o.r + clearance
    if ((cx - o.x) ** 2 + (cz - o.z) ** 2 < rr * rr) return false
  }
  return true
}

/** Is the hull clear of the ship circles all along a path of `length` m (sampled every `sample` m)? */
export function clearOfShips(pose: (s: number) => Pose, length: number, ships: readonly Circle[], clearance: number = TUNING.dock.clearance): boolean {
  if (!ships.length) return true
  const n = Math.max(1, Math.ceil(length / TUNING.dock.sample - 1e-9))
  for (let i = 0; i <= n; i++) if (!poseClearOfShips(pose(Math.min(length, (i / n) * length)), ships, clearance)) return false
  return true
}

/**
 * Q443: the plan to move the waiting player's boat aside for a ship that cannot leave the dock past it: the shortest clear path (a Dubins curve, or a straight line along the ship's own heading either way; stops at the end)
 * to a pose `makeWayOff` m off the lane's centreline (the open side), near where the ship is along the lane (shifted by 0, -10, +10 m), lying either way. The path must be clear of the static colliders and, with no margin, of `keepPath`
 * (the leaving ship's hull and the other vessels near); the end pose must be clear of `keepEnd` (the leaving ship's lane and every ship near). Undefined: boxed in.
 */
export function planMakeWay(ship: Pose & { speed: number }, f: DockFrame, keepPath: readonly Circle[], keepEnd: readonly Circle[], hash: ColliderHash | undefined, seed: number): DockPlan | undefined {
  const D = TUNING.dock, s0 = (ship.x - f.moor.x) * f.out[0] + (ship.z - f.moor.z) * f.out[1]
  const start = { x: ship.x, z: ship.z, theta: thetaOf(ship.heading) }
  const cand: { len: number; leg: PathLeg }[] = []
  for (const off of D.makeWayOff) for (const ds of [0, -10, 10]) for (const fr of [f, flipFrame(f)]) {
    const lp = lanePoint(fr, s0 + ds), end: Pose = { x: lp.x + f.across[0] * off, z: lp.z + f.across[1] * off, heading: fr.moor.heading }
    if (!poseClear(hash, seed, end) || !poseClearOfShips(end, keepEnd)) continue
    const T = { x: end.x, z: end.z, theta: thetaOf(end.heading) }
    for (const r of D.turnRadii) for (const path of dubinsAll(start, T, r)) cand.push({ len: path.length, leg: curveLeg(path, D.cruise, 0) })
  }
  // straight lines along the ship's own heading, either way, that end clear and well off the lane's centreline
  const [sfx, sfz] = forward(ship.heading)
  for (const L of D.backOffs) for (const dir of [-1, 1] as const) {
    const pose = (q: number): Pose => ({ x: ship.x + sfx * dir * Math.min(q, L), z: ship.z + sfz * dir * Math.min(q, L), heading: ship.heading }), e = pose(L)
    const lat = (e.x - f.moor.x) * f.across[0] + (e.z - f.moor.z) * f.across[1]
    if (lat >= D.makeWayOff[0]! - 2 && poseClear(hash, seed, e) && poseClearOfShips(e, keepEnd)) cand.push({ len: L, leg: { kind: dir < 0 ? 'reverse' : 'in', length: L, pose, speed: D.backSpeed, accel: D.backAccel, decel: D.backAccel, endSpeed: 0 } })
  }
  // (the boats may already touch or overlap a little where the leaving ship swung against the player: the path may not come closer than they are now)
  const start0 = Math.min(0, ...hullAt(ship).flatMap(([cx, cz]) => keepPath.map((o) => Math.hypot(cx - o.x, cz - o.z) - TUNING.collision.hullRadius - o.r))) - 0.02
  cand.sort((a, b) => a.len - b.len)
  for (const c of cand) {
    if (c.len > D.maxPath) break
    if (!pathClear(hash, seed, c.leg.pose, c.leg.length) || !clearOfShips(c.leg.pose, c.leg.length, keepPath, start0)) continue
    return { frame: f, legs: [c.leg], pauseAfter: [0], length: c.len }
  }
  return undefined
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
