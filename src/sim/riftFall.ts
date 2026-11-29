// Q758 (Pavel 2026-11-28: "the fog-lined rifts should swallow up a boat if it falls into them. that should result in 1 damage and the player wakes up at the nearest village. everything is fine, nothing is lost, just 1 hull damage"): the
// fall of the player's ship into a rift, as a pure state machine like the Fury's carry (src/sim/furyCarry.ts). The ship slides TUNING.rifts.fallIn m into the rift from where it touched the lip while it drops TUNING.rifts.fallDepth m, noses
// down and rolls a little, over TUNING.rifts.fallTime s; the screen goes black over the same time (the outcome scene, src/sim/outcomeScene.ts swallowBeats). src/main.ts decides when (a fast touch of a lip), picks the village and wakes the ship there.
import { TUNING } from './tuning.ts'
import { stormHull } from './lightning.ts'

export interface Fall {
  /** Seconds fallen so far, and the whole fall (s). */
  t: number
  dur: number
  /** Where the ship's centre was when it went over (world m), the outward unit normal of the lip there, and the height (m) it is shown at then. */
  x0: number; z0: number; nx: number; nz: number; y0: number
}
/** The ship's pose in the fall: where it is (m), how far below the rim (m, never negative), and the visual pitch (nose up positive: it goes down) and roll (rad). */
export interface FallPose { x: number; z: number; drop: number; pitch: number; roll: number }

/** A new fall from where the ship's centre is (`from`: the slide starts there, so nothing jumps), the way in being against the lip's outward normal (`hit`, src/sim/shipPhysics.ts ShipState.rift); `y0` = the height (m) the ship is shown at when it starts. */
export const startFall = (from: { x: number; z: number }, hit: { nx: number; nz: number }, y0: number): Fall => {
  const n = Math.hypot(hit.nx, hit.nz) || 1
  return { t: 0, dur: TUNING.rifts.fallTime, x0: from.x, z0: from.z, nx: hit.nx / n, nz: hit.nz / n, y0 }
}

/** Advances the fall by `dt` s; true when it is over. */
export const stepFall = (f: Fall, dt: number): boolean => { f.t = Math.min(f.dur, f.t + Math.max(0, dt)); return f.t >= f.dur }

/** The pose at the fall's clock: eased in (t squared, the ship gathers speed as it goes over): at 0 nothing has moved, at the end it is `fallIn` m inside and `fallDepth` m down. */
export function fallPose(f: Fall, out: FallPose = { x: 0, z: 0, drop: 0, pitch: 0, roll: 0 }): FallPose {
  const K = TUNING.rifts, u = f.dur > 0 ? Math.max(0, Math.min(1, f.t / f.dur)) : 1, e = u * u
  out.x = f.x0 - f.nx * K.fallIn * e
  out.z = f.z0 - f.nz * K.fallIn * e
  out.drop = K.fallDepth * e
  out.pitch = -K.fallPitch * e
  out.roll = K.fallRoll * e
  return out
}

/** The hull after the swallow: `swallowHit` points off, never below 1 (like a storm's hit); a vessel without a hull (the dinghy) is untouched. `hurt` = a point was really lost. */
export function swallowHull(hull: number, hasHull: boolean): { hull: number; hurt: boolean } {
  if (!hasHull) return { hull, hurt: false }
  const after = stormHull(hull, TUNING.rifts.swallowHit)
  return { hull: after, hurt: after < hull }
}

export interface WakeVillage { vi: number; x: number; z: number; /** A dock is built there. */ docks: number; found: boolean }
/** The villages to wake at, nearest first: village 0 always counts, every other one only when found; each needs a built dock. The caller takes the first it can really berth at (src/main.ts arrivalFrame); none = wake on the lip. */
export function wakeCandidates(x: number, z: number, villages: readonly WakeVillage[]): number[] {
  return villages.filter((v) => v.docks > 0 && (v.vi === 0 || v.found)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || a.vi - b.vi).map((v) => v.vi)
}

/** Where the ship is put when no village qualifies: on the lip, `radius + 6` m outside the contact, stopped, facing away from the rift (forward is (-sin h, -cos h)). */
export const lipPose = (hit: { x: number; z: number; nx: number; nz: number }, radius: number): { x: number; z: number; heading: number } => {
  const n = Math.hypot(hit.nx, hit.nz) || 1, nx = hit.nx / n, nz = hit.nz / n
  return { x: hit.x + nx * (radius + 6), z: hit.z + nz * (radius + 6), heading: Math.atan2(-nx, -nz) }
}

/** What may stand in the way of a swallow (src/main.ts fills it from its state). */
export interface SwallowGate {
  world: boolean; blackout: boolean; outScene: boolean; title: boolean; paused: boolean; map: boolean; quests: boolean
  /** The ship is kinematic (a dock or train manoeuvre, a build, a vignette, a tour, a sighting, a carry, a fall). */
  kin: boolean
  vig: boolean; tour: boolean; dockBuild: boolean; boarding: boolean; landing: boolean; cine: boolean; menu: boolean; frozen: boolean; glass: boolean; glassFly: boolean
  dockPhase: string; trainPhase: string
  /** A fight that is already decided (over, or being settled) cannot turn into a free escape. */
  fightOver: boolean; fightResolving: boolean
}
const FREE_PHASE = (p: string): boolean => p === 'idle' || p === 'prompt' || p === 'holding'
/** May a rift swallow the ship now? Free sailing: no scene, menu, map, dock or train phase, glass or frozen time in the way. A live fight does not block it (it ends as if the player left it) and nor does a race; a fight already over or being settled does. */
export const swallowAllowed = (g: SwallowGate): boolean =>
  g.world && !g.blackout && !g.outScene && !g.title && !g.paused && !g.map && !g.quests && !g.kin && !g.vig && !g.tour && !g.dockBuild && !g.boarding && !g.landing && !g.cine && !g.menu && !g.frozen && !g.glass && !g.glassFly
  && FREE_PHASE(g.dockPhase) && FREE_PHASE(g.trainPhase) && !g.fightOver && !g.fightResolving
