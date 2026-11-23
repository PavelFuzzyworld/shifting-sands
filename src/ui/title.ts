// The main menu / title screen (Q373): the big title over the frozen world, the rows in the Kenney UI panel (src/ui/kit.ts, the village menu's look), the version in a corner.
// Where everything sits: src/sim/titleMenu.ts titleLayout (the same call for drawing, hover and taps).
import { Color, drawRect, vec2 } from 'littlejsengine'
import { titleFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { TITLE_TEXT } from '../content/menu.ts'
import { menuRowRects } from '../sim/villageMenu.ts'
import { titleLayout, type TitleRowId } from '../sim/titleMenu.ts'
import type { MenuState } from '../sim/menuList.ts'
import type { Rect } from '../sim/uiKit.ts'
import { drawPadFooter, drawPanel, drawRow, drawTextFooter, drawUiText, measure, THEMES } from './kit.ts'

export interface TitleView {
  rows: readonly TitleRowId[]
  /** The shared core's state (Q591 slice 7): `focus` = the focused row, `armed` = 'new' while New game waits for its second press. */
  state: MenuState
  /** The version line, e.g. "v0.1.0 (upcoming)". */
  version: string
  family: PadFamily | null
  w: number
  h: number
  touch: boolean
  scale?: number
  safe?: Rect
}

const SHADE = new Color(0, 0, 0, 0.28), SAND = new Color(1, 0.93, 0.72), SAND_EDGE = new Color(0.32, 0.16, 0.05)

export function drawTitle(v: TitleView): void {
  const s = v.scale ?? 1, tl = titleLayout(v.w, v.h, v.rows.length, v.touch, s, v.safe), lay = tl.lay, theme = THEMES.rpg, cx = lay.x + lay.w / 2
  drawRect(vec2(v.w / 2, v.h / 2), vec2(v.w, v.h), SHADE, 0, false, true) // a light veil: the title reads over bright sand
  const room = (v.touch && v.safe ? v.safe.w : v.w) - 40 * s, tw = measure(TITLE_TEXT.title, tl.titleSize), size = tw > room ? tl.titleSize * room / tw : tl.titleSize
  drawUiText(TITLE_TEXT.title, v.w / 2, tl.titleY, size, SAND, 'center', Math.max(3, size * 0.07), SAND_EDGE)
  drawPanel({ x: lay.x, y: lay.y, w: lay.w, h: lay.h }, theme, s * (v.touch ? 0.6 : 0.8))
  menuRowRects(lay, v.rows.length).forEach((slot, i) => {
    const gap = (v.touch ? 1 : 2) * s, rect = { x: slot.x, y: slot.y + gap, w: slot.w, h: slot.h - 2 * gap }
    const id = v.rows[i]!, label = v.state.armed === id ? TITLE_TEXT.confirmNew : TITLE_TEXT.rows[id]
    drawRow(rect, label, undefined, i === v.state.focus ? 'focus' : 'normal', theme, s)
  })
  if (!v.touch) {
    if (v.family) drawPadFooter([['dpad', 'select'], ['south', 'choose'], ['east', 'cancel']], v.family, cx, tl.footerY, s, theme, lay.w - 2 * lay.pad)
    else drawTextFooter(titleFooter(), cx, tl.footerY, s, theme, lay.w - 2 * lay.pad)
  }
  drawUiText(v.version, tl.versionX, tl.versionY, tl.versionSize, SAND, tl.versionAlign, 2, SAND_EDGE)
}
