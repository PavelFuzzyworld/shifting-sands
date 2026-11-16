// The village menu shown while the ship lies at a dock (Q302): what a village offers, as plain data. Pure: no engine, no DOM. A minimal first version
// (Q296 replaces the screen and these rows with the real village interaction); src/ui/villageMenu.ts draws it, src/sim/dockFlow.ts drives the selection.
export type VillageRowId = 'home' | 'trade' | 'talk' | 'undock'
export interface VillageRow { id: VillageRowId; label: string; enabled: boolean; note?: string }
export interface VillageInfo {
  name: string
  /** The dock (0-based) and how many docks the village has built. */
  slot: number
  slots: number
  people: number
  /** How many of this village's people were lost, and how many are home again. */
  lost: number
  home: number
  trading: boolean
  /** The goods in the village's store and the ones shipped (Q292); undefined when the village has no garden. */
  goods?: number
  shipped?: number
  /** How many travellers of this village are aboard the player's ship now. */
  aboardHere: number
  /** A traveller is walking ashore now. */
  landing: boolean
}

/** The menu rows, top to bottom. */
export function villageRows(i: VillageInfo): VillageRow[] {
  const home: VillageRow = i.landing ? { id: 'home', label: 'Bringing them home...', enabled: false } : i.aboardHere > 0 ? { id: 'home', label: `Bring travellers home (${i.aboardHere})`, enabled: true } : { id: 'home', label: 'Bring travellers home', enabled: false, note: 'nobody aboard' }
  return [
    home,
    { id: 'trade', label: 'Trade', enabled: false, note: 'soon' },
    { id: 'talk', label: 'Talk', enabled: false, note: 'soon' },
    i.landing ? { id: 'undock', label: 'Undock', enabled: false, note: 'wait for them to land' } : { id: 'undock', label: 'Undock', enabled: true },
  ]
}

export function statusLines(i: VillageInfo): string[] {
  const out = [`Dock ${i.slot + 1} of ${i.slots}`, `People: ${i.people}`, i.lost === 0 ? 'Nobody from here is lost' : `Home again: ${i.home} of ${i.lost} lost`, i.trading ? 'Trading' : 'No trade until everyone is home']
  if (i.goods !== undefined) out.push(`Goods in store: ${i.goods} (shipped ${i.shipped ?? 0})`)
  return out
}

