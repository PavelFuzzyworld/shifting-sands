// Draws the "now playing" title on the pause screen (layout: src/sim/nowPlaying.ts, pure): a small label, the title in big Fraunces italic, the composer under it, and (Q730) the instrument and area under that.
import { Color, drawTextScreen, vec2 } from 'littlejsengine'
import { ABOUT_TEXT } from '../content/about.ts'
import { nowPlayingLayout, stripLine } from '../sim/nowPlaying.ts'
import { uiFont } from './fonts.ts'

const WHITE = new Color(1, 1, 1, 0.95), SOFT = new Color(1, 0.93, 0.78, 0.9), SHADOW = new Color(0, 0, 0, 0.55)
let ctx2: CanvasRenderingContext2D | null | undefined
/** Width of `text` at size 1 in the style of its line (a 100 px canvas measure, scaled). */
function measure(text: string, which: 'label' | 'title' | 'composer'): number {
  ctx2 ??= document.createElement('canvas').getContext('2d')
  if (!ctx2) return text.length * 0.55
  ctx2.font = which === 'title' ? `italic 100px ${uiFont()}` : which === 'label' ? `bold 100px ${uiFont()}` : `100px ${uiFont()}`
  return ctx2.measureText(text).width / 100
}

export function drawNowPlaying(w: number, h: number, panel: { x: number; y: number; w: number; h: number }, s: number, track: { title: string; composer: string }, area?: string): void {
  const l = nowPlayingLayout(w, h, panel, s, ABOUT_TEXT.nowPlaying, track.title, track.composer, measure, area)
  if (!l) return
  const text = (t: string, y: number, size: number, color: Color, font: string, style = ''): void => {
    drawTextScreen(t, vec2(l.x + size * 0.04, y + size * 0.05), size, SHADOW, 0, SHADOW, 'left', font, style) // a soft drop shadow
    drawTextScreen(t, vec2(l.x, y), size, color, 0, SHADOW, 'left', font, style)
  }
  if (l.labelSize > 0) {
    text(ABOUT_TEXT.nowPlaying, l.labelY, l.labelSize, SOFT, uiFont(), 'bold')
    text(track.title, l.titleY, l.titleSize, WHITE, uiFont(), 'italic')
    text(track.composer, l.composerY, l.composerSize, SOFT, uiFont())
    if (area && l.areaSize > 0) text(area, l.areaY, l.areaSize, SOFT, uiFont(), 'italic')
  } else text(stripLine(track.title, track.composer, l.stripArea ? area : undefined), l.titleY, l.titleSize, WHITE, uiFont(), 'italic') // (one line in the strip above the panel)
}
