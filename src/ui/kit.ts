// The UI toolkit's drawing (Q296), engine screen-space canvas drawing (drawTile / drawTextScreen), not DOM. The maths (rectangles, slices, wrapping, picking)
// is in src/sim/uiKit.ts; the sprites are listed in src/ui/uiSprites.ts. Two themes: `rpg` (Kenney UI Pack RPG Expansion: brown panel, beige inset, wooden buttons)
// and `kit` (Kenney UI Pack: flat rounded blue / yellow / red buttons). All coordinates are canvas pixels; `s` = canvas pixels per CSS pixel.
import { Color, TileInfo, drawContext, drawTextScreen, mainContext, textureInfos, vec2 } from 'littlejsengine'
import { COIN, HULL, LUMBER } from '../content/money.ts'
import { drawIcon } from './icons.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { nineSliceRects, threeSliceRects, wrapText, type Rect, type SliceRect } from '../sim/uiKit.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { fontEpoch, titleFont, uiFont } from './fonts.ts'
import { glyphSlotOf, hasIcons, splitIcons } from '../sim/inlineGlyphs.ts'
import { SPRITES, uiTexture } from './uiSprites.ts'
import type { PadSlot } from '../input/bindings.ts'
/** Q412: a coin icon's width in text, as a share of the text size. */
const COIN_W = 1.2
const GLYPH_W = 1.5 // (Q545: a pad button picture inside a line, as wide as 1.5 x the text size)
/** Q545: the pad family whose button pictures inline glyphs show (null: none is connected; the glyph's slot is then left blank). Set by the game before drawing. */
let inlineFamily: PadFamily | null = null
export const setInlinePadFamily = (f: PadFamily | null): void => { inlineFamily = f }
const iconW = (p: string, size: number): number => (p === COIN || p === HULL || p === LUMBER ? size * COIN_W : glyphSlotOf(p) ? size * GLYPH_W : -1)

const BLACK = new Color(0, 0, 0)
const WHITE = new Color(1, 1, 1)
const lumberTint = new Color(1, 1, 1) // (Q493: reused by the lumber icon draw: no allocation per frame)

export type RowState = 'normal' | 'focus' | 'pressed' | 'disabled'

export interface UiTheme {
  name: 'rpg' | 'kit'
  panel: string
  inset: string
  row: string
  rowFocus: string
  rowPressed: string
  rowOff: string
  pointer: string
  /** Text colours: on the panel, in the inset, on a normal row, on the focused row, on a disabled row; and the outline of the light-on-dark text. */
  inkPanel: Color
  inkInset: Color
  ink: Color
  inkFocus: Color
  inkOff: Color
  outline: Color
  /** Fraction of a row sprite's height that is a drop shadow at its bottom (text sits above it), and the pressed sprite's height as a fraction of the normal one. */
  shadow: number
  pressedH: number
  /** Border width of the panel in source pixels (content stays inside it at that scale). */
  panelBorder: number
}

export const THEMES: { rpg: UiTheme; kit: UiTheme } = {
  rpg: {
    name: 'rpg', panel: 'rpg.panel', inset: 'rpg.inset', row: 'rpg.row', rowFocus: 'rpg.rowFocus', rowPressed: 'rpg.rowPressed', rowOff: 'rpg.rowOff', pointer: 'rpg.pointer',
    inkPanel: new Color(1, 0.96, 0.85), inkInset: new Color(0.3, 0.18, 0.08), ink: new Color(1, 0.97, 0.9), inkFocus: new Color(0.3, 0.17, 0.06), inkOff: new Color(0.42, 0.42, 0.42), outline: new Color(0.22, 0.12, 0.05),
    shadow: 4 / 49, pressedH: 45 / 49, panelBorder: 20,
  },
  kit: {
    name: 'kit', panel: 'kit.panel', inset: 'kit.inset', row: 'kit.row', rowFocus: 'kit.rowFocus', rowPressed: 'kit.rowPressed', rowOff: 'kit.rowOff', pointer: 'kit.arrowE',
    inkPanel: new Color(0.15, 0.17, 0.22), inkInset: new Color(0.15, 0.17, 0.22), ink: WHITE, inkFocus: new Color(0.2, 0.15, 0.02), inkOff: new Color(0.45, 0.47, 0.52), outline: new Color(0.1, 0.2, 0.35),
    shadow: 6 / 64, pressedH: 1, panelBorder: 16,
  },
}

