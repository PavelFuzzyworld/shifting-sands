// PLACEHOLDER TEXT (Q304): the ship's book (Q384), the tabbed menu the Quests button opens: its tab names and the words of the Inventory, Personnel and Ship tabs.
// (The Quests, Log and Almanac tabs keep their words in src/content/quests.ts, src/content/events.ts and src/content/almanac.ts.) Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}`, `{cap}`, `{s}`, `{seats}`, `{a}`, `{b}`, `{size}`, `{village}`, `{emblem}`, `{colour}` and `{speed}` are filled by `bookText`. Keep the lines short: a 667 px wide phone shows two columns of rows.
export type BookTab = 'quests' | 'news' | 'almanac' | 'photos' | 'inventory' | 'personnel' | 'purse' | 'ship' | 'races' | 'villages'

/** (Pavel, 2026-11-21: the Personnel tab is called Crew: seven names share the strip; Q655: the Villages tab, fast travel, makes eight.) */
export const BOOK_TAB_NAMES: Record<BookTab, string> = { quests: 'Quests', news: 'Log', almanac: 'Almanac', photos: 'Photos', inventory: 'Inventory', personnel: 'Crew', purse: 'Purse', ship: 'Ship', races: 'Races', villages: 'Villages' }

export type BookTextId =
  | 'holdToss' | 'inventoryStatus' | 'timber' | 'each' | 'fromInHold' | 'spotEmpty' | 'pickBack' | 'pickStatus' | 'crewStatus' | 'eachToss' | 'inventoryOver'
  | 'personnelNone' | 'from' | 'andMoreRows' | 'you' | 'missing' | 'waitingAt' | 'riding'
  | 'shipStatusDinghy' | 'shipStatusSailboat' | 'shipStatusShip' | 'shipStatusShipSmall' | 'shipStatusShipLarge' | 'vessel' | 'vesselDinghy' | 'vesselSailboat' | 'vesselShip' | 'vesselShipSmall' | 'vesselShipLarge' | 'work' | 'workNote' | 'logo' | 'logoNote' | 'speed' | 'speedNote' | 'speedNoteSkill' | 'room' | 'roomNote' | 'roomNoteSkill' | 'roomNoteSkillTouch' | 'roomNoSeats' | 'roomNoSeatsSkill' | 'roomNoSeatsSkillTouch' | 'hull'

export const BOOK_TEXT: Record<BookTextId, string> = {
  holdToss: 'toss', // Q694: the footer's word for Cross / Enter on a lumber or supplies row ('hold: toss')
  inventoryStatus: 'Seats: {s} of {seats} · Hold: {n} of {cap}', // Q608: people sit in the seats; the hold is for cargo (a lost traveller rides there only when every seat is taken)
  inventoryOver: 'Seats: {s} of {seats} · Hold: {n} of {cap}: over capacity, nothing new fits',
  timber: 'Lumber x{n}',
  each: '{size} each',
  fromInHold: 'from {village}, in the hold', // Q608: the Crew tab: a traveller past the seats
  spotEmpty: 'empty', // Q636: a Mate's working spot nobody holds
  pickBack: 'Back',
  pickStatus: 'Who works this spot?', // Q636: the Crew tab's picker (the travellers aboard who are not working)
  crewStatus: 'Working spots: {n} of {cap}', // Q636 (was 'Who is aboard: {n}', Pavel: "remove 'who is aboard' text")
  eachToss: '{size} each · hold to toss one', // Q591 slice 7: the lumber row's note while there is lumber: holding Cross on it tosses one load
  personnelNone: 'Nobody else yet',
  from: 'from {village}',
  andMoreRows: 'and {n} more', // (Q608: the Ship tab on a very small screen)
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
  speedNoteSkill: '{speed} m/s · Pilot +{pct} %', // Q747 slice 4: the Pilot's share, only above level 1
  room: 'Room', // Q608 (was 'Room for travellers' = the seats): the seats for people (the captain stands at the helm) and the hold for cargo (a load of lumber takes 2 units, a lost traveller past the seats 1)
  roomNote: '{n} seats · hold {cap}',
  roomNoteSkill: '{n} seats · hold {cap} (+{x} Engineer)', // Q747 slice 4: the crew's Engineer adds hold room
  roomNoteSkillTouch: '{n} seats · hold {cap} (+{x} E)', // a phone's note is at most 26 characters
  roomNoSeatsSkillTouch: 'no seats · hold {cap} (+{x} E)',
  roomNoSeats: 'no seats · hold {cap}',
  roomNoSeatsSkill: 'no seats · hold {cap} (+{x} Engineer)',
  hull: 'Hull',
  work: 'Working spots',
  workNote: '{n} of {cap}', // Q608: working spots taken (the captain's, and anyone assigned) of all of them
}

export const bookText = (id: BookTextId, v: { n?: number; cap?: number; s?: number; seats?: number; a?: number; b?: number; size?: number; button?: string; village?: string; emblem?: string; colour?: string; speed?: number; pct?: number; x?: number } = {}): string =>
  BOOK_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{cap}', String(v.cap ?? 0)).replace('{s}', String(v.s ?? 0)).replace('{seats}', String(v.seats ?? 0)).replace('{a}', String(v.a ?? 0)).replace('{b}', String(v.b ?? 0)).replace('{size}', String(v.size ?? 0)).replace('{button}', v.button ?? 'Choose').replace('{village}', v.village ?? 'a village').replace('{emblem}', v.emblem ?? '').replace('{colour}', v.colour ?? '').replace('{speed}', String(v.speed ?? 0)).replace('{pct}', String(v.pct ?? 0)).replace('{x}', String(v.x ?? 0))

export const DINGHY_ROLE = 'Rower'
/** The captain: you (Q403; on every vessel but the dinghy since Q608). */
export const CAPTAIN_ROLE = 'Captain'
/** Q636: a working spot after the captain's (Pavel: "for t1/t2, that will be something like 'mate' ... for now, let's keep them all the same"). */
export const MATE_ROLE = 'Mate'
