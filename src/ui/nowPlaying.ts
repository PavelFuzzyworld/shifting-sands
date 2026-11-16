// Draws the "now playing" title on the pause screen (layout: src/sim/nowPlaying.ts, pure): a small label, the title in big italic serif, the composer under it.
import { Color, drawTextScreen, vec2 } from 'littlejsengine'
import { ABOUT_TEXT } from '../content/about.ts'
import { nowPlayingLayout } from '../sim/nowPlaying.ts'

const SERIF = 'Georgia, "Times New Roman", serif'
const WHITE = new Color(1, 1, 1, 0.95), SOFT = new Color(1, 0.93, 0.78, 0.9), SHADOW = new Color(0, 0, 0, 0.55)
let ctx2: CanvasRenderingContext2D | null | undefined
/** Width of `text` at size 1 in the style of its line (a 100 px canvas measure, scaled). */
function measure(text: string, which: 'label' | 'title' | 'composer'): number {
  ctx2 ??= document.createElement('canvas').getContext('2d')
  if (!ctx2) return text.length * 0.55
  ctx2.font = which === 'title' ? `italic 100px ${SERIF}` : which === 'label' ? `600 100px system-ui, sans-serif` : `100px ${SERIF}`
  return ctx2.measureText(which === 'label' ? text.toUpperCase() : text).width / 100
}

export function drawNowPlaying(w: number, h: number, panel: { x: number; y: number; w: number; h: number }, s: number, track: { title: string; composer: string }): void {
  const l = nowPlayingLayout(w, h, panel, s, ABOUT_TEXT.nowPlaying.toUpperCase(), track.title, track.composer, measure)
  if (!l) return
  const text = (t: string, y: number, size: number, color: Color, font: string, style = ''): void => {
    drawTextScreen(t, vec2(l.x + size * 0.04, y + size * 0.05), size, SHADOW, 0, SHADOW, 'left', font, style) // a soft drop shadow
    drawTextScreen(t, vec2(l.x, y), size, color, 0, SHADOW, 'left', font, style)
  }
  if (l.labelSize > 0) {
    text(ABOUT_TEXT.nowPlaying.toUpperCase(), l.labelY, l.labelSize, SOFT, 'system-ui, sans-serif', '600')
    text(track.title, l.titleY, l.titleSize, WHITE, SERIF, 'italic')
    text(track.composer, l.composerY, l.composerSize, SOFT, SERIF)
  } else text(`${track.title} — ${track.composer}`, l.titleY, l.titleSize, WHITE, SERIF, 'italic') // (one line in the strip above the panel)
}
