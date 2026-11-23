import { describe, expect, it } from 'vitest'
import { firstOk, focusOnOpen, holdOff, holdShare, newHoldList, rowsProblems, stepFocus, stepHold, stepList, type HoldRow, type ListInput, type ListResult } from '../src/sim/holdList.ts'
import { TUNING } from '../src/sim/tuning.ts'

const N = TUNING.holdList.hold, DT = 1 / 60
const rows = (...flags: boolean[]): HoldRow[] => flags.map((enabled, i) => ({ id: `r${i}`, label: `Row ${i}`, enabled, desc: 'does a thing' }))
const idle: ListInput = { move: 0, hold: false }
/** Runs `ticks` steps of `inp` on a list that has been released first (so it is not latched), returns every result. */
const run = (s: ReturnType<typeof newHoldList>, r: readonly HoldRow[], inp: ListInput, secs: number): ListResult[] => Array.from({ length: Math.round(secs / DT) }, () => stepList(s, r, inp, DT))
const fresh = (): ReturnType<typeof newHoldList> => { const s = newHoldList(); stepList(s, rows(true), idle, DT); return s } // (released: unlatched)

describe('the hold (Q583)', () => {
  it('holding fills over TUNING.holdList.hold seconds, then picks the focused row once', () => {
    const s = fresh(), r = rows(true, true), out = run(s, r, { move: 0, hold: true }, N + 0.2)
    expect(out.filter((x) => x.kind === 'picked')).toHaveLength(1)
    expect((out.find((x) => x.kind === 'picked') as { row: HoldRow }).row.id).toBe('r0')
    const half = fresh(); run(half, r, { move: 0, hold: true }, N / 2)
    expect(holdShare(half, N)).toBeGreaterThan(0.4); expect(holdShare(half, N)).toBeLessThan(0.6)
  })
  it('letting go early cancels: the ring empties and a new hold starts from zero', () => {
    const s = fresh(), r = rows(true)
    run(s, r, { move: 0, hold: true }, N * 0.8)
    stepList(s, r, idle, DT); expect(holdShare(s, N)).toBe(0)
    expect(run(s, r, { move: 0, hold: true }, N * 0.5).some((x) => x.kind === 'picked')).toBe(false)
  })
  it('after a pick the list is latched until everything is released (one long hold picks once; the next screen does not pick at once)', () => {
    const s = fresh(), r = rows(true, true)
    expect(run(s, r, { move: 0, hold: true }, N * 3).filter((x) => x.kind === 'picked')).toHaveLength(1)
    expect(s.latch).toBe(true)
    stepList(s, r, idle, DT)
    expect(run(s, r, { move: 0, hold: true }, N + 0.1).some((x) => x.kind === 'picked')).toBe(true)
  })
  it('a new list starts latched, and holdOff latches it: a button already held does nothing until it is released', () => {
    const s = newHoldList(), r = rows(true)
    expect(s.latch).toBe(true)
    expect(run(s, r, { move: 0, hold: true }, N * 2).some((x) => x.kind === 'picked')).toBe(false)
    stepList(s, r, idle, DT)
    expect(run(s, r, { move: 0, hold: true }, N + 0.1).some((x) => x.kind === 'picked')).toBe(true)
    stepList(s, r, idle, DT); run(s, r, { move: 0, hold: true }, N * 0.4)
    holdOff(s); expect(s.hold).toBe(0); expect(s.latch).toBe(true)
    expect(run(s, r, { move: 0, hold: true }, N * 2).some((x) => x.kind === 'picked')).toBe(false)
  })
  it('a greyed row refuses once per hold and never fills', () => {
    const s = fresh(), r = rows(false)
    const out = run(s, r, { move: 0, hold: true }, N * 2)
    expect(out.filter((x) => x.kind === 'refused')).toHaveLength(1); expect(out.some((x) => x.kind === 'picked')).toBe(false)
    expect(holdShare(s, N)).toBe(0)
    stepList(s, r, idle, DT)
    expect(run(s, r, { move: 0, hold: true }, DT * 3).filter((x) => x.kind === 'refused')).toHaveLength(1) // (a new hold: refused again)
  })
  it('stepHold on its own: not down unlatches, latched does nothing, !ok refuses', () => {
    const s = { hold: 0, latch: true }
    expect(stepHold(s, true, true, DT, N)).toBe('none'); expect(stepHold(s, false, true, DT, N)).toBe('none'); expect(s.latch).toBe(false)
    expect(stepHold(s, true, false, DT, N)).toBe('refused'); expect(s.latch).toBe(true)
  })
})

