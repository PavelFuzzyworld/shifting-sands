// Q630 (Pavel 2026-11-22, riding a train: "we need some kind of 'look around' mode. hold Circle for a short time to enable cinematic mode, where train cameras allow us to take in the
// views from a first person POV"): the look-around camera while the boat rides a train. PURE: no engine, no DOM (src/main.ts feeds it the controls and places the camera; the plan is docs/look-around-plan.md).
// The BOAT view (first person on the deck, opening looking BACKWARDS along the track), the TUG view (first person on the tug's foredeck, ahead down the track) and the TRACKSIDE shots (slice 2: a fixed camera beside the track ahead, panning to follow the train from the tug along the cars to your boat, then a cut to the next camera ahead).
// The orbit camera (cam.yaw / pitch / distance) is never touched: leaving look-around gives the riding orbit back exactly.
import { TUNING } from './tuning.ts'
import type { Vessel } from './vessel.ts'
import { aheadOfHead, bodyLength, bodyPoint, slotOffset, trainLength, trainSpeed, type CarFrame, type Train } from './trains.ts'

export type LookView = 'boat' | 'tug' | 'trackside'
/** The views D-pad up / down step through (Q630 slice 2 added the trackside shots). */
export const LOOK_VIEWS: readonly LookView[] = ['boat', 'tug', 'trackside']

/** The Circle / Backspace hold: `t` s held so far; `armed` = the button was seen UP since the last time it fired (or since riding began): a Circle still held from the coupling's Skip, from the pause menu's resume or from the hold that just went in never counts. */
export interface LookHold { t: number; armed: boolean }
export const newLookHold = (): LookHold => ({ t: 0, armed: false })
/** One tick of the hold: true exactly once, when `held` has lasted TUNING.lookAround.hold s (it then needs a release before it can fire again). */
export function stepLookHold(h: LookHold, held: boolean, dt: number): boolean {
  if (!held) { h.armed = true; h.t = 0; return false }
  if (!h.armed) return false
  h.t += dt
  if (h.t < TUNING.lookAround.hold) return false
  h.armed = false
  h.t = 0
  return true
}
/** 0..1: how far the hold has come (for the ring). */
export const holdShare = (h: LookHold): number => (h.armed ? Math.min(1, h.t / TUNING.lookAround.hold) : 0)

/** Where the eye is and which way it looks: `yaw` = the heading it looks along (sim convention, forward = (-sin, -cos)), `pitch` = up positive (rad). */
export interface EyePose { x: number; y: number; z: number; yaw: number; pitch: number }

/** A trackside shot: the camera's place (x, y, z), the foot it was planned for (fx, fz) and the track's direction there (dx, dz), the side of the track it stands on, its age (s) and how long its line of sight has been blocked (s). */
export interface Shot { x: number; y: number; z: number; fx: number; fz: number; dx: number; dz: number; side: 1 | -1; age: number; blocked: number; /** Q642: the train has been within shotMiss of the camera at some time in the shot. */ came?: boolean }
export interface Vec3 { x: number; y: number; z: number }
/** What look-around is doing: `on`, the `view`, how far the stick has turned it (`yaw` from the eye's heading, `pitch` up positive), the seconds since the view was entered (`cutT`: the view's name), the low-passed eye height (`eyeY`, undefined = take the next one at once). Trackside: the current `shot`, the `side` of the last one (kept), the low-passed `aim` point (undefined = snap to the next) and `retry` = the lead (m) to try next while no shot could be planned. */
export interface LookState { on: boolean; /** Q642: seconds the broadcast plan has not been stale (trackside shots wait for shotCalm). */ calm?: number; view: LookView; yaw: number; pitch: number; cutT: number; eyeY?: number; shot?: Shot; side: 1 | -1; aim?: Vec3; /** Trackside: the shot camera's own yaw (sim heading convention), turned slowly toward the train's middle. */ aimYaw?: number; retry?: number; /** Q652: the aerial camera (shown while trackside has no ground shot): its low-passed offset from the train's middle (x, z), the low-passed height of the ground under the middle (y) and of the eye (ey); undefined = snap to the next. */ air?: { x: number; z: number; y: number; ey: number }; /** Ticks to wait before the next attempt to plan a shot (planning is not free: with no clear spot it tries every 8 ticks). */ wait?: number; /** Why each shot ended, oldest first (the last 40; for tests and the debug state). */ ends?: ShotEnd[] }
/** Why a shot ended: the boat passed the foot, the shot ran out of time, the train missed the camera, or the line of sight to the foot stayed blocked. */
export type ShotEnd = 'past' | 'max' | 'miss' | 'blocked'
/** Forgets the trackside shot (a new look-around, a new view): a shot from before must never come back. */
export function clearShot(s: LookState): void { s.shot = undefined; s.aim = undefined; s.aimYaw = undefined; s.retry = undefined; s.wait = undefined; s.calm = undefined; s.air = undefined } // (Q642 review: `calm` too, or a trackside entry after time in another view would cut at once on a plan that recovered only just now)
export const newLookState = (): LookState => ({ on: false, view: 'boat', yaw: TUNING.lookAround.yawStart.boat, pitch: 0, cutT: 0, side: 1 })

