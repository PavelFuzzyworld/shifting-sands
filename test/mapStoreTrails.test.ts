import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearTrails, loadTrails, saveTrails } from '../src/mapStore.ts'
import { trailsKey, trailsKeyV1 } from '../src/sim/sandTrailSave.ts'
import { TRAIL_RES, newTrails, type Trails } from '../src/sim/sandTrails.ts'

function filled(n: number): Trails {
  const t = newTrails()
  for (let i = 0; i < n; i++) t.chunks.set(`${i},0`, { cx: i, cz: 0, v: new Uint8Array(TRAIL_RES * TRAIL_RES).fill(136), agedAt: 0, lastPaint: i, version: 1 })
  return t
}

describe('mapStore sand trails', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('round-trips through a stubbed localStorage per seed and clears', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
    expect(loadTrails(5)).toEqual([])
    expect(saveTrails(5, filled(3))).toBe(true)
    expect(store.has(trailsKey(5))).toBe(true)
    expect(loadTrails(5).map((c) => c.cx).sort()).toEqual([0, 1, 2])
    expect(loadTrails(6)).toEqual([]) // per seed
    expect(clearTrails(5)).toBe(true)
    expect(loadTrails(5)).toEqual([])
  })
  it('a full quota keeps the most recently painted chunks that fit', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { if (v.length > 60_000) throw new Error('QuotaExceededError'); store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
    })
    expect(saveTrails(7, filled(40))).toBe(true)
    expect(loadTrails(7).map((c) => c.cx).sort((a, b) => a - b)).toEqual([36, 37, 38, 39])
  })
  it('keeps one trails slot: saving a seed removes the other seeds', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) },
      get length() { return store.size }, key: (i: number) => [...store.keys()][i] ?? null,
    })
    store.set('shifting-sands:run:v1:seed3', 'keep')
    expect(saveTrails(1, filled(1))).toBe(true)
    expect(saveTrails(2, filled(1))).toBe(true)
    expect(saveTrails(11, filled(1))).toBe(true)
    expect([...store.keys()].filter((k) => k.startsWith('shifting-sands:trails:')).sort()).toEqual([trailsKey(11)])
    expect(store.get('shifting-sands:run:v1:seed3')).toBe('keep')
  })
  it('an old v1 save loads when there is no v2; saving writes v2 and removes v1; clear removes both', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) },
      get length() { return store.size }, key: (i: number) => [...store.keys()][i] ?? null,
    })
    store.set(trailsKeyV1(4), JSON.stringify({ v: 1, chunks: [{ x: 3, z: 0, r: 0, d: btoa('\0'.repeat(2048)) }] }))
    store.set(trailsKeyV1(9), 'other seed')
    expect(loadTrails(4).map((c) => c.cx)).toEqual([3])
    expect(saveTrails(4, filled(1))).toBe(true)
    expect([...store.keys()].filter((k) => k.startsWith('shifting-sands:trails:')).sort()).toEqual([trailsKey(4)])
    store.set(trailsKeyV1(4), 'x')
    expect(clearTrails(4)).toBe(true)
    expect([...store.keys()].filter((k) => k.startsWith('shifting-sands:trails:'))).toEqual([])
  })
  it('missing or throwing storage gives [] / false', () => {
    expect(loadTrails(1)).toEqual([])
    expect(saveTrails(1, filled(2))).toBe(false)
    expect(clearTrails(1)).toBe(false)
  })
})
