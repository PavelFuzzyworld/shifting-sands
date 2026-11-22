import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearRescue, loadRescue, saveRescue } from '../src/mapStore.ts'
import { rescueKeyV2, rescuedKey } from '../src/sim/stranded.ts'

const stub = (): Map<string, string> => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
  return store
}

describe('mapStore rescue state (Q280)', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('round-trips through a stubbed localStorage and clears', () => {
    const store = stub()
    expect(loadRescue(5, 8)).toEqual({ aboard: [], home: [] })
    expect(saveRescue(5, { aboard: [3, 0], home: [6] })).toBe(true)
    expect(store.has(rescueKeyV2(5))).toBe(true)
    expect(loadRescue(5, 8)).toEqual({ aboard: [3, 0], home: [6] })
    expect(loadRescue(5, 4)).toEqual({ aboard: [3, 0], home: [] }) // ids beyond the site count are dropped
    expect(loadRescue(6, 8)).toEqual({ aboard: [], home: [] }) // per seed
    expect(clearRescue(5)).toBe(true)
    expect(loadRescue(5, 8)).toEqual({ aboard: [], home: [] })
  })
  it('migrates a v1 save: everyone was aboard; the next save replaces it', () => {
    const store = stub()
    store.set(rescuedKey(2), JSON.stringify({ v: 1, rescued: [1, 4, 1, 99, 2] }))
    expect(loadRescue(2, 8)).toEqual({ aboard: [1, 4, 2], home: [] })
    expect(saveRescue(2, { aboard: [1, 4], home: [2] })).toBe(true)
    expect(store.has(rescuedKey(2))).toBe(false)
    expect(loadRescue(2, 8)).toEqual({ aboard: [1, 4], home: [2] })
  })
  it('clear also removes the v1 key', () => {
    const store = stub()
    store.set(rescuedKey(2), JSON.stringify({ v: 1, rescued: [1] }))
    expect(clearRescue(2)).toBe(true)
    expect(store.size).toBe(0)
  })
  it('malformed v2 saves give empty lists; lists stay disjoint and bounded', () => {
    const store = stub()
    for (const bad of ['nope', '{"v":2}', '{"v":2,"aboard":1,"home":[]}', '{"v":3,"aboard":[],"home":[]}', 'null']) { store.set(rescueKeyV2(1), bad); expect(loadRescue(1, 8), bad).toEqual({ aboard: [], home: [] }) }
    store.set(rescueKeyV2(1), JSON.stringify({ v: 2, aboard: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], home: [1, 10, 12, 12, -1, 1.5] }))
    expect(loadRescue(1, 11)).toEqual({ aboard: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], home: [10] }) // (Q608: bounded by the world's travellers (11), not the deck spots; 1 is aboard so not home too)
  })
  it('missing or throwing storage gives empty lists / false', () => {
    expect(loadRescue(1, 8)).toEqual({ aboard: [], home: [] })
    expect(saveRescue(1, { aboard: [0], home: [] })).toBe(false)
    expect(clearRescue(1)).toBe(false)
  })
})
