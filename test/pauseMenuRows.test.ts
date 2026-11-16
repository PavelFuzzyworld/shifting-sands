import { describe, expect, it } from 'vitest'
import { COMPACT_LABEL, menuLabel, menuValue } from '../src/ui/pauseMenu.ts'
import { layoutRow, rowKind, type RowParts } from '../src/sim/pauseMenuRows.ts'
import { menuItems, menuLayout, menuRow } from '../src/sim/pauseMenu.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'
import { SCENES } from '../src/sim/testScenes.ts'
import type { Rect } from '../src/sim/uiKit.ts'

// A fake measure: wide Kenney-Future-like caps, 0.75 em per character.
const fake = (t: string, size: number): number => t.length * size * 0.75
const rectsOf = (p: RowParts): Rect[] => [p.arrowL, p.arrowR, p.check, p.slider].filter((r): r is Rect => !!r)
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const longest = [...SCENES].map((sc) => sc.name).sort((a, b) => b.length - a.length)[0]!
const LONG = 'INVERT VERTICAL LOOK' // the longest real label (desktop)

describe('layoutRow (Q296 phase 6)', () => {
  it('row kinds: switches are check boxes, Sound and Rumble have sliders, Reset is an action', () => {
    for (const i of ['invert', 'minimapNorth', 'controls', 'tilt', 'fullscreen'] as const) expect(rowKind(i)).toBe('toggle')
    expect(rowKind('sound')).toBe('level'); expect(rowKind('strength')).toBe('level')
    for (const i of ['resume', 'perfReport', 'reset'] as const) expect(rowKind(i)).toBe('action')
    for (const i of ['lanterns', 'minimap', 'ao', 'quality', 'scene'] as const) expect(rowKind(i)).toBe('picker')
  })
  it('a picker has an arrow each side of the value, a toggle a check box, a level row a slider too', () => {
    const p = layoutRow('picker', 560, 26, 1, 'Quality', 'Auto (medium)', fake)
    expect(p.arrowL!.x).toBeLessThan(p.value!.x); expect(p.arrowR!.x).toBeGreaterThan(p.value!.x)
    expect(layoutRow('toggle', 560, 26, 1, 'Minimap north up', '', fake).check).toBeDefined()
    expect(layoutRow('level', 560, 26, 1, 'Sound', '50%', fake).slider).toBeDefined()
    expect(layoutRow('action', 560, 26, 1, 'Resume', '', fake).arrowL).toBeUndefined()
  })
  for (const [w, h, s] of [[560, 26, 1], [560, 24, 1], [400, 44, 0.9], [255, 44, 0.62], [330, 56, 0.9], [220, 44, 0.62]] as const) {
    for (const kind of ['action', 'toggle', 'picker', 'level'] as const) for (const [label, value] of [['Resume', ''], ['Sound', '100% (click or tap to start)'], [LONG, longest], ['Reset everything', 'Press again'], ['Quality', 'Auto (medium)'], [LONG, '']] as const) {
      it(`${kind} ${w}x${h}: ${label.slice(0, 12)} / ${value.slice(0, 8)} stays inside the row, nothing overlaps`, () => {
        const p = layoutRow(kind, w, h, s, label, kind === 'toggle' ? '' : value, fake), row: Rect = { x: 0, y: 0, w, h }
        const lw = fake(label, p.label.size)
        expect(p.label.x).toBeGreaterThanOrEqual(0)
        expect(p.label.x + lw, 'label right edge').toBeLessThanOrEqual(w)
        const boxes = rectsOf(p)
        for (const r of boxes) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(w); expect(r.y).toBeGreaterThanOrEqual(0); expect(r.y + r.h).toBeLessThanOrEqual(h) }
        const lbl: Rect = { x: p.label.x, y: 0, w: lw, h }
        for (const r of boxes) expect(overlap(lbl, r), 'label vs control').toBe(false)
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!)).toBe(false)
        if (p.value) {
          const vw = fake(kind === 'toggle' ? '' : value, p.value.size), x0 = p.value.right ? p.value.x - vw : p.value.x - vw / 2
          expect(x0).toBeGreaterThanOrEqual(0); expect(x0 + vw).toBeLessThanOrEqual(w)
          expect(overlap(lbl, { x: x0, y: 0, w: vw, h }), 'label vs value').toBe(false)
          for (const r of boxes) expect(overlap({ x: x0, y: 0, w: vw, h }, r), 'value vs control').toBe(false)
        }
        expect(row.w).toBe(w)
        // text is never absurdly small unless the row is
        if (w >= 250) expect(p.label.size, 'readable').toBeGreaterThanOrEqual(Math.min(h * 0.62, 22 * s) * 0.3 - 1e-9)
      })
    }
  }
  for (const [W, H, touch] of [[1280, 720, false], [800, 330, true], [667, 375, true], [844, 390, true]] as const) it(`every real label and value fits its row at ${W}x${H}${touch ? ' touch' : ''}`, () => {
    const items = menuItems(touch, true), lay = menuLayout(W, H, touch, 1, items.length), compact = lay.cols >= 3
    const sets = [DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, quality: 'auto' as const, minimap: 'near' as const, ambientOcclusion: 'auto' as const, soundVolume: 100 }]
    for (const item of items) for (const st of sets) for (const audioState of ['locked', 'running'] as const) {
      const row = menuRow(lay, W, items.indexOf(item)), val = menuValue(item, st, longest, true, true, 11, compact, audioState), kind = rowKind(item)
      const p = layoutRow(kind, row.w, row.h - 2 * s1(lay.s), lay.s, menuLabel(item, compact), kind === 'toggle' ? '' : val, fake)
      expect(p.label.x + fake(menuLabel(item, compact), p.label.size), `${item} label`).toBeLessThanOrEqual(row.w)
      if (p.value) {
        const vw = fake(val, p.value.size), x0 = p.value.right ? p.value.x - vw : p.value.x - vw / 2
        expect(x0 + vw, `${item} value`).toBeLessThanOrEqual(row.w); expect(x0).toBeGreaterThan(p.label.x + fake(menuLabel(item, compact), p.label.size) - 1e-6)
      }
    }
    expect(Object.keys(COMPACT_LABEL)).toHaveLength(15)
  })
})
const s1 = (s: number): number => s
