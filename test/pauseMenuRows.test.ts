import { describe, expect, it } from 'vitest'
import { COMPACT_LABEL, menuLabel, menuValue } from '../src/ui/pauseMenu.ts'
import { layoutRow, rowKind, type RowParts } from '../src/sim/pauseMenuRows.ts'
import { MENU_TABS, layoutRows, menuItems, menuLayout, menuRow, reportOffered, tabOf } from '../src/sim/pauseMenu.ts'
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
  it('row kinds: switches are check boxes, Sound and Rumble have sliders, Version is an action', () => {
    for (const i of ['invert', 'minimapNorth', 'compass', 'tilt', 'fullscreen'] as const) expect(rowKind(i)).toBe('toggle')
    expect(rowKind('sound')).toBe('level'); expect(rowKind('strength')).toBe('level')
    for (const i of ['resume', 'perfReport', 'channel'] as const) expect(rowKind(i)).toBe('action')
    for (const i of ['lanterns', 'minimap', 'ao', 'quality', 'scene'] as const) expect(rowKind(i)).toBe('picker')
  })
  it('a picker has an arrow each side of the value, a toggle a check box, a level row a slider too', () => {
    const p = layoutRow('picker', 560, 26, 1, 'Quality', 'Auto (medium)', fake)
    expect(p.arrowL!.x).toBeLessThan(p.value!.x); expect(p.arrowR!.x).toBeGreaterThan(p.value!.x)
    expect(layoutRow('toggle', 560, 26, 1, 'Minimap north up', '', fake).check).toBeDefined()
    expect(layoutRow('level', 560, 26, 1, 'Sound', '50%', fake).slider).toBeDefined()
    expect(layoutRow('action', 560, 26, 1, 'Resume', '', fake).arrowL).toBeUndefined()
  })
  it("a continuous slider has '0' and '100' labels under its ends, inside the row (Q527); a stepped slider has none", () => {
    for (const [w, h, s] of [[560, 36, 1], [756, 48.6, 1.35], [330, 44, 0.9], [255, 44, 0.62]] as const) {
      const p = layoutRow('level', w, h, s, 'Sound', '50%', fake), e = p.sliderEnds
      if (!p.slider) continue
      expect(e, `${w}x${h}`).toBeDefined()
      expect(e!.y + e!.size / 2).toBeLessThanOrEqual(h); expect(e!.y - e!.size / 2).toBeGreaterThan(p.slider.y + p.slider.h) // under the track
      expect(e!.x0).toBeGreaterThan(p.slider.x); expect(e!.x1).toBeLessThan(p.slider.x + p.slider.w)
    }
    expect(layoutRow('picker', 560, 36, 1, 'Quality', 'Auto (medium)', fake, 4).sliderEnds).toBeUndefined()
  })
  for (const [w, h, s] of [[560, 26, 1], [560, 24, 1], [400, 44, 0.9], [255, 44, 0.62], [330, 56, 0.9], [220, 44, 0.62]] as const) {
    for (const kind of ['action', 'toggle', 'picker', 'level'] as const) for (const [label, value] of [['Resume', ''], ['Sound', '100% (click or tap to start)'], [LONG, longest], ['Version', 'Press again'], ['Quality', 'Auto (medium)'], [LONG, '']] as const) {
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
  for (const [W, H, touch] of [[1280, 720, false], [800, 330, true], [667, 375, true], [844, 390, true], [667, 300, true]] as const) it(`every real label and value fits its row, per tab, at ${W}x${H}${touch ? ' touch' : ''}`, () => {
    const sets = [DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, quality: 'auto' as const, minimap: 'near' as const, ambientOcclusion: 'auto' as const, soundVolume: 100, musicEngine: 'recorded' as const }, { ...DEFAULT_SETTINGS, musicInstrument: 'piano' as const }]
    const extra = [['auto', 'connected'], ['regular', 'playstation'], ['debug', 'nintendo'], ['auto', 'xbox'], ['auto', 'keyboard']] as const // the widest values of the Controls shown and Controller shown rows
    MENU_TABS.flatMap((_, tab) => (tab === 1 ? [menuItems(touch, true, tab), menuItems(touch, true, tab, true), menuItems(touch, true, tab, 'regions')] : tab === 0 ? [menuItems(touch, true, tab), menuItems(touch, true, tab, false, true, true, true)] : [menuItems(touch, true, tab)])).forEach((list) => list.forEach((item, idx) => { // (each row at its place in ITS tab's layout; the Sound tab with its piece list too)
      const lay = menuLayout(W, H, touch, 1, layoutRows(touch, list)), compact = lay.cols >= 3
      for (const st of sets) for (const audioState of ['locked', 'running'] as const) for (const [panel, device] of extra) {
        const row = menuRow(lay, W, idx), val = menuValue(item, st, longest, true, true, 11, compact, audioState, panel, device), kind = rowKind(item)
        const p = layoutRow(kind, row.w, row.h - 2 * s1(lay.s), lay.s, menuLabel(item, compact), kind === 'toggle' ? '' : val, fake)
        expect(p.label.x + fake(menuLabel(item, compact), p.label.size), `${item} label`).toBeLessThanOrEqual(row.w)
        if (p.value) {
          const vw = fake(val, p.value.size), x0 = p.value.right ? p.value.x - vw : p.value.x - vw / 2
          expect(x0 + vw, `${item} value ${val}`).toBeLessThanOrEqual(row.w); expect(x0, `${item} value ${val} clear of its label`).toBeGreaterThan(p.label.x + fake(menuLabel(item, compact), p.label.size) - 1e-6)
        }
      }
    }))
    expect(menuValue('controllerView', DEFAULT_SETTINGS, undefined, false, false, 0, false, 'running', 'auto', 'playstation')).toBe('PlayStation')
    expect(Object.keys(COMPACT_LABEL)).toHaveLength(36) // (Q759: Reset settings); (Q735: Instrument + 5 areas); (Q717: Compass strip); (Q349 S2: Music engine); (Q655: Travel to; Q574: What's new); (Q561: All sound, Music on); (Q379: Exit to main menu; Q419: World map; Pavel 2026-11-18: All pieces; Q490: Reload page, dev only)
  })
})
const s1 = (s: number): number => s

