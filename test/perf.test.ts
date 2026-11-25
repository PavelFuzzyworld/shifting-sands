// The performance monitor core (Q294, src/sim/perf.ts) on synthetic 60 Hz traces: a frame is fed at the time the previous one took (dt ms later).
import { afterEach, describe, expect, it } from 'vitest'
import { feed, likelyCause, newPerf, setMode, snapshot, windowStats } from '../src/sim/perf.ts'
import type { FrameCtx, FrameSample, PerfEvent, PerfState, Phase } from '../src/sim/perf.ts'
import { LADDER } from '../src/sim/quality.ts'
import { TUNING } from '../src/sim/tuning.ts'

const P0 = { ...TUNING.perf }
afterEach(() => { Object.assign(TUNING.perf, P0) })

const BUDGET = 16.7
const ctx = (o: Partial<FrameCtx> = {}): FrameCtx => ({ key: 'dunes/day', chunks: 49, propTiles: 30, chars: 10, lights: 4, torches: 4, particles: 100, ships: 5, draws: 500, remesh: 0, ...o })
interface Spec { dt: number; cpu: number; gpu?: number; ctx?: Partial<FrameCtx>; phases?: Partial<Record<Phase, number>>; measured?: boolean }
interface Ev { t: number; ev: PerfEvent }
const mk = (mode: 'auto' | 'high' | 'medium' | 'low' = 'auto', level = 0, budget = BUDGET, failed: Record<number, number> = {}): PerfState => newPerf({ budgetMs: budget, mode, level, failed })

/** Feeds `seconds` of frames from `from`; returns the events and the time reached. */
function run(s: PerfState, from: number, seconds: number, spec: (t: number) => Spec, stopOn?: PerfEvent['kind']): { t: number; events: Ev[] } {
  const events: Ev[] = []
  let t = from
  while (t < from + seconds) {
    const x = spec(t)
    const f: FrameSample = { t, dt: x.dt, cpu: x.cpu, phases: x.phases ?? {}, gpu: x.gpu, ctx: ctx(x.ctx), measured: x.measured ?? true }
    const ev = feed(s, f)
    if (ev) events.push({ t, ev })
    t += x.dt / 1000
    if (ev && ev.kind === stopOn) break
  }
  return { t, events }
}
const steady = (): Spec => ({ dt: BUDGET, cpu: 6 })
const slow = (): Spec => ({ dt: 30, cpu: 28 })
const good = (): Spec => ({ dt: BUDGET, cpu: 5 })
const levels = (e: Ev[]): PerfEvent[] => e.map((x) => x.ev).filter((x) => x.kind !== 'reportReady')

