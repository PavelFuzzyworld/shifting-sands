// Q413 / Q414: the message log: reading time, no message hides another, the stack and its ageing.
import { describe, expect, it } from 'vitest'
import { extendNewest, MESSAGES, messageLines, newMessageLog, pushMessage, readTime, stepMessages, trimMessages, type MessageLog } from '../src/sim/messages.ts'

const run = (log: MessageLog, seconds: number): MessageLog => { for (let t = 0; t < seconds; t += 1 / 60) log = trimMessages(stepMessages(log, 1 / 60)); return log }

describe('message log (Q413 / Q414)', () => {
  it('a message stays long enough to read: 1.5 s + 14 characters a second, 3.5 to 9 s', () => {
    expect(readTime('+15')).toBe(MESSAGES.minHold)
    expect(readTime('x'.repeat(70))).toBeCloseTo(1.5 + 5)
    expect(readTime('x'.repeat(500))).toBe(MESSAGES.maxHold)
    let log = pushMessage(newMessageLog(), 'Waypoint set', 1) // (a caller's shorter time never cuts the reading time)
    log = run(log, 3.4)
    expect(log.list.length).toBe(1)
    log = run(log, 1)
    expect(log.list.length).toBe(0)
  })
  it('two messages at once both show: the newer at the bottom, the older pushed up and dimmer', () => {
    let log = pushMessage(newMessageLog(), '+15 coins')
    log = run(log, 0.5)
    log = pushMessage(log, 'Pirate sighted near Saltwick')
    log = run(log, 1)
    const lines = messageLines(log)
    expect(lines.map((l) => [l.text, l.slot])).toEqual([['Pirate sighted near Saltwick', 0], ['+15 coins', 1]])
    expect(lines[0]!.alpha).toBe(1)
    expect(lines[1]!.alpha).toBeLessThan(1)
    expect(lines[1]!.scale).toBeLessThan(1)
    expect(lines[1]!.pos).toBe(1)
  })
  it('at most 4 lines: a fifth pushes the oldest out', () => {
    let log = newMessageLog()
    for (const t of ['a', 'b', 'c', 'd', 'e']) { log = pushMessage(log, t); log = run(log, 0.5) }
    expect(log.list.map((m) => m.text)).toEqual(['b', 'c', 'd', 'e'])
    expect(messageLines(log).map((l) => l.alpha).every((a, i, all) => i === 0 || a <= all[i - 1]!)).toBe(true)
  })
  it('the same text is not shown twice; said again while newest it stays longer without flicker', () => {
    let log = pushMessage(newMessageLog(), 'Hold to dock')
    log = run(log, 1)
    log = pushMessage(log, 'Hold to dock')
    expect(log.list.length).toBe(1)
    expect(log.list[0]!.age).toBeGreaterThan(0.9) // (no new fade-in)
    expect(log.list[0]!.hold).toBeGreaterThan(4)
    log = pushMessage(log, 'Other'); log = pushMessage(log, 'Hold to dock')
    expect(log.list.map((m) => m.text)).toEqual(['Other', 'Hold to dock'])
  })
  it('a young newest line can grow a tail (a quest step joined to its event)', () => {
    let log = pushMessage(newMessageLog(), 'Timber job taken')
    log = extendNewest(log, 'Timber job taken. Quest set', Infinity)
    expect(log.list.map((m) => m.text)).toEqual(['Timber job taken. Quest set'])
    expect(pushMessage(log, '   ').list.length).toBe(1) // (blank text adds nothing)
  })
  it('lines leave from the top: a newer line whose time is up waits for the older one above it', () => {
    let log = pushMessage(newMessageLog(), 'x'.repeat(100)) // (about 8.6 s)
    log = pushMessage(log, 'ok') // (3.5 s)
    log = run(log, 5)
    expect(log.list.map((m) => m.text)).toEqual(['x'.repeat(100), 'ok'])
    expect(messageLines(log).find((l) => l.text === 'ok')!.alpha).toBe(1)
    log = run(log, 5)
    expect(log.list.length).toBe(0)
  })
  it('a pushed-out line fades on its own clock: a second push does not bring it back', () => {
    let log = newMessageLog()
    for (const t of ['a', 'b', 'c', 'd']) { log = pushMessage(log, t); log = run(log, 0.5) }
    log = pushMessage(log, 'e'); log = run(log, 0.2)
    const a1 = messageLines(log).find((l) => l.text === 'a')!.alpha
    log = pushMessage(log, 'f'); log = run(log, 0.05)
    const a2 = messageLines(log).find((l) => l.text === 'a')?.alpha ?? 0
    expect(a2).toBeLessThan(a1)
    log = run(log, 0.5)
    expect(log.list.map((m) => m.text)).toEqual(['c', 'd', 'e', 'f'])
  })
  it('an old newest line does not grow a tail: the tail comes as its own line', () => {
    let log = pushMessage(newMessageLog(), 'one')
    log = run(log, 1)
    log = extendNewest(log, 'two', 0.5)
    expect(log.list.map((m) => m.text)).toEqual(['one', 'two'])
  })
})