// ---- Sprites ----------------------------------------------------------------------------------------------------

const pieces = new Map<string, TileInfo>() // sprite id + source rect -> its engine tile (a TileInfo per piece per frame would be garbage: the menu draws about a hundred pieces a frame)

/** A piece of a sprite's image as an engine tile (no bleed: the pieces are snapped to whole pixels so they meet exactly). Cached once the texture is loaded. */
function piece(id: string, r: Rect): TileInfo | undefined {
  const key = `${id}|${r.x},${r.y},${r.w},${r.h}`, hit = pieces.get(key)
  if (hit) return hit
  const t = uiTexture(id), info = textureInfos[t]
  if (t < 0 || !info?.size.x) return undefined
  const made = new TileInfo(vec2(r.x, r.y), vec2(r.w, r.h), info, 0, 0)
  pieces.set(key, made)
  return made
}

type Img = CanvasImageSource & { width: number; height: number }
const tinted = new Map<string, Img>() // (image + tint rgb -> a tinted copy; a handful: the pause panel's grey-blue, the pointers' ink)
/** `img` multiplied by the colour's rgb (alpha is applied when drawing), made once per image and colour. */
function tintedImage(img: Img, color: Color): Img {
  if (color.r === 1 && color.g === 1 && color.b === 1) return img
  const key = `${(img as HTMLImageElement).src ?? ''}|${img.width}x${img.height}|${color.r.toFixed(3)},${color.g.toFixed(3)},${color.b.toFixed(3)}`, hit = tinted.get(key)
  if (hit) return hit
  if (tinted.size > 64) tinted.clear() // (a colour that keeps changing must not grow it without end)
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height
  const cx = cv.getContext('2d')!
  cx.drawImage(img, 0, 0)
  const d = cx.getImageData(0, 0, cv.width, cv.height), px = d.data
  const k = (v: number): number => Math.max(0, Math.min(1, v)), r = k(color.r), g = k(color.g), b = k(color.b) // (as the engine's tint: rgb multiplied, clamped)
  for (let i = 0; i < px.length; i += 4) { px[i] = px[i]! * r; px[i + 1] = px[i + 1]! * g; px[i + 2] = px[i + 2]! * b }
  cx.putImageData(d, 0, 0)
  tinted.set(key, cv)
  return cv
}

/** Draws one piece STRAIGHT with drawImage at its whole-pixel screen rectangle, no transform (Pavel, 2026-11-20: lines all over every panel and row in Firefox, none in Chrome.
 *  drawTile's Canvas 2D path draws a 1 x 1 image stretched by a scale transform, half a pixel off, and Firefox rasterises that with seams inside and between the pieces).
 *  A tinted piece (the pause panel, the pointers) is drawn from a tinted copy of the image (`tintedImage`), the same way. */
function drawPiece(id: string, p: SliceRect, color: Color): void {
  if (p.dst.w <= 0 || p.dst.h <= 0 || p.src.w <= 0 || p.src.h <= 0) return
  const t = piece(id, p.src)
  const img = t?.textureInfo.image as Img | undefined
  if (!t || !img) return
  const c = drawContext
  if (!c) return // (headless: no canvas)
  const a = c.globalAlpha, sm = c.imageSmoothingEnabled
  const x0 = Math.round(p.dst.x), y0 = Math.round(p.dst.y), x1 = Math.round(p.dst.x + p.dst.w), y1 = Math.round(p.dst.y + p.dst.h) // (whole pixels: neighbouring pieces share an edge exactly, even the sliders' fractional ones)
  if (x1 <= x0 || y1 <= y0) return
  c.globalAlpha = color.a; c.imageSmoothingEnabled = false // (as drawTile drew them: the textures are pixelated)
  c.drawImage(tintedImage(img, color), p.src.x, p.src.y, p.src.w, p.src.h, x0, y0, x1 - x0, y1 - y0)
  c.globalAlpha = a; c.imageSmoothingEnabled = sm
}

