// The hold list drawn (Q583, Pavel 2026-11-21), the village screens' way of choosing and the battle strip's look: rows as wooden buttons with their name (and a note: a price, "waiting"), the FOCUSED one the light button; on a pad or keyboard the FOCUSED row carries, at its right end, the Cross glyph (a pad's south button / the Enter key: the one to HOLD) in a RING that fills while the button is held (the same ring as the battle strip's: `drawRowRing`). Touch has no Cross button: the ring shows only
// while a finger holds the row. Under the rows (touch: on a card in the top band) a box describes the focused row. Where things stand: src/sim/villageMenu.ts `villageListRects`; the hold itself: src/sim/holdList.ts.
import { Color, drawCircle, drawLine, vec2 } from 'littlejsengine'
import { HOLD_MARK } from '../content/menu.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { ringOf, type HoldRow } from '../sim/holdList.ts'
import type { Rect } from '../sim/uiKit.ts'
import { wrapText } from '../sim/uiKit.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { PARCH_INK, drawInset, drawParchment, drawRow, arrowColor, drawSprite, drawTextLines, measure, rowTextFit, THEMES } from './kit.ts'
import { adjustArrows, heldValueInset } from '../sim/villageMenu.ts'

const GOLD_BRIGHT = new Color(1, 0.8, 0.3, 1)

/** Q680 (Pavel 2026-11-24): a hold driven by a FINGER or the MOUSE (pressing the on-screen button) shows a BORDER FILL round the whole button, clockwise from the top, white turning blue, firing at 360°;
 *  a hold driven by Cross / Enter keeps the ring round the button glyph. The game says each frame whether a pointer is holding the focused row (`setPointerHold`, src/main.ts runMenu / stepAim). */
let pointerHold = false
export const setPointerHold = (b: boolean): void => { pointerHold = b }
export const holdByPointer = (): boolean => pointerHold
const FILL_FROM = new Color(1, 1, 1, 0.95), FILL_TO = new Color(0.25, 0.6, 1, 1)
/** The border fill: `share` (0..1) of the rectangle's outline (or, `round`, its inscribed circle's), clockwise from the top centre, its colour going white -> blue as it fills. `k` = the UI scale. */
export function drawBorderFill(r: Rect, share: number, k: number, round = false): void {
  const s = Math.max(0, Math.min(1, share))
  if (s <= 0) return
  const c = FILL_FROM.lerp(FILL_TO, s), w = Math.max(3, 4 * k)
  if (round) { const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rad = Math.min(r.w, r.h) / 2 + w / 2; arc(cx, cy, rad, s, w, c); return }
  const x0 = r.x + w / 2, y0 = r.y + w / 2, x1 = r.x + r.w - w / 2, y1 = r.y + r.h - w / 2, cx = (x0 + x1) / 2 // (inside the row's edge: the next row stays clear)
  const path = [vec2(cx, y0), vec2(x1, y0), vec2(x1, y1), vec2(x0, y1), vec2(x0, y0), vec2(cx, y0)] // (clockwise on screen, y down)
  const total = 2 * (x1 - x0 + y1 - y0)
  let left = s * total
  for (let i = 1; i < path.length && left > 0; i++) {
    const a = path[i - 1]!, b = path[i]!, len = Math.hypot(b.x - a.x, b.y - a.y), t = Math.min(1, left / len)
    drawLine(a, vec2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t), w, c, vec2(), 0, false, true)
    left -= len
  }
}
/** Q680: a held row's label on touch carries "(hold)" (the finger covers the button, so the label says it). */
export const holdLabel = (label: string, touch: boolean, held: boolean): string => (touch && held ? `${label} ${HOLD_MARK}` : label)