describe('Exit to main menu row (Q379)', () => {
  it('is on the Game tab right after Resume; Cross exits at once, left / right do nothing', async () => {
    const { newMenu, stepMenu } = await import('../src/sim/pauseMenu.ts')
    const rows = menuItems(false, false, 0)
    expect(rows.slice(0, 3)).toEqual(['resume', 'worldMap', 'exit']) // (Q419: World map after Resume, desktop / pad only)
    expect(menuItems(true, false, 0).slice(0, 2)).toEqual(['resume', 'exit']) // (touch has its Map button)
    const m = { ...newMenu(), sel: 2 }
    expect(stepMenu({ ...newMenu(), sel: 1 }, { move: 0, adjust: 0, tab: 0, select: true, back: false, circle: false, escape: false }, DEFAULT_SETTINGS, rows).map).toBe(true)
    const base = { move: 0, adjust: 0, tab: 0, select: false, back: false, circle: false, escape: false } as const
    expect(stepMenu(m, { ...base, adjust: 1 }, DEFAULT_SETTINGS, rows).exit).toBe(false)
    expect(stepMenu(m, { ...base, select: true }, DEFAULT_SETTINGS, rows).exit).toBe(true)
  })
})

describe('Controls tab in a published build (Pavel, 2026-11-18)', () => {
  it('Q731 (Pavel 2026-11-27: "please remove \'scene\' from the non-local version"): the Game tab has the Scene row only in a local run, desktop and touch; the list keeps its identity', () => {
    const g = MENU_TABS.indexOf('game')
    for (const touch of [false, true]) {
      expect(menuItems(touch, false, g)).toContain('scene')
      expect(menuItems(touch, false, g, false, false)).not.toContain('scene')
      expect(menuItems(touch, true, g, false, false)).not.toContain('scene')
      expect(menuItems(touch, false, g, false, false)).toBe(menuItems(touch, false, g, false, false))
    }
  })
  it('Q752 (Pavel 2026-11-28: the Version row "is no longer relevant, now that the build is on itch"): the Game tab has the Version (channel) row only in a local run, desktop and touch, in every flat view too', () => {
    const g = MENU_TABS.indexOf('game')
    for (const touch of [false, true]) for (const report of [false, true]) {
      expect(menuItems(touch, report, g)).toContain('channel')
      expect(menuItems(touch, report, g, false, false)).not.toContain('channel')
      expect(menuItems(touch, report, undefined, false, false)).not.toContain('channel')
    }
  })
  it('has no Controls shown row (no debug mode there), keeps Controller shown, and the list keeps its identity between calls', () => {
    const c = MENU_TABS.indexOf('controls'), play = menuItems(false, false, c, false, false)
    expect(menuItems(false, false, c)).toContain('controlsView') // (local runs: debug mode exists)
    expect(play).not.toContain('controlsView')
    expect(play).toContain('controllerView')
    expect(menuItems(false, true, c, false, false)).toBe(menuItems(false, true, c, false, false))
    expect(play).toBe(menuItems(false, false, c, false, false))
    expect([tabOf('controlsView'), tabOf('controllerView'), tabOf('worldMap')]).toEqual([c, c, MENU_TABS.indexOf('game')]) // (desktop-only rows: tabOf used to read tab 0 for them)
  })
})

describe('a stepped row keeps its slider still when its value changes (Pavel 2026-11-20: a click flickered between values)', () => {
  it('the slider and arrows sit in the same place for a short and a long value when sized for the widest', () => {
    const m = (t: string, size: number): number => t.length * size * 0.55
    const widest = 'Keyboard and controller'
    const a = layoutRow('picker', 560, 30, 1, 'Controller shown', 'Auto', m, 4, widest), b = layoutRow('picker', 560, 30, 1, 'Controller shown', widest, m, 4, widest)
    expect(a.slider).toEqual(b.slider); expect(a.arrowL).toEqual(b.arrowL); expect(a.value!.x).toBe(b.value!.x)
  })
})

describe('Q615: the performance report row is local runs only', () => {
  it('a published build (local false) never offers it, whatever the monitor, debug mode or the URL say', () => {
    for (const ready of [false, true]) for (const debug of [false, true]) for (const param of [false, true]) expect(reportOffered(false, ready, debug, param)).toBe(false)
  })
  it('a local run offers it once a report is ready, debug mode was used, or ?perfreport', () => {
    expect(reportOffered(true, false, false, false)).toBe(false)
    expect(reportOffered(true, true, false, false)).toBe(true)
    expect(reportOffered(true, false, true, false)).toBe(true)
    expect(reportOffered(true, false, false, true)).toBe(true)
  })
})