describe('perf: the controller', () => {
  it('steady 16.7 ms frames on a 16.7 ms budget make no events at all', () => {
    const s = mk()
    expect(run(s, 0, 90, steady).events).toEqual([])
    expect(s.level).toBe(0)
  })
  it('one 200 ms spike does not step down', () => {
    const s = mk()
    const r = run(s, 0, 15, (t) => (t > 12 && t < 12.02 ? { dt: 200, cpu: 190 } : steady()))
    expect(r.events).toEqual([])
    expect(windowStats(s).long).toBeGreaterThanOrEqual(1)
  })
  it('sustained 30 ms: steps down after about 3 s of measuring, then again no faster than the cooldown', () => {
    const s = mk()
    const { events } = run(s, 0, 40, slow)
    const downs = events.filter((e) => e.ev.kind === 'down')
    expect(downs.length).toBeGreaterThanOrEqual(3)
    expect(downs[0]!.t).toBeGreaterThanOrEqual(TUNING.perf.warmup + 2) // the warm-up is not measured
    expect(downs[0]!.t).toBeLessThanOrEqual(6.5)
    expect(downs[0]!.ev).toMatchObject({ kind: 'down', level: 1, reason: LADDER[0]!.name })
    for (let i = 1; i < downs.length; i++) {
      expect(downs[i]!.t - downs[i - 1]!.t).toBeGreaterThanOrEqual(TUNING.perf.cooldown - 0.05)
      expect((downs[i]!.ev as { level: number }).level).toBe(i + 1)
    }
    expect(s.level).toBe(downs.length)
  })
  it('stops at the bottom of the ladder', () => {
    const s = mk('auto', LADDER.length - 1)
    run(s, 0, 40, slow)
    expect(s.level).toBe(LADDER.length)
  })
  it('recovery: a trial step up only after 30 s of cheap CPU; slow again within 10 s reverts it and bars that level with a doubling backoff', () => {
    const s = mk('auto', 3)
    const a = run(s, 0, 29, good)
    expect(a.events).toEqual([]) // not yet
    const b = run(s, a.t, 10, good, 'up')
    const up = b.events.find((e) => e.ev.kind === 'up')!
    expect(up.ev).toMatchObject({ kind: 'up', level: 2 })
    expect(up.t).toBeGreaterThanOrEqual(30)
    const c = run(s, b.t, 4.8, slow)
    const rev = c.events.find((e) => e.ev.kind === 'revert')!
    expect(rev).toBeDefined()
    expect(rev.t - up.t).toBeLessThanOrEqual(TUNING.perf.trialSeconds)
    expect(rev.ev).toMatchObject({ kind: 'revert', level: 3 })
    // good again: no new trial before the 120 s backoff has run out
    const d = run(s, c.t, 300, good, 'up')
    const up2 = d.events.find((e) => e.ev.kind === 'up')!
    expect(up2).toBeDefined()
    expect(up2.t - rev.t).toBeGreaterThanOrEqual(TUNING.perf.backoffBase - 0.1)
    expect(up2.t - rev.t).toBeLessThan(TUNING.perf.backoffBase + 10)
    // fail again: the bar doubles
    const e = run(s, d.t, 4.8, slow)
    const rev2 = e.events.find((x) => x.ev.kind === 'revert')!
    expect(rev2).toBeDefined()
    expect(snapshot(s).failed[2]).toBeGreaterThan(TUNING.perf.backoffBase * 2 - 20)
    expect(snapshot(s).failed[2]).toBeLessThanOrEqual(TUNING.perf.backoffBase * 2)
  })
  it('a saved bar (failed) keeps the level from being tried again until it runs out', () => {
    const s = mk('auto', 2, BUDGET, { 1: 60 })
    const r = run(s, 0, 50, good)
    expect(r.events).toEqual([])
    const r2 = run(s, r.t, 40, good)
    expect(r2.events.find((e) => e.ev.kind === 'up')).toBeDefined()
  })
  it('flapping: after three up/down pairs within 300 s the level is frozen for the session', () => {
    Object.assign(TUNING.perf, { upSeconds: 8, backoffBase: 1, backoffMax: 2 })
    const s = mk('auto', 4)
    let t = 0
    const evs: Ev[] = []
    for (let i = 0; i < 6; i++) {
      const a = run(s, t, 13, good); t = a.t; evs.push(...a.events)
      const b = run(s, t, 9, slow); t = b.t; evs.push(...b.events)
    }
    expect(snapshot(s).frozen).toBe(true)
    const nEvents = evs.length
    const frozenAt = s.level
    const more = run(s, t, 120, (x) => (Math.floor(x / 15) % 2 === 0 ? good() : slow()))
    expect(more.events.filter((e) => e.ev.kind !== 'reportReady')).toEqual([])
    expect(s.level).toBe(frozenAt)
    expect(nEvents).toBeGreaterThanOrEqual(6)
  })
  it.each(['high', 'medium', 'low'] as const)('fixed mode %s measures but never changes the level', (mode) => {
    const s = mk(mode, mode === 'high' ? 0 : mode === 'medium' ? 5 : LADDER.length)
    const lv = s.level
    const r = run(s, 0, 60, slow)
    expect(levels(r.events)).toEqual([])
    expect(s.level).toBe(lv)
    expect(windowStats(s).n).toBeGreaterThan(100)
    // and in a fixed mode CPU-cheap frames never raise it either
    run(s, r.t, 60, good)
    expect(s.level).toBe(lv)
  })
  it('setMode restarts the warm-up and the cooldown', () => {
    const s = mk('high')
    const r = run(s, 0, 10, slow)
    setMode(s, 'auto', 0, r.t)
    const r2 = run(s, r.t, 8, slow)
    expect(levels(r2.events)[0]).toBeDefined()
    expect(r2.events[0]!.t - r.t).toBeGreaterThanOrEqual(TUNING.perf.cooldown)
  })
  it('paused / hidden / loading samples (measured false) are ignored, and a frame over 250 ms counts as long but decides nothing', () => {
    const s = mk()
    const r = run(s, 0, 30, () => ({ dt: 100, cpu: 90, measured: false }))
    expect(r.events).toEqual([])
    expect(windowStats(s).n).toBe(0)
    const r2 = run(s, r.t, 20, (t) => (Math.floor(t * 2) % 2 === 0 ? { dt: 400, cpu: 20 } : steady()))
    expect(levels(r2.events)).toEqual([])
    expect(windowStats(s).long).toBeGreaterThan(5)
    expect(snapshot(s).overall.long).toBeGreaterThan(5)
  })
})

