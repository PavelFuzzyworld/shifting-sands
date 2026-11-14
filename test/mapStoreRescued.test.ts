import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearRescued, loadRescued, saveRescued } from '../src/mapStore.ts'
import { rescuedKey } from '../src/sim/stranded.ts'

describe('mapStore rescued travellers', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('round-trips through a stubbed localStorage and clears', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
    expect(loadRescued(5, 8)).toEqual([])
    expect(saveRescued(5, [3, 0, 6])).toBe(true)
    expect(store.has(rescuedKey(5))).toBe(true)
    expect(loadRescued(5, 8)).toEqual([3, 0, 6])
    expect(loadRescued(5, 4)).toEqual([3, 0]) // ids beyond the site count are dropped
    expect(loadRescued(6, 8)).toEqual([]) // per seed
    expect(clearRescued(5)).toBe(true)
    expect(loadRescued(5, 8)).toEqual([])
  })
  it('missing or throwing storage gives [] / false', () => {
    expect(loadRescued(1, 8)).toEqual([])
    expect(saveRescued(1, [0])).toBe(false)
    expect(clearRescued(1)).toBe(false)
  })
})
