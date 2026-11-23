// Q591: the mouse and finger on a menu's rows, one place for all menus (it was written out in src/main.ts `stepHoldMenu` and again for the battle strip). PURE: the caller samples the pointer
// (which row it is over, whether it is down, pressed this tick, moved) and feeds the answer to stepMenu (src/sim/menuList.ts) as `press` / `pointerRow` / `hover`. Row indices are the rows ON SCREEN.
//   - Mouse: moving over an enabled row (button up) focuses it (the village menu's hover rule, Pavel 2026-11-15); only a press that STARTED on a row counts, and it holds while the button stays
//     down on that row (`swallow`: the camera must not orbit with that click).
//   - Finger: a finger going down on a row focuses and holds it; the hold counts while the finger stays on the row it went down on.

/** What the pointer did on the menu before: whether the finger was down, and the row the press started on (-1 none). */
export interface PointerState { fingerDown: boolean; pressRow: number }
export const newPointer = (): PointerState => ({ fingerDown: false, pressRow: -1 })
/** One sample: `touch` = a finger (else the mouse), `over` = the row under it (-1 none; for a finger only while it is down), `down` = the button / finger is down, `pressed` = the mouse button went down
 *  this tick, `moved` = the mouse moved this tick. */
export interface PointerSample { touch: boolean; over: number; down: boolean; pressed?: boolean; moved?: boolean }
/** The answer: the inputs for stepMenu, plus `swallow` (the click belongs to the menu, not the camera). `over` is passed back for the cursor (a hand over an enabled row). */
export interface PointerOut { press?: number; pointerRow: number; hover?: number; over: number; swallow: boolean }

export function pointerStep(s: PointerState, p: PointerSample): PointerOut {
  const out: PointerOut = { pointerRow: -1, over: p.over, swallow: false }
  if (p.touch) {
    if (p.down && !s.fingerDown) { s.fingerDown = true; s.pressRow = p.over; if (p.over >= 0) out.press = p.over } // (a finger goes down on a row: it is focused and held)
    if (!p.down) { s.fingerDown = false; s.pressRow = -1 }
    out.pointerRow = p.down && s.pressRow >= 0 && p.over === s.pressRow ? p.over : -1
    return out
  }
  if (p.moved && !p.down && p.over >= 0) out.hover = p.over
  if (p.pressed) { s.pressRow = p.over; if (p.over >= 0) { out.press = p.over; out.swallow = true } }
  if (!p.down) s.pressRow = -1
  if (s.pressRow >= 0 && p.over === s.pressRow) { out.pointerRow = p.over; out.swallow = true }
  return out
}
