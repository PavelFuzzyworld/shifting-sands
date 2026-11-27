// PLACEHOLDER TEXT (Q304): the event log's lines (Q354) and its list in the ship's book. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{village}`, `{other}`, `{n}` and `{of}` are filled by `eventText`. No times: the log has none (no quest is time-limited).
// Keep each line short (about 30 characters with a long village name): on a 667 px wide phone the log has two columns of rows.
import type { EventKind } from '../sim/eventLog.ts'
import { withCoin } from './money.ts'

export type EventPageTextId = 'title' | 'status' | 'statusEmpty' | 'empty'

/** A fight's entry (one battle group) is worded by src/content/battle.ts (SHOT_TEXT): it has no line here. */
export type FightEventKind = 'fight' | 'race' // (Q239: a race's entry is worded by src/content/races.ts)
export const EVENT_TEXT: Record<Exclude<EventKind, FightEventKind>, string> = {
  found: 'Found {village}',
  boarded: 'Aboard: a traveller of {village}',
  home: 'Home: a traveller of {village} {n}/{of}',
  restored: '{village} is whole again',
  timberTask: 'Lumber promised: {village}',
  timberLoaded: 'Lumber loaded at {village} ({n})',
  dockBuilt: 'Dock built: {village}',
  routeOpen: 'Trade route: {village} - {other}',
  pirateSighted: 'Pirate sighted near {village}',
  scattered: 'Scattered: {n} picked up, {of} lost',
  crewBack: 'Crew back aboard at {village}',
  steppedOff: 'Stepped off at {village}: {n}',
  ownWayHome: 'Made it home on their own: {village} {n}/{of}',
  passedThrough: 'A traveller of {other} came through {village}, still on the way home', // Q621 (placeholder)
  timberSold: 'Lumber sold at {village}: +{n} {coin}',
}

export const EVENT_PAGE_TEXT: Record<EventPageTextId, string> = {
  title: 'Log',
  status: 'Newest first',
  statusEmpty: 'What you change in the world is listed here',
  empty: 'Nothing has happened yet',
}

const fill = (s: string, v: { village?: string; other?: string; n?: number; of?: number }): string =>
  withCoin(s).replace('{village}', v.village ?? 'a village').replace('{other}', v.other ?? 'a village').replace('{n}', String(v.n ?? 0)).replace('{of}', String(v.of ?? 0))
export const eventText = (id: Exclude<EventKind, FightEventKind>, v: { village?: string; other?: string; n?: number; of?: number } = {}): string => fill(EVENT_TEXT[id], v)
export const eventPageText = (id: EventPageTextId, v: { n?: number; of?: number } = {}): string => fill(EVENT_PAGE_TEXT[id], v)
