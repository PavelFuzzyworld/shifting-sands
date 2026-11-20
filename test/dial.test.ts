import { describe, expect, it } from 'vitest'
import { DIRS, dialAt, dialProblems, dialRects, heldDir, holdOff, newDial, stepDial, type DialChoice, type Dir } from '../src/sim/dial.ts'
import { TUNING } from '../src/sim/tuning.ts'

const DT = 1 / 60
const choices: DialChoice[] = [{ id: 'u', label: 'U', dir: 'up', enabled: true }, { id: 'l', label: 'L', dir: 'left', enabled: false, note: 'no' }, { id: 'r', label: 'R', dir: 'right', enabled: true }]
/** Holds `dir` for `seconds`, returns what the steps reported. */
function hold(s: ReturnType<typeof newDial>, dir: Dir | undefined, seconds: number, cs = choices) {
  const out = []
  for (let t = 0; t < seconds - 1e-9; t += DT) out.push(stepDial(s, dir, DT, cs))
  return out
}
const fresh = () => { const s = newDial(); stepDial(s, undefined, DT, choices); return s } // (released: not latched)

describe('the dial hold (Q471)', () => {
  it('holding a direction fills the ring over TUNING.dial.hold seconds, then picks once', () => {
    const s = fresh(), r = hold(s, 'up', TUNING.dial.hold + 0.1)
    const picks = r.filter((x) => x.picked)
    expect(picks).toHaveLength(1); expect(picks[0]!.picked!.id).toBe('u')
    const half = hold(fresh(), 'up', TUNING.dial.hold / 2).at(-1)!
    expect(half.progress).toBeGreaterThan(0.4); expect(half.progress).toBeLessThan(0.6); expect(half.picked).toBeUndefined()
  })
  it('letting go early cancels: the ring empties and starts again', () => {
    const s = fresh()
    expect(hold(s, 'up', 0.4).some((x) => x.picked)).toBe(false)
    expect(stepDial(s, undefined, DT, choices).progress).toBe(0)
    const again = hold(s, 'up', 0.3).at(-1)!
    expect(again.progress).toBeLessThan(0.55) // (from zero, not from the 0.4 s before)
    expect(hold(s, 'up', TUNING.dial.hold).some((x) => x.picked)).toBe(true)
  })
  it('changing direction mid-hold restarts the count on the new one', () => {
    const s = fresh()
    hold(s, 'up', 0.5)
    const r = hold(s, 'right', 0.2).at(-1)!
    expect(r.dir).toBe('right'); expect(r.progress).toBeLessThan(0.4)
    expect(hold(s, 'right', TUNING.dial.hold).find((x) => x.picked)!.picked!.id).toBe('r')
  })
  it('after a pick the dial is latched until everything is released (one hold picks once; no pick at once on the next screen)', () => {
    const s = fresh()
    expect(hold(s, 'up', TUNING.dial.hold + 0.05).filter((x) => x.picked)).toHaveLength(1)
    expect(hold(s, 'up', 3).some((x) => x.picked)).toBe(false) // (still held)
    expect(hold(s, 'right', 3).some((x) => x.picked)).toBe(false) // (still latched: a direction change does not unlatch)
    stepDial(s, undefined, DT, choices) // released
    expect(hold(s, 'right', TUNING.dial.hold + 0.05).some((x) => x.picked)).toBe(true)
  })
  it('a greyed choice refuses ONCE per hold and never fills', () => {
    const s = fresh(), r = hold(s, 'left', 2)
    expect(r.filter((x) => x.refused)).toHaveLength(1); expect(r.some((x) => x.picked)).toBe(false); expect(Math.max(...r.map((x) => x.progress))).toBe(0)
    stepDial(s, undefined, DT, choices)
    expect(hold(s, 'left', 0.2).filter((x) => x.refused)).toHaveLength(1) // (a new hold refuses again)
  })
  it('a direction with no choice does nothing', () => {
    const r = hold(fresh(), 'down', 2)
    expect(r.every((x) => !x.picked && !x.refused && x.progress === 0)).toBe(true)
  })
  it('holdOff (the dial is not on screen) latches a direction already held until it is released', () => {
    const s = fresh(); holdOff(s)
    expect(hold(s, 'up', 2).some((x) => x.picked)).toBe(false)
    stepDial(s, undefined, DT, choices)
    expect(hold(s, 'up', TUNING.dial.hold + 0.05).some((x) => x.picked)).toBe(true)
  })
})

describe('which direction counts (Q471)', () => {
  const down = (...d: Dir[]) => ({ up: d.includes('up'), down: d.includes('down'), left: d.includes('left'), right: d.includes('right') })
  it('the latest pressed wins; else the one already held; else the first in up / left / right / down order; none when nothing is down', () => {
    expect(heldDir(down('up', 'left'), ['left'], 'up')).toBe('left')
    expect(heldDir(down('up', 'left'), ['up', 'left'], undefined)).toBe('left')
    expect(heldDir(down('up', 'left'), [], 'left')).toBe('left')
    expect(heldDir(down('right', 'down'), [], undefined)).toBe('right')
    expect(heldDir(down('up'), [], 'left')).toBe('up') // (the held one was let go)
    expect(heldDir(down(), [], 'up')).toBeUndefined()
  })
})

describe('dial validation and hit areas', () => {
  it('at most four choices, one per direction, unique ids', () => {
    expect(dialProblems(choices)).toEqual([])
    expect(dialProblems([...choices, { id: 'x', label: 'X', dir: 'up', enabled: true }])).toContain('two choices share a direction')
    expect(dialProblems([...choices, { id: 'd', label: 'D', dir: 'down', enabled: true }, { id: 'z', label: 'Z', dir: 'down', enabled: true }])).toContain('5 choices')
  })
  it('dialRects puts up on top, left and right in the middle row, down at the bottom, and dialAt finds each', () => {
    const slot = (i: number) => ({ x: 100, y: 50 + i * 50, w: 400, h: 50 }), r = dialRects([slot(0), slot(1), slot(2)])
    for (const d of DIRS) expect(dialAt(r, r[d].x + r[d].w / 2, r[d].y + r[d].h / 2)).toBe(d)
    expect(r.left.y).toBe(r.right.y); expect(r.left.x + r.left.w).toBeLessThan(r.right.x)
    expect(dialAt(r, 10, 10)).toBeUndefined()
  })
})
