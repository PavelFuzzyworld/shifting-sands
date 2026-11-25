import { describe, expect, it } from 'vitest'
import { decide, type Ctl, type Frame } from '../src/input/controlMode.ts'
import { adjustArrows, adjustAt, heldValueInset, villageListRects, type VillageInfo } from '../src/sim/villageMenu.ts'
import { visitSpec } from '../src/sim/visit.ts'

const menuFrame = (pressed: Ctl[]): Frame => ({ dock: 'menu', mapOpen: false, paused: false, held: new Set(), pressed: new Set(pressed), throttle: 0, brake: 0 }) as Frame

describe('village menu value rows (Q380)', () => {
  it('left / right reach the village menu as adjust', () => {
    expect(decide(menuFrame(['menuRight'])).dockMenu.adjust).toBe(1)
    expect(decide(menuFrame(['menuLeft'])).dockMenu.adjust).toBe(-1)
    expect(decide(menuFrame([])).dockMenu.adjust).toBe(0)
  })
  it('Q591: the sail logo screen\'s Emblem and Colour are value rows (instant), its Back row is a press (Q679)', () => {
    const info: VillageInfo = { name: 'X', slot: 0, slots: 3, people: 10, lost: 0, home: 0, trading: true, aboardHere: 0, logo: { icon: 'star', colour: 'teal', editing: true } }
    const m = visitSpec('logo', info, 4)
    expect(m.rows.map((r) => [r.id, !!r.value, !!r.back])).toEqual([['logoIcon', true, false], ['logoColour', true, false], ['back', false, true]])
    expect(m.choose).toBe('press'); expect(m.rows.find((r) => r.back)!.choose).toBe('press'); expect(m.circle).toBe('none') // (Pavel 2026-11-22: no Circle Done; Q679: Back is a press)
  })
  it('the arrows sit at the row\'s right end, left before right; a tap finds them, the rest of the row is neither', () => {
    const slot = { x: 100, y: 0, w: 400, h: 40 }, a = adjustArrows(slot)
    expect(a.l.x).toBeLessThan(a.r.x)
    expect(a.r.x + a.r.w).toBeLessThanOrEqual(slot.x + slot.w)
    expect(adjustAt(slot, a.l.x + a.l.w / 2)).toBe(-1)
    expect(adjustAt(slot, a.r.x + a.r.w / 2)).toBe(1)
    expect(adjustAt(slot, 150)).toBe(0)
  })
  it('Q670: on a short desktop window (the panel shrunk) a held value row\'s drawn arrows are where the click finds them: the hit test scales the inset by the fit (the old scale-1 inset missed part of them)', () => {
    const r = villageListRects(1280, 420, false, 1, false, undefined, [], 7), fit = r.fit ?? 1, slot = r.rows[0]!
    expect(fit).toBeLessThan(1)
    const drawn = adjustArrows(slot, heldValueInset(slot, 1 * fit)) // (src/ui/holdList.ts draws with s = scale x fit)
    const hitNow = heldValueInset(slot, 1 * (r.fit ?? 1)), hitOld = heldValueInset(slot, 1) // (src/main.ts runMenu: scale x rects.fit; before Q670: scale only)
    let oldMissed = 0
    for (const a of [drawn.l, drawn.r]) for (let x = a.x + 0.25; x < a.x + a.w; x += 0.25) { // (grow 0: the exact squares)
      const want = a === drawn.l ? -1 : 1
      expect(adjustAt(slot, x, 0, hitNow), `x ${x}`).toBe(want)
      if (adjustAt(slot, x, 0, hitOld) !== want) oldMissed++
    }
    expect(oldMissed).toBeGreaterThan(0)
  })
})
