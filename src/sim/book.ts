// The ship's book (Q384, Pavel 2026-11-17: "the quest menu needs to be expanded just like the main menu. we need an inventory section, and a personnel section, and ship info,
// and maybe news. information that the player has available to them on the ship."): the Quests menu as five tabs: Quests (src/sim/quests.ts), News (the event log, src/sim/eventLog.ts),
// Inventory, Personnel and Ship (this file: display-only rows). Pure: no engine, no DOM; src/main.ts gathers `BookInfo`, src/ui/villageMenu.ts draws the strip, the rows are the hub menu's.
// Only what exists is listed (Pavel: "go ahead with the tab framework with what exists, maybe disable/skip the missing parts for now"): more goods are a disabled 'soon' row; the hull's health (Q376 slice 2) is a row of the Ship tab.
import { BOOK_TAB_NAMES, CREW_ROLES, DINGHY_ROLE, bookText, type BookTab } from '../content/book.ts'
import { COLOUR_NAMES, ICON_NAMES } from '../content/logo.ts'
import { questText } from '../content/quests.ts'
import type { MenuRow, Rect } from './uiKit.ts'
import { battleText } from '../content/battle.ts'
import { PLAYER_CREW } from './crew.ts'
import { JOIN_SPOTS } from './stranded.ts'

export type { BookTab }
export const BOOK_TABS: readonly BookTab[] = ['quests', 'news', 'inventory', 'personnel', 'ship']
export const bookTabName = (tab: BookTab): string => BOOK_TAB_NAMES[tab]
/** The tab `dir` steps from tab index `i`, wrapping (L1 / R1, Tab / Shift+Tab, Left / Right). */
export const stepBookTab = (i: number, dir: number): number => (((i + dir) % BOOK_TABS.length) + BOOK_TABS.length) % BOOK_TABS.length
/** Tabs whose rows are display-only (Close is the one row to choose). */
export const isInfoTab = (tab: BookTab): boolean => tab === 'inventory' || tab === 'personnel' || tab === 'ship'

/** What the information tabs show, gathered by src/main.ts. */
export interface BookInfo {
  vessel: 'dinghy' | 'ship'
  timber: number
  timberCap: number
  /** The rescued travellers aboard, in the order they came. */
  travellers: readonly { name: string; village: string }[]
  /** The sail logo: icon and colour ids (src/sim/logos.ts). */
  logo: { icon: string; colour: string }
  /** The vessel's top speed (m/s). */
  topSpeed: number
  /** Q395: where each of the three crew is: aboard (the default: all aboard), 'missing' (stranded in the desert) or 'waiting' at `village`. */
  crew?: readonly { state: 'aboard' | 'missing' | 'waiting'; village?: string }[]
  /** Q395: the travellers scattered by a lost fight and not aboard: stranded (no village) or waiting at `village`. */
  apart?: readonly { name: string; village?: string }[]
  /** The sand ship's hull points now and when whole (Q376 slice 2: hit in fights, repaired free at any dock). */
  hull?: { now: number; max: number }
}

/** How many travellers the sand ship has deck room for (the dinghy takes nobody). */
export const travellerRoom = (vessel: 'dinghy' | 'ship'): number => (vessel === 'ship' ? JOIN_SPOTS.length : 0)

const info = (id: string, label: string, note?: string, enabled = false): MenuRow => ({ id, label, enabled, ...(note ? { note } : {}) })
const closeRow = (): MenuRow => ({ id: 'close', label: questText('close'), enabled: true })

/** The rows of an information tab (display-only, greyed; then Close). `max` = the most rows the screen has room for besides Close (Personnel lists as many people as fit, then 'and n more'). */
export function bookInfoRows(tab: 'inventory' | 'personnel' | 'ship', b: BookInfo, max = 6): MenuRow[] {
  if (tab === 'inventory') {
    return [
      info('timber', bookText('timber'), bookText('timberNote', { n: Math.min(b.timber, b.timberCap), cap: b.timberCap })),
      info('travellers', bookText('travellers'), b.travellers.length ? bookText('travellersNote', { n: b.travellers.length }) : bookText('nobody')),
      info('goods', bookText('goods'), bookText('soon')),
      closeRow(),
    ]
  }
  if (tab === 'personnel') {
    const crew = b.vessel === 'ship' ? PLAYER_CREW.map((_, i) => { const c = b.crew?.[i]; return info(`crew:${i}`, CREW_ROLES[i] ?? '', !c || c.state === 'aboard' ? bookText('you') : c.state === 'missing' ? bookText('missing') : bookText('waitingAt', { village: c.village })) }) : [info('crew:0', DINGHY_ROLE, bookText('you'))]
    const folk = b.travellers.map((t, i) => info(`traveller:${i}`, t.name, bookText('from', { village: t.village })))
    const apart = (b.apart ?? []).map((t, i) => info(`apart:${i}`, t.name, t.village ? bookText('waitingAt', { village: t.village }) : bookText('missing')))
    let rows = [...crew, ...folk, ...apart]
    if (rows.length > max) { const keep = Math.max(1, max - 1); rows = [...rows.slice(0, keep), info('more', bookText('andMore', { n: rows.length - keep }))] }
    return [...rows, closeRow()]
  }
  return [
    info('vessel', bookText('vessel'), bookText(b.vessel === 'ship' ? 'vesselShip' : 'vesselDinghy')),
    info('logo', bookText('logo'), bookText('logoNote', { emblem: ICON_NAMES[b.logo.icon] ?? b.logo.icon, colour: COLOUR_NAMES[b.logo.colour] ?? b.logo.colour })),
    info('speed', bookText('speed'), bookText('speedNote', { speed: Math.round(b.topSpeed) })),
    info('room', bookText('room'), travellerRoom(b.vessel) ? bookText('roomNote', { n: travellerRoom(b.vessel) }) : bookText('roomNone')),
    ...(b.vessel === 'ship' && b.hull ? [info('hull', bookText('hull'), battleText('hullNote', { n: b.hull.now, max: b.hull.max }))] : []),
    closeRow(),
  ]
}

/** The status lines over an information tab's rows (touch shows the first). */
export function bookInfoStatus(tab: 'inventory' | 'personnel' | 'ship', b: BookInfo): string[] {
  if (tab === 'inventory') return [bookText('inventoryStatus')]
  if (tab === 'personnel') return [bookText('personnelStatus', { n: (b.vessel === 'ship' ? PLAYER_CREW.length - (b.crew ?? []).filter((c) => c.state !== 'aboard').length : 1) + b.travellers.length })]
  return [bookText(b.vessel === 'ship' ? 'shipStatusShip' : 'shipStatusDinghy')]
}

/** The tab strip's rectangles (canvas px) inside `strip` (src/sim/villageMenu.ts MenuLayout.tabs): `n` equal tabs side by side. */
export function bookTabRects(strip: Rect, n = BOOK_TABS.length): Rect[] {
  const w = strip.w / n
  return Array.from({ length: n }, (_, i) => ({ x: strip.x + i * w, y: strip.y, w, h: strip.h }))
}
/** The tab under (x, y), or -1. */
export function bookTabAt(strip: Rect | undefined, x: number, y: number, n = BOOK_TABS.length): number {
  if (!strip) return -1
  return bookTabRects(strip, n).findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
}

/** The selection after a switch of tabs: Quests and News start on their first enabled row (Close when none), the information tabs on Close (their rows are display-only). */
export const firstRowOf = (rows: readonly MenuRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
