// The event log's lines (Q304, Q354) and its list in the ship's book.
// THE WORDS ARE IN src/content/text/en/events.yaml (Q776); this file holds the ids and the fill helpers.
// `{village}`, `{other}`, `{n}` and `{of}` are filled by `eventText`. No times: the log has none (no quest is time-limited).
// Keep each line short (about 30 characters with a long village name): on a 667 px wide phone the log has two columns of rows.
import type { EventKind } from '../sim/eventLog.ts'
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'

export type EventPageTextId = 'title' | 'status' | 'statusEmpty' | 'empty'

/** A fight's entry (one battle group) is worded by src/content/battle.ts (SHOT_TEXT): it has no line here. */
export type FightEventKind = 'fight' | 'race' | 'namedSeen' | 'namedDown' | 'namedAllDown' // (Q239: a race's entry is worded by src/content/races.ts)
export const EVENT_TEXT: Record<Exclude<EventKind, FightEventKind>, string> = EN.events.event

export const EVENT_PAGE_TEXT: Record<EventPageTextId, string> = EN.events.eventPage

/** The toast when a rescued traveler reaches home (`restored`: that was the last lost person of the village). */
export const EVENT_TOAST_TEXT: Record<'home' | 'restored', string> = EN.events.toast

const fill = (s: string, v: { village?: string; other?: string; n?: number; of?: number }): string =>
  withCoin(s).replaceAll('{village}', v.village ?? 'a village').replaceAll('{other}', v.other ?? 'a village').replaceAll('{n}', String(v.n ?? 0)).replaceAll('{of}', String(v.of ?? 0))
export const eventText = (id: Exclude<EventKind, FightEventKind>, v: { village?: string; other?: string; n?: number; of?: number } = {}): string => fill(EVENT_TEXT[id], v)
export const eventPageText = (id: EventPageTextId, v: { n?: number; of?: number } = {}): string => fill(EVENT_PAGE_TEXT[id], v)
export const eventToastText = (id: 'home' | 'restored', v: { village?: string; n?: number; of?: number } = {}): string => fill(EVENT_TOAST_TEXT[id], v)
