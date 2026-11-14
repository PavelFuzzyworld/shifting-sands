import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TRAIL_CHUNK, TRAIL_RES, advanceTrails, ageChunk, newTrails, paintTrails, stampSegment, trailAt, trailBytes } from '../src/sim/sandTrails.ts'
import { TUNING } from '../src/sim/tuning.ts'

const F = TUNING.fx
let saved: { c: number; l: number }
beforeEach(() => { saved = { c: F.trailChunks, l: F.trailLife } })
afterEach(() => { F.trailChunks = saved.c; F.trailLife = saved.l })

describe('sand trails', () => {
  it('a full stamp is ~1 on the centre line, ~0 at the half width, 0 beyond', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    expect(trailAt(t, 25, 10.2)).toBeGreaterThan(0.95)
    expect(trailAt(t, 25, 11.9)).toBeLessThan(0.5)
    expect(trailAt(t, 25, 12.5)).toBe(0)
  })
  it('fades linearly over trailLife and the chunk is dropped', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    const full = trailAt(t, 25, 10.2)
    advanceTrails(t, F.trailLife / 2)
    expect(trailAt(t, 25, 10.2)).toBeCloseTo(full / 2, 1)
    advanceTrails(t, F.trailLife / 2 + 1)
    expect(trailAt(t, 25, 10.2)).toBe(0)
    ageChunk(t, t.chunks.get('0,0')!)
    expect(t.chunks.size).toBe(0)
  })
  it('a slow vessel lays a shallower furrow, a very slow one none', () => {
    const t = newTrails(), u = newTrails()
    paintTrails(t, [{ x: 10, z: 10, vx: 9, vz: 0 }], 1 / 60)
    paintTrails(t, [{ x: 11, z: 10, vx: 9, vz: 0 }], 1 / 60)
    paintTrails(u, [{ x: 10, z: 10, vx: 1, vz: 0 }], 1 / 60)
    paintTrails(u, [{ x: 11, z: 10, vx: 1, vz: 0 }], 1 / 60)
    expect(trailAt(t, 10.5, 10.2)).toBeGreaterThan(0.2)
    expect(trailAt(t, 10.5, 10.2)).toBeLessThan(0.8)
    expect(u.chunks.size).toBe(0)
  })
  it('a segment across a chunk border paints both chunks', () => {
    const t = newTrails()
    stampSegment(t, 90, 10, 100, 10, 2, 1)
    expect(t.chunks.has('0,0')).toBe(true)
    expect(t.chunks.has('1,0')).toBe(true)
    expect(trailAt(t, TRAIL_CHUNK + 0.1, 10.2)).toBeGreaterThan(0.9)
  })
  it('a chunk whose box is touched but where no pixel changes is not created (no empty chunks)', () => {
    const t = newTrails()
    // the band's box reaches into chunk (1,0) (x 96..), but its nearest pixel there is 0.575 m away, outside hw 0.3
    stampSegment(t, 95.8, 50, 95.8, 50, 0.3, 1)
    expect(t.chunks.has('0,0')).toBe(true)
    expect(t.chunks.has('1,0')).toBe(false)
  })
  it('a move over 15 m is a teleport: no stamp', () => {
    const t = newTrails()
    paintTrails(t, [{ x: 0, z: 0, vx: 20, vz: 0 }], 1 / 60)
    paintTrails(t, [{ x: 30, z: 0, vx: 20, vz: 0 }], 1 / 60)
    expect(t.chunks.size).toBe(0)
  })
  it('stamping twice never exceeds 255', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    const m = Math.max(...t.chunks.get('0,0')!.v)
    expect(m).toBeLessThanOrEqual(255)
    expect(m).toBeGreaterThan(250)
  })
  it('forgets the chunk painted longest ago when full', () => {
    F.trailChunks = 2
    const t = newTrails()
    stampSegment(t, 10, 10, 20, 10, 2, 1)
    advanceTrails(t, 1)
    stampSegment(t, 110, 10, 120, 10, 2, 1)
    advanceTrails(t, 1)
    stampSegment(t, 210, 10, 220, 10, 2, 1)
    expect([...t.chunks.keys()].sort()).toEqual(['1,0', '2,0'])
  })
  it('bytes: untouched white, full furrow trailDark darker', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    const b = trailBytes(t.chunks.get('0,0')!)
    expect([b[0], b[1], b[2], b[3]]).toEqual([255, 255, 255, 255])
    const k = (Math.floor(10.2 / 0.75) * TRAIL_RES + Math.floor(25 / 0.75)) * 4
    expect(b[k]).toBeLessThanOrEqual(Math.round(255 * (1 - F.trailDark * 0.97)) + 1)
    expect(b[k]).toBeGreaterThanOrEqual(Math.round(255 * (1 - F.trailDark)))
  })
})
