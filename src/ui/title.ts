// The main menu / title screen (Q373): the big title over the frozen world, the rows in the Kenney UI panel (src/ui/kit.ts, the village menu's look), the version in a corner.
// Where everything sits: src/sim/titleMenu.ts titleLayout (the same call for drawing, hover and taps).
import { Color, drawRect, vec2 } from 'littlejsengine'
import { FOOTER_WORDS, titleFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { TITLE_TEXT } from '../content/menu.ts'
import { adjustArrows, menuRowRects } from '../sim/villageMenu.ts'
import { titleLayout, type TitleRowId } from '../sim/titleMenu.ts'
import type { MenuState } from '../sim/menuList.ts'
import type { Rect } from '../sim/uiKit.ts'
import { drawPadFooter, drawPanel, drawRow, arrowColor, drawSprite, drawTextFooter, drawTitleText, drawUiText, measureTitle, THEMES } from './kit.ts'

export interface TitleView {
  rows: readonly TitleRowId[]
  /** The shared core's state (Q591 slice 7): `focus` = the focused row, `armed` = 'new' while New game waits for its second press. */
  state: MenuState
  /** The version line, e.g. "v0.1.0 (upcoming)". */
  version: string
  /** Q640: the Ride a train row's chosen train name, and whether several were seen (then its arrows show and Left / Right step it). */
  ride?: { name: string; several: boolean }
  /** The page is fullscreen now (the Fullscreen row's checkbox). */
  fullscreen?: boolean
  /** Q651: the Resume row's place (the last location or a village), and whether there is a choice (then its arrows show). */
  resume?: { name: string; several: boolean }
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
  const room = (v.touch && v.safe ? v.safe.w : v.w) - 40 * s, tw = measureTitle(TITLE_TEXT.title, tl.titleSize), size = tw > room ? tl.titleSize * room / tw : tl.titleSize
  drawTitleText(TITLE_TEXT.title, v.w / 2, tl.titleY, size, SAND, 'center', Math.max(3, size * 0.07), SAND_EDGE)
  drawPanel({ x: lay.x, y: lay.y, w: lay.w, h: lay.h }, theme, s * (v.touch ? 0.6 : 0.8))
  menuRowRects(lay, v.rows.length).forEach((slot, i) => {
    const gap = (v.touch ? 1 : 2) * s, rect = { x: slot.x, y: slot.y + gap, w: slot.w, h: slot.h - 2 * gap }
    const id = v.rows[i]!, label = v.state.armed === id ? TITLE_TEXT.confirmNew : id === 'ride' && v.ride ? TITLE_TEXT.rideRow.replaceAll('{label}', TITLE_TEXT.rows.ride).replaceAll('{name}', v.ride.name) : id === 'resume' ? TITLE_TEXT.resumeRow.replaceAll('{label}', TITLE_TEXT.rows.resume).replaceAll('{name}', v.resume?.name ?? TITLE_TEXT.lastLocation) : TITLE_TEXT.rows[id], focus = i === v.state.focus
    if ((id === 'ride' && v.ride?.several) || (id === 'resume' && v.resume?.several)) { // (Q640: a value row whose Cross chooses: the arrows at the right end say Left / Right pick the train, as the sail Emblem's)
      const ar = adjustArrows(slot)
      drawRow(rect, label, undefined, focus ? 'focus' : 'normal', theme, s, rect.x + rect.w - ar.l.x + 16 * s)
      for (const [sp, a] of [['kit.arrowW', ar.l], ['kit.arrowE', ar.r]] as const) drawSprite(sp, a.x + a.w / 2, a.y + a.h / 2, a.w, a.h, arrowColor(theme, focus))
      return
    }
    if (id === 'fullscreen') { // (Pavel 2026-11-26: a checkbox row, as the pause menu's toggles draw it)
      const c = rect.h * 0.62, cx2 = rect.x + rect.w - 14 * s - c / 2
      drawRow(rect, label, undefined, focus ? 'focus' : 'normal', theme, s, rect.x + rect.w - (cx2 - c / 2) + 10 * s)
      drawSprite(v.fullscreen ? 'kit.checkOn' : 'kit.checkOff', cx2, rect.y + rect.h / 2, c, c)
      return
    }
    drawRow(rect, label, undefined, focus ? 'focus' : 'normal', theme, s)
  })
  if (!v.touch) {
    if (v.family) drawPadFooter([['dpad', v.ride?.several || v.resume?.several ? FOOTER_WORDS.selectChange : FOOTER_WORDS.select], ['south', FOOTER_WORDS.choose], ['east', FOOTER_WORDS.cancel]], v.family, cx, tl.footerY, s, theme, lay.w - 2 * lay.pad)
    else drawTextFooter(titleFooter(!!v.ride?.several || !!v.resume?.several), cx, tl.footerY, s, theme, lay.w - 2 * lay.pad)
  }
  drawUiText(v.version, tl.versionX, tl.versionY, tl.versionSize, SAND, tl.versionAlign, 2, SAND_EDGE)
}
