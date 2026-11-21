import { describe, expect, it } from 'vitest'
import { insetRect, moveSel, nineSliceRects, pickRect, scrollWindow, stackRows, threeSliceRects, wrapText, type Rect } from '../src/sim/uiKit.ts'

const area = (r: Rect) => r.w * r.h
const m10 = (s: string) => s.length * 10

describe('nine-slice', () => {
  const src = { w: 100, h: 100 }, inset = [20, 20, 20, 20] as const
  it('the corners keep inset * scale and the 9 destinations tile the target exactly', () => {
    for (const dst of [{ x: 10, y: 5, w: 300, h: 200 }, { x: 0, y: 0, w: 101, h: 77 }, { x: 3.4, y: 8.6, w: 250.3, h: 120.2 }]) {
      const p = nineSliceRects(dst, src, inset, 1.5)
      expect(p).toHaveLength(9)
      for (const i of [0, 2, 6, 8]) { expect(p[i]!.dst.w).toBe(30); expect(p[i]!.dst.h).toBe(30) }
      const x0 = Math.round(dst.x), y0 = Math.round(dst.y), x1 = Math.round(dst.x + dst.w), y1 = Math.round(dst.y + dst.h)
      expect(p.reduce((a, q) => a + area(q.dst), 0)).toBe((x1 - x0) * (y1 - y0))
      for (const q of p) { expect(Number.isInteger(q.dst.x) && Number.isInteger(q.dst.y) && Number.isInteger(q.dst.w) && Number.isInteger(q.dst.h)).toBe(true); expect(q.dst.x).toBeGreaterThanOrEqual(x0); expect(q.dst.x + q.dst.w).toBeLessThanOrEqual(x1); expect(q.dst.y + q.dst.h).toBeLessThanOrEqual(y1) }
      // no gap or overlap: each column / row starts where the previous ends
      for (let j = 0; j < 3; j++) { expect(p[j * 3]!.dst.x).toBe(x0); expect(p[j * 3 + 1]!.dst.x).toBe(p[j * 3]!.dst.x + p[j * 3]!.dst.w); expect(p[j * 3 + 2]!.dst.x).toBe(p[j * 3 + 1]!.dst.x + p[j * 3 + 1]!.dst.w); expect(p[j * 3 + 2]!.dst.x + p[j * 3 + 2]!.dst.w).toBe(x1) }
      for (let i = 0; i < 3; i++) { expect(p[i]!.dst.y).toBe(y0); expect(p[3 + i]!.dst.y).toBe(p[i]!.dst.y + p[i]!.dst.h); expect(p[6 + i]!.dst.y).toBe(p[3 + i]!.dst.y + p[3 + i]!.dst.h); expect(p[6 + i]!.dst.y + p[6 + i]!.dst.h).toBe(y1) }
    }
  })
  it('the source pieces cover the sprite', () => {
    const p = nineSliceRects({ x: 0, y: 0, w: 200, h: 200 }, src, inset, 1)
    expect(p.reduce((a, q) => a + area(q.src), 0)).toBe(100 * 100)
    expect(p[4]!.src).toEqual({ x: 20, y: 20, w: 60, h: 60 })
  })
  it('the insets shrink proportionally when the target is smaller than the two of them', () => {
    const p = nineSliceRects({ x: 0, y: 0, w: 30, h: 20 }, src, inset, 1)
    expect(p[0]!.dst.w + p[2]!.dst.w).toBe(30); expect(p[1]!.dst.w).toBe(0)
    expect(p[0]!.dst.w).toBe(15); expect(p[0]!.dst.h).toBe(10)
    expect(p.reduce((a, q) => a + area(q.dst), 0)).toBe(600)
  })
  it('three-slice: ends keep their width, the middle stretches, the height fills the target', () => {
    const p = threeSliceRects({ x: 4, y: 6, w: 200, h: 49 }, { w: 190, h: 49 }, [20, 20], 1)
    expect(p.map((q) => q.dst.w)).toEqual([20, 160, 20])
    expect(p.every((q) => q.dst.h === 49 && q.dst.y === 6)).toBe(true)
    expect(p[1]!.src).toEqual({ x: 20, y: 0, w: 150, h: 49 })
    const small = threeSliceRects({ x: 0, y: 0, w: 20, h: 49 }, { w: 190, h: 49 }, [20, 20], 1)
    expect(small.map((q) => q.dst.w)).toEqual([10, 0, 10])
  })
})