/** Wraps an angle into (-PI, PI]. */
export const wrapAngle = (a: number): number => a - 2 * Math.PI * Math.ceil(a / (2 * Math.PI) - 0.5)

/** Steps to the previous (-1) / next (+1) view of `views` (wrapping): a cut, the turn back at the view's start. */
export function stepView(s: LookState, step: number, views: readonly LookView[] = LOOK_VIEWS): void {
  const n = views.length, i = Math.max(0, views.indexOf(s.view))
  s.view = views[(((i + step) % n) + n) % n]!
  resetLook(s)
  s.cutT = 0
  s.eyeY = undefined
  clearShot(s) // (a trackside view starts with a fresh shot)
}
/** The turn back at the view's start (R3 / R): the view's first yaw, level. */
export function resetLook(s: LookState): void { s.yaw = TUNING.lookAround.yawStart[s.view]; s.pitch = 0 }

/** The stick (or drag) turns the view: `dx` right positive, `dy` up positive, both in radians (already times the speed and the time); the same directions as the orbit camera's, so inverted vertical look
 *  (`invertY`, Pavel's preference: up looks DOWN) applies. Yaw is clamped to the view's yawMax (the boat view turns all the way round and wraps), pitch to pitchMin..pitchMax (trackside: +-0.4). */
export function turnLook(s: LookState, dx: number, dy: number, view: LookView, invertY: boolean): void {
  const K = TUNING.lookAround, yawMax = K.yawMax[view]
  s.yaw += -dx
  s.yaw = view === 'boat' ? wrapAngle(s.yaw) : Math.max(-yawMax, Math.min(yawMax, s.yaw))
  s.pitch -= (invertY ? 1 : -1) * dy
  const lo = view === 'trackside' ? -0.4 : K.pitchMin, hi = view === 'trackside' ? 0.4 : K.pitchMax
  s.pitch = Math.max(lo, Math.min(hi, s.pitch))
}
/** Trackside only: with the stick idle the turn springs back to the shot's own aim (TUNING.lookAround.relax s). */
export function relaxLook(s: LookState, dt: number): void {
  if (s.view !== 'trackside') return
  const k = Math.exp(-dt / TUNING.lookAround.relax)
  s.yaw *= k
  s.pitch *= k
}

