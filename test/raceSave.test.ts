// The saved races (Q239): records and requests under shifting-sands:races:v1:seed<N>; bad rows dropped one by one, numbers clamped; the mapStore pieces round-trip through a stubbed localStorage.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearRaces, loadRaces, saveRaces } from '../src/mapStore.ts'
import { decodeRaces, encodeRaces, racesKey } from '../src/sim/raceSave.ts'
import { emptyRaceBook, type RaceBook } from '../src/sim/raceRequests.ts'

const book = (): RaceBook => ({ records: { 1: { medal: 2, runs: 3, best: { sailboat: 61.234, ship: 58.1 } }, 3: { medal: 0, runs: 1, best: { dinghy: 120 } } }, requests: [{ giver: 'mayor:1', vi: 1, medal: 1, state: 'paid' }, { giver: 'mayor:1', vi: 1, medal: 2, state: 'won' }, { giver: 'mayor:3', vi: 3, medal: 1, state: 'accepted' }] })
const stub = (): Map<string, string> => { const s = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => { s.set(k, v) }, removeItem: (k: string) => { s.delete(k) } }); return s }

describe('race save', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('the key is per seed and versioned', () => { expect(racesKey(7)).toBe('shifting-sands:races:v1:seed7') })
  it('round-trips records (times to the millisecond) and requests', () => {
    const b = decodeRaces(encodeRaces(book()), 8)
    expect(b.requests).toEqual(book().requests)
    expect(b.records[1]).toEqual({ medal: 2, runs: 3, best: { sailboat: 61.234, ship: 58.1 } }); expect(b.records[3]).toEqual({ medal: 0, runs: 1, best: { dinghy: 120 } })
  })
  it('anything unreadable, missing or of another version is an empty book', () => {
    for (const bad of [null, undefined, '', 'x', '{', '[]', 'null', '{"v":2,"c":[],"q":[]}']) expect(decodeRaces(bad as string | null), String(bad)).toEqual(emptyRaceBook())
  })
  it('bad rows are dropped one by one and numbers are clamped', () => {
    const t = JSON.stringify({ v: 1, c: [[1, 3, 2, [-1, 60000, -1, -1, -1]], [99, 1, 1, [-1, -1, -1, -1, -1]], [2, 9, 1, [-1, -1, -1, -1, -1]], 'x', [3, 1, 1, [-1, 0, 99999999, -1, -1]], [1, 1, 1, []]], q: [['mayor:1', 1, 1, 2], ['mayor:1', 1, 1, 1], ['mayor:2', 99, 1, 0], ['nonsense', 1, 1, 0], ['mayor:2', 2, 4, 0], ['mayor:2', 2, 1, 7], 5, ['mayor:3', 3, 2, 0]] })
    const b = decodeRaces(t, 8)
    expect(Object.keys(b.records).sort()).toEqual(['1', '3'])
    expect(b.records[1]).toEqual({ medal: 3, runs: 2, best: { sailboat: 60 } }); expect(b.records[3]!.best).toEqual({}) // (0 and a huge time are dropped)
    expect(b.requests).toEqual([{ giver: 'mayor:1', vi: 1, medal: 1, state: 'paid' }, { giver: 'mayor:3', vi: 3, medal: 2, state: 'accepted' }]) // (a duplicate, a village outside the world, a bad giver, a bad medal and a bad state are dropped)
  })
  it('mapStore: load / save / clear through a stubbed localStorage; per seed', () => {
    const store = stub()
    expect(loadRaces(5, 8)).toEqual(emptyRaceBook())
    expect(saveRaces(5, book())).toBe(true)
    expect(store.has(racesKey(5))).toBe(true)
    expect(loadRaces(5, 8).requests).toHaveLength(3)
    expect(loadRaces(6, 8)).toEqual(emptyRaceBook())
    expect(loadRaces(5, 2).requests.every((r) => r.vi < 2)).toBe(true) // (villages beyond the world's count are dropped)
    expect(clearRaces(5)).toBe(true)
    expect(loadRaces(5, 8)).toEqual(emptyRaceBook())
  })
})
