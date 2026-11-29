import { describe, expect, it } from 'vitest'
import { EVENT_LOG_MAX, decodeEventLog, encodeEventLog, eventLine, eventRows, eventStatus, logEvent, openAfterAdd, type LogEvent } from '../src/sim/eventLog.ts'
import { EVENT_TEXT, eventPageText, eventText } from '../src/content/events.ts'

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
  it('Q633: one list, newest first: every entry (no Close row, Q696); an empty log says so', () => {
    const log = Array.from({ length: 7 }, (_, i): LogEvent => ({ kind: 'timberLoaded', v: 0, n: i }))
    const all = eventRows(log, names)
    expect(all.rows.map((r) => r.kind)).toEqual([...Array<string>(7).fill('entry')])
    expect(all.rows.slice(0, 7).map((r) => r.id)).toEqual(['entry:6', 'entry:5', 'entry:4', 'entry:3', 'entry:2', 'entry:1', 'entry:0'])
    expect(all.rows.some((r) => ['older', 'newer'].includes(r.kind))).toBe(false)
    const empty = eventRows([], names)
    expect(empty.rows.map((r) => r.kind)).toEqual(['empty'])
    expect(empty.rows[0]!.enabled).toBe(false)
    expect(eventStatus(log)).toEqual([eventPageText('status')]); expect(eventStatus([])[0]).toBe(eventPageText('statusEmpty'))
    expect(eventRows(Array.from({ length: 300 }, (): LogEvent => ({ kind: 'found', v: 0 })), names).rows).toHaveLength(300)
  })
})

describe('the pirate sighting entry (Q376 slice 2)', () => {
  it('"Pirate sighted near <village>" is a kind of its own that saves, loads and reads right, and a village outside the world is dropped', () => {
    const log: LogEvent[] = [{ kind: 'found', v: 1 }, { kind: 'pirateSighted', v: 2 }]
    expect(decodeEventLog(encodeEventLog(log), 3)).toEqual(log)
    expect(eventLine({ kind: 'pirateSighted', v: 2 }, ['A', 'B', 'Dry Wells'])).toBe(eventText('pirateSighted', { village: 'Dry Wells' }))
    expect(decodeEventLog(encodeEventLog(log), 2)).toEqual([{ kind: 'found', v: 1 }])
  })
})

describe('the scatter entries (Q395)', () => {
  it('Q403: "stepped off" is a kind of its own that saves, loads and reads right', () => {
    const log: LogEvent[] = [{ kind: 'steppedOff', v: 2, n: 3 }]
    expect(decodeEventLog(encodeEventLog(log), 5)).toEqual(log)
    expect(eventLine(log[0]!, ['A', 'B', 'Cobalt'])).toBe(eventText('steppedOff', { village: 'Cobalt', n: 3 }))
  })
  it('"scattered" and "crew back" are kinds of their own that save, load and read right', () => {
    const log: LogEvent[] = [{ kind: 'scattered', v: 1, n: 2, of: 3 }, { kind: 'crewBack', v: 2 }]
    expect(decodeEventLog(encodeEventLog(log), 3)).toEqual(log)
    expect(eventLine(log[0]!, ['A', 'Dry Wells', 'C'])).toBe(eventText('scattered', { n: 2, of: 3 }))
    expect(eventLine(log[1]!, ['A', 'B', 'Dry Wells'])).toBe(eventText('crewBack', { village: 'Dry Wells' }))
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

describe('Q621 passedThrough entry', () => {
  it('saves and reads back (v = where, n = the traveller, to = home), and has a line naming both villages', () => {
    const log: LogEvent[] = [{ kind: 'passedThrough', v: 1, n: 4, to: 2 }]
    expect(decodeEventLog(encodeEventLog(log), 3)).toEqual(log)
    expect(eventLine(log[0]!, names)).toContain(names[1]!)
    expect(eventLine(log[0]!, names)).toContain(names[2]!)
  })
})

