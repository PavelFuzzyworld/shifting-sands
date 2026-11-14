import { describe, expect, it } from 'vitest'
import { decodeTrails, encodeTrails, maxTrailsText, restoreTrails, trailsKey } from '../src/sim/sandTrailSave.ts'
import { TRAIL_RES, advanceTrails, ageChunk, newTrails, stampSegment, trailAt, type Trails } from '../src/sim/sandTrails.ts'
import { TUNING } from '../src/sim/tuning.ts'

const flat = (value: number): Uint8Array => new Uint8Array(TRAIL_RES * TRAIL_RES).fill(value)
/** A chunk holding `v`, its clock at the trails' own time (as if painted now). */
function putChunk(t: Trails, cx: number, cz: number, v: Uint8Array, lastPaint = t.time): void {
  t.chunks.set(`${cx},${cz}`, { cx, cz, v, agedAt: t.time, lastPaint, version: 1 })
}
/** A deterministic noisy grid (every pixel different, so the packed size is the worst case). */
function noise(seed: number): Uint8Array {
  const v = new Uint8Array(TRAIL_RES * TRAIL_RES)
  let s = seed * 2654435761 + 1
  for (let k = 0; k < v.length; k++) { s = (s * 1103515245 + 12345) >>> 0; v[k] = (s >>> 16) & 255 }
  return v
}

describe('sand trail save: key and round trip', () => {
  it('keys each world seed and version', () => {
    expect(trailsKey(5)).toBe('shifting-sands:trails:v1:seed5')
  })
  it('a flat chunk round trips exactly on a level, within a level elsewhere', () => {
    for (const value of [255, 222, 1]) { // levels of the square-root scale (1, 222, 255 are exact)
      const t = newTrails()
      putChunk(t, -2, 3, flat(value))
      const back = decodeTrails(encodeTrails(t))
      expect(Array.from(back[0]!.v)).toEqual(Array.from(flat(value)))
    }
    for (const value of [136, 40]) {
      const t = newTrails()
      putChunk(t, -2, 3, flat(value))
      const back = decodeTrails(encodeTrails(t))
      expect(back).toHaveLength(1)
      expect(back[0]!.cx).toBe(-2)
      expect(back[0]!.cz).toBe(3)
      for (const v of back[0]!.v) expect(Math.abs(v - value)).toBeLessThanOrEqual(12)
    }
  })
  it('a painted furrow comes back within the quantisation (its centre line and far field)', () => {
    const t = newTrails()
    stampSegment(t, 10, 48, 90, 48, 4, 0.8)
    const back = newTrails()
    restoreTrails(back, decodeTrails(encodeTrails(t)))
    for (const x of [20, 50, 80]) expect(Math.abs(trailAt(back, x, 48) - trailAt(t, x, 48))).toBeLessThan(0.3)
    expect(trailAt(back, 50, 48)).toBeGreaterThan(0.5) // still a furrow
    expect(trailAt(back, 50, 80)).toBe(0) // nothing far from it
  })
  it('an empty trails saves and loads as nothing', () => {
    expect(decodeTrails(encodeTrails(newTrails()))).toEqual([])
  })
})

describe('sand trail save: age continuity', () => {
  it('a reload carries on as if there had been none (a half-owed fading step too)', () => {
    const t = newTrails()
    putChunk(t, 0, 0, flat(239), 0) // painted at trail time 0 (239 is not a level, but 222 is: see below)
    t.time = 100 // 100 s later: 17 whole units have faded (5.6 s each), 4 s of the next step are owed
    const text = encodeTrails(t) // ages the chunk to 100 s: 239 -> 222 (a level, so exact), with 4 s of the next step owed
    const reloaded = newTrails()
    restoreTrails(reloaded, decodeTrails(text))
    expect(reloaded.time).toBe(0)
    expect(Array.from(reloaded.chunks.get('0,0')!.v)).toEqual(Array.from(flat(222)))
    advanceTrails(t, 50)
    advanceTrails(reloaded, 50)
    ageChunk(t, t.chunks.get('0,0')!)
    ageChunk(reloaded, reloaded.chunks.get('0,0')!)
    expect(Array.from(reloaded.chunks.get('0,0')!.v)).toEqual(Array.from(t.chunks.get('0,0')!.v))
    expect(reloaded.chunks.get('0,0')!.v[0]).toBe(213)
  })
  it('a chunk that has faded away by the save is dropped, not saved', () => {
    const t = newTrails()
    putChunk(t, 0, 0, flat(136))
    t.time = TUNING.fx.trailLife + 1
    const text = encodeTrails(t)
    expect(t.chunks.size).toBe(0)
    expect(decodeTrails(text)).toEqual([])
  })
})

