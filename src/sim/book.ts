// The ship's book (Q384, Pavel 2026-11-17: "the quest menu needs to be expanded just like the main menu. we need an inventory section, and a personnel section, and ship info,
// and maybe news. information that the player has available to them on the ship."): the Quests menu as tabs: Quests (src/sim/quests.ts), Log (the event log, src/sim/eventLog.ts), Almanac (Q544, src/sim/almanac.ts),
// Inventory, Personnel, Purse and Ship (this file: display-only rows). Pure: no engine, no DOM; src/main.ts gathers `BookInfo`, src/ui/villageMenu.ts draws the strip, the rows are the hub menu's.
// Only what exists is listed (Pavel: "go ahead with the tab framework with what exists, maybe disable/skip the missing parts for now"): the hull's health (Q376 slice 2) is a row of the Ship tab.
import { BOOK_TAB_NAMES, CAPTAIN_ROLE, DINGHY_ROLE, bookText, type BookTab } from '../content/book.ts'
import { COLOUR_NAMES, ICON_NAMES } from '../content/logo.ts'
import { questText } from '../content/quests.ts'
import { moneyText } from '../content/money.ts'
import type { MenuRow, Rect } from './uiKit.ts'
import { battleText } from '../content/battle.ts'
import { isShipTier, vesselClass, type Vessel } from './vessel.ts'
import { holdSize, holdUsed, inHold, seatsOf } from './hold.ts'

export type { BookTab }
export const BOOK_TABS: readonly BookTab[] = ['quests', 'news', 'almanac', 'inventory', 'personnel', 'purse', 'ship']
export const bookTabName = (tab: BookTab): string => BOOK_TAB_NAMES[tab]
/** The tab `dir` steps from tab index `i`, wrapping (L1 / R1, Tab / Shift+Tab, Left / Right). */
export const stepBookTab = (i: number, dir: number): number => (((i + dir) % BOOK_TABS.length) + BOOK_TABS.length) % BOOK_TABS.length
/** Tabs whose rows are display-only (Close is the one row to choose). */
export const isInfoTab = (tab: BookTab): boolean => tab === 'inventory' || tab === 'personnel' || tab === 'purse' || tab === 'ship'

/** What the information tabs show, gathered by src/main.ts. */
export interface BookInfo {
  vessel: Vessel
  timber: number
  /** Q474 / Q608: the hold's size in units (src/sim/hold.ts): the Inventory tab's status line reads 'Seats: s of seats · Hold: used of cap'. */
  holdCap: number
  /** Q474: the first choose on the timber row asked "Toss one timber overboard?": the row now reads the question. `button` = the pad's choose button's name for the player's pad ("Cross"; undefined on keyboard, mouse and touch: the row says "Choose again"). */
  tossAsk?: { button?: string }
  /** The rescued travellers aboard, in the order they came. */
  travellers: readonly { name: string; village: string }[]
  /** The sail logo: icon and colour ids (src/sim/logos.ts). */
  logo: { icon: string; colour: string }
  /** The vessel's top speed (m/s). */
  topSpeed: number
  /** Q395: the travellers scattered by a lost fight or stepped off and not aboard: stranded (no village), waiting at `village`, or (Q550) riding a trade ship to `riding`. */
  apart?: readonly { name: string; village?: string; /** Q550: riding a trade ship bound for this village (their own way home). */ riding?: string }[]
  /** Q405: the coins in the purse and the ledger of what came in, the newest last (src/sim/purse.ts; `village` = the village's name, if the entry has one). */
  coins?: number
  ledger?: readonly { kind: 'bounty' | 'timber' | 'loot' | 'salvage' | 'find' | 'robbed' | 'repair'; gross: number; kept: number; village?: string }[]
  /** The sand ship's hull points now and when whole (Q376 slice 2: hit in fights, repaired at a dock for coins). */
  hull?: { now: number; max: number }
}

