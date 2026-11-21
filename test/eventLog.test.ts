import { describe, expect, it } from 'vitest'
import { EVENT_LOG_MAX, decodeEventLog, encodeEventLog, eventLine, eventPage, eventRows, eventStatus, logEvent, openAfterAdd, type LogEvent } from '../src/sim/eventLog.ts'
import { EVENT_TEXT } from '../src/content/events.ts'

const names = ['Home', 'Sandhaven', 'Dry Wells']

describe('the event log (Q354)', () => {
  it('adds at the end, keeps the newest EVENT_LOG_MAX, never changes the old array', () => {
    const a: LogEvent[] = []
    const b = logEvent(a, { kind: 'found', v: 1 })
    expect(a).toEqual([])
    expect(b).toEqual([{ kind: 'found', v: 1 }])
    let log: LogEvent[] = []
    for (let i = 0; i < EVENT_LOG_MAX + 5; i++) log = logEvent(log, { kind: 'timberLoaded', v: 0, n: i })
    expect(log).toHaveLength(EVENT_LOG_MAX)
    expect(log[0]!.n).toBe(5)
    expect(log[log.length - 1]!.n).toBe(EVENT_LOG_MAX + 4)
  })
  it('saves and loads every kind exactly; stores no time; junk, other versions and villages outside the world are dropped', () => {
    const log: LogEvent[] = [{ kind: 'found', v: 1 }, { kind: 'boarded', v: 2 }, { kind: 'home', v: 2, n: 1, of: 3 }, { kind: 'restored', v: 2 }, { kind: 'timberTask', v: 1 }, { kind: 'timberLoaded', v: 0, n: 2 }, { kind: 'dockBuilt', v: 1 }, { kind: 'routeOpen', v: 1, to: 0 }]
    const text = encodeEventLog(log)
    expect(decodeEventLog(text, 3)).toEqual(log)
    expect(text).not.toMatch(/time|clock|day/i)
    expect(decodeEventLog(null, 3)).toEqual([])
    expect(decodeEventLog('not json', 3)).toEqual([])
    expect(decodeEventLog('[2,[0,1]]', 3)).toEqual([])
    expect(decodeEventLog('[1,[0,1],[0,7],[99,1],[7,1,-1,-1,9],["x",1],[1]]', 3)).toEqual([{ kind: 'found', v: 1 }])
  })
  it('every kind has a line; a line names its villages and numbers', () => {
    for (const k of Object.keys(EVENT_TEXT)) expect(EVENT_TEXT[k as keyof typeof EVENT_TEXT].length).toBeGreaterThan(3)
    expect(eventLine({ kind: 'home', v: 1, n: 2, of: 3 }, names)).toMatch(/Sandhaven.*2\/3/)
    expect(eventLine({ kind: 'routeOpen', v: 1, to: 2 }, names)).toMatch(/Sandhaven.*Dry Wells/)
  })
  it('pages newest first; Older / Newer only where such a page exists; Back always last; an empty log says so', () => {
    const log = Array.from({ length: 7 }, (_, i): LogEvent => ({ kind: 'timberLoaded', v: 0, n: i }))
    const p0 = eventPage(log, 0, 3), p2 = eventPage(log, 2, 3)
    expect(p0.entries.map((e) => e.n)).toEqual([6, 5, 4])
    expect([p0.older, p0.newer, p0.pages]).toEqual([true, false, 3])
    expect(p2.entries.map((e) => e.n)).toEqual([0])
    expect([p2.older, p2.newer]).toEqual([false, true])
    expect(eventPage(log, 99, 3).page).toBe(2)
    const mid = eventRows(log, names, 1, 3)
    expect(mid.rows.map((r) => r.kind)).toEqual(['entry', 'entry', 'entry', 'older', 'newer', 'close'])
    const empty = eventRows([], names, 0, 3)
    expect(empty.rows.map((r) => r.kind)).toEqual(['empty', 'close'])
    expect(empty.rows[0]!.enabled).toBe(false)
    expect(eventStatus(log, 1, 3)[0]).toMatch(/2 of 3/)
  })
})

describe('the pirate sighting entry (Q376 slice 2)', () => {
  it('"Pirate sighted near <village>" is a kind of its own that saves, loads and reads right, and a village outside the world is dropped', () => {
    const log: LogEvent[] = [{ kind: 'found', v: 1 }, { kind: 'pirateSighted', v: 2 }]
    expect(decodeEventLog(encodeEventLog(log), 3)).toEqual(log)
    expect(eventLine({ kind: 'pirateSighted', v: 2 }, ['A', 'B', 'Dry Wells'])).toBe('Pirate sighted near Dry Wells')
    expect(decodeEventLog(encodeEventLog(log), 2)).toEqual([{ kind: 'found', v: 1 }])
  })
})

describe('the scatter entries (Q395)', () => {
  it('Q403: "stepped off" is a kind of its own that saves, loads and reads right', () => {
    const log: LogEvent[] = [{ kind: 'steppedOff', v: 2, n: 3 }]
    expect(decodeEventLog(encodeEventLog(log), 5)).toEqual(log)
    expect(eventLine(log[0]!, ['A', 'B', 'Cobalt'])).toBe('Stepped off at Cobalt: 3')
  })
  it('"scattered" and "crew back" are kinds of their own that save, load and read right', () => {
    const log: LogEvent[] = [{ kind: 'scattered', v: 1, n: 2, of: 3 }, { kind: 'crewBack', v: 2 }]
    expect(decodeEventLog(encodeEventLog(log), 3)).toEqual(log)
    expect(eventLine(log[0]!, ['A', 'Dry Wells', 'C'])).toBe('Scattered: 2 picked up, 3 lost')
    expect(eventLine(log[1]!, ['A', 'B', 'Dry Wells'])).toBe('Crew back aboard at Dry Wells')
  })
})

describe('the open News group follows its entry when the log is full (review 2026-11-20)', () => {
  it('below the cap the index stays; at the cap each new entry shifts it down by one, and the dropped entry closes', () => {
    expect(openAfterAdd(5, 10)).toBe(5)
    expect(openAfterAdd(undefined, EVENT_LOG_MAX)).toBeUndefined()
    expect(openAfterAdd(5, EVENT_LOG_MAX - 1)).toBe(5) // (299 + 1 = 300: nothing dropped)
    expect(openAfterAdd(5, EVENT_LOG_MAX)).toBe(4)
    expect(openAfterAdd(0, EVENT_LOG_MAX)).toBeUndefined()
  })
  it('opening the same fight group after the log has rolled still names the same entry', () => {
    let log: LogEvent[] = []
    for (let i = 0; i < EVENT_LOG_MAX; i++) log = logEvent(log, { kind: i === 100 ? 'fight' : 'found', v: i, n: 0 } as unknown as LogEvent)
    let open: number | undefined = 100
    const v0 = log[open]!.v
    for (let k = 0; k < 7; k++) { open = openAfterAdd(open, log.length); log = logEvent(log, { kind: 'found', v: 999 } as unknown as LogEvent) }
    expect(log[open!]!.v).toBe(v0)
  })
})

describe('Q550 ownWayHome entry', () => {
  it('saves and reads back, and has a line', () => {
    const log: LogEvent[] = [{ kind: 'ownWayHome', v: 1, n: 2, of: 3 }]
    expect(decodeEventLog(encodeEventLog(log), 3)).toEqual(log)
    expect(eventLine(log[0]!, names)).toMatch(/Sandhaven/)
    expect(EVENT_TEXT.ownWayHome).toBeDefined()
  })
})

