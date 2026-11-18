// The village menu shown while the ship lies at a dock (Q302): what a village offers, as plain data. Pure: no engine, no DOM. A minimal first version
// (Q296 replaces the screen and these rows with the real village interaction); src/ui/villageMenu.ts draws it, src/sim/dockFlow.ts drives the selection.
import { sleepText } from '../content/sleep.ts'
import { shoutText } from '../content/shout.ts'
import { logoText } from '../content/logo.ts'
import { vesselText } from '../content/vessel.ts'
import { battleText } from '../content/battle.ts'
import { moneyText } from '../content/money.ts'

export type VillageRowId = 'home' | 'trade' | 'talk' | 'undock' | 'timber' | 'task' | 'deliver' | 'logo' | 'logoIcon' | 'logoColour' | 'logoDone' | 'takeShip' | 'pickUp' | 'sellTimber' | 'repair' | 'sleep'
export type VillageRow = MenuRow<VillageRowId>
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
  /** Q403: travellers waiting at this village (stepped off here) and the room left in the cargo: the pick-up row shows while any wait. */
  pickUp?: { n: number; room: number }
  /** Q405: the village buys a timber load for `price` coins (a load not taken here: `timber.usable`); undefined = no row (the dinghy carries none). */
  sell?: { price: number }
  /** A traveller is walking ashore now. */
  landing: boolean
  /** Q343: the timber job. `aboard` loads on the ship, `cap` the most it holds, `wanted` villages wait for timber; `asked` this village waits for it. */
  /** Q382: how many timber loads the Load row loads now (left / right change it; clamped by timberCount). */
  timberPick?: number
  timber?: { aboard: number; cap: number; wanted: number; asked: boolean; /** Loads aboard that were not taken at THIS village (default: all of them); only those build its dock. */ usable?: number }
  /** Docked at a village that has unbuilt dock sites (fewer docks than its size allows, Q338): it can ask for timber for the next one (Pavel, 2026-11-16: Saltwick had 1 built and 2 unbuilt docks and no way to build them). */
  moreDocks?: boolean
  /** Q343: the menu is the SHOUT form (no dock: the ship lies off the village, slot -1). */
  shout?: boolean
  /** Q366: the player's sail logo (icon and colour ids, src/sim/logos.ts); `editing` = the menu shows the logo screen (Emblem, Colour, Done) instead. */
  logo?: { icon: string; colour: string; editing: boolean }
  /** Q374: the player sails the dinghy (no timber, no sail logo); `takeShip` = this is the home village, where the sand ship waits (a placeholder until the story is written). */
  dinghy?: { takeShip: boolean }
  /** Q376 slice 2: the sand ship's hull points now and when whole; the Repair row shows while it is damaged (free at any dock). */
  hull?: { now: number; max: number }
  /** Q400: sleep until morning; `ok` = it is dusk or night (by day the row is greyed). Undefined: no row. */
  sleep?: { ok: boolean }
}

/** The logo screen's rows (Q366): each of Emblem and Colour steps to the next allowed one; Done (also where Back goes) returns to the village rows. */
/** Q382 (Pavel, 2026-11-17: "it's really strange to push a button that says 'load 1 timber', then to have 2 large pieces of wood be thrown into my ship ... allow player to change the X in 'load X timber' by clicking arrows"): how many loads the Load row loads: the pick, 1 by default, at most the room in the hold. */
export const timberCount = (t: { aboard: number; cap: number }, pick = 1): number => Math.max(1, Math.min(t.cap - t.aboard, Math.round(pick)))
export const logoRows = (l: { icon: string; colour: string }): VillageRow[] => [
  { id: 'logoIcon', label: logoText('icon', l), enabled: true, adjust: true },
  { id: 'logoColour', label: logoText('colour', l), enabled: true, adjust: true },
  { id: 'logoDone', label: logoText('done'), enabled: true },
]

