import { describe, expect, it } from 'vitest'
import { menuSafe, touchLayout, type Rect } from '../src/input/touch.ts'
import { PORTRAIT_MIN_W, villageMenuLayout } from '../src/sim/villageMenu.ts'

const hit = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (r: Rect, w: number, h: number): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h

describe('speaker window layout (Q327)', () => {
  it('speaker=false is exactly the old layout (and the default)', () => {
    for (const [w, h, touch] of [[800, 330, true], [667, 375, true], [844, 390, true], [1280, 720, false], [1920, 1080, false], [700, 500, false]] as const) {
      const a = villageMenuLayout(w, h, 4, touch, 1), b = villageMenuLayout(w, h, 4, touch, 1, false)
      expect(b).toEqual(a); expect(a.portrait).toBeUndefined()
      expect(a.x).toBe((w - a.w) / 2) // centred alone, as before
    }
  })
  it('touch: the window sits left of the panel, inside the screen, under the top band, rows stay >= 44', () => {
    for (const [w, h] of [[800, 330], [667, 375], [844, 390]] as const) {
      const t = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), lay = villageMenuLayout(w, h, 4, true, 1, true), p = lay.portrait!
      const panel: Rect = { x: lay.x, y: lay.y, w: lay.w, h: lay.h }
      expect(p, `${w}x${h}`).toBeDefined()
      expect(lay.rowH).toBeGreaterThanOrEqual(44)
      expect(inside(p.win, w, h)).toBe(true); expect(inside(panel, w, h)).toBe(true)
      expect(hit(p.win, panel)).toBe(false)
      for (const b of Object.values(t.buttons)) { expect(hit(p.win, b), `${w}x${h} win`).toBe(false); expect(hit(panel, b), `${w}x${h} panel`).toBe(false) }
      expect(p.win.w).toBeGreaterThanOrEqual(150); expect(p.win.w).toBeLessThanOrEqual(210)
      for (const r of [p.image, p.plate]) expect(inside(r, p.win.x + p.win.w, p.win.y + p.win.h) && r.x >= p.win.x && r.y >= p.win.y).toBe(true)
      expect(hit(p.image, p.plate)).toBe(false)
      expect(p.image.w / p.image.h).toBeCloseTo(0.8, 5)
    }
  })
  it('desktop: window 232 + 12 + panel 520 centred, hidden below the minimum width', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080]] as const) {
      const lay = villageMenuLayout(w, h, 4, false, 1, true), p = lay.portrait!
      expect(p.win.w).toBe(232); expect(lay.x - (p.win.x + p.win.w)).toBe(12)
      expect(p.win.x + 232 + 12 + 520 + p.win.x).toBeCloseTo(w, 5)
      expect(inside(p.win, w, h)).toBe(true); expect(hit(p.win, { x: lay.x, y: lay.y, w: lay.w, h: lay.h })).toBe(false)
      expect(lay.rowH).toBe(48)
      expect(hit(p.image, p.plate)).toBe(false)
    }
    expect(villageMenuLayout(PORTRAIT_MIN_W - 1, 600, 4, false, 1, true).portrait).toBeUndefined()
    expect(villageMenuLayout(PORTRAIT_MIN_W - 1, 600, 4, false, 1, true).x).toBe((PORTRAIT_MIN_W - 1 - 520) / 2)
    expect(villageMenuLayout(PORTRAIT_MIN_W, 600, 4, false, 1, true).portrait).toBeDefined()
  })
  it('touch with safe-area insets (iPhone landscape: left 47, right 47, bottom 21): window and panel inside the safe rectangle, clear of the buttons; no insets = the old layout', () => {
    const ins = { top: 0, right: 47, bottom: 21, left: 47 }
    for (const [w, h] of [[844, 390], [932, 430], [667, 375]] as const) {
      const t = touchLayout(w, h, ins, 1), lay = villageMenuLayout(w, h, 4, true, 1, true, menuSafe(t)), p = lay.portrait! // (Q346: below the top-right buttons when five wrap to two rows, as at 667 wide with insets)
      const panel: Rect = { x: lay.x, y: lay.y, w: lay.w, h: lay.h }, within = (r: Rect): boolean => r.x >= t.safe.x - 1e-6 && r.x + r.w <= t.safe.x + t.safe.w + 1e-6 && r.y >= t.safe.y - 1e-6 && r.y + r.h <= t.safe.y + t.safe.h + 1e-6
      expect(within(p.win), `${w}x${h} window`).toBe(true); expect(within(panel), `${w}x${h} panel`).toBe(true)
      expect(hit(p.win, panel)).toBe(false)
      expect(p.win.x + p.win.w + 8 + panel.w + p.win.x).toBeCloseTo(2 * t.safe.x + t.safe.w, 5) // the group is centred in the safe area, not the screen
      for (const b of Object.values(t.buttons)) { expect(hit(p.win, b)).toBe(false); expect(hit(panel, b)).toBe(false) }
      const noSpeaker = villageMenuLayout(w, h, 4, true, 1, false, menuSafe(t))
      expect(noSpeaker.x + noSpeaker.w / 2).toBeCloseTo(t.safe.x + t.safe.w / 2, 5)
      expect(villageMenuLayout(w, h, 4, true, 1, true, { x: 0, y: 0, w, h })).toEqual(villageMenuLayout(w, h, 4, true, 1, true)) // (zero insets = no `safe`)
    }
  })
})