/** A whole sprite centred at (cx, cy), `w` by `h` (omit h for its aspect ratio). */
/** Q685 (Pavel 2026-11-24): the Left / Right value arrows on a menu row. Focused: a soft mid brown (the dark ink was too heavy); not focused: mostly faded out, so they stay quiet (the row's light ink on the brown rpg rows; the brown on the kit theme's light rows). */
const ARROW_FOCUS = new Color(0.56, 0.37, 0.18)
export const arrowColor = (theme: UiTheme, focus: boolean): Color => (focus ? ARROW_FOCUS : theme === THEMES.kit ? ARROW_FOCUS.scale(1, 0.45) : theme.ink.scale(1, 0.3)) // (the kit theme's rows (the pause menu) are light sand: its white ink would vanish, so its idle arrows are the brown faded)

export function drawSprite(id: string, cx: number, cy: number, w: number, h?: number, color: Color = WHITE): void {
  const sp = SPRITES[id]
  if (!sp) return
  drawPiece(id, { src: { x: 0, y: 0, w: sp.w, h: sp.h }, dst: { x: Math.round(cx - w / 2), y: Math.round(cy - (h ?? (w * sp.h) / sp.w) / 2), w: Math.round(w), h: Math.round(h ?? (w * sp.h) / sp.w) } }, color)
}

/** A nine-slice sprite stretched over `r`; the corners are drawn at `scale` times their source size. */
export function drawNine(id: string, r: Rect, scale: number, color: Color = WHITE): void {
  const sp = SPRITES[id]
  if (!sp?.slice) return
  for (const p of nineSliceRects(r, sp, sp.slice, scale)) drawPiece(id, p, color)
}

/** Sprite pieces (src/sim/uiKit.ts SliceRect) of sprite `id`, e.g. sliderPieces. */
export function drawPieces(id: string, pieces: readonly SliceRect[], color: Color = WHITE): void { for (const p of pieces) drawPiece(id, p, color) }

/** A three-slice (horizontal bar) sprite over `r`; the ends keep `scale` times their source width. */
export function drawThree(id: string, r: Rect, scale: number, color: Color = WHITE): void {
  const sp = SPRITES[id]
  if (!sp?.three) return
  for (const p of threeSliceRects(r, sp, sp.three, scale)) drawPiece(id, p, color)
}

/** Any bar sprite (nine, three) over `r`, scaled so its height fits `r` when it is a bar. */
export function drawBar(id: string, r: Rect): void {
  const sp = SPRITES[id]
  if (!sp) return
  const k = r.h / sp.h
  if (sp.three) drawThree(id, r, k)
  else if (sp.slice) drawNine(id, r, k)
  else drawSprite(id, r.x + r.w / 2, r.y + r.h / 2, r.w, r.h)
}

// ---- Text -------------------------------------------------------------------------------------------------------

const widths = new Map<string, Map<string, number>>() // font|size|epoch -> text -> width (a new font name or load epoch is a new key, so a font loading never reuses fallback widths)

/** Width in canvas pixels of `text` at `size` in the body font (Fraunces; or `font`, e.g. `titleFont()`: the cache key is style|font|size|epoch, so a font change or a web font arriving never reuses old widths; `style` = e.g. 'bold', as drawUiText's). */
export function measure(text: string, size: number, font: string = uiFont(), style = ''): number {
  if (hasIcons(text)) return splitIcons(text).reduce((w, p) => { const iw = iconW(p, size); return w + (iw >= 0 ? iw : measure(p, size, font, style)) }, 0) // (Q412: each coin icon is COIN_W of the size wide; Q545: a pad glyph GLYPH_W)
  const ep = fontEpoch()
  let m: Map<string, number>
  const fk = style ? `${style} ${font}` : font
  if (fk === lastFont && size === lastSize && ep === lastEpoch && lastMap) m = lastMap // (the same font and size as the last call: no key string)
  else {
    const key = `${fk}|${size.toFixed(2)}|${ep}`
    let got = widths.get(key)
    if (!got) { if (widths.size >= 40) widths.clear(); got = new Map(); widths.set(key, got) }
    m = got // (bounded: sizes change with the screen, so old ones go)
    lastFont = fk; lastSize = size; lastEpoch = ep; lastMap = m
  }
  let w = m.get(text)
  if (w === undefined) {
    if (m.size > 400) m.clear()
    mainContext.font = `${style ? style + ' ' : ''}${size}px ${font}`
    w = mainContext.measureText(text).width
    m.set(text, w)
  }
  return w
}
let lastFont = '', lastSize = NaN, lastEpoch = -1, lastMap: Map<string, number> | undefined

