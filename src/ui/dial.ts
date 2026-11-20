// The village dial drawn (Q471, Pavel 2026-11-19): inside the village panel (src/ui/villageMenu.ts draws the panel, title and status), the choices as wooden buttons in a diamond: up on top, left and
// right on the middle row, down at the bottom, each with its D-pad direction at the left (the lit arm of the pad's D-pad on a pad, a chevron on keyboard and touch). The HELD choice is the pushed-in
// button with the gold ring (drawHoldRing) filling round its arrow; a greyed choice is the grey button with its note. Where the buttons are: src/sim/villageMenu.ts villageDialRects.
import { Color, drawLine, vec2 } from 'littlejsengine'
import type { PadFamily } from '../input/padLayouts.ts'
import type { DialChoice, Dir } from '../sim/dial.ts'
import { DIRS } from '../sim/dial.ts'
import type { Rect } from '../sim/uiKit.ts'
import { drawHoldRing } from './cinematic.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { dpadGlyphId } from './glyphs.ts'
import { drawRow, THEMES } from './kit.ts'

export interface DialView {
  choices: readonly DialChoice[]
  /** The direction held now, and how far its ring has filled (0..1). */
  held: Dir | undefined
  progress: number
  /** null = keyboard / touch (a chevron instead of the pad's D-pad). */
  family: PadFamily | null
  rects: Record<Dir, Rect>
  scale: number
}

/** A chevron pointing `dir`, the keyboard / touch version of the D-pad arm (two lines). */
function chevron(cx: number, cy: number, size: number, dir: Dir, col: Color, w: number): void {
  const h = size * 0.34, v: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }, [dx, dy] = v[dir], px = -dy, py = dx // (tip, and the way across)
  const tip = vec2(cx + dx * h, cy + dy * h), a = vec2(cx - dx * h + px * h * 1.1, cy - dy * h + py * h * 1.1), b = vec2(cx - dx * h - px * h * 1.1, cy - dy * h - py * h * 1.1)
  drawLine(a, tip, w, col, vec2(), 0, false, true); drawLine(b, tip, w, col, vec2(), 0, false, true)
}

export function drawDial(v: DialView): void {
  const theme = THEMES.rpg, s = v.scale
  for (const d of DIRS) {
    const c = v.choices.find((k) => k.dir === d)
    if (!c) continue
    const slot = v.rects[d], gap = Math.max(1, 2 * s), r = { x: slot.x + gap, y: slot.y + gap, w: slot.w - 2 * gap, h: slot.h - 2 * gap }
    const held = v.held === d && c.enabled
    drawRow(r, c.label, c.note, !c.enabled ? 'disabled' : held ? 'pressed' : 'normal', theme, s)
    const size = Math.min(r.h * 0.62, 28 * s), gx = r.x + 22 * s, gy = r.y + r.h * 0.46 // (the arrow and its ring stay inside the label's left margin: drawRow starts the label 40 px in)
    if (v.family) drawGlyph(dpadGlyphId(v.family, d), gx, gy, size, c.enabled ? 1 : 0.45)
    else chevron(gx, gy, size, d, c.enabled ? new Color(0.98, 0.93, 0.8, 1) : new Color(0.7, 0.7, 0.7, 0.6), Math.max(2, 2.5 * s))
    if (held && v.progress > 0) drawHoldRing(gx, gy, size * 0.6, v.progress)
  }
}
