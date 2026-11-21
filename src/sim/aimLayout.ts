// Where the targeting panel's furniture goes (Q497), PURE (no engine, no DOM; src/ui/battle.ts draws it): a parchment at the left of the frozen 3D view (like the book and the map): the title and distance with the Close X, a status block per ship,
// the strip of entries (Cannons, Brace, Patch, Hail, Yield: a column on a desktop, two columns on touch) with the DO button (hold it, Pavel 2026-11-20), the odds line and (desktop) the pad / key footer. The rest of the screen is the `stage`
// where the labels stand (src/sim/aimGrid.ts). `k` = the UI scale (CSS px to canvas px). On touch every button is at least TOUCH.minTarget (44) CSS px high and wide. Fits 800x330 and 1280x720 (test/aimLayout.test.ts).
import type { AimPick } from './aimUi.ts'
import type { GridSlot } from './aimGrid.ts'
import { PARTS } from './battle.ts'
import { pickRect, type Rect } from './uiKit.ts'
import type { EntryId } from './weapons.ts'

export interface AimLayout {
  k: number
  touch: boolean
  parch: Rect
  /** The X in the parchment's top right corner. */
  close: Rect
  /** The title / distance line (left of the X). */
  title: Rect
  /** The status blocks: one cell per ship (two columns), each `statLines` lines of `statLine` px (a name line, hull, sails, guns, crew, morale; desktop: a skills line too). */
  status: Rect[]
  statLine: number
  statLines: number
  /** The strip, in the order of the entries given. */
  strip: { id: EntryId; rect: Rect }[]
  /** The DO button (hold it): the strip's last cell on touch, under the strip on a desktop. */
  doBtn: Rect
  odds: Rect
  footer: { cx: number; cy: number; maxW: number }
  /** The Yield question's two buttons and the outcome screen's buttons (Take / Let go, Continue / Again): where the strip stands. */
  yes: Rect
  no: Rect
  again: Rect
  /** The free screen right of the parchment, where labels may stand. */
  stage: Rect
  /** A label's size. */
  chip: { w: number; h: number }
  /** The mini map card (src/ui/zoneMap.ts): a square in the stage's top right corner (the sky side: the ships stand lower in the picture) (Pavel 2026-11-20); undefined when it would not fit. */
  minimap?: Rect
}