/** The menu rows, top to bottom. */
export function villageRows(i: VillageInfo): VillageRow[] {
  const t = i.timber ?? { aboard: 0, cap: 0, wanted: 0, asked: false }
  if (i.shout) return [ // (no dock: the job, the delivery, sail on)
    t.asked ? { id: 'task', label: shoutText('asked'), enabled: false } : { id: 'task', label: shoutText('ask'), enabled: true },
    t.asked && t.aboard > 0 ? { id: 'deliver', label: shoutText('deliver', { n: t.aboard }), enabled: true } : { id: 'deliver', label: shoutText('deliverNone'), enabled: false, note: t.asked ? 'none aboard' : 'ask first' },
    { id: 'undock', label: shoutText('leave'), enabled: true },
  ]
  if (i.logo?.editing) return logoRows(i.logo)
  const timber: VillageRow = i.dinghy ? { id: 'timber', label: shoutText('load', { n: t.aboard }), enabled: false, note: vesselText('tooSmallTimber') } : t.wanted === 0 ? { id: 'timber', label: shoutText('loadNone'), enabled: false, note: t.asked ? shoutText('loadHere') : 'nobody needs it' } : t.aboard >= t.cap ? { id: 'timber', label: shoutText('load', { n: t.aboard }), enabled: false, note: 'hold full' } : { id: 'timber', label: shoutText('loadN', { n: timberCount(t, i.timberPick) }), enabled: true, adjust: t.cap - t.aboard > 1 } // (Q382: 'Load 2 timber', left / right choose how many)
  const usable = t.usable ?? t.aboard, wait = 'wait for them to land' // (a traveller walking ashore holds the menu, like Undock)
  const more: VillageRow[] = !i.moreDocks ? [] : !t.asked ? [{ id: 'task', label: shoutText('askMore'), enabled: !i.landing, ...(i.landing ? { note: wait } : {}) }] : t.aboard > 0 ? [{ id: 'deliver', label: shoutText('deliverMore', { n: t.aboard }), enabled: usable > 0 && !i.landing, ...(i.landing ? { note: wait } : usable > 0 ? {} : { note: shoutText('loadHere') }) }] : [{ id: 'deliver', label: shoutText('askedMore'), enabled: false, note: shoutText('loadHere') }]
  const home: VillageRow = i.landing ? { id: 'home', label: 'Bringing them home...', enabled: false } : i.aboardHere > 0 ? { id: 'home', label: `Bring travellers home (${i.aboardHere})`, enabled: true } : { id: 'home', label: 'Bring travellers home', enabled: false, note: 'nobody aboard' }
  return [
    ...(i.dinghy?.takeShip ? [{ id: 'takeShip', label: vesselText('takeShip'), enabled: !i.landing } as VillageRow] : []),
    home,
    ...(i.pickUp && i.pickUp.n > 0 ? [i.pickUp.room > 0 ? { id: 'pickUp', label: vesselText('pickUp', { n: i.pickUp.n }), enabled: !i.landing, ...(i.landing ? { note: wait } : {}) } : { id: 'pickUp', label: vesselText('pickUp', { n: i.pickUp.n }), enabled: false, note: vesselText('noRoom') }] as VillageRow[] : []),
    timber,
    ...more,
    ...(i.sell && t.aboard > 0 ? [usable > 0 ? { id: 'sellTimber', label: moneyText('sellTimber', { n: i.sell.price }), enabled: !i.landing, ...(i.landing ? { note: wait } : {}) } : { id: 'sellTimber', label: moneyText('sellNone'), enabled: false, note: shoutText('loadHere') }] as VillageRow[] : []),
    ...(i.hull && !i.dinghy && i.hull.now < i.hull.max ? [{ id: 'repair', label: battleText('repairRow'), enabled: !i.landing, note: battleText('repairNote', { n: i.hull.now, max: i.hull.max }) } as VillageRow] : []),
    ...(i.sleep ? [(i.sleep.ok ? { id: 'sleep', label: sleepText('row'), enabled: !i.landing, ...(i.landing ? { note: wait } : {}) } : { id: 'sleep', label: sleepText('row'), enabled: false, note: sleepText('notTired') }) as VillageRow] : []),
    ...(i.logo && !i.dinghy ? [{ id: 'logo', label: logoText('row'), enabled: true } as VillageRow] : []),
    { id: 'trade', label: 'Trade', enabled: false, note: 'soon' },
    { id: 'talk', label: 'Talk', enabled: false, note: 'soon' },
    i.landing ? { id: 'undock', label: 'Undock', enabled: false, note: 'wait for them to land' } : { id: 'undock', label: 'Undock', enabled: true },
  ]
}

