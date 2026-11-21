// PLACEHOLDER TEXT (Q304): the ship's book (Q384), the tabbed menu the Quests button opens: its tab names and the words of the Inventory, Personnel and Ship tabs.
// (The Quests, Log and Almanac tabs keep their words in src/content/quests.ts, src/content/events.ts and src/content/almanac.ts.) Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}`, `{cap}`, `{size}`, `{village}`, `{emblem}`, `{colour}` and `{speed}` are filled by `bookText`. Keep the lines short: a 667 px wide phone shows two columns of rows.
export type BookTab = 'quests' | 'news' | 'almanac' | 'inventory' | 'personnel' | 'purse' | 'ship'

/** (Pavel, 2026-11-21: the Personnel tab is called Crew: seven names share the strip.) */
export const BOOK_TAB_NAMES: Record<BookTab, string> = { quests: 'Quests', news: 'Log', almanac: 'Almanac', inventory: 'Inventory', personnel: 'Crew', purse: 'Purse', ship: 'Ship' }

export type BookTextId =
  | 'inventoryStatus' | 'coins' | 'noRoomNeeded' | 'timber' | 'travellers' | 'each' | 'tossAsk' | 'tossAskOther' | 'inventoryOver'
  | 'personnelStatus' | 'personnelNone' | 'from' | 'andMore' | 'andMoreLines' | 'you' | 'missing' | 'waitingAt' | 'riding'
  | 'shipStatusDinghy' | 'shipStatusSailboat' | 'shipStatusShip' | 'shipStatusShipSmall' | 'shipStatusShipLarge' | 'vessel' | 'vesselDinghy' | 'vesselSailboat' | 'vesselShip' | 'vesselShipSmall' | 'vesselShipLarge' | 'work' | 'workNote' | 'logo' | 'logoNote' | 'speed' | 'speedNote' | 'room' | 'roomNote' | 'roomNone' | 'hull'

export const BOOK_TEXT: Record<BookTextId, string> = {
  inventoryStatus: 'Hold: {n} of {cap}',
  inventoryOver: 'Hold: {n} of {cap}: over capacity, nothing new fits',
  coins: 'Coins',
  noRoomNeeded: 'no room needed',
  timber: 'Lumber x{n}',
  travellers: 'Travellers x{n}',
  each: '{size} each',
  tossAsk: 'Toss one load of lumber overboard? {button} again',
  tossAskOther: 'Toss one load of lumber overboard? Choose again',
  personnelStatus: 'Who is aboard: {n}',
  personnelNone: 'Nobody else yet',
  from: 'from {village}',
  andMore: 'and {n} more aboard',
  andMoreLines: 'and {n} older',
  you: 'you',
  missing: 'missing in the desert',
  waitingAt: 'waiting at {village}',
  riding: 'on a trade ship to {village}', // Q550
  shipStatusDinghy: 'Your dinghy',
  shipStatusSailboat: 'Your sailboat',
  shipStatusShip: 'Your sand ship',
  shipStatusShipSmall: 'Your small sand ship',
  shipStatusShipLarge: 'Your large sand ship',
  vessel: 'Vessel',
  vesselDinghy: 'Dinghy',
  vesselSailboat: 'Sailboat',
  vesselShip: 'Sand ship',
  vesselShipSmall: 'Small sand ship',
  vesselShipLarge: 'Large sand ship',
  logo: 'Sail logo',
  logoNote: '{emblem}, {colour}',
  speed: 'Top speed',
  speedNote: '{speed} m/s',
  room: 'Room for travellers',
  roomNote: '{n}',
  roomNone: 'none',
  hull: 'Hull',
  work: 'Working spots',
  workNote: '{n}',
}

export const bookText = (id: BookTextId, v: { n?: number; cap?: number; size?: number; button?: string; village?: string; emblem?: string; colour?: string; speed?: number } = {}): string =>
  BOOK_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{cap}', String(v.cap ?? 0)).replace('{size}', String(v.size ?? 0)).replace('{button}', v.button ?? 'Choose').replace('{village}', v.village ?? 'a village').replace('{emblem}', v.emblem ?? '').replace('{colour}', v.colour ?? '').replace('{speed}', String(v.speed ?? 0))

/** The fixed crew's roles, in `CREW_MODELS` order (src/sim/crew.ts): the medium ship's three, and the large ship's fourth (Q497). */
export const CREW_ROLES: readonly string[] = ['Helmsman', 'Deck hand', 'Sword-bearer', 'Gunner']
export const DINGHY_ROLE = 'Rower'
/** The sailboat's captain: you (Q403). */
export const CAPTAIN_ROLE = 'Captain'