/** Menu text: the body font (Fraunces, src/ui/fonts.ts; `font` = another family, e.g. `titleFont()` for a big title, Q682), an outline for light text on dark (lineWidth 0 for none). */
export function drawUiText(text: string, x: number, y: number, size: number, color: Color, align: 'left' | 'center' | 'right' = 'left', outline = 0, outlineColor: Color = BLACK, style = '', font: string = uiFont()): void {
  if (hasIcons(text)) {
    // Q412: the text around each coin icon, left to right, with the coin picture between; Q545: pad button pictures the same way
    const total = measure(text, size, font), tint = new Color(1, 1, 1, color.a)
    let cx = align === 'left' ? x : align === 'right' ? x - total : x - total / 2
    for (const p of splitIcons(text)) {
      const slot = glyphSlotOf(p)
      if (p === COIN) { drawSprite('icon.coin', cx + (size * COIN_W) / 2, y, size * 1.35, undefined, tint); cx += size * COIN_W } // (the picture has a clear margin: drawn larger than its slot)
      else if (p === HULL) { drawIcon('shield', cx + (size * COIN_W) / 2, y, size * 1.05, color); cx += size * COIN_W } // (Q692: the HUD's hull shield, in the text's colour)
      else if (p === LUMBER) { drawSprite('icon.lumber', cx + (size * COIN_W) / 2, y, size * 1.15, undefined, lumberTint.set(color.r, color.g, color.b, color.a)); cx += size * COIN_W } // (Q493: the logs, white, tinted with the text's colour)
      else if (slot) { if (inlineFamily) drawGlyph(padGlyphId(inlineFamily, slot), cx + (size * GLYPH_W) / 2, y, size * 1.45, color.a); cx += size * GLYPH_W }
      else { drawTextScreen(p, vec2(cx, y), size, color, outline, outlineColor, 'left', font, style); cx += measure(p, size, font) }
    }
    return
  }
  drawTextScreen(text, vec2(x, y), size, color, outline, outlineColor, align, font, style)
}

/** Q682: a big title in the title font (Special Elite), the same drawing as `drawUiText`. */
export function drawTitleText(text: string, x: number, y: number, size: number, color: Color, align: 'left' | 'center' | 'right' = 'left', outline = 0, outlineColor: Color = BLACK): void {
  drawUiText(text, x, y, size, color, align, outline, outlineColor, '', titleFont())
}
/** Q682: the width of `text` at `size` in the title font. */
export const measureTitle = (text: string, size: number): number => measure(text, size, titleFont())

/** Several lines, `lineH` apart, the first centred on y. */
export function drawTextLines(lines: readonly string[], x: number, y: number, size: number, lineH: number, color: Color, align: 'left' | 'center' | 'right' = 'left', outline = 0, outlineColor: Color = BLACK): void {
  lines.forEach((t, i) => drawUiText(t, x, y + i * lineH, size, color, align, outline, outlineColor))
}

// ---- Widgets ----------------------------------------------------------------------------------------------------

/** A panel (the theme's body) over `r`. */
export function drawPanel(r: Rect, theme: UiTheme, s: number, color: Color = WHITE): void { drawNine(theme.panel, r, s, color) }
/** An inset (a sunken area for status text) over `r`. */
export function drawInset(r: Rect, theme: UiTheme, s: number): void { drawNine(theme.inset, r, s) }

