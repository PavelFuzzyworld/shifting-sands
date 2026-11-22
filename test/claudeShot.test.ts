// Q609: "send to Claude" (src/dev/claudeShot.ts): the drop's file names, the state record and the restore plan.
import { describe, expect, it } from 'vitest'
import { consumeSendPress, isStem, padSend, restorePlan, restoreStem, savesOf, shotStem, shotState, uniqueStem, withoutRestore, type ShotGame } from '../src/dev/claudeShot.ts'

const game: ShotGame = { seed: 1, vessel: 'shipLarge', ship: { x: 372, z: 1188, heading: 0.5, speed: 3 }, dayTime: 0.95, mode: 'play', screens: { paused: false, map: false } }

describe('Q609 send to Claude', () => {
  it('names a drop by the local date and time, dated first (Q522)', () => {
    expect(shotStem(new Date(2026, 10, 22, 9, 5, 7))).toBe('2026-11-22-090507')
    expect(isStem('2026-11-22-090507')).toBe(true)
    expect(isStem('2026-11-22-090507-2')).toBe(true)
  })
  it('takes the next free name when that second is taken', () => {
    const taken = new Set(['a', 'a-2'])
    expect(uniqueStem('b', (s) => taken.has(s))).toBe('b')
    expect(uniqueStem('a', (s) => taken.has(s))).toBe('a-3')
  })
  it('never accepts a name that could leave the inbox folder', () => {
    for (const bad of ['../x', '2026-11-22-090507/../../a', '', 'abc', '2026-11-22-090507.json']) expect(isStem(bad)).toBe(false)
    expect(restoreStem('?restore=..%2Fetc')).toBeUndefined()
    expect(restoreStem('?seed=2')).toBeUndefined()
    expect(restoreStem('?seed=2&restore=2026-11-22-090507')).toBe('2026-11-22-090507')
  })
  it('reads every key of the storage', () => {
    const m = new Map([['shifting-sands:run:v1:seed1', '{"x":1}'], ['other', 'v']])
    const st = { length: m.size, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null }
    expect(savesOf(st)).toEqual({ 'shifting-sands:run:v1:seed1': '{"x":1}', other: 'v' })
  })
  it('builds a version-1 record with the note trimmed', () => {
    const s = shotState({ taken: new Date(Date.UTC(2026, 10, 22, 12)), href: 'http://localhost:5173/?seed=1', version: '0.6.0', build: 'abc', note: '  why no pickup?  ', game, saves: { k: 'v' } })
    expect(s).toEqual({ v: 1, taken: '2026-11-22T12:00:00.000Z', href: 'http://localhost:5173/?seed=1', version: '0.6.0', build: 'abc', note: 'why no pickup?', game, saves: { k: 'v' } })
    expect(shotState({ taken: new Date(0), href: 'http://x/', version: '', build: '', game, saves: {} }).note).toBe('')
  })
  it('restores the saves and the address on THIS dev server, without the restore parameter', () => {
    const s = shotState({ taken: new Date(0), href: 'http://localhost:5174/?seed=4&scene=battle', version: '0.6.0', build: 'abc', game, saves: { a: '1' } })
    const plan = restorePlan(JSON.parse(JSON.stringify(s)), 'http://localhost:5173')
    expect(plan.saves).toEqual({ a: '1' })
    expect(plan.href).toBe('http://localhost:5173/?seed=4&scene=battle')
    expect(withoutRestore('http://localhost:5173/?restore=2026-11-22-090507&seed=2')).toBe('http://localhost:5173/?seed=2')
  })
  it('refuses a record that is not a version-1 state', () => {
    expect(() => restorePlan({ v: 2, href: 'http://x/', saves: {} }, 'http://localhost:5173')).toThrow()
    expect(() => restorePlan(null, 'http://localhost:5173')).toThrow()
    expect(() => restorePlan({ v: 1, saves: {} }, 'http://localhost:5173')).toThrow()
    expect(() => restorePlan({ v: 1, href: 'javascript:alert(1)', saves: {} }, 'http://localhost:5173')).toThrow()
    expect(() => restorePlan({ v: 1, href: 'file:///etc/passwd', saves: {} }, 'http://localhost:5173')).toThrow()
  })
  it('the pad chord (Q614): L1 held AND Share pressed; it takes the Share press away from the map', () => {
    expect(padSend(true, true)).toBe(true)
    expect(padSend(true, false)).toBe(false)
    expect(padSend(false, true)).toBe(false)
    const pressed = new Set(['mapAlt', 'interact'])
    consumeSendPress(pressed)
    expect([...pressed]).toEqual(['interact'])
  })
  it('the drop can carry the debug lines (Q614)', () => {
    const s = shotState({ taken: new Date(0), href: 'http://localhost:5173/', version: '0', build: 'b', game: { seed: 1, vessel: 'ship', ship: { x: 0, z: 0, heading: 0, speed: 0 }, dayTime: 0, mode: 'play', screens: {}, debug: ['chunks 3'] }, saves: {} })
    expect(s.game.debug).toEqual(['chunks 3'])
  })
})
