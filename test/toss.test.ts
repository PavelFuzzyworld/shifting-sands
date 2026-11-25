// Q474: the toss of timber from the ship's book (Q591 slice 7: a HELD row) (src/sim/toss.ts) and where the log lands (src/sim/logs.ts tossSpot with a `free` check).
import { describe, expect, it } from 'vitest'
import { tossOne } from '../src/sim/toss.ts'
import { newMenu, stepMenu, type MenuSpec } from '../src/sim/menuList.ts'
import { BOOK_HOLD_ROWS } from '../src/sim/book.ts'
import { tossSpot, type Log } from '../src/sim/logs.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('the lumber row is HELD in the Logbook (Q591 slice 7, Pavel\'s answer 2)', () => {
  // The book's tab as main.ts bookSpecNow builds it: press rows, the lumber row `choose: 'hold'` (BOOK_HOLD_ROWS).
  const spec: MenuSpec = { id: 'book:inventory', choose: 'press', circle: 'back', rows: [{ id: 'timber', label: 'Lumber x3', enabled: true, choose: BOOK_HOLD_ROWS.has('timber') ? 'hold' : undefined }, { id: 'other', label: 'Other lot', enabled: true }] } // (Q696: no Close row; a second row keeps the fixture a list)
  const DT = 1 / 60
  it('a short press does nothing; holding Cross to the end tosses exactly one load (one long hold tosses once)', () => {
    const s = newMenu(spec), hold = { timber: 3 }, logs: Log[] = []
    stepMenu(s, spec, { move: 0, hold: false }, DT) // (a new menu is latched until Cross is up)
    let tossed = 0
    const run = (n: number, down: boolean): void => { for (let i = 0; i < n; i++) { const r = stepMenu(s, spec, { move: 0, hold: down }, DT); if (r.kind === 'picked' && r.row.id === 'timber' && tossOne(hold, logs, { x: 0, z: 0, heading: 0 }, 3)) tossed++ } }
    run(5, true); run(1, false) // (a tap: let go early, the ring empties)
    expect(tossed).toBe(0)
    run(Math.ceil(TUNING.holdList.hold / DT) * 3, true) // (held three times as long: still one)
    expect(tossed).toBe(1)
    expect(hold.timber).toBe(2)
    expect(logs).toHaveLength(1)
  })
  it('review fix: holding Cross on the lumber row, then moving (D-pad or the mouse) onto Close does NOT close the book until Cross is released and pressed again', () => {
    const s = newMenu(spec)
    stepMenu(s, spec, { move: 0, hold: false }, DT)
    for (let i = 0; i < 10; i++) stepMenu(s, spec, { move: 0, hold: true }, DT) // (the ring part full)
    expect(stepMenu(s, spec, { move: 1, hold: true }, DT).kind).toBe('none')
    expect(s.focus).toBe(1)
    expect(stepMenu(s, spec, { move: 0, hold: true }, DT).kind).toBe('none')
    stepMenu(s, spec, { move: -1, hold: true }, DT) // (back on the lumber row: the hold row fills again only after a release, it is latched)
    stepMenu(s, spec, { move: 0, hold: false }, DT)
    for (let i = 0; i < 10; i++) stepMenu(s, spec, { move: 0, hold: true }, DT)
    expect(stepMenu(s, spec, { move: 0, hold: true, hover: 1 }, DT).kind).toBe('none') // (the mouse moves onto Close while Cross is held)
    stepMenu(s, spec, { move: 0, hold: false }, DT)
    expect(stepMenu(s, spec, { move: 0, hold: true }, DT)).toMatchObject({ kind: 'picked', row: { id: 'other' } })
  })
  it('Close (a press row) is chosen the tick Cross goes down', () => {
    const s = newMenu(spec)
    stepMenu(s, spec, { move: 0, hold: false }, DT)
    stepMenu(s, spec, { move: 1, hold: false }, DT) // (the greyed Coins row is skipped)
    expect(stepMenu(s, spec, { move: 0, hold: true }, DT)).toMatchObject({ kind: 'picked', row: { id: 'other' } })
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