describe('the focus (Q583)', () => {
  it('stepFocus wraps, skips rows that cannot be chosen, and stays when none can', () => {
    const ok = (f: boolean[]) => (i: number) => f[i]!
    expect(stepFocus(3, 0, 1, ok([true, true, true]))).toBe(1)
    expect(stepFocus(3, 2, 1, ok([true, true, true]))).toBe(0) // (wraps down)
    expect(stepFocus(3, 0, -1, ok([true, true, true]))).toBe(2) // (wraps up)
    expect(stepFocus(3, 0, 1, ok([true, false, true]))).toBe(2) // (skips the greyed one)
    expect(stepFocus(3, 1, 1, ok([false, true, false]))).toBe(1) // (nothing else: stays)
    expect(stepFocus(3, 1, 1, ok([false, false, false]))).toBe(1)
  })
  it('move steps the focus through stepList, skipping greyed rows, and restarts the fill', () => {
    const s = fresh(), r = rows(true, false, true)
    run(s, r, { move: 0, hold: true }, N * 0.5)
    expect(holdShare(s, N)).toBeGreaterThan(0)
    const m = stepList(s, r, { move: 1, hold: true }, DT)
    expect(s.focus).toBe(2); expect(m).toMatchObject({ kind: 'none', moved: true }); expect(s.hold).toBeCloseTo(DT) // (the fill restarted: this tick's step is the first)
  })
  it('a press on an enabled row focuses it and, with the pointer held there, the same tick counts', () => {
    const s = fresh(), r = rows(true, true, true)
    const m = stepList(s, r, { move: 0, hold: false, press: 2, pointerRow: 2 }, DT)
    expect(s.focus).toBe(2); expect(m.moved).toBe(true); expect(s.hold).toBeCloseTo(DT)
    const out = run(s, r, { move: 0, hold: false, pointerRow: 2 }, N)
    expect((out.find((x) => x.kind === 'picked') as { row: HoldRow }).row.id).toBe('r2')
  })
  it('a pointer that slides off the row stops the hold (its fill is lost)', () => {
    const s = fresh(), r = rows(true, true)
    stepList(s, r, { move: 0, hold: false, press: 1, pointerRow: 1 }, DT); run(s, r, { move: 0, hold: false, pointerRow: 1 }, N * 0.5)
    stepList(s, r, { move: 0, hold: false, pointerRow: -1 }, DT); expect(s.hold).toBe(0)
  })
  it('a press on a greyed row refuses once and does not move the focus; the hold needs a new press', () => {
    const s = fresh(), r = rows(true, false)
    const a = stepList(s, r, { move: 0, hold: false, press: 1, pointerRow: 1 }, DT)
    expect(a).toMatchObject({ kind: 'refused' }); expect(s.focus).toBe(0)
    expect(run(s, r, { move: 0, hold: false, pointerRow: 1 }, N).some((x) => x.kind === 'refused' || x.kind === 'picked')).toBe(false)
  })
  it('the focus is kept valid when the rows change under it (fewer rows, or the focused row greyed)', () => {
    const s = fresh(); s.focus = 2
    stepList(s, rows(true), idle, DT); expect(s.focus).toBe(0)
    s.focus = 1; stepList(s, rows(true, false, true), idle, DT); expect(s.focus).toBe(0)
    expect(stepList(s, [], idle, DT)).toMatchObject({ kind: 'none' })
  })
  it('focusOnOpen: the category just left, else the first row that can be chosen, else the first', () => {
    const r = [{ id: 'mayor', enabled: true }, { id: 'harbour', enabled: true }, { id: 'inn', enabled: false }]
    expect(focusOnOpen(r)).toBe(0); expect(focusOnOpen(r, 'harbour')).toBe(1); expect(focusOnOpen(r, 'inn')).toBe(0); expect(focusOnOpen(r, 'top')).toBe(0)
    expect(focusOnOpen([{ id: 'a', enabled: false }, { id: 'b', enabled: true }])).toBe(1); expect(focusOnOpen([{ id: 'a', enabled: false }])).toBe(0)
    expect(firstOk([{ enabled: false }])).toBe(-1)
  })
})

describe('stepList per-row hold time (Q591)', () => {
  it('a row whose need is 0 is chosen the tick the button goes down; the others still need the hold', () => {
    const s = fresh(), r = rows(true, true), need = (row: HoldRow) => (row.id === 'r0' ? 0 : N)
    expect(stepList(s, r, { move: 0, hold: true }, DT, need).kind).toBe('picked')
    stepList(s, r, { move: 1, hold: false }, DT, need)
    expect(stepList(s, r, { move: 0, hold: true }, DT, need).kind).toBe('none')
  })
})

describe('rowsProblems (Q583)', () => {
  it('flags too many rows, a shared id and a row without a name', () => {
    expect(rowsProblems(rows(true, true, true), 3)).toEqual([])
    expect(rowsProblems(rows(true, true, true, true), 3)[0]).toMatch(/4 rows/)
    expect(rowsProblems([{ id: 'a', label: 'A', enabled: true }, { id: 'a', label: 'B', enabled: true }], 3)).toContain('two rows share an id')
    expect(rowsProblems([{ id: 'a', label: '', enabled: true }], 3)).toContain('a row has no name')
  })
})
