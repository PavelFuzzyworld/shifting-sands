// The docking / leaving scene's screen furniture (Q302): letterbox bars that slide in from the top and bottom, a caption in the bottom bar, a Skip hint, and the
// ring that fills while Interact is held near a dock. All screen space (LittleJS `drawRect(..., false, true)`).
import { Color, drawLine, drawRect, drawTextScreen, drawTile, fontDefault, mainContext, vec2, type TileInfo } from 'littlejsengine'
import { JOB_COLOR, parseCaption, type Job } from '../sim/speakerTag.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { TUNING } from '../sim/tuning.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { FOOTER_WORDS, KEY_CINEMATIC_CONTROLS } from '../input/bindings.ts'
import { dpadGlyphId, padGlyphId, rstickPressGlyphId } from './glyphs.ts'

const BLACK = new Color(0, 0, 0)
export const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }
/** The height (px) of one visible bar when the letterbox is `bars` (0..1) in; `share` = the bar's share of the height when fully in (the scenes' TUNING.dock.bars; look-around's own thinner one, Q630). */
export const barHeight = (H: number, bars: number, share: number = TUNING.dock.bars): number => share * H * smooth(bars)

export function drawLetterbox(W: number, H: number, bars: number, share?: number): void {
  const h = barHeight(H, bars, share)
  if (h < 0.5) return
  const ink = new Color(0, 0, 0, 1)
  drawRect(vec2(W / 2, h / 2), vec2(W, h), ink, 0, false, true)
  drawRect(vec2(W / 2, H - h / 2), vec2(W, h), ink, 0, false, true)
}

/** A village's logo for a speaker (Q377): the icon tile and its colour. */
export type LogoFor = (vi: number) => { tile: TileInfo; color: Color } | undefined
/** A job's colour (Q377), `a` its opacity. */
export const jobColor = (job: Job, a = 1): Color => { const c = JOB_COLOR[job]; return new Color(c[0], c[1], c[2], a) }

/** The caption, centred in the bottom bar (fades in with the bar). A tagged speaker (src/sim/speakerTag.ts, Q377) is drawn as their village's
 *  logo, then the name in bold in their job's colour; the rest in white. The whole line shrinks to fit (the Skip hint sits at the bar's right end). */
export function drawCaption(text: string, W: number, H: number, bars: number, logoFor?: LogoFor): void {
  const h = barHeight(H, bars), k = smooth(bars)
  if (h < 8) return
  const maxW = Math.max(200, W - 2 * 210), parts = parseCaption(text)
  if (!parts.some((p) => p.speaker)) { drawTextScreen(parts.map((p) => p.text).join(''), vec2(W / 2, H - h / 2), Math.min(30, h * 0.5), new Color(1, 1, 1, k), 0, BLACK, 'center', undefined, undefined, maxW); return }
  const lay = (fs: number): { w: number; widths: number[] } => {
    let w = 0
    const widths = parts.map((p) => {
      mainContext.font = `${p.speaker ? 'bold ' : ''}${fs}px ${fontDefault}`
      const logo = p.speaker && logoFor?.(p.speaker.vi) ? fs * 1.25 : 0
      const pw = mainContext.measureText(p.text).width + logo
      w += pw
      return pw
    })
    return { w, widths }
  }
  let fs = Math.min(30, h * 0.5), l = lay(fs)
  if (l.w > maxW) { fs *= maxW / l.w; l = lay(fs) }
  let x = W / 2 - l.w / 2
  const y = H - h / 2
  parts.forEach((p, i) => {
    let tx = x
    if (p.speaker) {
      const lg = logoFor?.(p.speaker.vi)
      if (lg) { const c = lg.color; drawTile(vec2(x + fs * 0.5, y), vec2(fs * 1.05, fs * 1.05), lg.tile, new Color(c.r, c.g, c.b, c.a * k), 0, false, undefined, false, true); tx += fs * 1.25 }
      drawTextScreen(p.text, vec2(tx, y), fs, jobColor(p.speaker.job, k), Math.max(1, fs * 0.08), new Color(0, 0, 0, k), 'left', undefined, 'bold')
    } else drawTextScreen(p.text, vec2(tx, y), fs, new Color(1, 1, 1, k), 0, BLACK, 'left')
    x += l.widths[i]!
  })
}

