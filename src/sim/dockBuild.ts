// The dock-build scene (Q347, Pavel 2026-11-16: "when dropping off lumber for a dock, have a cinematic where the dock is built, then the ship docks, and the menu now shows
// the docked menu"). Pure: no engine, no DOM; src/main.ts runs it and poses the pieces (src/render/propSets.ts pose).
//
//   Timber handed over (the shout menu's Hand over row) -> the world is rebuilt with the new dock, its pieces hidden -> letterbox, the camera turns from the ship to the
//   dock site, the mayor's line in the caption -> the pieces pop up one by one from the wall outward (each drops in and grows, a small rumble knock) -> a short look at the
//   finished dock -> the ship docks itself there (the normal docking scene, src/sim/dockFlow.ts) -> the docked village menu.
// Skip (Circle / Backspace / the touch SKIP button) jumps to the docking.

import { TUNING } from './tuning.ts'
/** Seconds: the camera's turn before the first piece, between pieces, one piece's pop, and the look at the finished dock. */
export const BUILD = { lead: 1.4, per: 0.22, pop: 0.35, hold: 1.4, drop: 2.5 } as const

export interface BuildPiece<P> { piece: P; at: number }
export interface DockBuild<P> {
  vi: number
  /** The dock slot that was built (the ship docks there afterwards). */
  slot: number
  /** Seconds since the scene started. */
  t: number
  pieces: BuildPiece<P>[]
  /** Pieces whose knock has played. */
  knocked: number
  /** The letterbox, 0..1. */
  bars: number
}

/** A new scene: the pieces in build order (nearest the wall first), each with its start time. */
export function newDockBuild<P extends { x: number; z: number }>(vi: number, slot: number, pieces: readonly P[], root: { x: number; z: number }): DockBuild<P> {
  const order = [...pieces].sort((a, b) => Math.hypot(a.x - root.x, a.z - root.z) - Math.hypot(b.x - root.x, b.z - root.z))
  const b: DockBuild<P> = { vi, slot, t: 0, pieces: order.map((piece, i) => ({ piece, at: BUILD.lead + i * BUILD.per })), knocked: 0, bars: 0 }
  b.t = Math.max(0, buildLength(b) - TUNING.cine.max) // (TUNING.cine.max: a big dock shows only its last pieces going up; the earlier ones stand already, without a knock)
  while (b.knocked < b.pieces.length && b.pieces[b.knocked]!.at <= b.t) b.knocked++ // (as stepDockBuild counts them: a piece knocks when it starts)
  return b
}

/** How long the whole scene runs (s). */
export const buildLength = (b: DockBuild<unknown>): number => (b.pieces.length ? b.pieces[b.pieces.length - 1]!.at : BUILD.lead) + BUILD.pop + BUILD.hold

/** One piece at time `t`: its size (0 before its start, then an ease-out with a small overshoot, then 1) and its height above its place (it drops in). */
export function piecePose(t: number, at: number): { k: number; dy: number } {
  if (t <= at) return { k: 0, dy: BUILD.drop }
  const u = Math.min(1, (t - at) / BUILD.pop)
  const back = 1.70158, e = 1 + (back + 1) * (u - 1) ** 3 + back * (u - 1) ** 2 // easeOutBack
  return { k: u >= 1 ? 1 : e, dy: BUILD.drop * (1 - u) ** 2 }
}

/** Advances the scene by `dt`: the new pieces that started (for the knock), and whether the scene has ended (`skip` ends it at once). */
export function stepDockBuild<P>(b: DockBuild<P>, dt: number, skip: boolean): { knocks: number; done: boolean } {
  b.t = skip ? buildLength(b) : b.t + dt
  let knocks = 0
  while (b.knocked < b.pieces.length && b.pieces[b.knocked]!.at <= b.t) { b.knocked++; knocks++ }
  return { knocks: skip ? 0 : knocks, done: b.t >= buildLength(b) }
}

/** What the caption says: the mayor's line while the dock goes up, then the village's name with its new dock. */
export const buildCaptionStage = (b: DockBuild<unknown>): 'building' | 'built' => (b.t >= buildLength(b) - BUILD.hold ? 'built' : 'building')