/** The BOAT view's eye: `p` (the boat's pose: x, z, the pivot's y, heading) moved `bow` m along the heading and `up` m up (the vessel's row of TUNING.lookAround.eye); it looks along the heading, level. */
export function boatEye(p: { x: number; y: number; z: number; heading: number; pitch?: number }, vessel: Vessel, ground?: (x: number, z: number) => number): EyePose {
  // (Pavel 2026-11-25: "the boat rises up and blocks half the screen at times": a level eye `bow` m aft of the pivot is overtaken by the stern when the car tilts; like tugEye, the (bow, up) offset turns
  // with the boat's PITCH (`p.pitch`, the slope: nose up positive, as the hull is drawn with rotX = -pitch), the eye still looking level)
  const e0 = TUNING.lookAround.eye[vessel], th = p.pitch ?? 0, c = Math.cos(th), sn = Math.sin(th), run = e0.bow * c - e0.up * sn
  const e = { bow: run, up: e0.bow * sn + e0.up * c }, x = p.x - Math.sin(p.heading) * e.bow, z = p.z - Math.cos(p.heading) * e.bow
  // Q642 (the CI soak, 2026-11-23: the sailboat's eye 0.92 m over the sand on seed 1): `p.y` is the ground under the boat's MIDDLE, the eye stands `bow` m off it (toward the stern), so on a dune that rises behind the boat it sank toward the sand there; with `ground` the eye keeps at least `eyeFloor` m over the ground under ITSELF.
  const y = ground ? Math.max(p.y + e.up, ground(x, z) + TUNING.lookAround.eyeFloor) : p.y + e.up
  return { x, y, z, yaw: p.heading, pitch: 0 }
}
/** The TUG view's eye: the tug's middle moved `u` x its length ahead along its direction and `up` m above its pivot (`pose` = its CarPose, `frame` = its CarFrame); it looks down the track. The offset turns with the tug's PITCH (Pavel 2026-11-23: "the camera doesn't follow the lead tug": on a dune the bow rose round a level eye, which ended up inside the hull): the slope is -rotX (CarPose: rotX = -atan2(front - back, run) for an unflipped car, and a tug is never flipped); the look stays level (yaw only). */
export function tugEye(pose: { y: number; len: number; rotX?: number }, frame: CarFrame): EyePose {
  const K = TUNING.lookAround.tugEye, th = -(pose.rotX ?? 0), c = Math.cos(th), sn = Math.sin(th), along = pose.len * K.u
  const run = along * c - K.up * sn // (along the ground's direction: the up vector leans back on a climb)
  return { x: frame.x + frame.dx * run, y: pose.y + along * sn + K.up * c, z: frame.z + frame.dz * run, yaw: frame.h, pitch: 0 }
}
/** The low-pass on the eye's height (the ground under a car bumps): the first call snaps. */
export function smoothEyeY(s: LookState, y: number, dt: number): number {
  s.eyeY = s.eyeY === undefined ? y : s.eyeY + (y - s.eyeY) * (1 - Math.exp(-dt / TUNING.lookAround.eyeSmooth))
  return s.eyeY
}
/** The point the camera looks at: 20 m from the eye along its heading turned by `yawOff` and tilted by `pitchOff` (both added to the eye's own). */
export function lookTarget(e: EyePose, yawOff: number, pitchOff: number): { x: number; y: number; z: number } {
  const yaw = e.yaw + yawOff, pitch = e.pitch + pitchOff, R = 20, c = Math.cos(pitch)
  return { x: e.x - Math.sin(yaw) * c * R, y: e.y + Math.sin(pitch) * R, z: e.z - Math.cos(yaw) * c * R }
}

// ---------- Q630 slice 2: the trackside shots ----------

/** A point of the train's way and the direction there. */
export interface PathPoint { x: number; z: number; dx: number; dz: number }
/** The train's way for a shot: `ahead(a)` = the point `a` m ahead of the head along the broadcast schedule (beyond it, the head's arc), `body(d)` = the point `d` m behind the head along the train (d < 0: ahead of it), `tail` = how far behind the head the boat's middle is. */
export interface LookPath { ahead(a: number): PathPoint; body(d: number): PathPoint; tail: number; /** Q650: the train's speed now (m/s; cruise unless it slowed for a T4). Omitted: cruise. */ speed?: number; /** Q642: how many m ahead of the head the broadcast plan can be trusted: until the next plan replaces it (planEvery s after its start; a fresh plan sees the other train moved and may steer elsewhere) (beyond it `ahead` is the head's own arc, which cannot foresee the next steering decision); -1 = the plan is stale (the train is off it); undefined = no plan at all (always the head's arc). */ planned?: number }

