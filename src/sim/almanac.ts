// The Almanac (Q544, Q547): the Logbook's tab of things the player has come across. Each kind of thing (villages, pirates, trains, ...) is an ENTRY that unlocks the first time it is seen
// (src/main.ts decides when) and is kept per world seed. Pure: no engine, no DOM. The words are src/content/almanac.ts. Locked entries are hidden; an entry unlocked and not yet opened is
// 'new' in the list. The list is ONE scrolled list (Q634, Pavel 2026-11-22: like the Log, Q633; src/sim/menuList.ts); an opened entry is a few lines of text over a More / Back strip (`almanacPageRects`).
import { ALMANAC_TEXT, almanacText, type AlmanacId } from '../content/almanac.ts'
import type { MenuLayout } from './villageMenu.ts'
import { wrapText, type MenuRow, type Rect } from './uiKit.ts'

export type { AlmanacId }
/** The entries in the order the list shows them. */
export const ALMANAC_ORDER: readonly AlmanacId[] = ['villages', 'marinas', 'pirates', 'pirateLine', 'trains', 'traders', 'liners', 'skiffs', 'ghost', 'cats', 'housecats', 'herds', 'sandfish', 'storms', 'finds', 'races']
const KNOWN = new Set<string>(ALMANAC_ORDER)

export interface AlmanacState { unlocked: AlmanacId[]; unread: AlmanacId[] }
export const emptyAlmanac = (): AlmanacState => ({ unlocked: [], unread: [] })

/** `id` unlocked: the new state (also unread), or undefined when it was known already. */
export function unlock(s: AlmanacState, id: AlmanacId): AlmanacState | undefined {
  if (s.unlocked.includes(id)) return undefined
  return { unlocked: [...s.unlocked, id], unread: [...s.unread.filter((x) => x !== id), id] }
}
/** `id` opened: no longer new (the same state when it was not). */
export const markRead = (s: AlmanacState, id: AlmanacId): AlmanacState => (s.unread.includes(id) ? { ...s, unread: s.unread.filter((x) => x !== id) } : s)

/** An older save, or a world already played before the Almanac: unlock what the world's own records say was seen, QUIETLY (no notice, not new). */
export function backfill(s: AlmanacState, seen: { village: boolean; pirate: boolean; train: boolean; find: boolean; /** Q239 slice 2: a race was finished (the Races entry). */ race?: boolean }): AlmanacState {
  let out = s
  for (const [id, yes] of [['villages', seen.village], ['pirates', seen.pirate], ['trains', seen.train], ['finds', seen.find], ['races', seen.race ?? false]] as const) if (yes && !out.unlocked.includes(id)) out = { ...out, unlocked: [...out.unlocked, id] }
  return out
}

export const almanacKey = (seed: number): string => `shifting-sands:almanac:v1:seed${seed}`
export const encodeAlmanac = (s: AlmanacState): string => JSON.stringify({ v: 1, u: s.unlocked, n: s.unread })
/** A saved state: unknown ids dropped; undefined for anything missing, malformed or of another version. */
export function decodeAlmanac(text: string | null | undefined): AlmanacState | undefined {
  if (!text) return undefined
  try {
    const o: unknown = JSON.parse(text)
    if (typeof o !== 'object' || o === null || (o as { v?: unknown }).v !== 1) return undefined
    const ids = (x: unknown): AlmanacId[] => (Array.isArray(x) ? [...new Set(x.filter((i): i is AlmanacId => typeof i === 'string' && KNOWN.has(i)))] : [])
    const unlocked = ids((o as { u?: unknown }).u)
    return { unlocked, unread: ids((o as { n?: unknown }).n).filter((i) => unlocked.includes(i)) }
  } catch {
    return undefined
  }
}

export interface AlmanacRow extends MenuRow { kind: 'entry' | 'none'; entry?: AlmanacId }

/** The list (Q634: one scrolled list, no pages): the unlocked entries in ALMANAC_ORDER ('new' as the note of an unread one), or one greyed 'nothing yet' row (no Close row, Q696). */
export function almanacRows(s: AlmanacState): { rows: AlmanacRow[] } {
  const rows: AlmanacRow[] = ALMANAC_ORDER.filter((id) => s.unlocked.includes(id)).map((id) => ({ id: `entry:${id}`, label: ALMANAC_TEXT[id].title, enabled: true, kind: 'entry' as const, entry: id, ...(s.unread.includes(id) ? { note: almanacText('new') } : {}) }))
  if (!rows.length) rows.push({ id: 'empty', label: almanacText('empty'), enabled: false, kind: 'none' })
  return { rows }
}
export const almanacStatus = (s: AlmanacState): string => almanacText('status', { n: s.unlocked.length, of: ALMANAC_ORDER.length })