/** The Skip hint at the right end of the bottom bar: the east button's glyph and 'skip' (pad), 'Backspace: skip' (keys); touch draws its SKIP button instead. */
export function drawSkipHint(family: PadFamily | null, W: number, H: number, bars: number): void {
  const h = barHeight(H, bars), k = smooth(bars)
  if (h < 8) return
  const y = H - h / 2, fs = Math.min(20, h * 0.36), col = new Color(1, 1, 1, 0.8 * k)
  if (family) { drawGlyph(padGlyphId(family, 'east'), W - 100, y, Math.min(34, h * 0.7), k); drawTextScreen(FOOTER_WORDS.skip, vec2(W - 78, y), fs, col, 0, BLACK, 'left') }
  else drawTextScreen(`${KEY_CINEMATIC_CONTROLS.find((c) => c.id === 'skip')!.keys}: ${FOOTER_WORDS.skip}`, vec2(W - 24, y), fs, col, 0, BLACK, 'right')
}

/** A ring (32 segments, gold) filling clockwise from the top as `progress` goes 0..1. */
export function drawHoldRing(cx: number, cy: number, radius: number, progress: number): void {
  const n = 32, last = Math.round(n * Math.max(0, Math.min(1, progress)))
  const pt = (i: number): ReturnType<typeof vec2> => { const a = -Math.PI / 2 + (i / n) * 2 * Math.PI; return vec2(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius) }
  for (let i = 0; i < n; i++) drawLine(pt(i), pt(i + 1), 6, new Color(0, 0, 0, 0.35), vec2(), 0, false, true) // the empty track
  for (let i = 0; i < last; i++) drawLine(pt(i), pt(i + 1), 5, new Color(1, 0.85, 0.25, 0.95), vec2(), 0, false, true)
}

/** Q630: look-around's hint in the thin bottom bar (`bars` = the look bars 0..1, `share` their height share): the view's name for TUNING.lookAround.nameSeconds after a cut (fading over the last half second),
 *  then the way to step the views and the hold that goes back, with the hold's ring (`ring` 0..1) round the Circle glyph. Pad: the D-pad up / down (Pavel 2026-11-23: up / down change the camera, right stays the music) and east glyphs; keys: the Up / Down arrows and Backspace glyphs; touch has its own buttons (not drawn). */
export function drawLookHint(family: PadFamily | null, W: number, H: number, bars: number, share: number, name: string, cutT: number, ring: number, viewWord: string, backWord: string, more?: { turn: string; r3: string; glass: boolean }): void {
  const h = barHeight(H, bars, share), k = smooth(bars)
  if (h < 8) return
  const y = H - h / 2, fs = Math.min(22, h * 0.45), gs = Math.min(34, h * 0.8), N = TUNING.lookAround.nameSeconds
  if (cutT < N && ring <= 0) { drawTextScreen(name, vec2(W / 2, y), fs * 1.15, new Color(1, 1, 1, k * Math.min(1, (N - cutT) / 0.5)), 0, BLACK, 'center'); return }
  // Q701 (Pavel 2026-11-24: "add the other available controls to the display, including right stick and R3"): each item = its glyphs and a word, in one centred row
  type Item = { glyphs: string[]; word: string; ring?: boolean }
  const items: Item[] = [{ glyphs: family ? [dpadGlyphId(family, 'up'), dpadGlyphId(family, 'down')] : ['key_arrow_up', 'key_arrow_down'], word: viewWord }]
  if (more) {
    items.push({ glyphs: [family ? padGlyphId(family, 'rstick') : 'mouse_drag'], word: more.turn })
    items.push({ glyphs: [family ? rstickPressGlyphId(family) : more.glass ? 'key_y' : 'key_r'], word: more.r3 }) // (Q701: the pressed-stick picture, not the text 'R3')
  }
  items.push({ glyphs: [family ? padGlyphId(family, 'east') : 'key_backspace'], word: backWord, ring: true })
  const widthAt = (f: number, g: number): number => items.reduce((s, it) => s + it.glyphs.length * g * 0.9 + 6 + f * 0.55 * it.word.length, 0) + g * 1.2 * (items.length - 1)
  const fit = Math.min(1, (W * 0.94) / widthAt(fs, gs)), f2 = fs * fit, g2 = gs * fit // (a narrow window: the whole row shrinks to fit)
  const col = new Color(1, 1, 1, 0.85 * k), gap = g2 * 1.2, gw = g2 * 0.9, tw = (t: string): number => f2 * 0.55 * t.length
  let x = W / 2 - widthAt(f2, g2) / 2
  for (const it of items) {
    for (const g of it.glyphs) { drawGlyph(g, x + gw / 2, y, gw, k); if (it.ring && ring > 0) drawHoldRing(x + gw / 2, y, g2 * 0.6, ring); x += gw }
    drawTextScreen(it.word, vec2(x + 6, y), f2, col, 0, BLACK, 'left'); x += 6 + tw(it.word) + gap
  }
}
