// The event log (Q354, Pavel 2026-11-16): a player-facing list of the things that CHANGED the world, shown in the ship's book (Q384: its News tab; it was a page of the Quests menu, Q354).
// "log of events, like picking up people, giving lumber, etc. anything that changes things, but not things that people tell us": no dialogue, no captions.
// Pure: no engine, no DOM. src/main.ts adds an entry where the change happens; src/mapStore.ts saves the log per world seed.
// NO timestamps (Pavel: no quest is time-limited, so time is irrelevant and is not stored): the entries are just in order, the newest last.
// An entry stores village INDICES, never names: the text is made when the log is shown (src/content/events.ts), so a renamed village (Q304) reads right in old saves.
import { eventPageText, eventText } from '../content/events.ts'
import { questText } from '../content/quests.ts'
import { shotWords, type BattleTextId } from '../content/battle.ts'
import { OUTCOME_ONGOING, groupItemLine, groupSummaryLines, unpackGroup } from './shotReport.ts'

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
  | 'crewBack' // Q395: a crew member is back aboard (v = where: the village, or the nearest village for one found in the desert). Q608: no longer written (the fixed crew were removed); older logs still read
  | 'ownWayHome' // Q550: a traveller who stepped off elsewhere made it home on the traders, with no help from the player (v = their village; n = home now, of = lost in all)
  | 'fight' // Pavel 2026-11-20: a whole fight with pirates is ONE entry, a battle group (v = the village nearest to it; n = how it ended, an index of OUTCOME_IDS, or OUTCOME_ONGOING; d = the totals and the volleys inside, src/sim/shotReport.ts packGroup)

export interface LogEvent { kind: EventKind; v: number; n?: number; of?: number; to?: number; /** A battle group's numbers (kind 'fight'). */ d?: number[] }

/** The most entries kept (the oldest are dropped): a save stays small (~20 bytes an entry). */
export const EVENT_LOG_MAX = 300

const KINDS: readonly EventKind[] = ['found', 'boarded', 'home', 'restored', 'timberTask', 'timberLoaded', 'dockBuilt', 'routeOpen', 'pirateSighted', 'scattered', 'crewBack', 'steppedOff', 'timberSold', 'fight', 'ownWayHome']

/** Adds `e` at the end (a new array; the oldest dropped past EVENT_LOG_MAX). */
export function logEvent(log: readonly LogEvent[], e: LogEvent): LogEvent[] {
  const out = [...log, e]
  return out.length > EVENT_LOG_MAX ? out.slice(out.length - EVENT_LOG_MAX) : out
}

/** Review 2026-11-20: the News tab opens a group by its index in the log, and past `EVENT_LOG_MAX` every new entry drops the oldest and moves every index down by one: the open index after `logEvent` added one entry to a log that had `before` (undefined when its group was the one dropped). */
export const openAfterAdd = (open: number | undefined, before: number): number | undefined => {
  if (open === undefined) return undefined
  const dropped = Math.max(0, before + 1 - EVENT_LOG_MAX)
  return open - dropped >= 0 ? open - dropped : undefined
}

export const eventLogKey = (seed: number): string => `shifting-sands:events:v1:seed${seed}`