/** A clockwise arc from 12 o'clock, `share` of a full circle, as a polyline (screen space, y down). */
function arc(cx: number, cy: number, radius: number, share: number, width: number, c: Color): void {
  const n = Math.max(2, Math.ceil(48 * share)), pts = Array.from({ length: n + 1 }, (_, i) => { const a = (share * i / n) * Math.PI * 2; return vec2(cx + radius * Math.sin(a), cy - radius * Math.cos(a)) })
  for (let i = 0; i < n; i++) drawLine(pts[i]!, pts[i + 1]!, width, c, vec2(), 0, false, true)
}
/** The ring in the circle `q` (ringOf): a track, the fill (the hold, bright gold) and, inside, the glyph (undefined: none, e.g. on touch) at `glyphAlpha`. A row that cannot be chosen (`ok` false): grey ring, no fill. `k` = the UI scale. */
export function drawRowRing(q: Rect, ok: boolean, share: number, glyph: string | undefined, k: number, glyphAlpha: number): void {
  const cx = q.x + q.w / 2, cy = q.y + q.h / 2, lw = Math.max(2, 3 * k), rad = q.w / 2 - lw / 2
  drawCircle(vec2(cx, cy), q.w - lw, new Color(0, 0, 0, 0), lw, ok ? new Color(0.3, 0.18, 0.08, 0.55) : new Color(0.45, 0.4, 0.34, 0.5), false, true)
  if (ok && share > 0) arc(cx, cy, rad, Math.min(1, share), lw * 1.3, GOLD_BRIGHT)
  if (glyph) drawGlyph(glyph, cx, cy, q.w * 0.62, glyphAlpha)
}
/** The glyph of the choosing button: a pad's Cross (south), the Enter key. */
export const crossGlyph = (family: PadFamily | null): string => (family ? padGlyphId(family, 'south') : 'key_enter')

/** Q627 (Pavel 2026-11-23: "small wooden square buttons with an up / down arrow, in a narrow column right of the rows, shown only while the list scrolls and only for the direction(s) with more rows"): the markers of the rects given (an absent one is not drawn). */
export function drawScrollMarks(m: { up?: Rect; down?: Rect }): void {
  for (const [r, id] of [[m.up, 'kit.arrowN'], [m.down, 'kit.arrowS']] as const) {
    if (!r) continue
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, d = Math.min(r.w, r.h) * 0.8
    drawSprite('rpg.square', cx, cy, d, (d * 49) / 45)
    drawSprite(id, cx, cy, d * 0.5, d * 0.5, THEMES.rpg.ink)
  }
}

export interface HoldListView {
  rows: readonly (HoldRow & { value?: { text: string } })[]
  focus: number
  /** How far the focused row's ring has filled (0..1). */
  progress: number
  rects: { rows: Rect[]; desc: Rect; marks?: { up: Rect; down: Rect } }
  /** Q627: the scroll markers to draw (the direction(s) with more rows). */
  marks?: { up: boolean; down: boolean }
  /** Touch: a toast is up in the top band, where the description card stands: the card waits (the toast must stay readable). */
  hideCard?: boolean
  /** null = keyboard (or touch). */
  family: PadFamily | null
  touch: boolean
  scale: number
}

