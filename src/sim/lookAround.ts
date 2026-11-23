// Q630 (Pavel 2026-11-22, riding a train: "we need some kind of 'look around' mode. hold Circle for a short time to enable cinematic mode, where train cameras allow us to take in the
// views from a first person POV"): the look-around camera while the boat rides a train. PURE: no engine, no DOM (src/main.ts feeds it the controls and places the camera; the plan is docs/look-around-plan.md).
// Slice 1: the BOAT view (first person on the deck, opening looking BACKWARDS along the track) and the TUG view (first person on the tug's foredeck, ahead down the track); the types are ready for the TRACKSIDE shots (slice 2).
// The orbit camera (cam.yaw / pitch / distance) is never touched: leaving look-around gives the riding orbit back exactly.
import { TUNING } from './tuning.ts'
import type { Vessel } from './vessel.ts'
import type { CarFrame } from './trains.ts'

export type LookView = 'boat' | 'tug' | 'trackside'
/** The views D-pad left / right step through (slice 1: the boat and the tug; slice 2 adds 'trackside'). */
export const LOOK_VIEWS: readonly LookView[] = ['boat', 'tug']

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

/** What look-around is doing: `on`, the `view`, how far the stick has turned it (`yaw` from the eye's heading, `pitch` up positive), the seconds since the last cut (`cutT`: the view's name), the low-passed eye height (`eyeY`, undefined = take the next one at once). Slice 2 adds the trackside shot and its aim. */
export interface LookState { on: boolean; view: LookView; yaw: number; pitch: number; cutT: number; eyeY?: number }
export const newLookState = (): LookState => ({ on: false, view: 'boat', yaw: TUNING.lookAround.yawStart.boat, pitch: 0, cutT: 0 })

/** Wraps an angle into (-PI, PI]. */
export const wrapAngle = (a: number): number => a - 2 * Math.PI * Math.ceil(a / (2 * Math.PI) - 0.5)

/** Steps to the previous (-1) / next (+1) view of `views` (wrapping): a cut, the turn back at the view's start. */
export function stepView(s: LookState, step: number, views: readonly LookView[] = LOOK_VIEWS): void {
  const n = views.length, i = Math.max(0, views.indexOf(s.view))
  s.view = views[(((i + step) % n) + n) % n]!
  resetLook(s)
  s.cutT = 0
  s.eyeY = undefined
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
export function boatEye(p: { x: number; y: number; z: number; heading: number }, vessel: Vessel): EyePose {
  const e = TUNING.lookAround.eye[vessel]
  return { x: p.x - Math.sin(p.heading) * e.bow, y: p.y + e.up, z: p.z - Math.cos(p.heading) * e.bow, yaw: p.heading, pitch: 0 }
}
/** The TUG view's eye: the tug's middle moved `u` x its length ahead along its direction and `up` m above its pivot (`pose` = its CarPose, `frame` = its CarFrame); it looks down the track. */
export function tugEye(pose: { y: number; len: number }, frame: CarFrame): EyePose {
  const K = TUNING.lookAround.tugEye
  return { x: frame.x + frame.dx * pose.len * K.u, y: pose.y + K.up, z: frame.z + frame.dz * pose.len * K.u, yaw: frame.h, pitch: 0 }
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
