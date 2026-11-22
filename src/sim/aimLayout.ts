// Where the targeting panel's furniture goes (Q497), PURE (no engine, no DOM; src/ui/aim.ts draws it): a parchment at the left of the frozen 3D view (like the book and the map): the title and distance, a status block per ship,
// the strip of rows (Cannons, Brace, Patch, Hail, Yield, Back to the helm: a column on a desktop; on touch Cannons has a full row, the middle ones stand two by two and Back to the helm has the last row, Q585), the odds line (touch: in the title row, right of the title) and (desktop) the pad / key footer. The Yield question and the outcome panel put their hold rows where the strip's first rows stand (`listRows`). There is no DO button (Pavel 2026-11-20): the focused row carries a ring
// (`ringOf`) that fills while it is held; Cannons also has its ammunition arrows (`ammo`). The rest of the screen is the `stage`
// where the labels stand (src/sim/aimGrid.ts). `k` = the UI scale (CSS px to canvas px). On touch every button is at least TOUCH.minTarget (44) CSS px high and wide. Fits 800x330 and 1280x720 (test/aimLayout.test.ts).
import type { AimPick, StripId } from './aimUi.ts'
import type { GridSlot } from './aimGrid.ts'
import { PARTS } from './battle.ts'
import { ringOf } from './holdList.ts'
import { pickRect, type Rect } from './uiKit.ts'

export { ringOf }

export interface AimLayout {
  k: number
  touch: boolean
  parch: Rect
  /** The title / distance line (touch: the left part of the title row). */
  title: Rect
  /** The status blocks: one cell per ship (two columns), each `statLines` lines of `statLine` px (a name line, hull, sails, guns, crew, morale). */
  status: Rect[]
  statLine: number
  statLines: number
  /** The strip, in the order of the entries given. */
  strip: { id: StripId; rect: Rect }[]
  /** Where the strip starts, a row's height and the gap between rows (the Yield question's and the outcome's hold rows stand on the same grid: `listRows`). */
  stripY: number
  rowH: number
  gap: number
  /** The strip's left edge and width (a hold list's rows are as wide). */
  innerX: number
  innerW: number
  /** The Cannons row's ammunition: the two arrows' hit rects (at least 44 px wide on touch; the arrows are drawn smaller inside them) and the slot between them where the ammunition's name stands. Undefined without Cannons. */
  ammo?: { left: Rect; right: Rect; slot: Rect }
  odds: Rect
  /** The chosen action's description (src/sim/aimDescribe.ts, Pavel 2026-11-20): under the strip on a desktop; on touch a card at the top of the view left of the mini map (the labels' stage starts under it; the bottom stays free for toasts). */
  desc: Rect
  footer: { cx: number; cy: number; maxW: number }
  /** The free screen right of the parchment, where labels may stand. */
  stage: Rect
  /** A label's size. */
  chip: { w: number; h: number }
  /** The mini map card (src/ui/zoneMap.ts): a square in the stage's top right corner (the sky side: the ships stand lower in the picture) (Pavel 2026-11-20); undefined when it would not fit. */
  minimap?: Rect
}

