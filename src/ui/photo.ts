// The photo panel's screen (Q660 slice S1b, src/sim/photoUi.ts): the frozen world with a LABEL on every subject in sight (a chip with the subject's name and distance, a leader line to it; the focused one gold, one that cannot be photographed grey)
// and a parchment at the left (the targeting panel's look, src/sim/photoUi.ts photoLayout) with the two held rows (Take photo, Back to the helm) and the description. `drawFlash` is the white flash of the shutter (drawn over everything, also after the panel closes).
import { Color, drawLine, drawRect, vec2 } from 'littlejsengine'
import { photoFooter } from '../input/bindings.ts'
import type { PadSlot } from '../input/bindings.ts'
import { drawHoldRows } from './holdList.ts'
import { footer, rect as fillRect, text } from './aim.ts'
import { characterText } from '../content/characters.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import type { PhotoLabel, PhotoLayout, PhotoRow } from '../sim/photoUi.ts'
import type { SubjectKey } from '../sim/characters.ts'
import type { Rect } from '../sim/uiKit.ts'
import { PARCH_INK, THEMES, drawInset, drawParchment, drawUiText, measure } from './kit.ts'

const GOLD = new Color(0.78, 0.5, 0.05, 1), GOLD_BRIGHT = new Color(1, 0.8, 0.3, 1), GREY = new Color(0.45, 0.4, 0.34, 1)
const T = THEMES.rpg
const rect = (r: Rect, c: Color): void => drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(r.w, r.h), c, 0, false, true)
const ink = (c: Color, a: number): Color => new Color(c.r, c.g, c.b, a)

export interface PhotoView {
  layout: PhotoLayout
  labels: readonly PhotoLabel[]
  /** The label text of each subject (its name and distance). */
  texts: ReadonlyMap<SubjectKey, string>
  focus?: SubjectKey
  rows: readonly PhotoRow[]
  rowFocus: number
  progress: number
  family: PadFamily | null
}

export function drawPhoto(v: PhotoView): void {
  const L = v.layout, k = L.k
  for (const l of v.labels) {
    const focus = l.key === v.focus, dim = !!l.why, c = l.rect, cx = c.x + c.w / 2, cy = c.y + c.h / 2, a = l.anchor
    const ex = a.x < c.x ? c.x : a.x > c.x + c.w ? c.x + c.w : cx, ey = a.y < c.y ? c.y : a.y > c.y + c.h ? c.y + c.h : cy
    const halo = new Color(0.98, 0.93, 0.8, dim ? 0.5 : 0.95)
    drawLine(vec2(a.x, a.y), vec2(ex, ey), Math.max(4, 5.5 * k), halo, vec2(), 0, false, true)
    drawLine(vec2(a.x, a.y), vec2(ex, ey), Math.max(2, 3 * k), ink(focus ? GOLD : PARCH_INK, dim ? 0.55 : 1), vec2(), 0, false, true)
    rect({ x: a.x - 7 * k, y: a.y - 7 * k, w: 14 * k, h: 14 * k }, halo)
    rect({ x: a.x - 4.5 * k, y: a.y - 4.5 * k, w: 9 * k, h: 9 * k }, ink(focus ? GOLD : PARCH_INK, dim ? 0.55 : 1))
    if (focus) rect({ x: c.x - 3 * k, y: c.y - 3 * k, w: c.w + 6 * k, h: c.h + 6 * k }, GOLD_BRIGHT)
    drawInset(c, T, 0.3 * k)
    const t = v.texts.get(l.key) ?? '', size = Math.min(c.h * 0.5, 15 * k), room = c.w - 8 * k, s = Math.min(size, size * room / Math.max(1, measure(t, size)))
    drawUiText(t, cx, cy, s, dim ? GREY : focus ? GOLD : PARCH_INK, 'center', 0)
  }
  fillRect({ x: L.parch.x + 5 * k, y: L.parch.y + 6 * k, w: L.parch.w, h: L.parch.h }, new Color(0, 0, 0, 0.3)) // (a soft shadow: the paper lies on the view)
  drawParchment(L.parch, k, L.touch)
  const size = (L.touch ? 20 : 28) * k, tw = measure(characterText('photoTitle'), size)
  drawUiText(characterText('photoTitle'), L.title.x, L.title.y + L.title.h / 2, tw > L.title.w ? size * L.title.w / tw : size, PARCH_INK, 'left', 0)
  drawHoldRows({ rows: v.rows, focus: v.rowFocus, progress: v.progress, rects: { rows: L.rows }, family: v.family, touch: L.touch, scale: k })
  text({ layout: L }, v.rows[v.rowFocus]?.desc, L.desc)
  footer({ layout: L, family: v.family }, true, [['lstick', 'subject'], ['rstick', 'camera'], ['dpad', 'rows / subject'], ['south', 'hold: do']] as [PadSlot, string][], photoFooter())
}
/** The white flash (alpha 0..1) over the whole screen. */
export function drawFlash(w: number, h: number, alpha: number): void {
  if (alpha > 0.01) drawRect(vec2(w / 2, h / 2), vec2(w, h), new Color(1, 1, 1, Math.min(1, alpha)), 0, false, true)
}