/** The first enabled row (the one selected when the menu opens): 'home' when someone of this village is aboard, otherwise 'undock'. */
export const firstEnabled = (rows: readonly VillageRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
import type { Rect } from './uiKit.ts'
export { moveSel } from './uiKit.ts'

/** The speaker's window beside the panel (Q327): the frame, the picture's box (the 4:5 portrait fits inside it, centred) and the name plate under it. */
export interface PortraitLayout { win: Rect; image: Rect; plate: Rect }
export interface MenuLayout {
  /** The speaker's window, when the menu has a speaker and the screen has room for it (the panel then sits beside it). */
  portrait?: PortraitLayout
  x: number; y: number; w: number; h: number; rowH: number; top: number; header: number
  /** Content padding inside the panel border, the title's centre y and size, and the status block (desktop: the inset's rectangle; touch: the one line's box). */
  pad: number; titleY: number; titleSize: number; status: Rect
}
/** Status lines the desktop inset has room for. */
export const STATUS_LINES_DESKTOP = 5
/** The top band touch play keeps free for the Pause / Map / Help row (CSS px: margin 12 + button 56 + 8). */
export const TOUCH_TOP_BAND = 76
/** The narrowest desktop screen (CSS px) that shows the speaker's window beside the panel. */
export const PORTRAIT_MIN_W = 792
/**
 * The village menu panel (Q296 reskin of Q302). Desktop: 520 px wide at the top (the controls panel takes the bottom): border padding, the village name,
 * an inset with up to five status lines, `rows` rows of 48 px, a footer. Touch: 70 % of the width, centred in the space BELOW the top button row
 * (Pause, Map and '?' keep their places), the name and one status line, rows of 44..56 CSS px as the height allows. `top` is the y of the first row;
 * the rows are contiguous (a tap anywhere in a slot picks it). `scale` = canvas pixels per CSS pixel.
 */
/** With `safe` (touch only, CSS px scaled to canvas px like everything: the touch layout's safe-area rectangle) the panel, the window and the top band sit inside it. With `speaker` (Q327) the speaker's window sits beside the panel and `portrait` is set; Desktop: the window is 232 wide and the panel 520, 12 apart, centred as a group, and the window is left out below `PORTRAIT_MIN_W` (792) wide. Touch: the window is a left column under the top band, clamp(24 % of the width, 150..210 CSS px) wide, as tall as the panel, with the panel to its right. */
export function villageMenuLayout(w: number, h: number, rows: number, touch: boolean, scale = 1, speaker = false, safe?: Rect): MenuLayout {
  const s = scale
  const gap = (touch ? 8 : 12) * s
  const sx = touch && safe ? safe.x : 0, sw = touch && safe ? safe.w : w, sy = touch && safe ? safe.y : 0, sb = touch && safe ? safe.y + safe.h : h // (touch: everything sits inside the safe area, the notch's and the rounded corners' insets)
  let pw = touch ? 0.7 * sw : 520, x = sx + (sw - pw) / 2, ww = 0
  if (speaker) {
    if (touch) { ww = Math.max(150 * s, Math.min(210 * s, 0.24 * w)); pw = Math.min(pw, sw - 2 * 12 * s - ww - gap) }
    else if (w >= PORTRAIT_MIN_W * s) ww = 232 * s
    if (ww > 0) x = sx + (sw - (ww + gap + pw)) / 2 + ww + gap
  }
  const place = (base: MenuLayout): MenuLayout => {
    if (ww <= 0) return base
    const wx = x - gap - ww, pad = (touch ? 6 : 14) * s, plateH = (touch ? 34 : 44) * s, ph = touch ? base.h : 330 * s
    const win = { x: wx, y: base.y, w: ww, h: ph }, box = { x: wx + pad, y: base.y + pad, w: ww - 2 * pad, h: ph - 2 * pad - plateH - 4 * s }
    const iw = Math.min(box.w, box.h * 0.8), ih = iw / 0.8
    return { ...base, portrait: { win, image: { x: box.x + (box.w - iw) / 2, y: box.y + (box.h - ih) / 2, w: iw, h: ih }, plate: { x: wx + pad, y: win.y + ph - pad - plateH, w: ww - 2 * pad, h: plateH } } }
  }
  if (touch) {
    const pad = 10 * s, header = pad + 26 * s + 18 * s + 6 * s, foot = 10 * s, band = sy + TOUCH_TOP_BAND * s, avail = sb - band - 8 * s
    const rowH = Math.max(44 * s, Math.min(56 * s, (avail - header - foot) / Math.max(1, rows))), ph = header + rows * rowH + foot
    const y = band + Math.max(0, (avail - ph) / 2)
    return place({ x, y, w: pw, h: ph, rowH, top: y + header, header, pad, titleY: y + pad + 13 * s, titleSize: 24 * s, status: { x: x + 20 * s, y: y + pad + 26 * s, w: pw - 40 * s, h: 18 * s } })
  }
  const pad = 22 * s, rowH = 48 * s, y = 14, header = 196 * s, foot = 44 * s, ph = header + rows * rowH + foot
  return place({ x, y, w: pw, h: ph, rowH, top: y + header, header, pad, titleY: y + 40 * s, titleSize: 30 * s, status: { x: x + pad, y: y + 66 * s, w: pw - 2 * pad, h: STATUS_LINES_DESKTOP * 22 * s + 16 * s } })
}

/** The row at (x, y), or -1. */
export function villageMenuPick(lay: MenuLayout, x: number, y: number, rows: number): number {
  if (x < lay.x || x > lay.x + lay.w || y < lay.top || y >= lay.top + rows * lay.rowH) return -1
  return Math.floor((y - lay.top) / lay.rowH)
}

/** Mouse hover on the village menu (Pavel, 2026-11-15): the selection a MOVING pointer at row `hovered` (villageMenuPick, -1 = none) gives: that row when it exists and is enabled, else the selection unchanged. */
export function villageHover(rows: readonly { enabled: boolean }[], sel: number, hovered: number): number {
  return hovered >= 0 && hovered < rows.length && rows[hovered]!.enabled ? hovered : sel
}
