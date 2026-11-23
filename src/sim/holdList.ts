// The HOLD LIST (Q583, Pavel 2026-11-21: "a list of buttons with names and descriptions, and each one has the Cross image on it, and that's the button that must be held for a little while"): the way the battle strip (Q497, src/sim/aimUi.ts) and the village screens
// (src/sim/visit.ts, src/ui/villageMenu.ts) choose. PURE: no engine, no DOM, no text. A column of rows, one FOCUSED (the D-pad / arrow keys step it, greyed rows are skipped), chosen by HOLDING Cross (Enter / Space; a press and hold of the mouse or a finger on the row)
// for TUNING.holdList.hold seconds while a ring on the row fills.
//   - Letting go early cancels: the ring empties. Moving the focus restarts the fill.
//   - After a pick the list is LATCHED until nothing is held (one long hold picks once; what the pick opens does not pick at once). A new list starts latched (`newHoldList`), and `holdOff` latches it by hand while it is not on screen:
//     a Cross still held from docking, a talk or the last screen does nothing until it is released.
//   - A greyed row refuses once per hold (a refusal sound, the speaker shakes her head) and never fills.
import { TUNING } from './tuning.ts'
import type { Rect } from './uiKit.ts'

export interface HoldRow {
  id: string
  label: string
  enabled: boolean
  /** The small note on the row (greyed: why not, e.g. "waiting"; enabled: a price). */
  note?: string
  /** What the row does, in a few words: shown in the description box while the row is focused. */
  desc?: string
}
/** The hold itself (the battle's AimUi has the same two fields): seconds held on an enabled row, and whether a finished hold / a refusal must be released before the next. */
export interface HoldState { hold: number; latch: boolean }
export interface HoldList extends HoldState { focus: number }
export const newHoldList = (): HoldList => ({ focus: 0, hold: 0, latch: true })
/** The list is not on screen (a talk, a scene, another screen): drops the hold and latches it, so a button still held does nothing when the list returns. */
export function holdOff(s: HoldState): void { s.hold = 0; s.latch = true }

export type HoldStep = 'none' | 'done' | 'refused'
/** One step of the hold: `down` = the choosing button is held, `ok` = the focused row can be chosen, `need` = the seconds to hold. */
export function stepHold(s: HoldState, down: boolean, ok: boolean, dt: number, need: number): HoldStep {
  if (!down) { s.hold = 0; s.latch = false; return 'none' }
  if (s.latch) return 'none'
  if (!ok) { s.latch = true; s.hold = 0; return 'refused' } // (one refusal per press: the reason is on the row)
  s.hold += dt
  if (s.hold >= need) { s.hold = 0; s.latch = true; return 'done' }
  return 'none'
}
/** How far the hold has got, 0..1 (the ring's fill). */
export const holdShare = (s: HoldState, need: number): number => Math.max(0, Math.min(1, s.hold / need))

const wrap = (i: number, n: number): number => ((i % n) + n) % n
/** The row `d` (-1 up, 1 down) steps from `i0` in a list of `n` rows, wrapping, skipping the rows `ok` refuses; `i0` when none is usable. */
export function stepFocus(n: number, i0: number, d: -1 | 1, ok: (i: number) => boolean): number {
  for (let k = 1; k <= n; k++) { const i = wrap(i0 + d * k, n); if (ok(i)) return i }
  return i0
}
/** The first enabled row, or -1. */
export const firstOk = (rows: readonly { enabled: boolean }[]): number => rows.findIndex((r) => r.enabled)
/** The row focused when a list opens: the one with id `fromId` (the category the player has just come back from) when it can be chosen, else the first enabled row, else the first. */
export function focusOnOpen(rows: readonly { id: string; enabled: boolean }[], fromId?: string): number {
  const f = fromId === undefined ? -1 : rows.findIndex((r) => r.id === fromId && r.enabled)
  return f >= 0 ? f : Math.max(0, firstOk(rows))
}
/** Whether `rows` is a valid list: at most `max` rows (the layout has room for that many), each with a name, no two with one id. Returns the problems (the tests run it over every screen the game builds). */
export function rowsProblems(rows: readonly HoldRow[], max: number): string[] {
  const out: string[] = []
  if (rows.length > max) out.push(`${rows.length} rows (at most ${max})`)
  if (new Set(rows.map((r) => r.id)).size !== rows.length) out.push('two rows share an id')
  if (rows.some((r) => !r.label)) out.push('a row has no name')
  return out
}

/** What the player did this tick: `move` = the D-pad / arrow keys (-1 up, 1 down), `hold` = Cross / Enter / Space is down, `press` = a mouse click or finger-down on row N this tick, `pointerRow` = the row a held mouse button / finger is on now (-1 or undefined: none). */
export interface ListInput { move: -1 | 0 | 1; hold: boolean; press?: number; pointerRow?: number }
export type ListResult =
  | { kind: 'none'; moved: boolean }
  /** The hold on `row` completed. */
  | { kind: 'picked'; row: HoldRow; moved: boolean }
  /** The row was held (or pressed) but is greyed (once per hold). */
  | { kind: 'refused'; row: HoldRow; moved: boolean }

/** One step of `dt` seconds of the list `rows` with input `inp`. `need` = the seconds to hold, or per row (Q591: 0 = a PRESS row, chosen the tick Cross goes down). */
export function stepList<R extends HoldRow>(s: HoldList, rows: readonly R[], inp: ListInput, dt: number, need: number | ((row: R) => number) = TUNING.holdList.hold): ListResult {
  if (rows.length === 0) { s.focus = 0; s.hold = 0; return { kind: 'none', moved: false } }
  const needOf = (r: R): number => (typeof need === 'number' ? need : need(r))
  let moved = false
  if (s.focus < 0 || s.focus >= rows.length) s.focus = 0
  if (!rows[s.focus]!.enabled) { const f = firstOk(rows); if (f >= 0 && f !== s.focus) { s.focus = f; s.hold = 0 } } // (the rows changed under the focus)
  if (inp.press !== undefined && inp.press >= 0 && inp.press < rows.length) {
    const r = rows[inp.press]!
    if (!r.enabled) { s.latch = true; s.hold = 0; return { kind: 'refused', row: r, moved } }
    if (inp.press !== s.focus) { s.focus = inp.press; s.hold = 0; moved = true }
  }
  if (inp.move !== 0) {
    const f = stepFocus(rows.length, s.focus, inp.move, (i) => rows[i]!.enabled)
    if (f !== s.focus) { s.focus = f; s.hold = 0; moved = true; if (inp.hold && needOf(rows[f]!) === 0) s.latch = true } // (a focus change restarts the fill; Q591 slice 7 review: onto a PRESS row with Cross still down (held for a hold row), it is latched, or it would be chosen this very tick)
  }
  const row = rows[s.focus]!, down = inp.hold || (inp.pointerRow !== undefined && inp.pointerRow === s.focus)
  const r = stepHold(s, down, row.enabled, dt, needOf(row))
  return r === 'done' ? { kind: 'picked', row, moved } : r === 'refused' ? { kind: 'refused', row, moved } : { kind: 'none', moved }
}

/** The ring at a row's right end (a circle's bounding square): it fills while the row is held. */
export function ringOf(r: Rect, k: number, touch: boolean): Rect {
  const d = Math.min(r.h * 0.74, 36 * k), pad = (touch ? 6 : 8) * k
  return { x: r.x + r.w - pad - d, y: r.y + (r.h - d) / 2, w: d, h: d }
}