describe('sand trail save: cap and size', () => {
  it('keeps the most recently painted chunks, up to the cap', () => {
    const t = newTrails()
    for (let i = 0; i < 70; i++) putChunk(t, i, 0, flat(136), i)
    const back = decodeTrails(encodeTrails(t))
    expect(back).toHaveLength(TUNING.fx.trailChunks)
    expect(back.map((c) => c.cx).sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i + 6))
  })
  it('a smaller count keeps only the newest', () => {
    const t = newTrails()
    for (let i = 0; i < 10; i++) putChunk(t, i, 0, flat(136), i)
    const back = decodeTrails(encodeTrails(t, 3))
    expect(back.map((c) => c.cx).sort((a, b) => a - b)).toEqual([7, 8, 9])
  })
  it('the worst case (64 noisy chunks) stays well under 300 KB', () => {
    const t = newTrails()
    for (let i = 0; i < TUNING.fx.trailChunks; i++) putChunk(t, i, -i, noise(i + 1))
    const text = encodeTrails(t)
    expect(text.length).toBeLessThanOrEqual(maxTrailsText())
    expect(maxTrailsText()).toBeLessThan(300_000)
    expect(text.length).toBeLessThan(200_000)
    expect(decodeTrails(text)).toHaveLength(TUNING.fx.trailChunks)
  })
})

describe('sand trail save: junk', () => {
  const good = (): string => { const t = newTrails(); putChunk(t, 0, 0, flat(136)); return encodeTrails(t) }
  it('never throws and gives nothing for junk, other versions and broken chunks', () => {
    const g = good()
    const bad = [
      null, undefined, '', 'nope', '[]', 'null', '{"v":2,"chunks":[]}', '{"v":1}', '{"v":1,"chunks":"x"}',
      '{"v":1,"chunks":[{"x":0,"z":0,"r":0,"d":"AAAA"}]}',
      '{"v":1,"chunks":[null]}',
      g.replace(/"x":0/, '"x":0.5'),
      g.replace(/"r":0,/, '"r":-1,'),
      g.replace(/"r":0,/, '"r":"0",'),
      g.replace(/"d":"[^"]*"/, `"d":"${'!'.repeat(2732)}"`),
      g.replace(/"d":"[^"]*"/, `"d":"${'A'.repeat(2731)}"`),
      g.replace(/"chunks":\[/, '"chunks":[{"x":0,"z":0,"r":0,"d":"' + 'A'.repeat(2732) + '"},'), // the same place twice
      'x'.repeat(maxTrailsText() + 1),
    ]
    for (const text of bad) expect(() => decodeTrails(text as string | null)).not.toThrow()
    for (const text of bad.slice(0, -1)) expect(decodeTrails(text as string | null)).toEqual([])
    expect(decodeTrails(bad[bad.length - 1] as string)).toEqual([])
  })
  it('refuses more chunks than the cap', () => {
    const t = newTrails()
    for (let i = 0; i < TUNING.fx.trailChunks + 1; i++) putChunk(t, i, 0, flat(136))
    const text = JSON.stringify({ v: 1, chunks: Array.from({ length: TUNING.fx.trailChunks + 1 }, (_, i) => ({ x: i, z: 0, r: 0, d: 'A'.repeat(2732) })) })
    expect(decodeTrails(text)).toEqual([])
  })
})

describe('sand trail save: repeat saves are exact', () => {
  it('encode -> decode -> restore -> encode gives the same text, five times over; peak and area stay', () => {
    const t = newTrails()
    stampSegment(t, 10, 48, 90, 48, 4, 0.8)
    stampSegment(t, 20, 20, 70, 90, 3, 0.4)
    putChunk(t, 3, 4, noise(7))
    let text = encodeTrails(t)
    const stats = (tr: Trails): { peak: number; area: number } => {
      let peak = 0, area = 0
      for (const c of tr.chunks.values()) for (const v of c.v) { if (v > peak) peak = v; if (v > 0) area++ }
      return { peak, area }
    }
    const first = newTrails()
    restoreTrails(first, decodeTrails(text))
    const base = stats(first)
    let cur = first
    for (let n = 0; n < 5; n++) {
      const next = newTrails()
      restoreTrails(next, decodeTrails(text))
      const again = encodeTrails(next)
      expect(again).toBe(text)
      expect(stats(next)).toEqual(base)
      text = again
      cur = next
    }
    expect(cur.chunks.size).toBe(first.chunks.size)
  })
  it('a lowered chunk limit keeps the newest saved chunks instead of dropping all', () => {
    const t = newTrails()
    for (let i = 0; i < 6; i++) putChunk(t, i, 0, flat(136), i)
    const text = encodeTrails(t, 6)
    const back = decodeTrails(text, 2)
    expect(back.map((c) => c.cx).sort()).toEqual([4, 5])
  })
  it('encodes an unchanged chunk once (cached by version)', () => {
    const t = newTrails()
    putChunk(t, 0, 0, flat(136))
    const a = JSON.parse(encodeTrails(t)).chunks[0].d
    const b = JSON.parse(encodeTrails(t)).chunks[0].d
    expect(b).toBe(a)
  })
})
