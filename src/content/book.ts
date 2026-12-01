// THE WORDS ARE IN src/content/text/en/book.yaml (Q776). The ship's book (Q384), the tabbed menu the Quests button opens: its tab names and the words of the Inventory, Personnel and Ship tabs.
// (The Quests, Log and Almanac tabs keep their words in src/content/quests.ts, src/content/events.ts and src/content/almanac.ts.)
// `{lumber}` is the lumber icon (a picture of logs, not the word), put in by the text drawer (src/ui/kit.ts).
// `{n}`, `{cap}`, `{s}`, `{seats}`, `{a}`, `{b}`, `{size}`, `{village}`, `{emblem}`, `{colour}` and `{speed}` are filled by `bookText`. Keep the lines short: a 667 px wide phone shows two columns of rows.
import EN from './text/en.gen.ts'
import { withCoin } from './money.ts'

export type BookTab = 'quests' | 'news' | 'almanac' | 'photos' | 'inventory' | 'personnel' | 'purse' | 'ship' | 'races' | 'villages'

/** (Pavel, 2026-11-21: the Personnel tab is called Crew: seven names share the strip; Q655: the Villages tab, fast travel, makes eight.) */
export const BOOK_TAB_NAMES: Record<BookTab, string> = EN.book.bookTabNames

export type BookTextId =
  | 'holdToss' | 'inventoryStatus' | 'timber' | 'each' | 'fromInHold' | 'spotEmpty' | 'pickBack' | 'pickStatus' | 'crewStatus' | 'eachToss' | 'inventoryOver'
  | 'personnelNone' | 'from' | 'andMoreRows' | 'you' | 'missing' | 'waitingAt' | 'riding'
  | 'shipStatusDinghy' | 'shipStatusSailboat' | 'shipStatusShip' | 'shipStatusShipSmall' | 'shipStatusShipLarge' | 'vessel' | 'vesselDinghy' | 'vesselSailboat' | 'vesselShip' | 'vesselShipSmall' | 'vesselShipLarge' | 'work' | 'workNote' | 'logo' | 'logoNote' | 'speed' | 'speedNote' | 'speedNoteSkill' | 'room' | 'roomNote' | 'roomNoteSkill' | 'roomNoteSkillTouch' | 'roomNoSeats' | 'roomNoSeatsSkill' | 'roomNoSeatsSkillTouch' | 'hull'

export const BOOK_TEXT: Record<BookTextId, string> = EN.book.bookText

export const bookText = (id: BookTextId, v: { n?: number; cap?: number; s?: number; seats?: number; a?: number; b?: number; size?: number; button?: string; village?: string; emblem?: string; colour?: string; speed?: number; pct?: number; x?: number } = {}): string =>
  withCoin(BOOK_TEXT[id]).replaceAll('{n}', String(v.n ?? 0)).replaceAll('{cap}', String(v.cap ?? 0)).replaceAll('{s}', String(v.s ?? 0)).replaceAll('{seats}', String(v.seats ?? 0)).replaceAll('{a}', String(v.a ?? 0)).replaceAll('{b}', String(v.b ?? 0)).replaceAll('{size}', String(v.size ?? 0)).replaceAll('{button}', v.button ?? 'Choose').replaceAll('{village}', v.village ?? 'a village').replaceAll('{emblem}', v.emblem ?? '').replaceAll('{colour}', v.colour ?? '').replaceAll('{speed}', String(v.speed ?? 0)).replaceAll('{pct}', String(v.pct ?? 0)).replaceAll('{x}', String(v.x ?? 0))

export const DINGHY_ROLE: string = EN.book.dinghyRole
/** The captain: you (Q403; on every vessel but the dinghy since Q608). */
export const CAPTAIN_ROLE: string = EN.book.captainRole
/** Q636: a working spot after the captain's (Pavel: "for t1/t2, that will be something like 'mate' ... for now, let's keep them all the same"). */
export const MATE_ROLE: string = EN.book.mateRole