/** `k` = the UI scale; `touch` = fingers (big buttons, no footer); `left` = room kept free at the left (the touch Pause button); `entries` = the strip's entries; `ships` = ships in the status blocks. */
export function aimLayout(W: number, H: number, k: number, touch: boolean, left = 0, entries: readonly EntryId[] = ['cannons', 'brace', 'patch', 'hail', 'yield'], ships = 2): AimLayout {
  const M = (touch ? 6 : 12) * k, P = (touch ? 6 : 22) * k, g = (touch ? 4 : 4) * k
  const px = Math.max(M, left), pw = touch ? Math.min(0.4 * W, 380 * k) : Math.min(0.4 * W, 470 * k)
  const ix = px + P, iw = pw - 2 * P
  const xs = (touch ? 44 : 34) * k
  const statLine = (touch ? 12 : 21) * k, statLines = touch ? 6 : 7, rows = Math.max(1, Math.ceil(ships / 2)), cols = Math.min(2, Math.max(1, ships))
  const rowH = (touch ? 44 : 48) * k
  // the panel is as tall as its content (the village menu's sizes on a desktop: a 30 px title, 21 px status lines, 48 px rows); the touch one hangs from the top margin
  const top = M, titleH = touch ? xs + P / 2 : 44 * k
  const sy = top + titleH + g, sh = (statLines * statLine + (touch ? 4 : 8) * k) * (rows > 1 ? 0.8 : 1) * rows, cw = (iw - g * (cols - 1)) / cols, ch = sh / rows
  const stripY = sy + sh + g * (touch ? 1.5 : 3)
  const strip: { id: EntryId; rect: Rect }[] = []
  let doBtn: Rect
  if (touch) { // two columns; the DO button is the next cell (both columns wide when the cells are odd)
    const colW = (iw - g) / 2, cell = (i: number): Rect => ({ x: ix + (i % 2) * (colW + g), y: stripY + Math.floor(i / 2) * (rowH + g), w: colW, h: rowH })
    entries.forEach((id, i) => strip.push({ id, rect: cell(i) }))
    const c = cell(entries.length)
    doBtn = (entries.length + 1) % 2 === 1 ? { ...c, w: iw } : c
  } else {
    entries.forEach((id, i) => strip.push({ id, rect: { x: ix, y: stripY + i * (rowH + g), w: iw, h: rowH } }))
    doBtn = { x: ix, y: stripY + entries.length * (rowH + g) + g, w: iw, h: 52 * k }
  }
  const stripBottom = Math.max(doBtn.y + doBtn.h, ...strip.map((s) => s.rect.y + s.rect.h))
  const odds: Rect = { x: ix, y: stripBottom + g * (touch ? 1 : 2), w: iw, h: (touch ? 16 : 30) * k }
  const footH = touch ? 0 : 56 * k, footTop = odds.y + odds.h + (touch ? 0 : 8 * k)
  const parchH = touch ? H - 2 * M : footTop + footH + P * 0.8 - top
  const parch: Rect = { x: px, y: top, w: pw, h: Math.min(parchH, H - 2 * M) }
  const close: Rect = { x: parch.x + parch.w - P / 2 - xs, y: parch.y + P / 2, w: xs, h: xs }
  const title: Rect = { x: ix, y: parch.y + (touch ? P : P * 0.6), w: Math.max(0, close.x - ix - g), h: titleH - (touch ? P : P * 0.6) }
  const status = Array.from({ length: ships }, (_, i): Rect => ({ x: ix + (i % cols) * (cw + g), y: sy + Math.floor(i / cols) * ch, w: cw, h: ch }))
  const bw = (iw - g) / 2, yes: Rect = { x: ix, y: stripY, w: bw, h: rowH }, no: Rect = { x: ix + bw + g, y: stripY, w: bw, h: rowH }, again: Rect = { x: ix, y: stripY, w: iw, h: rowH }
  const stageX = parch.x + parch.w + M
  const chip = { w: Math.min(120 * k, Math.max(70 * k, (W - stageX) / 5)), h: (touch ? 28 : 28) * k }
  const ms = touch ? Math.min(92 * k, H * 0.3, (W - stageX) * 0.26) : Math.min(190 * k, (W - stageX) * 0.22), minimap: Rect | undefined = ms >= 70 * k * (touch ? 0.9 : 1) ? { x: W - M - ms, y: M, w: ms, h: ms } : undefined
  return {
    k, touch, parch, close, title, status, statLine, statLines, strip, doBtn, odds, yes, no, again,
    footer: { cx: parch.x + parch.w / 2, cy: footTop + footH / 2, maxW: iw },
    stage: { x: stageX, y: 0, w: Math.max(0, W - stageX), h: H }, chip, minimap,
  }
}

/** The DO button's hit test (the caller holds the pointer on it). */
export const onDo = (l: AimLayout, x: number, y: number): boolean => pickRect([l.doBtn], x, y) === 0

/** What (x, y) hit: in the aim screen X, the Yield question's buttons, a strip entry, the DO button or a label (PARTS order when taps overlap); in the outcome screen Take / Let go (`loot`) or `'again'`. */
export function pickAim(l: AimLayout, slots: readonly GridSlot[], mode: 'aim' | 'outcome', confirm: boolean, x: number, y: number, loot = false): AimPick | 'again' | undefined {
  if (mode === 'outcome') {
    if (loot) { const i = pickRect([l.yes, l.no], x, y); return i === 0 ? { kind: 'yes' } : i === 1 ? { kind: 'no' } : undefined }
    return pickRect([l.again], x, y) === 0 ? 'again' : undefined
  }
  if (pickRect([l.close], x, y) === 0) return { kind: 'close' }
  if (confirm) { const i = pickRect([l.yes, l.no], x, y); return i === 0 ? { kind: 'yes' } : i === 1 ? { kind: 'no' } : undefined }
  const b = pickRect(l.strip.map((s) => s.rect), x, y)
  if (b >= 0) return { kind: 'entry', entry: l.strip[b]!.id }
  if (onDo(l, x, y)) return { kind: 'do' }
  const order = [...slots].sort((a, c) => PARTS.indexOf(a.part) - PARTS.indexOf(c.part))
  const i = pickRect(order.map((s) => s.hit), x, y)
  return i >= 0 ? { kind: 'label', ship: order[i]!.ship, part: order[i]!.part } : undefined
}
