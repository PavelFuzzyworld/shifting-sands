// The docking / leaving scene's screen furniture (Q302): letterbox bars that slide in from the top and bottom, a caption in the bottom bar, a Skip hint, and the
// ring that fills while Interact is held near a dock. All screen space (LittleJS `drawRect(..., false, true)`).
import { Color, drawLine, drawRect, drawTextScreen, vec2 } from 'littlejsengine'
import type { PadFamily } from '../input/padLayouts.ts'
import { TUNING } from '../sim/tuning.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'

const BLACK = new Color(0, 0, 0)
export const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }
/** The height (px) of one visible bar when the letterbox is `bars` (0..1) in. */
export const barHeight = (H: number, bars: number): number => TUNING.dock.bars * H * smooth(bars)

export function drawLetterbox(W: number, H: number, bars: number): void {
  const h = barHeight(H, bars)
  if (h < 0.5) return
  const ink = new Color(0, 0, 0, 1)
  drawRect(vec2(W / 2, h / 2), vec2(W, h), ink, 0, false, true)
  drawRect(vec2(W / 2, H - h / 2), vec2(W, h), ink, 0, false, true)
}

/** The caption, centred in the bottom bar (fades in with the bar). */
export function drawCaption(text: string, W: number, H: number, bars: number): void {
  const h = barHeight(H, bars), k = smooth(bars)
  if (h < 8) return
  drawTextScreen(text, vec2(W / 2, H - h / 2), Math.min(30, h * 0.5), new Color(1, 1, 1, k), 0, BLACK, 'center', undefined, undefined, Math.max(200, W - 2 * 210)) // (narrower than the bar: the Skip hint sits at its right end)
}

/** The Skip hint at the right end of the bottom bar: the east button's glyph and 'skip' (pad), 'Backspace: skip' (keys); touch draws its SKIP button instead. */
export function drawSkipHint(family: PadFamily | null, W: number, H: number, bars: number): void {
  const h = barHeight(H, bars), k = smooth(bars)
  if (h < 8) return
  const y = H - h / 2, fs = Math.min(20, h * 0.36), col = new Color(1, 1, 1, 0.8 * k)
  if (family) { drawGlyph(padGlyphId(family, 'east'), W - 100, y, Math.min(34, h * 0.7), k); drawTextScreen('skip', vec2(W - 78, y), fs, col, 0, BLACK, 'left') }
  else drawTextScreen('Backspace: skip', vec2(W - 24, y), fs, col, 0, BLACK, 'right')
}

/** A ring (32 segments, gold) filling clockwise from the top as `progress` goes 0..1. */
export function drawHoldRing(cx: number, cy: number, radius: number, progress: number): void {
  const n = 32, last = Math.round(n * Math.max(0, Math.min(1, progress)))
  const pt = (i: number): ReturnType<typeof vec2> => { const a = -Math.PI / 2 + (i / n) * 2 * Math.PI; return vec2(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius) }
  for (let i = 0; i < n; i++) drawLine(pt(i), pt(i + 1), 6, new Color(0, 0, 0, 0.35), vec2(), 0, false, true) // the empty track
  for (let i = 0; i < last; i++) drawLine(pt(i), pt(i + 1), 5, new Color(1, 0.85, 0.25, 0.95), vec2(), 0, false, true)
}
