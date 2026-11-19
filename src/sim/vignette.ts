// Short scripted scenes for the player's actions (Q347 slice 2, Pavel 2026-11-16: "for each action, let's get a cinematic and/or a person talking"; his approved list):
//   board  : a stranded traveller is taken aboard: the camera close on the camp and the ship, the traveller's line.
//   home   : a traveller is brought home: the camera on the pier, the mayor's line, villagers come out to meet them (src/sim/agents.ts callOut), fireworks over the village.
//   shout  : shouting at a village with no dock: the camera on the wall, villagers at the gate cheer, the mayor's line; then the shout menu.
//   timber : timber loaded at a dock: two logs swing from the pier onto the deck, the storekeeper's line; then the village menu again.
// Pure: no engine, no DOM. src/main.ts runs one at a time: the letterbox, the controls off (Skip ends it), the camera's pivot glides to `focus` and back to the ship for the last
// BACK seconds, the caption is the last line whose time has come. A scene never moves the ship: it only frames what the action does anyway (the walk, the landing).

import { TUNING } from './tuning.ts'
export type VignetteKind = 'board' | 'home' | 'shout' | 'timber' | 'dig' | 'search'
export interface VigLine { at: number; text: string }
export interface Vignette {
  kind: VignetteKind
  /** Seconds since the start, and the whole length. */
  t: number
  length: number
  /** What the camera looks at (world x, z), and a point it looks from the far side of (a village centre: the camera stays on the open side). */
  focus: { x: number; z: number }
  away?: { x: number; z: number }
  distance: number
  pitch: number
  /** How far (rad) the camera swings off the line from the ship to the focus (0.6 by default; about 1.3 = side-on, the ship and the focus both in view). */
  swing: number
  lines: VigLine[]
  /** The letterbox, 0..1. */
  bars: number
  /** The village it happens at (-1: none). */
  vi: number
}

/** Seconds at the end in which the camera's pivot glides back to the ship. */
export const BACK = 0.7

export function newVignette(kind: VignetteKind, o: { length: number; focus: { x: number; z: number }; away?: { x: number; z: number }; distance: number; pitch: number; swing?: number; lines: VigLine[]; vi?: number }): Vignette {
  return { kind, t: 0, length: Math.min(TUNING.cine.max, o.length), // (TUNING.cine.max: no scene runs longer)
     focus: o.focus, ...(o.away ? { away: o.away } : {}), distance: o.distance, pitch: o.pitch, swing: o.swing ?? 0.6, lines: [...o.lines].sort((a, b) => a.at - b.at), bars: 0, vi: o.vi ?? -1 }
}

/** Advances the scene; `skip` ends it at once. */
export function stepVignette(v: Vignette, dt: number, skip: boolean): { done: boolean } {
  v.t = skip ? v.length : v.t + dt
  return { done: v.t >= v.length }
}

/** The caption now: the last line whose time has come ('' before the first). */
export function vignetteLine(v: Vignette): string {
  let s = ''
  for (const l of v.lines) if (l.at <= v.t) s = l.text
  return s
}

/** Q436 (Pavel, 2026-11-18: "add more camera changes to the animations"): a scene of `SHOT_MIN` seconds or more CUTS halfway (no glide) to a second shot: closer, lower and more side-on
 *  (`sceneShot`). Shot 0 or 1 at `t` of a scene `length` s long; also used by the dock-build scene. */
export const SHOT_MIN = 3
export const sceneShot = (t: number, length: number): 0 | 1 => length >= SHOT_MIN && t >= length / 2 ? 1 : 0
/** The second shot's framing from the first's. */
export const secondShot = (o: { distance: number; pitch: number; swing: number }): { distance: number; pitch: number; swing: number } => ({ distance: o.distance * 0.7, pitch: Math.max(0.15, o.pitch * 0.7), swing: Math.min(1.5, o.swing + 0.6) })

/** The camera's pivot goes back to the ship now. */
export const vignetteBack = (v: Vignette): boolean => v.t > v.length - BACK

/** A log's place on its swing from `from` (the pier) to `to` (the deck), u 0..1: a parabola `lift` metres over the straight line. */
export function swingAt(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, u: number, lift = 4): { x: number; y: number; z: number } {
  const k = Math.max(0, Math.min(1, u))
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k + lift * 4 * k * (1 - k), z: from.z + (to.z - from.z) * k }
}