/** Just the rows (the battle's Yield question and outcome panel draw their own description, in the parchment's ink). */
export function drawHoldRows(v: Pick<HoldListView, 'rows' | 'focus' | 'progress' | 'family' | 'touch' | 'scale'> & { rects: { rows: Rect[] } }): void {
  const theme = THEMES.rpg, s = v.scale, gap = (v.touch ? 1 : 2) * s
  const inner = (slot: Rect): Rect => ({ x: slot.x, y: slot.y + gap, w: slot.w, h: slot.h - 2 * gap })
  const stack = v.rows.some((row, i) => { const slot = v.rects.rows[i]; if (!slot || row.value) return false; const r = inner(slot); return rowTextFit(r, holdLabel(row.label, v.touch, row.enabled && (row as { choose?: string }).choose !== 'press'), row.note, s, ringOf(r, s, v.touch).w + 14 * s).stack }) // (Q591 slice 4: one row's note under its name: every row's, so the list reads evenly) (Q680: measured with the "(hold)" it is drawn with)
  v.rows.forEach((row, i) => {
    const slot = v.rects.rows[i]
    if (!slot) return
    const r: Rect = { x: slot.x, y: slot.y + gap, w: slot.w, h: slot.h - 2 * gap }, q = ringOf(r, s, v.touch), focus = i === v.focus && row.enabled
    if (row.value) { // (Q591: a value row (the sail logo's Emblem / Colour): instant, so no ring; its arrows at the right end say Left / Right change it, as Q380's did)
      const held = (row as { choose?: string }).choose === 'hold', ar = adjustArrows(slot, held ? heldValueInset(slot, s, v.touch) : 0) // (Q669: a held value row also has its ring)
      drawRow(r, holdLabel(row.label, v.touch, held && row.enabled), row.note, !row.enabled ? 'disabled' : focus ? 'focus' : 'normal', theme, s, r.x + r.w - ar.l.x + 6 * s)
      if (row.enabled) { const col = arrowColor(theme, focus); for (const [id, a] of [['kit.arrowW', ar.l], ['kit.arrowE', ar.r]] as const) drawSprite(id, a.x + a.w / 2, a.y + a.h / 2, a.w, a.h, col) }
      if (held && row.enabled) { if (v.touch || pointerHold) { if (focus && v.progress > 0) drawBorderFill(r, v.progress, s); if (!v.touch && focus) drawRowRing(q, true, 0, crossGlyph(v.family), s, 1) } else if (focus) drawRowRing(q, true, v.progress, crossGlyph(v.family), s, 1) } // (Q680: a pointer's hold fills the border, Cross's the ring)
      return
    }
    const press = (row as { choose?: string }).choose === 'press'
    drawRow(r, holdLabel(row.label, v.touch, !press && row.enabled), row.note, !row.enabled ? 'disabled' : focus ? 'focus' : 'normal', theme, s, q.w + 14 * s, stack) // (the note stands left of the ring's place; Q680: a held row says "(hold)" on touch)
    if (!row.enabled) return
    if (press) { if (focus && !v.touch) drawGlyph(crossGlyph(v.family), q.x + q.w / 2, q.y + q.h / 2, q.w * 0.62, 1); return } // (Q679: a PRESS row has no ring, only the Cross / Enter glyph on the focused row; touch: a tap)
    if (v.touch || pointerHold) { if (focus && v.progress > 0) drawBorderFill(r, v.progress, s); if (!v.touch && focus) drawRowRing(q, true, 0, crossGlyph(v.family), s, 1) } // (Q680: a finger or the mouse holding the row: the border fills, white -> blue; a desktop still shows the Cross in its empty ring)
    else if (focus) drawRowRing(q, true, v.progress, crossGlyph(v.family), s, 1) // (Pavel 2026-11-21: the Cross shows only on the focused row; Q680: Cross / Enter held: the ring round the glyph fills)
  })
}

export function drawHoldList(v: HoldListView): void {
  const theme = THEMES.rpg, s = v.scale
  drawHoldRows(v)
  if (v.marks && v.rects.marks) drawScrollMarks({ ...(v.marks.up ? { up: v.rects.marks.up } : {}), ...(v.marks.down ? { down: v.rects.marks.down } : {}) })
  const d = v.rects.desc, text = v.rows[v.focus]?.desc
  if (v.touch && v.hideCard) return
  if (v.touch) drawParchment(d, s, true) // (touch: a card over the view, like the battle's)
  else drawInset(d, theme, s * 0.6)
  if (!text) return
  const ink = v.touch ? PARCH_INK : theme.inkInset, pad = (v.touch ? 12 : 12) * s, room = d.w - 2 * pad
  let size = (v.touch ? 12 : 15) * s, lines = wrapText(text, room, (t) => measure(t, size))
  while (size > 7 * s && lines.length * size * 1.2 > d.h - 2 * 4 * s) { size *= 0.92; lines = wrapText(text, room, (t) => measure(t, size)) }
  drawTextLines(lines, d.x + pad, d.y + d.h / 2 - ((lines.length - 1) * size * 1.2) / 2, size, size * 1.2, ink, 'left', 0)
}
