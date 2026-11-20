import { describe, expect, it } from 'vitest'
import { decide, type Ctl, type Frame } from '../src/input/controlMode.ts'
import { adjustArrows, adjustAt, logoRows } from '../src/sim/villageMenu.ts'

const menuFrame = (pressed: Ctl[]): Frame => ({ dock: 'menu', mapOpen: false, paused: false, held: new Set(), pressed: new Set(pressed), throttle: 0, brake: 0 }) as Frame

describe('village menu value rows (Q380)', () => {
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
})