/** An opened entry's text as pages of at most `lines` lines no wider than `maxW` (by `measure`). */
export function almanacPages(text: string, maxW: number, lines: number, measure: (s: string) => number, keepHeads = false): string[][] {
  const all = wrapText(text, maxW, measure), n = Math.max(1, lines), out: string[][] = []
  for (let i = 0; i < all.length;) { // (Q747: with `keepHeads` a line ending in ':' never ends a page when the page has other lines: it starts the next one, with what it heads)
    let end = Math.min(all.length, i + n)
    if (keepHeads && end < all.length && end - i > 1 && all[end - 1]!.endsWith(':')) end--
    out.push(all.slice(i, end)); i = end
  }
  return out.length ? out : [[]]
}

/** How an entry's text is drawn: font size, line height and the padding inside its inset (canvas px; `s` = canvas px per CSS px). */
export const almanacTextMetrics = (touch: boolean, s: number): { size: number; lineH: number; padX: number; padY: number } => ({ size: (touch ? 15 : 20) * s, lineH: (touch ? 20 : 28) * s, padX: (touch ? 8 : 14) * s, padY: (touch ? 4 : 8) * s })
/** How many lines of text fit the text rectangle. */
export const almanacLinesFit = (text: Rect, touch: boolean, s: number): number => { const m = almanacTextMetrics(touch, s); return Math.max(1, Math.floor((text.h - 2 * m.padY) / m.lineH)) }

/** The opened entry's rectangles in a menu of `slots` row slots (the list page's, so the panel keeps its size): the text over the last row slot, and `buttons` (1 to 3; Q747 a skill's page has three) side by side in that last row, each as high as a row. The columns of the list layout are ignored: both span the whole inner width. */
export function almanacPageRects(lay: MenuLayout, slots: number, buttons: 1 | 2 | 3): { text: Rect; buttons: Rect[] } {
  const per = Math.ceil(Math.max(1, slots) / lay.cols), x = lay.x + lay.pad, w = lay.w - 2 * lay.pad, gap = buttons >= 2 ? 0.8 * lay.pad : 0, bw = (w - gap * (buttons - 1)) / buttons, by = lay.top + (per - 1) * lay.rowH
  return { text: { x, y: lay.top, w, h: Math.max(0, (per - 1) * lay.rowH) }, buttons: Array.from({ length: buttons }, (_, i) => ({ x: x + i * (bw + gap), y: by, w: bw, h: lay.rowH })) }
}
/** The picture's shape (width / height): the baked pictures are 640 x 400 (tools/almanacPictures.ts). */
export const PICTURE_ASPECT = 1.6
/** The share of the text box's width the picture takes when it stands beside the text. */
export const PICTURE_SHARE = 0.4
/** An opened entry's text box with its picture (Q576): `picture` (inset by the text's padding, keeping PICTURE_ASPECT) and `body`, the rectangle the lines are wrapped and drawn in (the same convention as the whole text box: the padding is added inside it). The picture stands on the LEFT with the text in the remaining width (about 40 % of the box), or ABOVE the text when the box is too narrow and tall for that (the text beside it would be under about 11 font sizes wide). No picture: `body` is the whole box and there is no picture rectangle. */
export function almanacPictureLayout(text: Rect, touch: boolean, s: number, hasPicture: boolean): { picture?: Rect; body: Rect; above: boolean } {
  if (!hasPicture) return { body: text, above: false }
  const m = almanacTextMetrics(touch, s), innerH = Math.max(1, text.h - 2 * m.padY)
  const pw = Math.min(PICTURE_SHARE * text.w, innerH * PICTURE_ASPECT), side: Rect = { x: text.x + m.padX, y: text.y + m.padY, w: pw, h: pw / PICTURE_ASPECT }
  const bx = side.x + side.w, bodyW = text.x + text.w - bx
  if (bodyW >= 11 * m.size) return { picture: { ...side, y: text.y + m.padY + (innerH - side.h) / 2 }, body: { x: bx, y: text.y, w: bodyW, h: text.h }, above: false }
  const ph = Math.min(0.5 * text.h, (text.w - 2 * m.padX) / PICTURE_ASPECT), above: Rect = { x: text.x + m.padX, y: text.y + m.padY, w: ph * PICTURE_ASPECT, h: ph }
  const by = above.y + above.h
  return { picture: { ...above, x: text.x + (text.w - above.w) / 2 }, body: { x: text.x, y: by, w: text.w, h: text.y + text.h - by }, above: true }
}

/** The button at (x, y), or -1. */
export function almanacPagePick(r: { buttons: readonly Rect[] }, x: number, y: number): number {
  return r.buttons.findIndex((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)
}

/** The nearest candidate still locked, within `range` of `from` and seen by `canSee`; undefined when none. */
export function firstNewInSight(cands: readonly { id: AlmanacId; x: number; z: number }[], s: AlmanacState, from: { x: number; z: number }, range: number, canSee: (x: number, z: number) => boolean): AlmanacId | undefined {
  let best: AlmanacId | undefined, bd = Infinity
  for (const c of cands) {
    if (s.unlocked.includes(c.id)) continue
    const d = Math.hypot(c.x - from.x, c.z - from.z)
    if (d <= range && d < bd && canSee(c.x, c.z)) { best = c.id; bd = d }
  }
  return best
}