/** `trainPath` of train `t` at the trains' clock `clock`: the broadcast plan holds where the train's MIDDLE will be each `planStep` s, so a point `a` m ahead of the head is where the middle is (L/2 + a) / speed s (the train's speed now, trainSpeed) from now. */
export function trainPath(t: Train, clock: number): LookPath {
  const K = TUNING.trains, half = trainLength(t.kind) / 2, pts = t.plan?.pts
  let n = pts ? pts.length / 4 : 0
  // Q642: the plan's forward simulation can include a RESPAWN (a stuck head put at a clear spot: a jump of hundreds of metres between two steps): the train will not fly there, so the plan ends at the jump (beyond it the head's own arc is used; seed 5's foot was 470 m off)
  if (pts) for (let i = 0; i + 1 < n; i++) if (Math.hypot(pts[i * 4 + 5]! - pts[i * 4 + 1]!, pts[i * 4 + 6]! - pts[i * 4 + 2]!) > TUNING.lookAround.planJump) { n = i + 1; break }
  /** Q642: the plan is only to be trusted while the train is where it said it would be by now: its middle at `clock` against the real middle. Off by more than `planStale` m (a steering decision the plan did not foresee, e.g. a hard turn) it is stale and the head's own arc is used. */
  let stale = false
  if (pts && n >= 2) {
    const f0 = (clock - t.plan!.t0) / K.planStep, i0 = Math.floor(f0)
    if (f0 >= 0 && i0 + 1 < n) {
      const u0 = f0 - i0, mid = bodyPoint(t, half)
      stale = Math.hypot(pts[i0 * 4 + 1]! + (pts[i0 * 4 + 5]! - pts[i0 * 4 + 1]!) * u0 - mid.x, pts[i0 * 4 + 2]! + (pts[i0 * 4 + 6]! - pts[i0 * 4 + 2]!) * u0 - mid.z) > TUNING.lookAround.planStale
    }
  }
  const planned = pts && n >= 2 ? stale ? -1 : (Math.min(t.plan!.t0 + (n - 1) * K.planStep, t.plan!.t0 + K.planEvery) - clock) * trainSpeed(t) - half : undefined
  return {
    speed: trainSpeed(t),
    planned,
    ahead: (a) => {
      if (pts && n >= 2 && !stale) {
        const f = (clock + (half + a) / trainSpeed(t) - t.plan!.t0) / K.planStep, i = Math.floor(f)
        if (f >= 0 && i + 1 < n) {
          const u = f - i, x0 = pts[i * 4 + 1]!, z0 = pts[i * 4 + 2]!, x1 = pts[i * 4 + 5]!, z1 = pts[i * 4 + 6]!, l = Math.hypot(x1 - x0, z1 - z0)
          const h = pts[i * 4 + 3]!
          return { x: x0 + (x1 - x0) * u, z: z0 + (z1 - z0) * u, dx: l > 1e-6 ? (x1 - x0) / l : -Math.sin(h), dz: l > 1e-6 ? (z1 - z0) / l : -Math.cos(h) }
        }
      }
      return aheadOfHead(t, a)
    },
    body: (d) => (d >= 0 ? bodyPoint(t, d) : aheadOfHead(t, -d)),
    tail: slotOffset(t) ?? bodyLength(t),
  }
}

/** What the planner asks of the world: the ground height, whether a camera may stand at (x, z) (inside the world, nothing solid within 3 m), whether the line from one point to another is free. */
export interface ShotEnv { ground(x: number, z: number): number; ok(x: number, z: number): boolean; los(a: Vec3, b: Vec3): boolean; /** Called once per plan, before any line of sight is asked: the game builds the prop tiles round the foot, so a rock the renderer draws is a solid the planner sees. Optional. */ prepare?(x: number, z: number): void }

