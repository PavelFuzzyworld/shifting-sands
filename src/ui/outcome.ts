// Q395: the screen of the outcome scene (src/sim/outcomeScene.ts): the black of a loss, a dark band behind the lines, the big white line (the arrival tour's title style: white with a dark outline) with a smaller one
// under it, and the way to go on: a SKIP button and "tap to go on" on touch, the glyphs / keys of 'next' and 'skip' otherwise. All screen space. Words: src/content/outcome.ts.
import { Color, drawRect, drawTextScreen, vec2 } from 'littlejsengine'
import { outcomeText } from '../content/outcome.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { beatAlpha, sceneBlack, type OutScene } from '../sim/outcomeScene.ts'
import type { Rect } from '../sim/uiKit.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { drawUiText } from './kit.ts'

const BLACK = new Color(0, 0, 0)

/** The touch SKIP button (top right, at least 44 CSS px high). `scale` = the touch layout's scale (1 = CSS px). */
export const outcomeSkipRect = (W: number, scale = 1): Rect => { const w = 112 * scale, h = 46 * scale; return { x: W - w - 14 * scale, y: 12 * scale, w, h } }

/** Splits `text` into at most 3 lines of about `max` characters at spaces. */
export function wrapText(text: string, max: number): string[] {
  const out: string[] = []
  let line = ''
  for (const w of text.split(' ')) {
    if (line && (line + ' ' + w).length > max && out.length < 2) { out.push(line); line = w } else line = line ? `${line} ${w}` : w
  }
  if (line) out.push(line)
  return out
}

/** The lines and sizes of a beat on a W x H screen: the big line wrapped to fit, the small one under it. */
export function beatLayout(text: string, sub: string | undefined, W: number, H: number): { big: string[]; bigSize: number; small: string[]; smallSize: number; height: number } {
  const maxBig = Math.max(14, Math.floor(W / 28))
  const big = wrapText(text, maxBig)
  const longest = Math.max(...big.map((l) => l.length), 4)
  const bigSize = Math.min(H * 0.12, 96, W * 0.9 / (longest * 0.56))
  const smallSize = Math.max(14, bigSize * 0.45)
  const small = sub ? wrapText(sub, Math.max(24, Math.floor(W * 0.9 / (smallSize * 0.52)))) : []
  return { big, bigSize, small, smallSize, height: big.length * bigSize * 1.12 + (small.length ? smallSize * 0.9 + small.length * smallSize * 1.2 : 0) }
}

export function drawOutcome(s: OutScene, W: number, H: number, o: { touch: boolean; scale: number; family: PadFamily | null }): void {
  const black = sceneBlack(s)
  if (black > 0.002) drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, black), 0, false, true)
  const a = beatAlpha(s), beat = s.beats[s.i]
  if (beat && a > 0) {
    const L = beatLayout(beat.text, beat.sub, W, H), cy = H * 0.46, top = cy - L.height / 2
    if (black < 0.95) drawRect(vec2(W / 2, cy), vec2(W, L.height + L.bigSize * 1.2), new Color(0, 0, 0, 0.5 * a * (1 - black)), 0, false, true) // (over the world: a band so the white stays readable)
    const white = new Color(1, 1, 1, a), edge = new Color(0, 0, 0, 0.55 * a)
    L.big.forEach((t, k) => drawTextScreen(t, vec2(W / 2, top + L.bigSize * (0.55 + 1.12 * k)), L.bigSize, white, L.bigSize * 0.06, edge, 'center'))
    const y0 = top + L.big.length * L.bigSize * 1.12 + L.smallSize * 0.9
    L.small.forEach((t, k) => drawUiText(t, W / 2, y0 + L.smallSize * 1.2 * k, L.smallSize, new Color(1, 0.93, 0.75, a), 'center', L.smallSize * 0.08, edge)) // (drawUiText draws the {coin} icon of a yield's line)
  }
  const k = Math.min(1, s.clock / 1.2)
  if (o.touch) {
    const r = outcomeSkipRect(W, o.scale)
    drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(r.w, r.h), new Color(0, 0, 0, 0.55 * k), 0, false, true)
    drawTextScreen(outcomeText('skip'), vec2(r.x + r.w / 2, r.y + r.h / 2), r.h * 0.42, new Color(1, 1, 1, 0.9 * k), 0, BLACK, 'center')
    drawTextScreen(outcomeText('tapNext'), vec2(W / 2, H - 16 * o.scale), Math.max(12, 14 * o.scale), new Color(1, 1, 1, 0.6 * k), 2, BLACK, 'center')
  } else {
    const y = H - 26, fs = Math.min(20, H * 0.03 + 6), col = new Color(1, 1, 1, 0.75 * k)
    if (o.family) {
      drawGlyph(padGlyphId(o.family, 'south'), W / 2 - 120, y, 30, 0.85 * k); drawTextScreen(outcomeText('hintNext'), vec2(W / 2 - 98, y), fs, col, 2, BLACK, 'left')
      drawGlyph(padGlyphId(o.family, 'east'), W / 2 + 40, y, 30, 0.85 * k); drawTextScreen(outcomeText('hintSkip'), vec2(W / 2 + 62, y), fs, col, 2, BLACK, 'left')
    } else drawTextScreen(outcomeText('hintKeys'), vec2(W / 2, y), fs, col, 2, BLACK, 'center')
  }
}
