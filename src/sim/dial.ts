// The dial (Q471, Pavel 2026-11-19): a menu of up to FOUR choices, one on each D-pad direction, picked by HOLDING the direction for TUNING.dial.hold seconds while a ring fills.
// PURE: no engine, no DOM, no text. The game turns the pad, keys, mouse or finger into the one direction held (`heldDir`, `dialAt`), `stepDial` runs the hold, src/ui/dial.ts draws it.
//   - Releasing early, or moving to another direction, cancels: the ring empties and starts again.
//   - After a pick the dial is LATCHED until nothing is held (so one long hold picks once, and what the pick opens does not pick at once).
//   - A choice that is not enabled refuses once per hold (a refusal sound, the speaker shakes her head) and never fills.
//   - `latch` it by hand (`holdOff`) while the dial is not on screen: a direction already held when it appears does nothing until it is released.
import { TUNING } from './tuning.ts'
import type { Rect } from './uiKit.ts'

export type Dir = 'up' | 'down' | 'left' | 'right'
export const DIRS: readonly Dir[] = ['up', 'left', 'right', 'down']

export interface DialChoice {
  id: string
  label: string
  dir: Dir
  enabled: boolean
  /** The small note on a greyed choice (e.g. "waiting"). */
  note?: string
}
export interface DialState {
  /** The direction being held (and counted), undefined when none. */
  dir: Dir | undefined
  /** Seconds the direction has been held on an enabled choice. */
  t: number
  /** A pick happened (or the dial was off): nothing counts until everything is released. */
  latch: boolean
  /** A refusal was already sent for this hold. */
  refusedSent: boolean
}
export const newDial = (): DialState => ({ dir: undefined, t: 0, latch: true, refusedSent: false })
/** The dial is not on screen (a talk, a scene, another screen): drops the hold and latches it, so a direction still held does nothing when the dial returns. */
export function holdOff(s: DialState): void { s.dir = undefined; s.t = 0; s.latch = true; s.refusedSent = false }

export interface DialResult {
  /** The choice whose hold completed this step. */
  picked?: DialChoice
  /** The choice that was held but is greyed (once per hold). */
  refused?: DialChoice
  /** 0..1: how far the ring on `dir` has filled (0 when idle). */
  progress: number
  dir: Dir | undefined
}

/** Whether the choices are a valid dial: at most four, one per direction. Returns the problems (the tests run it over every screen the game builds). */
export function dialProblems(choices: readonly DialChoice[]): string[] {
  const out: string[] = []
  if (choices.length > 4) out.push(`${choices.length} choices`)
  if (new Set(choices.map((c) => c.dir)).size !== choices.length) out.push('two choices share a direction')
  if (new Set(choices.map((c) => c.id)).size !== choices.length) out.push('two choices share an id')
  return out
}

/** One step of `dt` seconds with `held` the direction held now (or undefined). */
export function stepDial(s: DialState, held: Dir | undefined, dt: number, choices: readonly DialChoice[]): DialResult {
  const idle: DialResult = { progress: 0, dir: undefined }
  if (held === undefined) { s.dir = undefined; s.t = 0; s.latch = false; s.refusedSent = false; return idle }
  if (s.latch) return idle
  if (held !== s.dir) { s.dir = held; s.t = 0; s.refusedSent = false }
  const c = choices.find((k) => k.dir === held)
  if (!c) return { progress: 0, dir: held }
  if (!c.enabled) {
    if (s.refusedSent) return { progress: 0, dir: held }
    s.refusedSent = true
    return { refused: c, progress: 0, dir: held }
  }
  s.t += dt
  if (s.t >= TUNING.dial.hold) { s.latch = true; s.t = 0; s.dir = undefined; return { picked: c, progress: 1, dir: held } }
  return { progress: s.t / TUNING.dial.hold, dir: held }
}

/** Which direction counts when several are down: the one pressed this frame (the latest of them), else the one already held, else the first down in up / left / right / down order. */
export function heldDir(down: Readonly<Record<Dir, boolean>>, justPressed: readonly Dir[], prev: Dir | undefined): Dir | undefined {
  for (let i = justPressed.length - 1; i >= 0; i--) if (down[justPressed[i]!]) return justPressed[i]
  if (prev && down[prev]) return prev
  return DIRS.find((d) => down[d])
}

/** The four buttons' hit rectangles in the dial's diamond: up on top, left and right on the middle row, down at the bottom (`rows` are the three row slots of the village panel, src/sim/villageMenu.ts menuRowRects). The hit areas are the full slots (never smaller than the row's height, >= 44 CSS px on touch). */
export function dialRects(rows: readonly [Rect, Rect, Rect]): Record<Dir, Rect> {
  const [r0, r1, r2] = rows, gap = r1.w * 0.03, half = (r1.w - gap) / 2, mid = r0.w * 0.56
  return {
    up: { x: r0.x + (r0.w - mid) / 2, y: r0.y, w: mid, h: r0.h },
    left: { x: r1.x, y: r1.y, w: half, h: r1.h },
    right: { x: r1.x + half + gap, y: r1.y, w: half, h: r1.h },
    down: { x: r2.x + (r2.w - mid) / 2, y: r2.y, w: mid, h: r2.h },
  }
}
/** The direction whose button contains (x, y), or undefined. */
export function dialAt(rects: Record<Dir, Rect>, x: number, y: number): Dir | undefined {
  return DIRS.find((d) => { const r = rects[d]; return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h })
}