/** The save text: [1, [kind index, v, n?, of?, to?, [details]?], ...] (trailing unset fields left out; an unset field in the middle is -1). */
export function encodeEventLog(log: readonly LogEvent[]): string {
  return JSON.stringify([1, ...log.map((e) => {
    const a: (number | number[])[] = [KINDS.indexOf(e.kind), e.v, e.n ?? -1, e.of ?? -1, e.to ?? -1]
    if (e.d) a.push(e.d)
    else while (a.length > 2 && a[a.length - 1] === -1) a.pop()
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
      if (!Array.isArray(r) || r.length < 2) continue
      const dRaw: unknown = r.length > 5 ? r[5] : undefined, head = r.slice(0, 5)
      if (!head.every(ok) || (dRaw !== undefined && !(Array.isArray(dRaw) && dRaw.every(ok)))) continue
      const [k, v, n = -1, of = -1, to = -1] = head as number[]
      const kind = KINDS[k!]
      if (!kind || !inWorld(v!) || (to !== -1 && !inWorld(to))) continue
      const e: LogEvent = { kind, v: v! }
      if (n >= 0) e.n = n
      if (of >= 0) e.of = of
      if (to >= 0) e.to = to
      if (kind === 'fight') { if (!unpackGroup(dRaw as number[])) continue; e.d = dRaw as number[] }
      out.push(e)
    }
    return out.slice(-EVENT_LOG_MAX)
  } catch {
    return []
  }
}

/** How a fight ended, as the log's `n` (the ids of src/sim/fight.ts `outcomeId`; the words are SHOT_TEXT out0..out5). */
export const OUTCOME_IDS: readonly BattleTextId[] = ['wonSunk', 'wonYielded', 'lostSunk', 'lostYielded', 'drawn', 'escaped']

/** One entry's line, with the villages' names (`names[v]`). A battle group's line is the collapsed one ("Fight near X: you won"). */
export function eventLine(e: LogEvent, names: readonly string[]): string {
  if (e.kind === 'fight') return shotWords('fightGroup', { village: names[e.v] ?? 'a village', outcome: e.n === OUTCOME_ONGOING || e.n === undefined ? shotWords('fightOngoing') : shotWords(`out${e.n}` as 'out0') })
  return eventText(e.kind, { village: names[e.v], other: e.to !== undefined ? names[e.to] : undefined, n: e.n, of: e.of })
}
/** The lines inside an opened battle group: the totals (balls, hulls), then every kept volley and action, oldest first. */
export function groupLines(e: LogEvent): string[] {
  const g = unpackGroup(e.d)
  return g ? [...groupSummaryLines(g), ...g.items.map(groupItemLine)] : []
}

/** A page of the log, newest first: page 0 = the newest `per` entries. `older` / `newer`: whether there is a page past either end. */
export function eventPage(log: readonly LogEvent[], page: number, per: number): { entries: LogEvent[]; page: number; pages: number; older: boolean; newer: boolean } {
  const n = Math.max(1, per), pages = Math.max(1, Math.ceil(log.length / n)), p = Math.max(0, Math.min(page, pages - 1))
  const newestFirst = [...log].reverse()
  return { entries: newestFirst.slice(p * n, p * n + n), page: p, pages, older: p < pages - 1, newer: p > 0 }
}

/** A row of the log page in the Quests menu: an entry (choosing it does nothing), Older / Newer (another page), Close. */
export interface EventRow { id: string; label: string; enabled: boolean; note?: string; kind: 'entry' | 'group' | 'child' | 'older' | 'newer' | 'close' | 'empty'; /** group: the entry's index in the log (the id to open it by). */ index?: number }

/** The log page's rows: the entries newest first (a battle group is one row, '+' collapsed; the open one, `open` = its index in the log, is followed by its lines), paged by `per` rows, then Older events / Newer events (only when there is such a page), then Close. */
export function eventRows(log: readonly LogEvent[], names: readonly string[], page: number, per: number, open?: number): { rows: EventRow[]; page: number; pages: number } {
  const flat: EventRow[] = []
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]!
    if (e.kind !== 'fight') { flat.push({ id: `entry:${i}`, label: eventLine(e, names), enabled: true, kind: 'entry' }); continue }
    const isOpen = open === i
    flat.push({ id: `group:${i}`, label: `${isOpen ? '- ' : '+ '}${eventLine(e, names)}`, enabled: true, kind: 'group', index: i })
    if (isOpen) groupLines(e).forEach((l, j) => flat.push({ id: `child:${i}:${j}`, label: `    ${l}`, enabled: true, kind: 'child', index: i }))
  }
  const n = Math.max(1, per), pages = Math.max(1, Math.ceil(flat.length / n)), p = Math.max(0, Math.min(page, pages - 1))
  const rows: EventRow[] = flat.length ? flat.slice(p * n, p * n + n) : [{ id: 'empty', label: eventPageText('empty'), enabled: false, kind: 'empty' }]
  if (p < pages - 1) rows.push({ id: 'older', label: eventPageText('older'), enabled: true, kind: 'older' })
  if (p > 0) rows.push({ id: 'newer', label: eventPageText('newer'), enabled: true, kind: 'newer' })
  rows.push({ id: 'close', label: questText('close'), enabled: true, kind: 'close' })
  return { rows, page: p, pages }
}

/** The status line of the log page. */
export const eventStatus = (log: readonly LogEvent[], page: number, pages: number): string[] => [log.length ? eventPageText('status', { n: page + 1, of: pages }) : eventPageText('statusEmpty')]
