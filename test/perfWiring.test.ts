// The pure parts of wiring the quality levers and the monitor into the game (Q294 slice B): pixel ratio, toast text, the saved level, the prop load cap.
import { describe, expect, it } from 'vitest'
import { LADDER, capsFor, pixelRatioFor, qualityToast } from '../src/sim/quality.ts'
import { decodePerfSave, encodePerfSave } from '../src/sim/perfSave.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('pixel ratio and toasts', () => {
  it('no cap keeps the base ratio, a cap only ever lowers it', () => {
    expect(pixelRatioFor(1, Infinity)).toBe(1)
    expect(pixelRatioFor(3, Infinity)).toBe(3)
    expect(pixelRatioFor(3, 2)).toBe(2)
    expect(pixelRatioFor(1, 2)).toBe(1) // the engine's default 1 is already under every cap
    expect(pixelRatioFor(3, 1.5)).toBe(1.5)
    expect(pixelRatioFor(3, 0)).toBe(0.5) // never a degenerate canvas
  })
  it('the ladder\'s pixel ratio steps lower the cap, level 0 has none', () => {
    expect(capsFor(0).dprMax).toBe(Infinity)
    expect(capsFor(1).dprMax).toBe(2)
    expect(capsFor(LADDER.length).dprMax).toBe(1)
  })
  it('toast texts', () => {
    expect(qualityToast({ kind: 'down', reason: 'AO off' })).toBe('Quality lowered: AO off')
    expect(qualityToast({ kind: 'revert', reason: 'AO off (trial reverted)' })).toBe('Quality lowered: AO off (trial reverted)')
    expect(qualityToast({ kind: 'up', reason: 'AO off restored (trial)' })).toBe('Quality raised')
  })
})

describe('saved quality (shift.perf.v1)', () => {
  const entry = { t: 12, kind: 'down' as const, level: 2, reason: 'AO off', before: 40, after: 25 }
  it('round-trips the level, the barred levels and the history', () => {
    const s = { level: 3, failed: { 2: 90 }, history: [entry] }
    expect(decodePerfSave(encodePerfSave(s))).toEqual(s)
  })
  it('keeps only the last 20 history entries', () => {
    const s = { level: 1, failed: {}, history: Array.from({ length: 30 }, (_, i) => ({ ...entry, t: i })) }
    const d = decodePerfSave(encodePerfSave(s))!
    expect(d.history).toHaveLength(20)
    expect(d.history[0]!.t).toBe(10)
  })
  it('anything malformed or out of range is a fresh start', () => {
    expect(decodePerfSave(null)).toBeUndefined()
    expect(decodePerfSave('not json')).toBeUndefined()
    expect(decodePerfSave('{"level":-1}')).toBeUndefined()
    expect(decodePerfSave(`{"level":${LADDER.length + 1}}`)).toBeUndefined()
    expect(decodePerfSave('{"level":1.5}')).toBeUndefined()
    expect(decodePerfSave('{"level":2,"failed":{"1":-5,"x":3,"2":60},"history":[1,{"t":1}]}')).toEqual({ level: 2, failed: { 2: 60 }, history: [] })
  })
})

describe('prop load cap', () => {
  const tileCount = (cap?: number): number => {
    const st = newPropStream(1, [])
    updatePropStream(st, 0, 0, Infinity, undefined, cap)
    return st.tiles.size
  }
  it('a smaller cap builds fewer tiles, and no cap is today\'s behaviour', () => {
    expect(tileCount(Infinity)).toBe(tileCount())
    expect(tileCount(150)).toBeLessThan(tileCount())
    expect(tileCount(TUNING.props.loadRange)).toBe(tileCount())
  })
  it('tiles beyond the shortened range are released as the ship moves, sooner than at full range', () => {
    const st = newPropStream(1, [])
    updatePropStream(st, 0, 0, Infinity)
    const full = st.tiles.size
    const r = updatePropStream(st, 0, 0, Infinity, undefined, 150)
    expect(r.released.length).toBeGreaterThan(0)
    expect(st.tiles.size).toBeLessThan(full)
  })
})