/** Q449 / Q497: the PARCHMENT (the map's, the targeting panel's): the book's brown panel as the frame and the beige inset as the paper; `s` = the UI scale, `touch` = the smaller touch frame. The ink to write on it is `PARCH_INK`, the colour of its text halo `PAPER`. */
export const PARCH_INK = THEMES.rpg.inkInset, PAPER = new Color(0.96, 0.9, 0.76)
export function drawParchment(r: Rect, s: number, touch: boolean): void {
  const T = THEMES.rpg, fs = touch ? 0.32 : 0.6 * s, b = Math.round(20 * fs * 0.8)
  drawPanel(r, T, fs)
  drawInset({ x: r.x + b, y: r.y + b, w: r.w - 2 * b, h: r.h - 2 * b }, T, touch ? 0.3 : 0.5 * s)
}

/**
 * One menu row: a button over `rect` with `label` at the left and the optional `note` at the right. Focus = the light button with the pointer arrow in the left margin;
 * pressed = the button pushed down; disabled = the grey button and grey ink. The text shrinks (to 45 %) to fit. `padRight` = extra room kept free at the right end (the hold list's ring: the note stands left of it).
 */
/** How a row's text is laid out (drawRow): the one-line size, and whether the note must go under the name (Q591 slice 4: even at the 9 px floor the name and its note would overlap, e.g. a narrow row in two columns on a phone). */
export function rowTextFit(rect: Rect, label: string, note: string | undefined, s: number, padRight = 0): { size: number; stack: boolean } {
  const h = rect.h, padL = Math.max(40 * s, h * 0.9), padR = 16 * s + padRight, room = rect.w - padL - padR
  let size = Math.min(h * 0.44, 30 * s)
  const gapK = note ? 0.9 : 0 // (the gap between label and note grows with the text: a fixed 18 px let a long name and its note touch at 667x375, Pavel 2026-11-17)
  const need = measure(label, size) + (note ? measure(note, size * 0.72) + Math.max(18 * s, size * gapK) : 0)
  if (need > room) size = Math.max(9 * s, size * (room / (measure(label, size) + (note ? measure(note, size * 0.72) + size * gapK : 0))) * 0.98) // (shrinks until it fits, down to 9 px: the old floor of 45 % let a long label spill out of a narrow row, Q354's log on a 667 px phone)
  return { size, stack: !!note && measure(label, size) + measure(note, size * 0.72) + size * 0.3 > room }
}
/** Q647 (Pavel 2026-11-23: "same text size"): one text size for a list of rows: the smallest one-line fit among them (a row whose note goes under its name keeps its own two sizes), so a long row no longer makes its text smaller than its neighbours'. */
export function listTextSize(rows: readonly { rect: Rect; label: string; note?: string | undefined; padRight?: number }[], s: number, /** Q636: every row's note goes under its name: the size is the smallest STACKED name's fit (rows without a note count with their one-line fit). */ stacked = false): number | undefined {
  let min: number | undefined
  const take = (z: number): void => { min = min === undefined ? z : Math.min(min, z) }
  for (const q of rows) {
    const f = rowTextFit(q.rect, q.label, q.note, s, q.padRight ?? 0)
    if (stacked && q.note) { const h = q.rect.h, room = q.rect.w - Math.max(40 * s, h * 0.9) - 16 * s - (q.padRight ?? 0), z = Math.min(h * 0.44, 30 * s, h * 0.36); take(Math.max(9 * s, Math.min(z, z * room / Math.max(1, measure(q.label, z)) * 0.98))) }
    else if (!f.stack) take(f.size)
  }
  return min
}
export function drawRow(rect: Rect, label: string, note: string | undefined, state: RowState, theme: UiTheme, s: number, padRight = 0, /** Q591 slice 4: put the note under the name (a list whose rows do not all fit on one line stacks every row, so they match); default: only when this row needs it. */ stack?: boolean, /** Q647: the one-line text size shared by a whole list (`listTextSize`), used when it is smaller than this row's own fit; default: the row's own fit. */ size0?: number): void {
  const id = state === 'focus' ? theme.rowFocus : state === 'pressed' ? theme.rowPressed : state === 'disabled' ? theme.rowOff : theme.row
  const sp = SPRITES[id]
  if (!sp) return
  const hFrac = state === 'pressed' ? theme.pressedH : 1, h = rect.h * hFrac, r: Rect = { x: rect.x, y: rect.y + (rect.h - h), w: rect.w, h }
  drawBar(id, r)
  const ink = state === 'focus' ? theme.inkFocus : state === 'disabled' ? theme.inkOff : theme.ink, light = state === 'normal' || state === 'pressed'
  const cy = r.y + (h * (1 - theme.shadow)) / 2, padL = Math.max(40 * s, h * 0.9), padR = 16 * s + padRight, room = r.w - padL - padR
  const f = rowTextFit(r, label, note, s, padRight), size = size0 !== undefined ? Math.min(f.size, size0) : f.size
  if (state === 'focus') drawSprite(theme.pointer, r.x + 20 * s, cy, 20 * s * (theme.pointer.startsWith('rpg') ? 1 : 1.2), undefined, theme.inkFocus) // tinted to the ink colour: beige on a beige row would vanish
  const ol = light ? Math.max(2, 2.5 * s) : 0
  if (note && (stack ?? f.stack)) { // (the note under the name, each fitted to the row on its own)
    const fit = (t: string, z: number) => Math.max(9 * s, Math.min(z, z * room / Math.max(1, measure(t, z)) * 0.98))
    const ls = Math.min(fit(label, Math.min(h * 0.44, 30 * s, h * 0.36)), size0 ?? Infinity), ns = fit(note, ls * 0.78), lh = ls + ns * 1.05 // (Q647: a list's shared size caps the stacked name too)
    drawUiText(label, r.x + padL, cy - lh / 2 + ls / 2, ls, ink, 'left', ol, theme.outline)
    drawUiText(note, r.x + padL, cy + lh / 2 - ns / 2, ns, ink, 'left', ol, theme.outline)
    return
  }
  drawUiText(label, r.x + padL, cy, size, ink, 'left', ol, theme.outline)
  if (note) drawUiText(note, r.x + r.w - padR, cy, size * 0.72, ink, 'right', ol, theme.outline)
}

