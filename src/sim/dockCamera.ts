// The camera while the ship docks and leaves (Q302; Q338 forward-only docks). Pure: no engine. The cinematic views sit on the OPEN side of the moored ship (away from the quay and the wall: the dock frame's
// `across`), turned a little toward its stern (three-quarter), so no pier, flag or wall stands between the camera and the ship; the camera engine's `yaw` convention is: yaw = ship heading puts the
// camera BEHIND the ship, heading + PI in front of the bow, so yaw `open` = atan2(across) puts it straight out on the open side.
import type { DockFrame, DockPlan, PathRun } from './autodock.ts'
import { TUNING } from './tuning.ts'

export interface CamPose { yaw: number; pitch: number; distance: number }
export type DockCamPhase = 'docking' | 'docked' | 'undocking'

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u

/** How far a run has come, 0..1 (the share of the plan's length done). */
export function planProgress(plan: DockPlan, run: PathRun): number {
  if (plan.length <= 0) return 1
  let done = 0
  for (let i = 0; i < run.leg && i < plan.legs.length; i++) done += plan.legs[i]!.length
  return Math.max(0, Math.min(1, (done + run.s) / plan.length))
}

/** Q436 (Pavel, 2026-11-18: "when cutting an animation short, also perform a camera change ... in general, add more camera changes to the animations"): the manoeuvre scenes are cut into SHOTS,
 *  with a hard camera cut (no glide) between them: an opening shot for the first TUNING.cine.cut seconds, then the closing one. Which shot `life` seconds into a phase is: */
export function dockShot(phase: DockCamPhase | TrainCamPhase, life: number): 0 | 1 {
  return (phase === 'docking' || phase === 'undocking' || phase === 'approach') && life < TUNING.cine.cut ? 0 : 1
}
/** A cut lands on a view at least this far (rad) from the one before, or it reads as a jump, not a cut: the docked / locked view then takes its mirror (`alt`). */
export const CUT_MIN = 0.6

/** Where the camera wants to be: `progress` 0..1 of the cinematic, `life` seconds since it began (a slow drift, and the shot: dockShot), `own` the player's own camera (undocking ends there: behind the ship, `ownYaw` = the ship's heading).
 *  `from` = the progress when the closing shot began (its swing / dolly runs from there to the end); `alt` = the docked view's mirror on the bow side (after a cut from a view close to the usual one). Shots:
 *  docking  0: low on the open side, ahead of the moored bow (the ship comes toward the camera); 1: three-quarter toward the stern, dollying in (the docked view is near its end: no cut at the moor).
 *  undocking 0: high and wide from the village side of the open water (the ship drives away); 1: low ahead of the leaving ship, swinging round to the player's own camera (a seamless hand-over). */
export function dockCamTarget(phase: DockCamPhase, f: DockFrame, progress: number, life: number, own: CamPose, ownYaw: number, from = 0, alt = false): CamPose {
  const open = Math.atan2(f.across[0], f.across[1]), toStern = Math.sign(wrap(f.moor.heading - open)) || 1, u = Math.max(0, Math.min(1, progress))
  const k = Math.max(0, Math.min(1, (u - from) / Math.max(1e-6, 1 - from))), shot = dockShot(phase, life), c = Math.max(0, Math.min(1, life / TUNING.cine.cut))
  if (phase === 'docking') return shot === 0 ? { yaw: open - toStern * 0.55, pitch: 0.2, distance: lerp(22, 19, c) } : { yaw: open + toStern * 0.75 + toStern * 0.04 * life, pitch: lerp(0.42, 0.36, u), distance: lerp(32, 24, u) }
  if (phase === 'docked') return { yaw: open + (alt ? -1 : 1) * toStern * 0.6, pitch: 0.3, distance: 22 }
  if (shot === 0) return { yaw: open - toStern * 1.0 - toStern * 0.05 * life, pitch: 0.55, distance: 34 }
  const y0 = open + toStern * 0.9
  return { yaw: y0 + wrap(ownYaw - y0) * k, pitch: lerp(0.3, own.pitch, k), distance: lerp(20, own.distance, k) }
}

/** The angle (rad) between two camera yaws. */
export const yawGap = (a: number, b: number): number => Math.abs(wrap(a - b))

/** One tick of exponential smoothing towards `tgt` (time constant TUNING.dock.camBlend; yaw by the shortest angle). */
export function blendCam(cur: CamPose, tgt: CamPose, dt: number): CamPose {
  const k = 1 - Math.exp(-dt / Math.max(1e-3, TUNING.dock.camBlend))
  return { yaw: cur.yaw + wrap(tgt.yaw - cur.yaw) * k, pitch: lerp(cur.pitch, tgt.pitch, k), distance: lerp(cur.distance, tgt.distance, k) }
}

export type TrainCamPhase = 'approach' | 'locked' | 'undocking' | 'chase'
/** Where the camera wants to be while the ship comes alongside a train, lies locked beside it and leaves (Q312): on the OUTER side of the ship (away from the train, so the ship is in front and the train fills the view behind it), a little behind it. `psi` = the car's heading, `side` = the side of the car the ship is on (+1 = the car's right, n = (-dz, dx)), `u` = progress 0..1 of the cinematic, `life` seconds since it began; undocking ends at `own` (behind the ship, `ownYaw` = its heading). With yaw = psi + side * (PI / 2 - rake) the camera's offset from the ship is (sin yaw, cos yaw) = n * side swung back by `rake`.
 *  Q436 shots (dockShot): the approach opens low on the outer side AHEAD of the ship (it and the train come toward the camera), then cuts to the usual view behind; `alt` = the locked view's mirror ahead (after a cut from a view close to the usual one). */
export function trainCamTarget(phase: TrainCamPhase, psi: number, side: 1 | -1, u: number, life: number, own: CamPose, ownYaw: number, alt = false): CamPose {
  if (phase === 'chase') return { yaw: psi + side * 0.3, pitch: 0.28, distance: 26 } // Q639: behind the boat, swung a little out: the train lies beside and ahead, the ship follows it
  const k = Math.max(0, Math.min(1, u)), out = psi + side * (Math.PI / 2 - 0.35), ahead = psi + side * (Math.PI / 2 + 0.6)
  if (phase === 'approach') return dockShot(phase, life) === 0 ? { yaw: ahead, pitch: 0.2, distance: 20 } : { yaw: out + side * 0.03 * Math.min(life, 8), pitch: lerp(0.4, 0.34, k), distance: lerp(30, 24, k) }
  if (phase === 'locked') return { yaw: alt ? ahead : out, pitch: 0.3, distance: 22 }
  const y0 = psi + side * (Math.PI / 2 - 0.35)
  return { yaw: y0 + wrap(ownYaw - y0) * k, pitch: lerp(0.32, own.pitch, k), distance: lerp(22, own.distance, k) }
}
