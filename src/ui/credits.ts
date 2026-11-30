// Q772 S5 (Pavel 2026-11-30: "the white credits roll at the same time as the flight round the world"): the ending's credits, white text scrolling up the picture (the letterbox bars are drawn over them afterwards, so the text slides out from under the bars). The words and the layout are src/sim/creditsLayout.ts;
// this file measures and draws. One column on the right (TUNING.ending.creditsWidth / creditsRight), no background: plain floating white text with a thin dark outline; a smaller text on touch. Screen space (`drawTextScreen`).
import { Color, drawTextScreen, vec2 } from 'littlejsengine'
import { CREDITS_SCALE, creditsTop, layoutCredits, type CreditsBlock } from '../sim/creditsLayout.ts'
import { TUNING } from '../sim/tuning.ts'
import { fontEpoch, titleFont, uiFont } from './fonts.ts'
import { measure } from './kit.ts'

type Laid = ReturnType<typeof layoutCredits>
let cache: { key: string; blocks: readonly CreditsBlock[]; laid: Laid; size: number } | undefined

/** The body text's size (px) for a screen: a share of its height, a smaller one on touch. */
export const creditsSize = (H: number, touch: boolean): number => Math.max(11, Math.round(H * (touch ? TUNING.ending.creditsSizeTouch : TUNING.ending.creditsSize)))

/** The laid-out credits for this screen (kept until the screen, the touch mode, the blocks or a loaded font change). */
export function creditsLayout(blocks: readonly CreditsBlock[], W: number, H: number, touch: boolean): { laid: Laid; size: number } {
  const key = `${W}x${H}:${touch}:${fontEpoch()}`
  if (cache && cache.key === key && cache.blocks === blocks) return cache
  const size = creditsSize(H, touch)
  const laid = layoutCredits(blocks, { maxW: W * TUNING.ending.creditsWidth, size, measure: (t, s, kind) => measure(t, s, kind === 'line' ? uiFont() : titleFont()) })
  cache = { key, blocks, laid, size }
  return cache
}

/** Draws the credits at `u` (0..1 of the roll): white text with a dark outline, centred, rows off the screen skipped. */
export function drawCredits(blocks: readonly CreditsBlock[], u: number, W: number, H: number, touch: boolean): void {
  const { laid, size } = creditsLayout(blocks, W, H, touch)
  const cx = W * (1 - TUNING.ending.creditsRight - TUNING.ending.creditsWidth / 2) // (the column's middle: the right of the screen)
  const top = creditsTop(u / TUNING.ending.creditsRollEnd, H, laid.height, laid.rows.at(-1)?.y), white = new Color(1, 1, 1, 1), dark = new Color(0, 0, 0, 0.85)
  for (const r of laid.rows) {
    const y = top + r.y, sz = size * (r.kind === 'line' ? 1 : r.kind === 'title' ? CREDITS_SCALE.title : CREDITS_SCALE.thanks)
    if (y < -sz || y > H + sz) continue
    drawTextScreen(r.text, vec2(cx, y), sz, white, sz * 0.13, dark, 'center', r.kind === 'line' ? uiFont() : titleFont())
  }
}
