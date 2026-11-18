// PLACEHOLDER TEXT (Q304): the ship's book (Q384), the tabbed menu the Quests button opens: its tab names and the words of the Inventory, Personnel and Ship tabs.
// (The Quests and News tabs keep their words in src/content/quests.ts and src/content/events.ts.) Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}`, `{cap}`, `{village}`, `{emblem}`, `{colour}` and `{speed}` are filled by `bookText`. Keep the lines short: a 667 px wide phone shows two columns of rows.
export type BookTab = 'quests' | 'news' | 'inventory' | 'personnel' | 'ship'

export const BOOK_TAB_NAMES: Record<BookTab, string> = { quests: 'Quests', news: 'News', inventory: 'Inventory', personnel: 'Personnel', ship: 'Ship' }

export type BookTextId =
  | 'inventoryStatus' | 'timber' | 'timberNote' | 'travellers' | 'travellersNote' | 'nobody' | 'goods' | 'soon'
  | 'personnelStatus' | 'personnelNone' | 'from' | 'andMore' | 'you' | 'missing' | 'waitingAt'
  | 'shipStatusDinghy' | 'shipStatusShip' | 'vessel' | 'vesselDinghy' | 'vesselShip' | 'logo' | 'logoNote' | 'speed' | 'speedNote' | 'room' | 'roomNote' | 'roomNone' | 'hull'

export const BOOK_TEXT: Record<BookTextId, string> = {
  inventoryStatus: 'What you carry',
  timber: 'Timber',
  timberNote: '{n} of {cap}',
  travellers: 'Travellers aboard',
  travellersNote: '{n}',
  nobody: 'nobody',
  goods: 'More goods',
  soon: 'soon',
  personnelStatus: 'Who is aboard: {n}',
  personnelNone: 'Nobody else yet',
  from: 'from {village}',
  andMore: 'and {n} more aboard',
  you: 'you',
  missing: 'missing in the desert',
  waitingAt: 'waiting at {village}',
  shipStatusDinghy: 'Your dinghy',
  shipStatusShip: 'Your sand ship',
  vessel: 'Vessel',
  vesselDinghy: 'Dinghy',
  vesselShip: 'Sand ship',
  logo: 'Sail logo',
  logoNote: '{emblem}, {colour}',
  speed: 'Top speed',
  speedNote: '{speed} m/s',
  room: 'Room for travellers',
  roomNote: '{n}',
  roomNone: 'none',
  hull: 'Hull',
}

export const bookText = (id: BookTextId, v: { n?: number; cap?: number; village?: string; emblem?: string; colour?: string; speed?: number } = {}): string =>
  BOOK_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{cap}', String(v.cap ?? 0)).replace('{village}', v.village ?? 'a village').replace('{emblem}', v.emblem ?? '').replace('{colour}', v.colour ?? '').replace('{speed}', String(v.speed ?? 0))

/** The three fixed crew's roles, in `PLAYER_CREW` order (src/sim/crew.ts). */
export const CREW_ROLES: readonly string[] = ['Helmsman', 'Deck hand', 'Sword-bearer']
export const DINGHY_ROLE = 'Rower'
