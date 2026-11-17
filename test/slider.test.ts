import { describe, expect, it } from 'vitest'
import { sliderPieces } from '../src/sim/uiKit.ts'

describe('slider bars keep their circles round (Pavel, 2026-11-16)', () => {
  const r = { x: 100, y: 10, w: 200, h: 12 }
  const circles = (p: ReturnType<typeof sliderPieces>['track']) => p.filter((q) => q.src.w === 16)
  it('every end circle is drawn h x h (never stretched); only the line between stretches', () => {
    for (const f of [0, 0.1, 0.5, 0.9, 1]) {
      const s = sliderPieces(r, f)
      for (const q of [...circles(s.track), ...circles(s.fill)]) expect(q.dst.w, `f ${f}`).toBe(12)
    }
  })
  it('0 % = all white (no blue); 100 % = all blue; 50 % = blue circle left, blue knob in the middle, white circle right', () => {
    expect(sliderPieces(r, 0).fill).toEqual([])
    const full = sliderPieces(r, 1).fill
    expect(Math.min(...full.map((q) => q.dst.x))).toBe(100)
    expect(Math.max(...full.map((q) => q.dst.x + q.dst.w))).toBe(300)
    const half = circles(sliderPieces(r, 0.5).fill), knob = half.find((q) => q.src.x > 0)!
    expect(knob.dst.x + knob.dst.w / 2).toBeCloseTo(100 + 6 + 0.5 * (200 - 12), 6) // halfway between the two end circles' centres
    const track = circles(sliderPieces(r, 0.5).track)
    expect(track.map((q) => q.dst.x)).toEqual([100, 288])
  })
})
