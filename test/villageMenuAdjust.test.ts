import { describe, expect, it } from 'vitest'
import { decide, type Ctl, type Frame } from '../src/input/controlMode.ts'
import { adjustArrows, adjustAt, logoRows, timberCount, villageRows } from '../src/sim/villageMenu.ts'

const menuFrame = (pressed: Ctl[]): Frame => ({ dock: 'menu', mapOpen: false, paused: false, held: new Set(), pressed: new Set(pressed), throttle: 0, brake: 0 }) as Frame

describe('village menu value rows (Q380, Q382)', () => {
  it('left / right reach the village menu as adjust', () => {
    expect(decide(menuFrame(['menuRight'])).dockMenu.adjust).toBe(1)
    expect(decide(menuFrame(['menuLeft'])).dockMenu.adjust).toBe(-1)
    expect(decide(menuFrame([])).dockMenu.adjust).toBe(0)
  })
  it('the logo screen\'s Emblem and Colour are value rows, Done is not', () => {
    expect(logoRows({ icon: 'Anchor', colour: 'Red' }).map((r) => !!r.adjust)).toEqual([true, true, false])
  })
  it('the arrows sit at the row\'s right end, left before right; a tap finds them, the rest of the row is neither', () => {
    const slot = { x: 100, y: 0, w: 400, h: 40 }, a = adjustArrows(slot)
    expect(a.l.x).toBeLessThan(a.r.x)
    expect(a.r.x + a.r.w).toBeLessThanOrEqual(slot.x + slot.w)
    expect(adjustAt(slot, a.l.x + a.l.w / 2)).toBe(-1)
    expect(adjustAt(slot, a.r.x + a.r.w / 2)).toBe(1)
    expect(adjustAt(slot, 150)).toBe(0)
  })
  it('Load X timber: X is 1 by default, at most the room in the hold, at least 1', () => {
    expect(timberCount({ aboard: 0, cap: 2 })).toBe(1)
    expect(timberCount({ aboard: 0, cap: 2 }, 5)).toBe(2)
    expect(timberCount({ aboard: 1, cap: 2 }, 2)).toBe(1)
    expect(timberCount({ aboard: 0, cap: 2 }, 0)).toBe(1)
  })
  it('the Load row says how many it loads and has arrows only when more than one fits', () => {
    const base = { name: 'A', slot: 0, slots: 1, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0, landing: false }
    const row = (aboard: number, pick: number) => villageRows({ ...base, timberPick: pick, timber: { aboard, cap: 2, wanted: 1, asked: false } } as Parameters<typeof villageRows>[0]).find((r) => r.id === 'timber')!
    expect(row(0, 2)).toMatchObject({ label: 'Load 2 timber', enabled: true, adjust: true })
    expect(row(1, 2)).toMatchObject({ label: 'Load 1 timber', adjust: false })
  })
})