/** Q608: the vessel's seats for people (the dinghy has none; the sailboat 4 ... the large ship 10: src/sim/vessel.ts). Lost travellers past them ride in the hold. */
export const travellerRoom = (vessel: Vessel): number => seatsOf(vessel)
/** Q608: the working spots taken: the captain's (the only one until people aboard can be assigned, Q403 phase 6). */
export const workTaken = (_vessel: Vessel): number => 1

/** Q608: the Inventory's Travellers row note: where they ride (the seats, and the hold past them). */
function travellersNote(b: BookInfo): string | undefined {
  if (!b.travellers.length) return undefined
  const c = { travellers: b.travellers.length, timber: b.timber }, h = inHold(c, b.vessel)
  return h ? bookText('inSeatsHold', { a: c.travellers - h, b: h }) : bookText('inSeats')
}
const info = (id: string, label: string, note?: string, enabled = false): MenuRow => ({ id, label, enabled, ...(note ? { note } : {}) })
const closeRow = (): MenuRow => ({ id: 'close', label: questText('close'), enabled: true })

/** The rows of an information tab (display-only, greyed; then Close). `max` = the most rows the screen has room for besides Close (Personnel lists as many people as fit, then 'and n more'). */
export function bookInfoRows(tab: 'inventory' | 'personnel' | 'purse' | 'ship', b: BookInfo, max = 6): MenuRow[] {
  if (tab === 'inventory') {
    return [
      // Q474: timber can be tossed (a choosable row while there is any: the first choose asks, the second tosses); travellers cannot; coins take no room.
      b.tossAsk && b.timber > 0 ? info('timber', b.tossAsk.button ? bookText('tossAsk', { button: b.tossAsk.button }) : bookText('tossAskOther'), undefined, true) : info('timber', bookText('timber', { n: b.timber }), bookText('each', { size: holdSize('timber') }), b.timber > 0),
      info('travellers', bookText('travellers', { n: b.travellers.length }), travellersNote(b)),
      info('coins', bookText('coins'), bookText('noRoomNeeded')),
      closeRow(),
    ]
  }
  if (tab === 'personnel') {
    // Q608: the captain (you), the working spots nobody is assigned to (one row), then everyone else aboard: they are all travellers (those past the seats ride in the hold).
    const free = vesselClass(b.vessel).work - workTaken(b.vessel), seats = seatsOf(b.vessel)
    const crew = [info('crew:0', b.vessel === 'dinghy' ? DINGHY_ROLE : CAPTAIN_ROLE, bookText('you')), ...(free > 0 ? [info('work', bookText('work'), bookText('workUnassigned', { n: free }))] : [])]
    const folk = b.travellers.map((t, i) => info(`traveller:${i}`, t.name, bookText(i >= seats ? 'fromInHold' : 'from', { village: t.village })))
    const apart = (b.apart ?? []).map((t, i) => info(`apart:${i}`, t.name, t.riding ? bookText('riding', { village: t.riding }) : t.village ? bookText('waitingAt', { village: t.village }) : bookText('missing')))
    let rows = [...crew, ...folk, ...apart]
    if (rows.length > max) rows = rows.filter((r) => r.id !== 'work') // (Q608: short of room, the working spots row goes first, so 'and n more' counts people only)
    if (rows.length > max) { const keep = Math.max(1, max - 1); rows = [...rows.slice(0, keep), info('more', bookText('andMore', { n: rows.length - keep }))] }
    return [...rows, closeRow()]
  }
  if (tab === 'purse') { // Q405: the coins, then what came in lately (newest first; as many lines as fit, then 'and n more')
    const lines = [...(b.ledger ?? [])].reverse().map((e, i) => info(`ledger:${i}`, moneyText(e.kind, { village: e.village }), e.kind === 'robbed' || e.kind === 'repair' ? moneyText('ledgerNote', { kept: e.kept }) : e.kept === e.gross ? moneyText('ledgerNote', { kept: e.kept }) : moneyText('ledgerShared', { kept: e.kept, gross: e.gross })))
    let rows = [info('coins', bookText('coins'), moneyText('coinsNote', { n: b.coins ?? 0 })), ...(lines.length ? lines : [info('empty', moneyText('purseEmpty'))])]
    if (rows.length > max) { const keep = Math.max(1, max - 1); rows = [...rows.slice(0, keep), info('more', bookText('andMoreLines', { n: rows.length - keep }))] }
    return [...rows, closeRow()]
  }
  // Q608: Seats and Hold share one Room row. Short of room (a phone holds 2 rows and Close), rows go in this order: the logo (the header's disc shows it), the vessel (the header's status line names it), the top speed, the working spots; Room and the Hull stay. Only if even they do not fit, the last give way to 'and n more', so Close is always on screen.
  let rows = [
    info('vessel', bookText('vessel'), bookText(b.vessel === 'ship' ? 'vesselShip' : b.vessel === 'shipSmall' ? 'vesselShipSmall' : b.vessel === 'shipLarge' ? 'vesselShipLarge' : b.vessel === 'sailboat' ? 'vesselSailboat' : 'vesselDinghy')),
    info('logo', bookText('logo'), bookText('logoNote', { emblem: ICON_NAMES[b.logo.icon] ?? b.logo.icon, colour: COLOUR_NAMES[b.logo.colour] ?? b.logo.colour })),
    info('speed', bookText('speed'), bookText('speedNote', { speed: Math.round(b.topSpeed) })),
    info('work', bookText('work'), bookText('workNote', { n: workTaken(b.vessel), cap: vesselClass(b.vessel).work })), // Q608: the captain's spot, of all of them (the others unassigned)
    info('room', bookText('room'), bookText(travellerRoom(b.vessel) ? 'roomNote' : 'roomNoSeats', { n: travellerRoom(b.vessel), cap: b.holdCap })),
    ...(isShipTier(b.vessel) && b.hull ? [info('hull', bookText('hull'), battleText('hullNote', { n: b.hull.now, max: b.hull.max }))] : []),
  ]
  for (const id of ['logo', 'vessel', 'speed', 'work']) if (rows.length > max) rows = rows.filter((r) => r.id !== id)
  if (rows.length > max) { const keep = Math.max(1, max - 1); rows = [...rows.slice(0, keep), info('more', bookText('andMoreRows', { n: rows.length - keep }))] }
  return [...rows, closeRow()]
}

