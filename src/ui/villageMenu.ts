// The village menu (Q302) drawn while the ship lies at a dock: a centred panel with the village's name, a few status lines and the rows (Bring travellers
// home / Trade / Talk / Undock), the selected row in the pause menu's gold. Rows, layout and picking are in src/sim/villageMenu.ts. Kept to this one file so Q296
// (the real village interaction) can replace it.
import { Color, drawRect, drawTextScreen, vec2 } from 'littlejsengine'
import { dockFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { statusLines, villageMenuLayout, type VillageInfo, type VillageRow } from '../sim/villageMenu.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'

const BLACK = new Color(0, 0, 0)

export interface VillageMenuView {
  info: VillageInfo
  rows: readonly VillageRow[]
  sel: number
  /** null = keyboard. */
  family: PadFamily | null
  w: number
  h: number
  touch: boolean
  scale?: number
}

export function drawVillageMenu(v: VillageMenuView): void {
  const s = v.scale ?? 1, lay = villageMenuLayout(v.w, v.h, v.rows.length, v.touch, s), W = v.w
  drawRect(vec2(lay.x + lay.w / 2, lay.y + lay.h / 2), vec2(lay.w, lay.h), new Color(0.04, 0.05, 0.09, 0.72), 0, false, true)
  drawTextScreen(v.info.name, vec2(W / 2, lay.y + (v.touch ? 26 : 40) * s), (v.touch ? 32 : 40) * s, new Color(1, 1, 1), 4 * s, BLACK, 'center')
  const lines = v.touch ? statusLines(v.info).slice(0, 1) : statusLines(v.info)
  lines.forEach((t, i) => drawTextScreen(t, vec2(W / 2, lay.y + (v.touch ? 52 : 74 + i * 24) * s), (v.touch ? 17 : 21) * s, new Color(1, 1, 1, 0.85), 3, BLACK, 'center'))
  v.rows.forEach((r, i) => {
    const cy = lay.top + (i + 0.5) * lay.rowH, sel = i === v.sel
    if (sel) drawRect(vec2(W / 2, cy), vec2(lay.w - 24 * s, lay.rowH - 4 * s), new Color(1, 0.8, 0.25, 0.9), 0, false, true)
    const a = r.enabled ? 1 : 0.45
    const ink = sel ? new Color(0.08, 0.06, 0.02) : new Color(1, 1, 1, 0.92 * a), stroke = sel ? new Color(0, 0, 0, 0) : BLACK
    drawTextScreen(r.label, vec2(lay.x + 30 * s, cy), (v.touch ? 24 : 30) * s, ink, sel ? 0 : 3, stroke, 'left')
    if (r.note) drawTextScreen(r.note, vec2(lay.x + lay.w - 30 * s, cy), (v.touch ? 16 : 20) * s, ink, sel ? 0 : 3, stroke, 'right')
  })
  if (v.touch) return // taps: a row selects and chooses it
  const fy = lay.top + v.rows.length * lay.rowH + 24
  if (v.family) {
    const items: [Parameters<typeof padGlyphId>[1], string][] = [['dpad', 'select'], ['south', 'choose'], ['east', 'go to Undock'], ['options', 'pause']]
    let x = W / 2 - 3 * 55 * s - 120 * s
    for (const [slot, label] of items) {
      drawGlyph(padGlyphId(v.family, slot), x, fy, 28 * s, 1)
      drawTextScreen(label, vec2(x + 20 * s, fy), 16 * s, new Color(1, 1, 1, 0.9), 3, BLACK, 'left')
      x += (label.length * 9 + 66) * s
    }
  } else drawTextScreen(dockFooter(), vec2(W / 2, fy), 16 * s, new Color(1, 1, 1, 0.9), 3, BLACK, 'center')
}
