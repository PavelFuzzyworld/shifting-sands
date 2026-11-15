// Auto-dock geometry and autopilot (Q302). Pure: no engine, no DOM. A village's dock has a MOOR pose (the player's ship lies beside the pier facing
// out to sea, `Dock.x / z / heading`) and a LANE: the straight line from the moor point out along the harbor direction. The gaps between the piers
// (15 m) are too narrow to turn the hull in, so the ship docks "reverse-in": it sails a smooth Dubins curve (dubins.ts) to a turn pose on the lane,
// `turnOut` m out and facing out, stops, and backs straight in, stern first. Undocking is a straight run out along the lane. Every path is checked
// against the static colliders before it starts (`pathClear`); other ships are handled at run time by yielding (`yieldBlocked`).
// All headings are the game's psi (forward = (-sin psi, -cos psi)).
import { buried, nearby, type ColliderHash } from './collision.ts'
import { dubinsAll, dubinsPose, psiOf, thetaOf, type DubinsPath } from './dubins.ts'
import { HULLS } from './hulls.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { forward } from './axes.ts'
import type { Village } from './village.ts'

type Pose = { x: number; z: number; heading: number }
type Frame = Pick<Village, 'harbor' | 'docks'>

export interface DockFrame {
  vi: number
  slot: number
  moor: { x: number; z: number; heading: number }
  /** The harbor direction h (out to sea) and the across axis r = (-hz, hx). */
  out: [number, number]
  across: [number, number]
}

/** The frame of village `vi`'s built dock `slot` (undefined when that slot is not built). */
export function dockFrame(v: Frame, vi: number, slot: number): DockFrame | undefined {
  const d = v.docks.find((k) => k.slot === slot)
  if (!d) return undefined
  const [hx, hz] = v.harbor
  return { vi, slot, moor: { x: d.x, z: d.z, heading: d.heading }, out: [hx, hz], across: [-hz, hx] }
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

export type LegKind = 'curve' | 'reverse' | 'out'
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
  /** Undocking only: the lead-out run is shorter than leadOut because something is in the way (the run is leadOutMin then). */
  blocked?: boolean
}
export type PlanFail = 'blocked' | 'tooLong'

/** The centres of the three hull circles of a ship at `p`. */
function hullAt(p: Pose): [number, number][] {
  const [fx, fz] = forward(p.heading), sp = TUNING.collision.hullSpacing
  return [sp, 0, -sp].map((o): [number, number] => [p.x + fx * o, p.z + fz * o])
}

/** Is the hull clear along a path of `length` m? Every `sample` m (and at the end) each hull circle must keep `clearance` m from every static collider (ships are ignored: they are yielded to at run time; palms are solid: the autopilot is slow), and no centre may be in the world's rim. */
export function pathClear(hash: ColliderHash | undefined, seed: number, pose: (s: number) => Pose, length: number): boolean {
  const D = TUNING.dock, C = TUNING.collision, lim = TUNING.world.size / 2 - TUNING.world.rimWidth
  const n = Math.max(1, Math.ceil(length / D.sample - 1e-9))
  for (let i = 0; i <= n; i++) {
    const p = pose(Math.min(length, (i / n) * length))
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
  }
  return true
}

const straightLeg = (f: DockFrame, kind: 'reverse' | 'out', from: number, to: number, speed: number, accel: number, decel: number, endSpeed: number): PathLeg => {
  // `from` / `to`: metres out from the moor where the leg starts and ends. The heading is the moor's the whole way (a reverse leg moves with the stern leading).
  const len = Math.abs(to - from), dir = Math.sign(to - from)
  return { kind, length: len, pose: (s) => { const q = lanePoint(f, s >= len ? to : from + dir * s); return { x: q.x, z: q.z, heading: f.moor.heading } }, speed, accel, decel, endSpeed }
}

const curveLeg = (p: DubinsPath, speed: number): PathLeg => ({
  kind: 'curve', length: p.length,
  pose: (s) => { const q = dubinsPose(p, s); return { x: q.x, z: q.z, heading: psiOf(q.theta) } },
  speed, accel: TUNING.dock.accel, decel: TUNING.dock.decel, endSpeed: 0,
})

