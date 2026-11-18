// The event log (Q354, Pavel 2026-11-16): a player-facing list of the things that CHANGED the world, shown in the ship's book (Q384: its News tab; it was a page of the Quests menu, Q354).
// "log of events, like picking up people, giving lumber, etc. anything that changes things, but not things that people tell us": no dialogue, no captions.
// Pure: no engine, no DOM. src/main.ts adds an entry where the change happens; src/mapStore.ts saves the log per world seed.
// NO timestamps (Pavel: no quest is time-limited, so time is irrelevant and is not stored): the entries are just in order, the newest last.
// An entry stores village INDICES, never names: the text is made when the log is shown (src/content/events.ts), so a renamed village (Q304) reads right in old saves.
import { eventPageText, eventText } from '../content/events.ts'
import { questText } from '../content/quests.ts'

export type EventKind =
  | 'found' // a village found (first sailed near)
  | 'boarded' // a stranded traveller taken aboard (v = their home village)
  | 'home' // a traveller brought home (v; n = home now, of = lost in all)
  | 'restored' // every lost person of a village is home: it is whole again (v)
  | 'timberTask' // a timber job taken on by shouting (v = the village that asked)
  | 'timberLoaded' // timber loaded at a working dock (v = where; n = aboard now)
  | 'dockBuilt' // timber handed over: a dock built (v)
  | 'routeOpen' // a trade route opened by a dock build (v = the village built at; to = the other end)
  | 'pirateSighted' // a pirate band seen for the first time (v = the village nearest to it; Q376)
  | 'scattered' // Q395: a lost fight scattered the crew and travellers (v = the village woken at; n = how many were picked up, of = how many are stranded)
  | 'timberSold' // Q405 / Q410: a village paid for the timber it built a dock with (v = the village; n = the coins kept)
  | 'steppedOff' // Q403: travellers stepped off at a dock that is not their home (v = the village; n = how many)
  | 'crewBack' // Q395: a crew member is back aboard (v = where: the village, or the nearest village for one found in the desert)

export interface LogEvent { kind: EventKind; v: number; n?: number; of?: number; to?: number }

/** The most entries kept (the oldest are dropped): a save stays small (~20 bytes an entry). */
export const EVENT_LOG_MAX = 300

const KINDS: readonly EventKind[] = ['found', 'boarded', 'home', 'restored', 'timberTask', 'timberLoaded', 'dockBuilt', 'routeOpen', 'pirateSighted', 'scattered', 'crewBack', 'steppedOff', 'timberSold']

/** Adds `e` at the end (a new array; the oldest dropped past EVENT_LOG_MAX). */
export function logEvent(log: readonly LogEvent[], e: LogEvent): LogEvent[] {
  const out = [...log, e]
  return out.length > EVENT_LOG_MAX ? out.slice(out.length - EVENT_LOG_MAX) : out
}

export const eventLogKey = (seed: number): string => `shifting-sands:events:v1:seed${seed}`

/** The save text: [1, [kind index, v, n?, of?, to?], ...] (trailing unset fields left out; an unset field in the middle is -1). */
export function encodeEventLog(log: readonly LogEvent[]): string {
  return JSON.stringify([1, ...log.map((e) => {
    const a = [KINDS.indexOf(e.kind), e.v, e.n ?? -1, e.of ?? -1, e.to ?? -1]
    while (a.length > 2 && a[a.length - 1] === -1) a.pop()
    return a
  })])
}

/** A saved log; [] for anything missing, malformed or of another version. Entries naming a village outside 0..villages-1 are dropped (a save of another world layout). */
export function decodeEventLog(text: string | null | undefined, villages: number): LogEvent[] {
  if (!text) return []
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || a[0] !== 1) return []
    const out: LogEvent[] = []
    const ok = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x)
    const inWorld = (x: number): boolean => x >= 0 && x < villages
    for (const r of a.slice(1)) {
      if (!Array.isArray(r) || r.length < 2 || !r.every(ok)) continue
      const [k, v, n = -1, of = -1, to = -1] = r as number[]
      const kind = KINDS[k!]
      if (!kind || !inWorld(v!) || (to !== -1 && !inWorld(to))) continue
      const e: LogEvent = { kind, v: v! }
      if (n >= 0) e.n = n
      if (of >= 0) e.of = of
      if (to >= 0) e.to = to
      out.push(e)
    }
    return out.slice(-EVENT_LOG_MAX)
  } catch {
    return []
  }
}

/** One entry's line, with the villages' names (`names[v]`). */
export const eventLine = (e: LogEvent, names: readonly string[]): string =>
  eventText(e.kind, { village: names[e.v], other: e.to !== undefined ? names[e.to] : undefined, n: e.n, of: e.of })

/** A page of the log, newest first: page 0 = the newest `per` entries. `older` / `newer`: whether there is a page past either end. */
export function eventPage(log: readonly LogEvent[], page: number, per: number): { entries: LogEvent[]; page: number; pages: number; older: boolean; newer: boolean } {
  const n = Math.max(1, per), pages = Math.max(1, Math.ceil(log.length / n)), p = Math.max(0, Math.min(page, pages - 1))
  const newestFirst = [...log].reverse()
  return { entries: newestFirst.slice(p * n, p * n + n), page: p, pages, older: p < pages - 1, newer: p > 0 }
}

/** A row of the log page in the Quests menu: an entry (choosing it does nothing), Older / Newer (another page), Close. */
export interface EventRow { id: string; label: string; enabled: boolean; note?: string; kind: 'entry' | 'older' | 'newer' | 'close' | 'empty' }

/** The log page's rows: the page's entries newest first, then Older events / Newer events (only when there is such a page), then Close. */
export function eventRows(log: readonly LogEvent[], names: readonly string[], page: number, per: number): { rows: EventRow[]; page: number; pages: number } {
  const p = eventPage(log, page, per)
  const rows: EventRow[] = p.entries.length
    ? p.entries.map((e, i) => ({ id: `entry:${p.page}:${i}`, label: eventLine(e, names), enabled: true, kind: 'entry' as const }))
    : [{ id: 'empty', label: eventPageText('empty'), enabled: false, kind: 'empty' }]
  if (p.older) rows.push({ id: 'older', label: eventPageText('older'), enabled: true, kind: 'older' })
  if (p.newer) rows.push({ id: 'newer', label: eventPageText('newer'), enabled: true, kind: 'newer' })
  rows.push({ id: 'close', label: questText('close'), enabled: true, kind: 'close' })
  return { rows, page: p.page, pages: p.pages }
}

/** The status line of the log page. */
export const eventStatus = (log: readonly LogEvent[], page: number, pages: number): string[] => [log.length ? eventPageText('status', { n: page + 1, of: pages }) : eventPageText('statusEmpty')]
