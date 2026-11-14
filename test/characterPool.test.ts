// The character view's pool logic (Q274), without GL: nearest-first selection within range and the cap, slot reuse and hiding of unused slots.
import { describe, expect, it } from 'vitest'
import { SlotPool, selectNearest, type PoolRequest } from '../src/render/characterPool.ts'
import { TUNING } from '../src/sim/tuning.ts'

const req = (key: string, x: number, z = 0, model = 'm'): PoolRequest => ({ key, model, x, z })

describe('selectNearest', () => {
  it('keeps only the requests within range, nearest first', () => {
    const r = [req('far', 500), req('b', 30), req('a', 10), req('edge', 160), req('c', -50, 40)]
    expect(selectNearest(r, 0, 0, 24, 160).map((x) => x.key)).toEqual(['a', 'b', 'c', 'edge'])
  })
  it('caps the count at max, dropping the farthest', () => {
    const r = Array.from({ length: 40 }, (_, i) => req(`k${i}`, 100 - i * 2))
    const out = selectNearest(r, 0, 0, 24, 1000)
    expect(out.length).toBe(24)
    expect(out[0]!.key).toBe('k39') // x = 22
    expect(out.map((x) => x.key)).not.toContain('k0')
  })
  it('is measured from the camera, not the origin', () => {
    expect(selectNearest([req('a', 1000), req('b', 0)], 1000, 0, 5, 10).map((x) => x.key)).toEqual(['a'])
  })
  it('places requests marked keep (the player\'s crew) before every nearer request, even when the cap is full', () => {
    const others = Array.from({ length: 30 }, (_, i) => ({ ...req(`n${i}`, 1 + i) }))
    const mine = [{ ...req('p0', 90), keep: true }, { ...req('p1', 95), keep: true }]
    const out = selectNearest([...others, ...mine], 0, 0, 24, 160)
    expect(out.length).toBe(24)
    expect(out.slice(0, 2).map((x) => x.key)).toEqual(['p0', 'p1'])
    expect(out[2]!.key).toBe('n0')
  })
  it('the tuning numbers are sane', () => {
    expect(TUNING.characters.maxAlive).toBeGreaterThan(0)
    expect(TUNING.characters.range).toBeGreaterThan(0)
  })
})

describe('SlotPool', () => {
  const make = () => {
    let created = 0, dropped = 0
    const pool = new SlotPool<{ id: number; model: string }>((model) => ({ id: created++, model }), () => { dropped++ }, 3)
    return { pool, created: () => created, dropped: () => dropped }
  }
  it('gives the same slot to the same key every frame (its animation goes on) and flags only new keys as fresh', () => {
    const { pool } = make()
    const a = pool.assign([req('a', 0), req('b', 1)])
    expect(a.used.map((u) => u.fresh)).toEqual([true, true])
    const b = pool.assign([req('b', 1), req('a', 0)])
    expect(b.used.map((u) => u.fresh)).toEqual([false, false])
    expect(b.used[0]!.slot).toBe(a.used[1]!.slot)
    expect(b.used[1]!.slot).toBe(a.used[0]!.slot)
  })
  it('a character that leaves is hidden (reported idle), and its slot is reused by the next one of that model', () => {
    const { pool, created } = make()
    const a = pool.assign([req('a', 0), req('b', 1)])
    const b = pool.assign([req('b', 1)])
    expect(b.idle).toEqual([a.used[0]!.slot])
    expect(pool.used).toBe(1)
    const c = pool.assign([req('b', 1), req('c', 2)])
    expect(c.used[1]!.slot).toBe(a.used[0]!.slot)
    expect(c.used[1]!.fresh).toBe(true)
    expect(created()).toBe(2)
    expect(pool.size).toBe(2)
  })
  it('never creates more slots than the cap; with the pool full of another model it replaces a free slot', () => {
    const { pool, created, dropped } = make()
    pool.assign([req('a', 0, 0, 'x'), req('b', 1, 0, 'x'), req('c', 2, 0, 'x')])
    expect(pool.size).toBe(3)
    const r = pool.assign([req('d', 0, 0, 'y'), req('e', 1, 0, 'y')])
    expect(r.used.length).toBe(2)
    expect(pool.size).toBe(3)
    expect(created()).toBe(5)
    expect(dropped()).toBe(2)
    expect(r.idle.length).toBe(1)
    const many = Array.from({ length: 10 }, (_, i) => req(`m${i}`, i))
    expect(pool.assign(many).used.length).toBe(3) // extras beyond the cap are ignored
    expect(pool.size).toBe(3)
  })
  it('a key that changes model gets a different slot, fresh', () => {
    const { pool } = make()
    const a = pool.assign([req('a', 0, 0, 'x')])
    const b = pool.assign([req('a', 0, 0, 'y')])
    expect(b.used[0]!.fresh).toBe(true)
    expect(b.used[0]!.slot.model).toBe('y')
    expect(b.used[0]!.slot).not.toBe(a.used[0]!.slot)
  })
  it('destroy drops everything', () => {
    const { pool, dropped } = make()
    pool.assign([req('a', 0), req('b', 1)])
    pool.destroy()
    expect(dropped()).toBe(2)
    expect(pool.size).toBe(0)
  })
})
