// The camera while the ship docks and leaves (Q302). Pure: no engine. The cinematic views sit on the SEA side of the moor, a little to
// the side (three-quarter), so no house, pier or flag stands between the camera and the ship; the camera engine's `yaw` convention is: yaw = ship heading puts the
// camera BEHIND the ship, heading + PI in front of the bow. The ship moors bow first, facing in (Pavel 2026-11-15), so the sea side is BEHIND the moored ship: `sea` = the moor heading. `slot` 2 (the last dock) looks from the other side, towards the open end of the dock row.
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
  const side = f.slot === 2 ? -1 : 1, sea = f.moor.heading, u = Math.max(0, Math.min(1, progress))
  if (phase === 'docking') return { yaw: sea + side * 0.75 + 0.04 * life, pitch: lerp(0.42, 0.36, u), distance: lerp(32, 24, u) }
  if (phase === 'docked') return { yaw: sea + side * 0.6, pitch: 0.3, distance: 20 }
  const y0 = sea - side * 0.9
  return { yaw: y0 + wrap(ownYaw - y0) * u, pitch: lerp(0.35, own.pitch, u), distance: lerp(22, own.distance, u) }
}

/** One tick of exponential smoothing towards `tgt` (time constant TUNING.dock.camBlend; yaw by the shortest angle). */
export function blendCam(cur: CamPose, tgt: CamPose, dt: number): CamPose {
  const k = 1 - Math.exp(-dt / Math.max(1e-3, TUNING.dock.camBlend))
  return { yaw: cur.yaw + wrap(tgt.yaw - cur.yaw) * k, pitch: lerp(cur.pitch, tgt.pitch, k), distance: lerp(cur.distance, tgt.distance, k) }
}