describe('perf: the likely cause', () => {
  it('names the lever whose step made the frames at least 20% faster (AO off) with high confidence', () => {
    const s = mk()
    // level 0: 30 ms, level 1 (pixel ratio cap): 29 ms (nothing), level 2 (AO off): 20 ms (-33 %)
    const r = run(s, 0, 25, () => { const dt = s.level >= 2 ? 20 : s.level === 1 ? 29 : 30; return { dt, cpu: dt * 0.6 } })
    expect(s.level).toBe(2)
    expect(r.events.filter((e) => e.ev.kind === 'down').length).toBe(2)
    const c = likelyCause(s)!
    expect(c.confidence).toBe('high')
    expect(c.text).toContain('AO off')
    expect(c.text).toMatch(/\(-\d+\.\d ms\)/)
    expect(snapshot(s).history[1]).toMatchObject({ level: 2, before: 29, after: 20 })
  })
  it('low CPU with slow frames and no GPU timer: GPU / pixel-bound; with a GPU timer: GPU-bound, high', () => {
    const a = mk('high')
    run(a, 0, 40, () => ({ dt: 30, cpu: 5 }))
    expect(likelyCause(a)).toMatchObject({ confidence: 'medium' })
    expect(likelyCause(a)!.text).toContain('GPU / pixel-bound')
    const b = mk('high')
    run(b, 0, 40, () => ({ dt: 30, cpu: 5, gpu: 27 }))
    expect(likelyCause(b)).toMatchObject({ confidence: 'high' })
    expect(likelyCause(b)!.text).toContain('GPU-bound')
  })
  it('a CPU-bound slow stretch says so', () => {
    const s = mk('high')
    run(s, 0, 40, () => ({ dt: 30, cpu: 28 }))
    expect(likelyCause(s)!.text).toContain('CPU-bound')
  })
  it('the phase that is bigger on the slow frames is named when it explains the CPU difference', () => {
    const s = mk('high')
    let i = 0
    run(s, 0, 40, () => (++i % 4 === 0
      ? { dt: 40, cpu: 20, phases: { chunks: 15, draw3d: 3, ship: 1 } }
      : { dt: BUDGET, cpu: 6, phases: { chunks: 1, draw3d: 3, ship: 1 } }))
    expect(likelyCause(s)!.text).toContain('chunks phase')
  })
  it('frame time that follows the number of characters names characters (and the report becomes ready once)', () => {
    const s = mk('high')
    const chars = (t: number): number => Math.round(12 + 12 * Math.sin(t * 2 * Math.PI / 25))
    const r = run(s, 0, 130, (t) => { const n = chars(t), dt = 14 + 0.7 * n + (Math.round(t * 997) % 3) * 0.2; return { dt, cpu: dt * 0.6, ctx: { chars: n } } })
    const c = likelyCause(s)!
    expect(c.text).toContain('characters')
    expect(c.confidence).toBe('medium')
    expect(r.events.filter((e) => e.ev.kind === 'reportReady').length).toBe(1)
  })
  it('no report and no cause while the frames are fine', () => {
    const s = mk('high')
    const r = run(s, 0, 120, steady)
    expect(r.events).toEqual([])
    expect(likelyCause(s)).toBeNull()
  })
})

describe('perf: contexts and snapshot', () => {
  it('keeps at most 12 context keys (the oldest merge into "other") and snapshots as plain JSON', () => {
    const s = mk('high')
    run(s, 0, 40, (t) => ({ dt: 20, cpu: 8, ctx: { key: `k${Math.floor(t / 2)}` } }))
    const snap = snapshot(s)
    expect(snap.contexts.length).toBeLessThanOrEqual(13)
    expect(snap.contexts.some((c) => c.key === 'other')).toBe(true)
    expect(snap.contexts.find((c) => c.key === 'k19')!.p50).toBeGreaterThan(17)
    expect(snap.contexts.find((c) => c.key === 'k19')!.p50).toBeLessThan(23)
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap)
    expect(snap.overall.n).toBeGreaterThan(1000)
  })
})

describe('perf: history read back from the save', () => {
  it('earlier changes keep feeding the snapshot, marked as an earlier session, and are not resolved against this session', () => {
    const h = { t: 50, kind: 'down' as const, level: 2, reason: 'AO off', before: 40, after: 25 }
    const s = newPerf({ budgetMs: 16.7, mode: 'auto', level: 2, failed: { 1: 90 }, history: [h] })
    const sn = snapshot(s)
    expect(sn.history).toHaveLength(1)
    expect(sn.history[0]!.t).toBeLessThan(0)
    expect(sn.history[0]).toMatchObject({ level: 2, reason: 'AO off', before: 40, after: 25 })
    expect(newPerf({ budgetMs: 16.7, mode: 'auto', level: 0, failed: {} }).history).toEqual([])
  })
})