/** The status lines over an information tab's rows (touch shows the first). */
export function bookInfoStatus(tab: 'inventory' | 'personnel' | 'purse' | 'ship', b: BookInfo): string[] {
  if (tab === 'inventory') { const c = { travellers: b.travellers.length, timber: b.timber }, used = holdUsed(c, b.vessel), seats = seatsOf(b.vessel); return [bookText(used > b.holdCap ? 'inventoryOver' : 'inventoryStatus', { s: Math.min(seats, c.travellers), seats, n: used, cap: b.holdCap })] } // (an overfull hold, e.g. a sand-ship save moved to the sailboat: nothing new fits until something goes)
  if (tab === 'purse') return [moneyText('purseStatus', { n: b.coins ?? 0 })]
  if (tab === 'personnel') return [bookText('personnelStatus', { n: 1 + b.travellers.length })] // (Q608: the captain and the travellers)
  return [bookText(b.vessel === 'ship' ? 'shipStatusShip' : b.vessel === 'shipSmall' ? 'shipStatusShipSmall' : b.vessel === 'shipLarge' ? 'shipStatusShipLarge' : b.vessel === 'sailboat' ? 'shipStatusSailboat' : 'shipStatusDinghy')]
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

/** The selection after a switch of tabs: Quests and News start on their first enabled row (Close when none), the information tabs on Close (their rows are display-only), except the Inventory's timber row (Q474: choosable while there is timber to toss). */
export const firstRowOf = (rows: readonly MenuRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
