// Q376: the Standoff's screen furniture fits: 800x330 touch, phone sizes, 1280x720 desktop; buttons are at least 44 CSS px on touch; nothing overlaps the bars.
import { describe, expect, it } from 'vitest'
import { battleLayout, labelBoxes, pickBattle } from '../src/sim/battleLayout.ts'
import { TOUCH } from '../src/input/touch.ts'

const inside = (r: { x: number; y: number; w: number; h: number }, W: number, H: number): boolean => r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= W + 0.01 && r.y + r.h <= H + 0.01
const SIZES: [number, number, number, boolean][] = [[800, 330, 1, true], [667, 375, 1, true], [844, 390, 1, true], [1280, 720, 1, false], [960, 540, 0.75, false]]

describe('battle layout', () => {
  for (const [W, H, k, touch] of SIZES) {
    it(`fits ${W}x${H} ${touch ? 'touch' : 'desktop'}`, () => {
      const l = battleLayout(W, H, k, touch, touch ? 76 : 0)
      for (const r of [l.top, l.bottom, l.endTurn, l.skip, l.again, l.yes, l.no, l.pips, l.statusYou, l.statusThem, l.stage, ...l.actions.map((a) => a.rect)]) expect(inside(r, W, H)).toBe(true)
      const btns = [...l.actions.map((a) => a.rect), l.endTurn, l.skip, l.again, l.yes, l.no]
      for (const b of btns) { expect(b.y).toBeGreaterThanOrEqual(l.bottom.y); expect(b.y + b.h).toBeLessThanOrEqual(H) }
      if (touch) for (const b of btns) { expect(b.h).toBeGreaterThanOrEqual(TOUCH.minTarget * k - 0.01); expect(b.w).toBeGreaterThanOrEqual(TOUCH.minTarget * k - 0.01) }
      for (let i = 1; i < l.actions.length; i++) expect(l.actions[i]!.rect.x).toBeGreaterThanOrEqual(l.actions[i - 1]!.rect.x + l.actions[i - 1]!.rect.w) // (no overlap)
      expect(l.actions.map((a) => a.id)).toEqual(['fire', 'brace', 'patch', 'hail', 'yield', 'endTurn']); expect(l.actions[5]!.rect).toBe(l.endTurn) // (Q388: END TURN is the bar's last stop for the D-pad)
      const ov = (a: { x: number; y: number; w: number; h: number }, c: { x: number; y: number; w: number; h: number }): boolean => a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h
      expect(inside(l.odds, W, H)).toBe(true); expect(ov(l.statusYou, l.statusThem)).toBe(false); expect(ov(l.statusYou, l.odds)).toBe(false); expect(ov(l.statusThem, l.odds)).toBe(false)
      expect(l.statusYou.y + l.statusYou.h).toBeLessThan(l.bottom.y) // (the panels, a line per stat, stay above the bottom bar)
      expect(l.stage.h).toBeGreaterThan(H * 0.5) // (the bars leave most of the picture)
      expect(l.caption.maxW).toBeGreaterThan(150)
    })
  }
  it('picks buttons, labels and the other screens', () => {
    const l = battleLayout(800, 330, 1, true, 76)
    const boxes = labelBoxes([{ part: 'hull', x: 600, y: 150 }, { part: 'sails', x: 600, y: 110 }], () => 110, 28, l.stage, 44)
    const mid = (r: { x: number; y: number; w: number; h: number }): [number, number] => [r.x + r.w / 2, r.y + r.h / 2]
    expect(pickBattle(l, boxes, 'aim', false, ...mid(l.actions[1]!.rect))).toEqual({ kind: 'action', action: 'brace' })
    expect(pickBattle(l, boxes, 'aim', false, ...mid(l.endTurn))).toEqual({ kind: 'action', action: 'endTurn' })
    expect(pickBattle(l, boxes, 'aim', false, ...mid(boxes[0]!.rect))).toEqual({ kind: 'label', part: 'hull' })
    expect(pickBattle(l, boxes, 'aim', false, 5, 200)).toBeUndefined()
    expect(pickBattle(l, boxes, 'show', false, ...mid(l.skip))).toBe('skip')
    expect(pickBattle(l, boxes, 'show', false, ...mid(l.actions[0]!.rect))).toBeUndefined() // (no input while the shots play but Skip)
    expect(pickBattle(l, boxes, 'over', false, ...mid(l.again))).toBe('again')
    expect(pickBattle(l, boxes, 'aim', true, ...mid(l.yes))).toEqual({ kind: 'yes' })
    expect(pickBattle(l, boxes, 'aim', true, ...mid(l.no))).toEqual({ kind: 'no' })
    expect(pickBattle(l, boxes, 'aim', true, ...mid(l.endTurn))).toBeUndefined()
  })
  it('a label stays inside the stage and its tap area is at least the minimum on touch', () => {
    const l = battleLayout(800, 330, 1, true, 76)
    const [b] = labelBoxes([{ part: 'crew', x: -50, y: 9999 }], () => 100, 26, l.stage, 44)
    expect(b!.rect.x).toBeGreaterThanOrEqual(0); expect(b!.rect.y + b!.rect.h).toBeLessThanOrEqual(l.stage.y + l.stage.h)
    expect(b!.hit.h).toBeGreaterThanOrEqual(44)
  })
})

describe('the outcome screen of a world Standoff (Q376 slice 2)', () => {
  it('Take their cargo / Let them go are the two big buttons (yes / no), the single Continue is the Again button', () => {
    const l = battleLayout(800, 330, 1, true, 76), mid = (r: { x: number; y: number; w: number; h: number }): [number, number] => [r.x + r.w / 2, r.y + r.h / 2]
    expect(pickBattle(l, [], 'over', false, ...mid(l.yes), true)).toEqual({ kind: 'yes' })
    expect(pickBattle(l, [], 'over', false, ...mid(l.no), true)).toEqual({ kind: 'no' })
    expect(pickBattle(l, [], 'over', false, 5, 200, true)).toBeUndefined()
    expect(pickBattle(l, [], 'over', false, ...mid(l.again))).toBe('again')
  })
})