describe('wrapText', () => {
  it('keeps words joined by a no-break space together (Q549: "40\u00a0COIN")', () => {
    const m = (t: string): number => t.length * 10
    expect(wrapText('earned 40\u00a0COIN today', 100, m)).toEqual(['earned', '40\u00a0COIN', 'today'])
    expect(wrapText('earned 40 COIN today', 100, m)).toEqual(['earned 40', 'COIN today'])
  })
  it('no line is wider than maxW, every word is kept, in order', () => {
    const text = 'the quick brown fox jumps over the lazy dog'
    const lines = wrapText(text, 100, m10)
    for (const l of lines) expect(m10(l)).toBeLessThanOrEqual(100)
    expect(lines.join(' ').split(' ')).toEqual(text.split(' '))
  })
  it('a word wider than a line is broken, nothing is lost', () => {
    const lines = wrapText('a supercalifragilistic b', 80, m10)
    for (const l of lines) expect(m10(l)).toBeLessThanOrEqual(80)
    expect(lines.join('').replace(/ /g, '')).toBe('asupercalifragilisticb')
  })
  it('keeps explicit newlines; an empty text is one empty line', () => {
    expect(wrapText('ab\ncd', 100, m10)).toEqual(['ab', 'cd'])
    expect(wrapText('', 100, m10)).toEqual([''])
  })
})

describe('list helpers', () => {
  it('moveSel skips disabled items and wraps', () => {
    const rows = [{ enabled: true }, { enabled: false }, { enabled: false }, { enabled: true }]
    expect(moveSel(rows, 0, 1)).toBe(3); expect(moveSel(rows, 3, 1)).toBe(0); expect(moveSel(rows, 0, -1)).toBe(3); expect(moveSel(rows, 3, -1)).toBe(0)
    expect(moveSel([{ enabled: false }, { enabled: false }], 1, 1)).toBe(1)
  })
  it('stackRows, insetRect and pickRect', () => {
    const rs = stackRows({ x: 10, y: 20, w: 100, h: 300 }, 3, 40, 5)
    expect(rs).toEqual([{ x: 10, y: 20, w: 100, h: 40 }, { x: 10, y: 65, w: 100, h: 40 }, { x: 10, y: 110, w: 100, h: 40 }])
    expect(pickRect(rs, 50, 66)).toBe(1); expect(pickRect(rs, 50, 62)).toBe(-1); expect(pickRect(rs, 5, 30)).toBe(-1); expect(pickRect(rs, 50, 149.9)).toBe(2)
    expect(insetRect({ x: 0, y: 0, w: 100, h: 50 }, 10)).toEqual({ x: 10, y: 10, w: 80, h: 30 })
    expect(insetRect({ x: 0, y: 0, w: 10, h: 10 }, 20).w).toBe(0)
  })
  it('scrollWindow keeps the selection in view', () => {
    expect(scrollWindow(0, 20, 5)).toBe(0); expect(scrollWindow(10, 20, 5)).toBe(8); expect(scrollWindow(19, 20, 5)).toBe(15); expect(scrollWindow(2, 3, 5)).toBe(0)
    for (let sel = 0; sel < 20; sel++) { const f = scrollWindow(sel, 20, 5); expect(sel).toBeGreaterThanOrEqual(f); expect(sel).toBeLessThan(f + 5) }
  })
})
