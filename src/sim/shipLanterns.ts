// The ship's three lanterns (Q216, Pavel 2026-11-11: bow, middle and stern, on the centre line): the mode (auto / on / off), the brightness it asks for, a smooth fade, and where the lanterns hang
// in the world. Pure: no engine, no DOM; the view is src/render/shipLanterns.ts.
import { TUNING } from './tuning.ts'
import { lanternLevel } from './daylight.ts'

/** auto = lit at night (fading in at dusk and out at dawn with the daylight), on = always lit, off = never. */
export type LanternMode = 'auto' | 'on' | 'off'
export const LANTERN_MODES: readonly LanternMode[] = ['auto', 'on', 'off']
export const DEFAULT_LANTERN_MODE: LanternMode = 'auto'

/** The next mode in the cycle auto -> on -> off -> auto. */
export const nextLanternMode = (m: LanternMode): LanternMode => LANTERN_MODES[(LANTERN_MODES.indexOf(m) + 1) % LANTERN_MODES.length]!
/** `dir` steps (+1 / -1) through the modes, wrapping (the pause menu's left / right). */
export const stepLanternMode = (m: LanternMode, dir: number): LanternMode => LANTERN_MODES[(LANTERN_MODES.indexOf(m) + (dir < 0 ? -1 : 1) + LANTERN_MODES.length) % LANTERN_MODES.length]!
/** Saved data may hold anything: only the three known words count, else 'auto'. */
export const parseLanternMode = (v: unknown): LanternMode => (LANTERN_MODES as readonly unknown[]).includes(v) ? (v as LanternMode) : DEFAULT_LANTERN_MODE

/** The brightness (0..1) the mode asks for at the night factor `night` (0 day .. 1 night, daylight.ts). */
export function targetLanternLevel(mode: LanternMode, night: number): number {
  return mode === 'on' ? 1 : mode === 'off' ? 0 : lanternLevel(night)
}

/** Eases `level` toward `target` over about `TUNING.shipLantern.fadeTime` seconds (so a switch never pops); snaps when very close. dt 0 changes nothing. */
export function stepLanternLevel(level: number, target: number, dt: number): number {
  const next = level + (target - level) * (1 - Math.exp(-dt / TUNING.shipLantern.fadeTime))
  return Math.abs(target - next) < 0.002 ? target : next
}

export interface LanternMount { x: number; y: number; z: number }
/** The ship's pose as the sim has it (x, z, heading, pitch nose-up positive, roll right-side-down positive) plus the height of its model origin. */
export interface ShipPose { x: number; z: number; heading: number; pitch: number; roll: number; y: number }

/**
 * World position of a point on the ship: `bow` metres ahead of the model origin, `side` metres to starboard (negative = port), `height` above the keel.
 * The full rigid transform the view gives the model (src/main.ts: ship.rotation3D = (-pitch, heading + PI, roll)): the engine's rotation is Ry * Rx * Rz,
 * so a model-space point (the Kenney model faces +Z with starboard at -X) is turned about Z by the roll, then about X by -pitch, then about Y by heading + PI, and added to the origin (x, y, z).
 */
export function shipPoint(p: ShipPose, bow: number, side: number, height: number): LanternMount {
  const lx = -side, ly = height, lz = bow
  const cz = Math.cos(p.roll), sz = Math.sin(p.roll)
  const x1 = lx * cz - ly * sz, y1 = lx * sz + ly * cz, z1 = lz // about Z
  const cx = Math.cos(-p.pitch), sx = Math.sin(-p.pitch)
  const y2 = y1 * cx - z1 * sx, z2 = y1 * sx + z1 * cx, x2 = x1 // about X
  const a = p.heading + Math.PI, cy = Math.cos(a), sy = Math.sin(a)
  return { x: p.x + x2 * cy + z2 * sy, y: p.y + y2, z: p.z + z2 * cy - x2 * sy } // about Y
}

/** The three flames, bow then middle then stern: each `post` m above its deck on the centre line. */
export function shipLanternPositions(p: ShipPose, mounts: readonly { bow: number; deck: number; post?: number }[] = TUNING.shipLantern.mounts): LanternMount[] {
  const L = TUNING.shipLantern
  return mounts.map((m) => shipPoint(p, m.bow, 0, m.deck + (m.post ?? L.post))) // (`post` 0: no post, the flame is at `deck` itself: the sailboat's masthead, Q485, where the mast is the holder)
}

/** A little flicker (0.88..1) per lantern; `phase` differs between the two so they never pulse together. */
export const lanternFlicker = (t: number, phase: number): number => 0.9 + 0.06 * Math.sin(t * 7.1 + phase) + 0.04 * Math.sin(t * 13.7 + phase * 2.3)