export function statusLines(i: VillageInfo): string[] {
  if (i.logo?.editing && !i.shout) return [logoText('status'), logoText('statusIcon', i.logo), logoText('statusColour', i.logo), logoText('statusRule')]
  if (i.shout) return [shoutText('status'), `People: ${i.people}`, ...(i.timber ? [shoutText('timberAboard', { n: i.timber.aboard })] : [])]
  const out = [`Dock ${i.slot + 1} of ${i.slots}`, `People: ${i.people}`, i.lost === 0 ? 'Nobody from here is lost' : `Home again: ${i.home} of ${i.lost} lost`, i.trading ? 'Trading' : 'No trade until everyone is home']
  if (i.goods !== undefined) out.push(`Goods in store: ${i.goods} (shipped ${i.shipped ?? 0})`)
  if (i.timber && i.timber.aboard > 0) out.push(shoutText('timberAboard', { n: i.timber.aboard }))
  return out
}

/** The first enabled row (the one selected when the menu opens): 'home' when someone of this village is aboard, otherwise 'undock'. */
export const firstEnabled = (rows: readonly VillageRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
import type { MenuRow, Rect } from './uiKit.ts'
export { moveSel } from './uiKit.ts'

/** The speaker's window beside the panel (Q327): the frame, the picture's box (the 4:5 portrait fits inside it, centred) and the name plate under it. */
export interface PortraitLayout { win: Rect; image: Rect; plate: Rect }
export interface MenuLayout {
  /** The speaker's window, when the menu has a speaker and the screen has room for it (the panel then sits beside it). */
  portrait?: PortraitLayout
  x: number; y: number; w: number; h: number; rowH: number; top: number; header: number
  /** Columns of rows (Q329): 1, or 2 on touch when the rows would be shorter than 44 CSS px in one column (the train menu's six rows on 800x330). Rows fill the first column top to bottom, then the second. */
  cols: number
  /** Content padding inside the panel border, the title's centre y and size, and the status block (desktop: the inset's rectangle; touch: the one line's box). */
  pad: number; titleY: number; titleSize: number; status: Rect
  /** Q384: the tab strip's rectangle (the ship's book, `tabs` = true; it takes the title's place; desktop: room at both ends for the L1 / R1 glyphs, `tabGlyph` = their size and centre y). */
  tabs?: Rect
  tabGlyph?: { size: number; cy: number }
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
export function villageMenuLayout(w: number, h: number, rows: number, touch: boolean, scale = 1, speaker = false, safe?: Rect, tabs = false): MenuLayout {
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
    const pad = 10 * s, header = pad + (tabs ? 38 : 26) * s + 18 * s + 6 * s, foot = 10 * s, band = sy + TOUCH_TOP_BAND * s, avail = sb - band - 8 * s
    const cols = rows > 1 && (avail - header - foot) / rows < 43 * s ? 2 : 1, per = Math.ceil(Math.max(1, rows) / cols) // (1 px of slack: the village menu's four rows sit right at 44 px on 800x330, and a fractional canvas scale must not flip it to two columns)
    if (cols === 2 && ww <= 0) { pw = Math.min(0.9 * sw, 1.25 * pw); x = sx + (sw - pw) / 2 } // (two columns: a wider panel, still inside the safe area)
    const rowH = Math.max(44 * s, Math.min(56 * s, (avail - header - foot) / per)), ph = header + per * rowH + foot
    const y = band + (tabs ? 0 : Math.max(0, (avail - ph) / 2)) // (the book's tab strip stays put from tab to tab: the panel hangs from the top band)
    return place({ x, y, w: pw, h: ph, rowH, cols, top: y + header, header, pad, titleY: y + pad + 13 * s, titleSize: 24 * s, status: { x: x + 20 * s, y: y + pad + (tabs ? 38 : 26) * s, w: pw - 40 * s, h: 18 * s }, ...(tabs ? { tabs: { x: x + pad, y: y + pad - 2 * s, w: pw - 2 * pad, h: 36 * s } } : {}) })
  }
  const pad = 22 * s, rowH = 48 * s, y = 14, header = 196 * s, foot = 44 * s, ph = header + rows * rowH + foot
  const gw = 34 * s // (the book's strip leaves this much at each end for the previous / next tab glyphs)
  return place({ x, y, w: pw, h: ph, rowH, cols: 1, top: y + header, header, pad, titleY: y + 40 * s, titleSize: 30 * s, status: { x: x + pad, y: y + 66 * s, w: pw - 2 * pad, h: STATUS_LINES_DESKTOP * 22 * s + 16 * s }, ...(tabs ? { tabs: { x: x + pad + gw, y: y + 16 * s, w: pw - 2 * pad - 2 * gw, h: 40 * s }, tabGlyph: { size: 28 * s, cy: y + 36 * s } } : {}) })
}

/** The rows' slots (Q329): `cols` columns inside the panel's padding, column by column; a slot is the full row height (a tap anywhere in it picks it). */
export function menuRowRects(lay: MenuLayout, rows: number): Rect[] {
  const per = Math.ceil(Math.max(1, rows) / lay.cols), gap = lay.cols > 1 ? 0.8 * lay.pad : 0, inner = lay.w - 2 * lay.pad, cw = (inner - (lay.cols - 1) * gap) / lay.cols
  return Array.from({ length: rows }, (_, i) => ({ x: lay.x + lay.pad + Math.floor(i / per) * (cw + gap), y: lay.top + (i % per) * lay.rowH, w: cw, h: lay.rowH }))
}

/** Q380: a value row's two arrows (squares at the row's right end, left then right), from the row's slot rect. */
export function adjustArrows(slot: Rect): { l: Rect; r: Rect } {
  const a = slot.h * 0.5, y = slot.y + (slot.h - a) / 2, rx = slot.x + slot.w - a * 1.4
  return { l: { x: rx - a * 2.2, y, w: a, h: a }, r: { x: rx, y, w: a, h: a } }
}
/** Q380: which arrow of a value row the point x (on that row) is on: -1 left, 1 right, 0 neither. Each arrow's hit area grows by `grow` x its size (a finger is wider than the arrow). */
export function adjustAt(slot: Rect, x: number, grow = 0.6): -1 | 0 | 1 {
  const { l, r } = adjustArrows(slot), g = l.w * grow
  if (x >= l.x - g && x <= l.x + l.w + g) return -1
  if (x >= r.x - g && x <= r.x + r.w + g) return 1
  return 0
}

/** The row at (x, y), or -1. */
export function villageMenuPick(lay: MenuLayout, x: number, y: number, rows: number): number {
  const per = Math.ceil(Math.max(1, rows) / lay.cols)
  if (x < lay.x || x > lay.x + lay.w || y < lay.top || y >= lay.top + per * lay.rowH) return -1
  const col = lay.cols === 1 ? 0 : Math.min(lay.cols - 1, Math.floor((x - lay.x) / (lay.w / lay.cols))), i = col * per + Math.floor((y - lay.top) / lay.rowH)
  return i < rows ? i : -1
}

/** Mouse hover on the village menu (Pavel, 2026-11-15): the selection a MOVING pointer at row `hovered` (villageMenuPick, -1 = none) gives: that row when it exists and is enabled, else the selection unchanged. */
export function villageHover(rows: readonly { enabled: boolean }[], sel: number, hovered: number): number {
  return hovered >= 0 && hovered < rows.length && rows[hovered]!.enabled ? hovered : sel
}

/** Q331: the widest free stretch of the touch top band, between x0 and x1, not under any of `rects` that reach into the band (top < `bottom`): where a toast goes while a menu fills the rest of the screen. */
export function bandGap(rects: readonly Rect[], x0: number, x1: number, bottom: number): { x0: number; x1: number } {
  const cuts = rects.filter((r) => r.y < bottom && r.x + r.w > x0 && r.x < x1).map((r) => [Math.max(x0, r.x), Math.min(x1, r.x + r.w)] as const).sort((a, b) => a[0] - b[0])
  let best = { x0, x1: x0 }, at = x0
  for (const [a, b] of [...cuts, [x1, x1] as const]) { if (a - at > best.x1 - best.x0) best = { x0: at, x1: a }; at = Math.max(at, b) }
  return best
}