/** The terrain part of a line of sight: the ground (plus `margin` m) stays below the line from `a` to `b`, sampled every TUNING.lookAround.losStep m. */
export function groundLos(ground: (x: number, z: number) => number, a: Vec3, b: Vec3, margin = 0.3): boolean {
  const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(len / TUNING.lookAround.losStep))
  for (let i = 1; i < n; i++) { const u = i / n, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u; if (ground(x, z) + margin > a.y + (b.y - a.y) * u) return false }
  return true
}

/** Plans a shot: its foot is `lead` m ahead of the head; the camera stands `shotSide` m to `prefSide` of the track (else the other side: the 180-degree rule keeps the side while it can), `shotJitter` m along it, at the first spot that is `ok`, sees the foot and 25 m either side of it at 2.5 m above the ground. Undefined when none is. */
export function planShot(path: LookPath, env: ShotEnv, prefSide: 1 | -1, lead: number): Shot | undefined {
  const K = TUNING.lookAround, f = path.ahead(lead), nx = -f.dz, nz = f.dx, gf = env.ground(f.x, f.z)
  const sides: (1 | -1)[] = [prefSide, prefSide === 1 ? -1 : 1]
  const spots: { x: number; z: number; side: 1 | -1 }[] = [] // (the cheap check first, on every candidate, in order: only the spots that pass are looked from)
  for (const side of sides) for (const off of K.shotSide) for (const j of K.shotJitter) {
    const x = f.x + nx * side * off + f.dx * j, z = f.z + nz * side * off + f.dz * j
    if (env.ok(x, z)) spots.push({ x, z, side })
  }
  if (spots.length === 0) return undefined
  env.prepare?.(f.x, f.z)
  for (const q of spots) {
    const eye = { x: q.x, y: Math.max(env.ground(q.x, q.z) + K.shotUp, gf + 1.5), z: q.z }
    if ([-25, 0, 25].every((s) => { const px = f.x + f.dx * s, pz = f.z + f.dz * s; return env.los(eye, { x: px, y: env.ground(px, pz) + 2.5, z: pz }) })) return { x: eye.x, y: eye.y, z: eye.z, fx: f.x, fz: f.z, dx: f.dx, dz: f.dz, side: q.side, age: 0, blocked: 0 }
  }
  return undefined
}

/** Where a shot wants to look: the train's MIDDLE (halfway from the head to the boat), a point that slides smoothly along the track, at a height fixed for the shot (2.5 m over the ground at the foot). Pavel 2026-11-23: "they keep on focusing each passing carriage and it ends up being incredibly shaky. don't try to focus on a particular carriage, keep the camera steady and move it slowly": it was the body point nearest the camera (on a 4 m grid, at the ground's height under it), which hopped from car to car. The camera turns toward it slowly (stepTrackside: aimSmooth, at most aimRate). */
export function shotAim(path: LookPath, sh: { fx: number; fz: number }, ground: (x: number, z: number) => number): Vec3 {
  const p = path.body(path.tail / 2)
  return { x: p.x, y: ground(sh.fx, sh.fz) + 2.5, z: p.z }
}
/** The body point nearest the camera (from 10 m ahead of the head to the boat, every 4 m) and its distance (m). */
export function nearestBody(path: LookPath, eye: Vec3): { p: PathPoint; dist: number } {
  let best: PathPoint | undefined, bd = Infinity
  for (let d = -10; d <= path.tail + 1e-6; d += 4) { const p = path.body(d), q = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2; if (q < bd) { bd = q; best = p } }
  return { p: best!, dist: Math.sqrt(bd) }
}

/** Why the shot is over (see TUNING.lookAround.shotLead), or undefined while it goes on. */
export function shotOver(sh: Shot, path: LookPath): ShotEnd | undefined {
  const K = TUNING.lookAround, boat = path.body(path.tail), head = path.body(0)
  const along = (p: PathPoint): number => (p.x - sh.fx) * sh.dx + (p.z - sh.fz) * sh.dz
  if (along(boat) > K.shotPast) return 'past'
  if (sh.blocked > 0.5) return 'blocked'
  if (along(head) > 0 && nearestBody(path, sh).dist > K.shotMiss) return sh.came ? 'past' : 'miss' // (the head is past the foot and no part of the train is within shotMiss of the camera: it went by out of reach; Q642: if it HAD come within reach it passed, then curved away round a turn before the boat crossed the foot line (seed 3's 0.28 rad/s turn): that is a pass, not a miss)
  if (sh.age > K.shotMax) return 'max'
  return undefined
}

