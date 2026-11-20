// Q474: the two-press toss of timber from the ship's book (src/sim/toss.ts) and where the log lands (src/sim/logs.ts tossSpot with a `free` check).
import { describe, expect, it } from 'vitest'
import { tossOne, tossStep, type TossEvent } from '../src/sim/toss.ts'
import { tossSpot, type Log } from '../src/sim/logs.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('the toss question (two presses)', () => {
  it('the first choose asks, the second tosses ONE load and closes the question', () => {
    const a = tossStep(false, 'choose')
    expect(a).toEqual({ ask: true, toss: false, closeBook: false })
    expect(tossStep(a.ask, 'choose')).toEqual({ ask: false, toss: true, closeBook: false })
  })
  it('anything else withdraws the question and never tosses: moving, another tab, choosing another row, a tap on a greyed row, closing', () => {
    for (const ev of ['move', 'tab', 'chooseOther', 'greyTap', 'close'] as TossEvent[]) expect(tossStep(true, ev), ev).toEqual({ ask: false, toss: false, closeBook: false })
  })
  it('back: with the question open it only withdraws it; with none open it closes the book', () => {
    expect(tossStep(true, 'back')).toEqual({ ask: false, toss: false, closeBook: false })
    expect(tossStep(false, 'back')).toEqual({ ask: false, toss: false, closeBook: true })
  })
  it('a full sequence: ask, cancel, ask, toss: exactly one load goes, exactly one log drops', () => {
    const hold = { timber: 3 }, logs: Log[] = []
    let ask = false, tossed = 0
    for (const ev of ['choose', 'back', 'choose', 'choose'] as TossEvent[]) {
      const r = tossStep(ask, ev); ask = r.ask
      if (r.toss && tossOne(hold, logs, { x: 0, z: 0, heading: 0 }, 3)) tossed++
    }
    expect(tossed).toBe(1)
    expect(hold.timber).toBe(2)
    expect(logs).toHaveLength(1)
  })
})

describe('tossOne', () => {
  it('removes one load and drops one log behind the ship; nothing aboard: nothing happens', () => {
    const hold = { timber: 1 }, logs: Log[] = []
    expect(tossOne(hold, logs, { x: 10, z: 20, heading: 0 }, 3)).toBe(true)
    expect(hold.timber).toBe(0)
    expect(logs).toHaveLength(1)
    expect(logs[0]!.z).toBeGreaterThan(20) // heading 0 faces -z: behind is +z
    expect(tossOne(hold, logs, { x: 10, z: 20, heading: 0 }, 3)).toBe(false)
    expect(logs).toHaveLength(1)
  })
})

describe('tossSpot with obstacles', () => {
  const d = Math.max(3, TUNING.logs.reach) + 2
  it('straight behind when free', () => {
    const p = tossSpot(0, 0, 0, 3, () => true)
    expect(p.x).toBeCloseTo(0, 6); expect(p.z).toBeCloseTo(d, 6)
  })
  it('a blocked spot behind: the next free one (behind to a side), still the same distance from the ship', () => {
    const blocked = (x: number, z: number): boolean => Math.hypot(x - 0, z - d) < 1.5 // a rock right behind
    const p = tossSpot(0, 0, 0, 3, (x, z) => !blocked(x, z))
    expect(blocked(p.x, p.z)).toBe(false)
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(d, 6)
    expect(p.z).toBeGreaterThan(0) // still behind, not ahead
  })
  it('nothing free (hemmed in, on the rim): the log lies where the ship is', () => {
    expect(tossSpot(5, 7, 1.2, 3, () => false)).toEqual({ x: 5, z: 7 })
  })
  it('a world edge behind: the spot is skipped for one that is inside the edge', () => {
    const edge = 100, inside = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < edge
    const p = tossSpot(0, edge - 2, 0, 3, inside) // heading 0: behind is +z, over the edge
    expect(inside(p.x, p.z)).toBe(true)
  })
})