/** `k` = the UI scale; `touch` = fingers (big buttons, no footer); `left` = room kept free at the left (the touch Pause button); `entries` = the strip's entries; `ships` = ships in the status blocks. */
export function aimLayout(W: number, H: number, k: number, touch: boolean, left = 0, entries: readonly StripId[] = ['cannons', 'brace', 'patch', 'hail', 'yield', 'leave'], ships = 2): AimLayout {
  const M = (touch ? 6 : 12) * k, P = (touch ? 6 : 22) * k, g = (touch ? 4 : 4) * k
  const px = Math.max(M, left), pw = touch ? Math.min(0.4 * W, 380 * k) : Math.min(0.4 * W, 470 * k)
  const ix = px + P, iw = pw - 2 * P
  const statLine = (touch ? 12 : 21) * k, statLines = 6, rows = Math.max(1, Math.ceil(ships / 2)), cols = Math.min(2, Math.max(1, ships))
  const rowH = (touch ? 44 : 48) * k
  // the panel is as tall as its content (the village menu's sizes on a desktop: a 30 px title, 21 px status lines, 48 px rows); the touch one hangs from the top margin
  const top = M, titleH = touch ? 30 * k : 44 * k
  const sy = top + titleH + g, sh = (statLines * statLine + (touch ? 4 : 8) * k) * (rows > 1 ? 0.8 : 1) * rows, cw = (iw - g * (cols - 1)) / cols, ch = sh / rows
  const stripY = sy + sh + g * (touch ? 1.5 : 3)
  const strip: { id: StripId; rect: Rect }[] = []
  if (touch) { // two columns, but Cannons has the first row to itself (room for its arrows) and Back to the helm the last; a strip without Cannons is just two columns
    const colW = (iw - g) / 2, off = entries[0] === 'cannons' ? 1 : 0, grid = entries.filter((e) => e !== 'leave').length, cell = (i: number): Rect => {
      if (entries[i] === 'leave') return { x: ix, y: stripY + (off + Math.ceil((grid - off) / 2)) * (rowH + g), w: iw, h: rowH }
      if (i < off) return { x: ix, y: stripY, w: iw, h: rowH }
      const j = i - off
      return { x: ix + (j % 2) * (colW + g), y: stripY + (off + Math.floor(j / 2)) * (rowH + g), w: colW, h: rowH }
    }
    entries.forEach((id, i) => strip.push({ id, rect: cell(i) }))
  } else entries.forEach((id, i) => strip.push({ id, rect: { x: ix, y: stripY + i * (rowH + g), w: iw, h: rowH } }))
  const stripBottom = Math.max(...strip.map((s) => s.rect.y + s.rect.h))
  const descH = touch ? 58 * k : 3 * 19 * k, deskDesc: Rect = { x: ix, y: stripBottom + g * 2, w: iw, h: descH }
  const titleW = touch ? 0.52 * iw : iw, odds: Rect = touch ? { x: ix + titleW + g, y: top + P, w: iw - titleW - g - 6 * k, h: titleH - P } : { x: ix, y: deskDesc.y + descH + g * 2, w: iw, h: 30 * k }
  const footH = touch ? 0 : 56 * k, footTop = odds.y + odds.h + (touch ? 0 : 8 * k)
  const parchH = touch ? H - 2 * M : footTop + footH + P * 0.8 - top
  const parch: Rect = { x: px, y: top, w: pw, h: Math.min(parchH, H - 2 * M) }
  const title: Rect = { x: ix, y: parch.y + (touch ? P : P * 0.6), w: touch ? titleW - 4 * k : titleW, h: titleH - (touch ? P : P * 0.6) }
  const status = Array.from({ length: ships }, (_, i): Rect => ({ x: ix + (i % cols) * (cw + g), y: sy + Math.floor(i / cols) * ch, w: cw, h: ch }))
  const stageX = parch.x + parch.w + M
  const chip = { w: Math.min(120 * k, Math.max(70 * k, (W - stageX) / 5)), h: (touch ? 28 : 28) * k }
  const ms = touch ? Math.min(92 * k, H * 0.3, (W - stageX) * 0.26) : Math.min(190 * k, (W - stageX) * 0.22), minimap: Rect | undefined = ms >= 70 * k * (touch ? 0.9 : 1) ? { x: W - M - ms, y: M, w: ms, h: ms } : undefined
  const cr = strip.find((e) => e.id === 'cannons')?.rect
  let ammo: AimLayout['ammo']
  if (cr) { // right to left: the ring, the right arrow, the name's slot, the left arrow
    const ring = ringOf(cr, k, touch), hw = (touch ? 44 : 32) * k, sw = (touch ? 66 : 96) * k, rx = ring.x - 2 * k - hw
    ammo = { right: { x: rx, y: cr.y, w: hw, h: cr.h }, slot: { x: rx - sw, y: cr.y, w: sw, h: cr.h }, left: { x: rx - sw - hw, y: cr.y, w: hw, h: cr.h } }
  }
  const desc: Rect = touch ? { x: stageX, y: M, w: Math.max(0, (minimap ? minimap.x - M : W - M) - stageX), h: descH } : deskDesc
  const stageY = touch ? desc.y + desc.h + M : 0
  return {
    k, touch, parch, title, status, statLine, statLines, strip, stripY, rowH, gap: g, innerX: ix, innerW: iw, ammo, odds, desc,
    footer: { cx: parch.x + parch.w / 2, cy: footTop + footH / 2, maxW: iw },
    stage: { x: stageX, y: stageY, w: Math.max(0, W - stageX), h: Math.max(0, H - stageY) }, chip, minimap,
  }
}

/** The strip row under (x, y), if any (the caller presses and holds on it). */
export const rowAt = (l: AimLayout, x: number, y: number): StripId | undefined => { const i = pickRect(l.strip.map((s) => s.rect), x, y); return i >= 0 ? l.strip[i]!.id : undefined }

/** The `n` full-width rows of a hold list (the Yield question's two, the outcome's one or two): they stand where the strip's first rows stand. */
export const listRows = (l: AimLayout, n: number): Rect[] => Array.from({ length: n }, (_, i) => ({ x: l.innerX, y: l.stripY + i * (l.rowH + l.gap), w: l.innerW, h: l.rowH }))
/** The description of the focused row of such a list: touch: the card at the top of the view; desktop: right under the rows. */
export const listDesc = (l: AimLayout, n: number): Rect => (l.touch ? l.desc : { ...l.desc, y: l.stripY + n * (l.rowH + l.gap) + l.gap * 2 })
/** The row of an `n`-row list under (x, y), or -1. */
export const listRowAt = (l: AimLayout, n: number, x: number, y: number): number => pickRect(listRows(l, n), x, y)

/** What (x, y) hit: in the outcome panel or the Yield question a hold row (`rows` = how many the list has: the outcome's, or 2 with `confirm`); in the panel an ammunition arrow, a strip row or a label (PARTS order when taps overlap). */
export function pickAim(l: AimLayout, slots: readonly GridSlot[], mode: 'aim' | 'outcome', confirm: boolean, x: number, y: number, rows = 0): AimPick | undefined {
  if (mode === 'outcome' || confirm) { const i = listRowAt(l, mode === 'outcome' ? rows : 2, x, y); return i >= 0 ? { kind: 'row', i } : undefined }
  if (l.ammo) { const a = pickRect([l.ammo.left, l.ammo.right], x, y); if (a >= 0) return { kind: 'ammo', dir: a === 0 ? -1 : 1 } }
  const b = rowAt(l, x, y)
  if (b) return { kind: 'entry', entry: b }
  const order = [...slots].sort((a, c) => PARTS.indexOf(a.part) - PARTS.indexOf(c.part))
  const i = pickRect(order.map((s) => s.hit), x, y)
  return i >= 0 ? { kind: 'label', ship: order[i]!.ship, part: order[i]!.part } : undefined
}