/** One tick of the trackside view: ends the shot when it is over (the reason is kept in `s.ends`), plans the next (while no spot is clear the lead grows by 10 m, wrapping back to shotLead at the longest a shot could still finish in time, and the plan is tried every 8 ticks: undefined = none yet, the caller shows the aerial camera meanwhile (Q652: aerialEye)), pans the aim (snapping on a cut) and returns the eye looking at it; `cut` = a new shot began this tick. */
export function stepTrackside(s: LookState, path: LookPath, env: ShotEnv, dt: number): { eye: EyePose; cut: boolean } | undefined {
  const K = TUNING.lookAround
  s.calm = path.planned === -1 ? 0 : (s.calm ?? 0) + dt // (Q642: how long the plan has been trusted: reset whenever the train is off it)
  const why = s.shot ? shotOver(s.shot, path) : undefined
  if (why) { s.ends = [...(s.ends ?? []).slice(-39), why]; s.shot = undefined; s.aim = undefined; s.aimYaw = undefined }
  let cut = false
  if (!s.shot) {
    if ((s.wait ?? 0) > 0) { s.wait!--; return undefined }
    const lead = s.retry ?? K.shotLead
    if (path.planned !== undefined && lead > path.planned) { if (lead > K.shotLead && path.planned >= K.shotLead) s.retry = K.shotLead; s.wait = 7; return undefined } // (Q642 review: a raised retry lead that this plan cannot reach goes back to shotLead, so a slower plan build can never stall it for good) // (Q642: the plan is replaced (or runs out) before the foot arrives: the foot would be the head's arc, blind to the next steering decision (seed 3's turn away right after a cut, 20 s of empty sand); wait for the next broadcast, the lead is kept)
    if (path.planned !== undefined && (s.calm ?? 0) < K.shotCalm) { s.wait = 7; return undefined } // (Q642: a plan that has not been stale for shotCalm s yet is not trusted (a new plan does not restart the count): seed 3's fresh plan was off by more than planStale 2 s after a cut, mid U-turn, and the shot stared at empty sand for 20 s)
    const sh = planShot(path, env, s.side, lead)
    if (!sh) {
      const cap = Math.min(K.shotLeadMax, (K.shotMax - 2) * (path.speed ?? TUNING.trains.cruise) - path.tail - K.shotPast) // (Q642: also at most shotLeadMax: a foot farther out is read from the broadcast so far ahead (plus its age) that a replan sends the train elsewhere: seed 3 stared 20 s at empty sand from a lead-134 shot) (a shot whose foot is farther than this cannot be over by 'past' within shotMax; 2 s of margin so a shot at the cap ends 'past', not 'max' in the same tick)
      s.retry = lead + 10 > cap ? K.shotLead : lead + 10; s.wait = 7
      return undefined
    }
    s.shot = sh; s.side = sh.side; s.retry = undefined; s.wait = undefined; s.aim = undefined; cut = true
  }
  const sh = s.shot, tgt = shotAim(path, sh, env.ground)
  s.air = undefined // (Q652: the aerial camera after this shot starts afresh, not from where it was before it)
  sh.age += dt
  if (!sh.came && (path.body(0).x - sh.fx) * sh.dx + (path.body(0).z - sh.fz) * sh.dz >= 0 && nearestBody(path, sh).dist <= K.shotMiss) sh.came = true // (Q642: only once the head has reached the foot line while in reach: the cut's 10 m-ahead sample is ~48 m away, which is not the train coming)
  // a steady, slow pan (Pavel 2026-11-23): the camera's own yaw eases toward the train's middle over aimSmooth s and never turns faster than aimRate rad/s; the pitch is fixed for the shot (level with the foot); a cut snaps
  const want = Math.atan2(-(tgt.x - sh.x), -(tgt.z - sh.z))
  if (s.aimYaw === undefined || cut || !s.aim) s.aimYaw = want
  else { const d = wrapAngle(want - s.aimYaw), step = d * (1 - Math.exp(-dt / K.aimSmooth)), lim = K.aimRate * dt; s.aimYaw = wrapAngle(s.aimYaw + Math.max(-lim, Math.min(lim, step))) }
  const reach = Math.max(10, Math.hypot(sh.fx - sh.x, sh.fz - sh.z))
  s.aim = { x: sh.x - Math.sin(s.aimYaw) * reach, y: tgt.y, z: sh.z - Math.cos(s.aimYaw) * reach }
  sh.blocked = env.los(sh, { x: sh.fx, y: env.ground(sh.fx, sh.fz) + 2.5, z: sh.fz }) ? 0 : sh.blocked + dt // (the line to the FOOT, where the train will pass: a far train behind a dune is just not in view yet; props streaming in later can still block the foot)
  const dx = s.aim.x - sh.x, dz = s.aim.z - sh.z
  return { eye: { x: sh.x, y: sh.y, z: sh.z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(s.aim.y - sh.y, Math.hypot(dx, dz)) }, cut }
}