/** A footer of pad glyphs with labels, centred on `cx` (y = the glyph row): the same for every menu. `s` scales the sizes. */
export function drawPadFooter(items: readonly [PadSlot, string][], family: PadFamily, cx: number, y: number, s: number, theme: UiTheme = THEMES.rpg, room = Infinity): void {
  // Everything (glyph, text, gaps) shrinks together when the row would be wider than `room`, so it never spills out of its panel.
  const layout = (k: number) => {
    const gs = 28 * s * k, ts = 16 * s * k, gap = 6 * s * k, space = 28 * s * k
    const widthsOf = items.map(([, l]) => gs + gap + measure(l, ts))
    return { gs, ts, gap, space, widthsOf, total: widthsOf.reduce((a, b) => a + b, 0) + space * (items.length - 1) }
  }
  let L = layout(1)
  if (L.total > room) L = layout(Math.max(0.5, (room / L.total) * 0.98))
  let x = cx - L.total / 2
  items.forEach(([slot, label], i) => {
    drawGlyph(padGlyphId(family, slot), x + L.gs / 2, y, L.gs, 1)
    drawUiText(label, x + L.gs + L.gap, y, L.ts, theme.inkPanel, 'left', 2.5 * s, theme.outline)
    x += L.widthsOf[i]! + L.space
  })
}

/** A footer of plain text (the keyboard's version of the footer): wrapped onto up to two lines within `room` pixels, centred on `cx` (y = the middle of the block). */
export function drawTextFooter(text: string, cx: number, y: number, s: number, theme: UiTheme = THEMES.rpg, room = 470 * s): void {
  const size = 14 * s, lines = wrapText(text.replace(/ {3,}/g, '  |  '), room, (t) => measure(t, size)), lineH = 18 * s
  drawTextLines(lines, cx, y - ((lines.length - 1) * lineH) / 2, size, lineH, theme.inkPanel, 'center', 2.5 * s, theme.outline)
}
