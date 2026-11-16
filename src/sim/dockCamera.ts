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

/** Where the camera wants to be: `progress` 0..1 of the cinematic, `life` seconds since it began (a slow drift), `own` the player's own camera (undocking ends there: behind the ship, `ownYaw` = the ship's heading). */
export function dockCamTarget(phase: DockCamPhase, f: DockFrame, progress: number, life: number, own: CamPose, ownYaw: number): CamPose {
  const open = Math.atan2(f.across[0], f.across[1]), toStern = Math.sign(wrap(f.moor.heading - open)) || 1, u = Math.max(0, Math.min(1, progress))
  if (phase === 'docking') return { yaw: open + toStern * 0.75 + toStern * 0.04 * life, pitch: lerp(0.42, 0.36, u), distance: lerp(32, 24, u) }
  if (phase === 'docked') return { yaw: open + toStern * 0.6, pitch: 0.3, distance: 22 }
  const y0 = open + toStern * 0.9
  return { yaw: y0 + wrap(ownYaw - y0) * u, pitch: lerp(0.35, own.pitch, u), distance: lerp(22, own.distance, u) }
}

/** One tick of exponential smoothing towards `tgt` (time constant TUNING.dock.camBlend; yaw by the shortest angle). */
export function blendCam(cur: CamPose, tgt: CamPose, dt: number): CamPose {
  const k = 1 - Math.exp(-dt / Math.max(1e-3, TUNING.dock.camBlend))
  return { yaw: cur.yaw + wrap(tgt.yaw - cur.yaw) * k, pitch: lerp(cur.pitch, tgt.pitch, k), distance: lerp(cur.distance, tgt.distance, k) }
}

export type TrainCamPhase = 'approach' | 'locked' | 'undocking'
/** Where the camera wants to be while the ship comes alongside a train, lies locked beside it and leaves (Q312): on the OUTER side of the ship (away from the train, so the ship is in front and the train fills the view behind it), a little behind it. `psi` = the car's heading, `side` = the side of the car the ship is on (+1 = the car's left, n = (-dz, dx)), `u` = progress 0..1 of the cinematic, `life` seconds since it began; undocking ends at `own` (behind the ship, `ownYaw` = its heading). With yaw = psi + side * (PI / 2 - rake) the camera's offset from the ship is (sin yaw, cos yaw) = n * side swung back by `rake`. */
export function trainCamTarget(phase: TrainCamPhase, psi: number, side: 1 | -1, u: number, life: number, own: CamPose, ownYaw: number): CamPose {
  const k = Math.max(0, Math.min(1, u)), out = psi + side * (Math.PI / 2 - 0.35)
  if (phase === 'approach') return { yaw: out + side * 0.03 * Math.min(life, 8), pitch: lerp(0.4, 0.34, k), distance: lerp(30, 24, k) }
  if (phase === 'locked') return { yaw: out, pitch: 0.3, distance: 22 }
  const y0 = psi + side * (Math.PI / 2 - 0.35)
  return { yaw: y0 + wrap(ownYaw - y0) * k, pitch: lerp(0.32, own.pitch, k), distance: lerp(22, own.distance, k) }
}
