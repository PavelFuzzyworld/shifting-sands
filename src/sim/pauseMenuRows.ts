// The inside of one pause-menu row (Q296 phase 6), PURE: where the label, the value, the arrows, the check box and the slider go, given the row's size and a
// text measure function (src/ui/kit.ts measure in the game, a fake in tests). Everything is placed inside the row with the text shrunk to fit, so a long label,
// a long scene name or "50% (click or tap to start)" never spills out of its row. src/ui/pauseMenu.ts draws it. Coordinates are relative to the row's left / top.
import type { Rect } from './uiKit.ts'
import { isTrackItem, type MenuItem } from './pauseMenu.ts'

/** action = a label only (Reset shows its "Press again" note at the right; Version its copy's name, then the confirm note); toggle = a check box; picker = arrows round the value; level = a picker with a slider (Sound, Rumble); a picker with `steps` (its option count, Q527) also has a stepped slider when there is room. */
export type RowKind = 'action' | 'toggle' | 'picker' | 'level'
export function rowKind(item: MenuItem): RowKind {
  if (isTrackItem(item)) return 'toggle' // a piece's check box (Music tab)
  switch (item) {
    case 'resume': case 'worldMap': case 'exit': case 'perfReport': case 'source': case 'diary': case 'aboutText': case 'channel': case 'resetSettings': case 'reload': case 'musicAll': return 'action'
    case 'invert': case 'minimapNorth': case 'compass': case 'tilt': case 'fullscreen': case 'allSound': case 'musicOn': return 'toggle'
    case 'sound': case 'music': case 'strength': return 'level'
    default: return 'picker'
  }
}

export interface RowParts {
  /** Text sizes in canvas px and the left x of the label. */
  label: { x: number; size: number }
  /** The value text, centred on cx (action rows: right-aligned note, `right` true, x = its right edge). */
  value?: { x: number; size: number; right: boolean }
  arrowL?: Rect
  arrowR?: Rect
  check?: Rect
  slider?: Rect
  /** Q527: a continuous slider (Sound, Music, Rumble) has its '0' and '100' under its ends: the text size, the centre y and the centre x of each (row-relative). */
  sliderEnds?: { size: number; y: number; x0: number; x1: number }
}

const FLOOR = 0.3 // text never shrinks below 30 % of its size
export const ROW_TEXT_MAX = 22 // design px: the row's text size on a 1280 x 720 screen

/** Lays out one row of `w` x `h` canvas px (`s` = the menu scale). A picker's text shrinks in steps: label and value together down to 80 %, then the value alone down to 60 %, then both, so labels stay the same size from row to row where they can; a slider takes only the room that is left. */
export function layoutRow(kind: RowKind, w: number, h: number, s: number, label: string, value: string, measure: (text: string, size: number) => number, steps = 0, widest = value): RowParts {
  const padL = Math.min(h * 0.5, 16 * s), padR = padL * 0.9, inner = w - padL - padR
  const size0 = Math.min(h * 0.62, ROW_TEXT_MAX * s), cy = h / 2
  const aw = Math.min(h * 0.46, size0 * 1.25), gapA = h * 0.16, gapL = Math.min(h * 0.4, 18 * s), box = Math.min(h * 0.62, size0 * 1.5)
  const rect = (x: number, size: number): Rect => ({ x, y: cy - size / 2, w: size, h: size })
  if (kind === 'toggle') {
    const room = inner - box - gapL
    let size = size0
    for (let k = 1; measure(label, size) > room && k > FLOOR; k *= 0.95) size = size0 * k
    return { label: { x: padL, size }, check: rect(w - padR - box, box) }
  }
  const showValue = value !== ''
  if (kind === 'action') {
    let size = size0
    for (let k = 1; measure(label, size) + (showValue ? measure(value, size) + gapL : 0) > inner && k > FLOOR; k *= 0.95) size = size0 * k
    return { label: { x: padL, size }, ...(showValue ? { value: { x: w - padR, size, right: true } } : {}) }
  }
  // picker / level: [label] .. [slider] [< value >]
  const minVal = (kind === 'level' ? 0.16 : 0.12) * inner, sliderWant = kind === 'level' ? Math.min(130 * s, 0.3 * inner) : steps >= 2 ? Math.min(96 * s, 0.22 * inner) : 0, minSlider = Math.max(70 * s, 64)
  // (Pavel 2026-11-20: the value's room is sized for the WIDEST value the row can show (`widest`), so the slider and arrows never move when the value changes: a click on a slider used to shift it under the pointer and flicker between values)
  const fixed = (l: number, v: number): number => measure(label, l) + gapL + Math.max(minVal, measure(widest, v), measure(value, v)) + 2 * (aw + gapA)
  let l = size0, v = size0
  for (let k = 1; fixed(l, v) > inner && k > 0.8; ) { k *= 0.95; l = v = size0 * k }
  for (let k = l / size0; fixed(l, v) > inner && k > 0.6; ) { k *= 0.95; v = size0 * k }
  while (fixed(l, v) > inner && l > size0 * FLOOR) { l *= 0.95; v *= 0.95 }
  const valW = Math.max(minVal, measure(widest, v), measure(value, v)), groupW = valW + 2 * (aw + gapA), gx = w - padR - groupW
  const parts: RowParts = {
    label: { x: padL, size: l },
    value: { x: gx + aw + gapA + valW / 2, size: v, right: false },
    arrowL: { x: gx, y: cy - aw / 2, w: aw, h: aw },
    arrowR: { x: gx + groupW - aw, y: cy - aw / 2, w: aw, h: aw },
  }
  const room = gx - gapL - (padL + measure(label, l) + gapL), slider = Math.min(sliderWant, room)
  if ((kind === 'level' || steps >= 2) && slider >= Math.max(minSlider, steps * 16 * s)) { if (kind === 'level') { const sh = Math.max(4, h * 0.26), sy = h * 0.38, x = gx - gapL - slider; parts.slider = { x, y: sy - sh / 2, w: slider, h: sh }; parts.sliderEnds = { size: Math.max(6, h * 0.2), y: h * 0.84, x0: x + sh / 2, x1: x + slider - sh / 2 } } // (the track sits high in the row, the end labels in the gap under it)
    else { const sh = Math.max(5, h * 0.34); parts.slider = { x: gx - gapL - slider, y: cy - sh / 2, w: slider, h: sh } } }
  return parts
}