/** Q652 (Pavel 2026-11-23: "it would be nice to get an instant camera angle when going to trackside. can/should we expand this definition to also include cameras in the sky? maybe we can switch to a quick overhead shot?"): the AERIAL camera of the trackside view, shown whenever no ground shot is planned (on entering trackside and between shots; stepTrackside returned undefined). It needs no schedule, so it is there at once: `airUp` m above the ground under the train's MIDDLE, `airOut` m to the side of the last shot (`s.side`, so the train keeps moving the same way across the picture), `airBack` m back along the train, looking down at the middle. The offset and the heights are low-passed over `airSmooth` s (a turn swings the camera round, a dune does not bob it); the middle itself is not, so the train never drifts out of the picture. The eye is always at least `airFloor` m above the ground under itself; with `env` it climbs by `airRaise` while the line to the middle is blocked or a solid stands at its spot. The first call (s.air undefined) snaps. */
export function aerialEye(s: LookState, path: LookPath, ground: (x: number, z: number) => number, dt: number, env?: Pick<ShotEnv, 'ok' | 'los'>): EyePose {
  const K = TUNING.lookAround, m = path.body(path.tail / 2), nx = -m.dz * s.side, nz = m.dx * s.side
  const ox = nx * K.airOut - m.dx * K.airBack, oz = nz * K.airOut - m.dz * K.airBack, gy = ground(m.x, m.z)
  let ey = Math.max(gy + K.airUp, ground(m.x + ox, m.z + oz) + K.airFloor)
  if (env) { const base = ey, mid = { x: m.x, y: gy + 2.5, z: m.z }; for (const r of K.airRaise) { ey = base + r; if ((r > 0 || env.ok(m.x + ox, m.z + oz)) && env.los({ x: m.x + ox, y: ey, z: m.z + oz }, mid)) break } } // (review: a tall prop (a rock, a tower) by the track must not hide the train or hold the eye: climb until clear; a raised eye is over any 3 m solid round the spot; none clear = the highest. The heights are low-passed below, so it climbs smoothly)
  if (!s.air) s.air = { x: ox, z: oz, y: gy, ey }
  else { const k = 1 - Math.exp(-dt / K.airSmooth), a = s.air; a.x += (ox - a.x) * k; a.z += (oz - a.z) * k; a.y += (gy - a.y) * k; a.ey += (ey - a.ey) * k }
  const x = m.x + s.air.x, z = m.z + s.air.z, y = Math.max(s.air.ey, ground(x, z) + K.airFloor)
  const dx = m.x - x, dz = m.z - z, ty = s.air.y + 2.5
  return { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(ty - y, Math.hypot(dx, dz)) }
}