/** The docking plan from the ship's pose: the shortest clear curve + reverse (see the file header), or why there is none. A ship already at the moor docks at once (no legs). */
export function planDocking(ship: Pose & { speed: number }, f: DockFrame, hash: ColliderHash | undefined, seed: number): DockPlan | PlanFail {
  const D = TUNING.dock
  const dh = Math.atan2(Math.sin(ship.heading - f.moor.heading), Math.cos(ship.heading - f.moor.heading))
  if (Math.hypot(ship.x - f.moor.x, ship.z - f.moor.z) < D.instantDist && Math.abs(dh) < D.instantAngle) return { frame: f, legs: [], pauseAfter: [], length: 0 }
  const start = { x: ship.x, z: ship.z, theta: thetaOf(ship.heading) }
  const cand: { total: number; path: DubinsPath; out: number }[] = []
  for (const out of D.turnOut) {
    const t = lanePoint(f, out), T = { x: t.x, z: t.z, theta: thetaOf(f.moor.heading) }
    for (const r of D.turnRadii) for (const path of dubinsAll(start, T, r)) if (path.length + out <= D.maxPath) cand.push({ total: path.length + out, path, out })
  }
  if (!cand.length) return 'tooLong'
  cand.sort((a, b) => a.total - b.total)
  const reverseOk = new Map<number, boolean>()
  for (const c of cand) {
    let rev = reverseOk.get(c.out)
    const back = straightLeg(f, 'reverse', c.out, 0, D.reverseSpeed, D.reverseAccel, D.reverseAccel, 0)
    if (rev === undefined) { rev = pathClear(hash, seed, back.pose, back.length); reverseOk.set(c.out, rev) }
    if (!rev) continue
    const curve = curveLeg(c.path, D.cruise)
    if (!pathClear(hash, seed, curve.pose, curve.length)) continue
    return { frame: f, legs: [curve, back], pauseAfter: [D.turnPause, 0], length: c.total }
  }
  return 'blocked'
}

/** The undocking plan: straight out along the lane to the largest lead-out (leadOut down to leadOutMin) that is clear. */
export function planUndocking(f: DockFrame, hash: ColliderHash | undefined, seed: number): DockPlan {
  const D = TUNING.dock
  let L = D.leadOut, blocked = false
  for (;; L -= 2) {
    if (L < D.leadOutMin) { L = D.leadOutMin; blocked = true; break }
    const leg = straightLeg(f, 'out', 0, L, D.outSpeed, D.accel, D.decel, D.outSpeed)
    if (pathClear(hash, seed, leg.pose, leg.length)) break
  }
  const leg = straightLeg(f, 'out', 0, L, D.outSpeed, D.accel, D.decel, D.outSpeed)
  return { frame: f, legs: [leg], pauseAfter: [0], length: L, ...(blocked ? { blocked } : {}) }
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
  run.v = 0
  if (pause > 0) run.wait = pause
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

export interface DockOffer { vi: number; slot: number; dist: number; state: 'ok' | 'tooFast' }
/** The built dock of a FOUND village nearest the ship (ship to moor point) within offerRange, none of whose blocking berths is claimed by a trader (`claimed(vi)`); 'tooFast' above offerSpeed. */
export function offerDock(villages: readonly { vi: number; found: boolean; village: Pick<Village, 'harbor' | 'docks'> }[], ship: { x: number; z: number; vx: number; vz: number }, claimed: (vi: number) => ReadonlySet<number>): DockOffer | undefined {
  const D = TUNING.dock
  let best: DockOffer | undefined
  for (const e of villages) {
    if (!e.found) continue
    let taken: ReadonlySet<number> | undefined
    for (const d of e.village.docks) {
      const dist = Math.hypot(ship.x - d.x, ship.z - d.z)
      if (dist > D.offerRange || (best && dist >= best.dist)) continue
      taken ??= claimed(e.vi)
      if (blockingBerths(e.village, d.slot).some((j) => taken!.has(j))) continue
      best = { vi: e.vi, slot: d.slot, dist, state: Math.hypot(ship.vx, ship.vz) > D.offerSpeed ? 'tooFast' : 'ok' }
    }
  }
  return best
}
