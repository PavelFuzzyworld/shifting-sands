import { describe, expect, it } from 'vitest'
import { fracOfStep, handleSliderParts, sliderFrac, sliderGrab, stepFromFrac } from '../src/sim/uiKit.ts'
import { MENU_ITEMS, layoutRows, menuItems, menuLayout, menuRow, stepCount, stepIndex, stepMenu, type MenuState } from '../src/sim/pauseMenu.ts'
import { layoutRow } from '../src/sim/pauseMenuRows.ts'
import { menuArrowAt, menuSliderAt, type MenuView } from '../src/ui/pauseMenu.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'

const fake = (t: string, size: number): number => t.length * size * 0.75
const newState = (): MenuState => ({ sel: 0, tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 })

describe('slider maths (Q527)', () => {
  const r = { x: 100, y: 50, w: 200, h: 10 }
  it('the handle runs from the left cap centre (0) to the right cap centre (1) and the position maps back', () => {
    for (const f of [0, 0.25, 0.5, 1]) {
      const s = handleSliderParts(r, f), cx = s.handle.x + s.handle.w / 2
      expect(cx).toBeCloseTo(r.x + 5 + f * (r.w - 10))
      expect(sliderFrac(r, cx)).toBeCloseTo(f)
      expect(s.handle.y + s.handle.h / 2).toBeCloseTo(r.y + r.h / 2)
    }
    expect(sliderFrac(r, -1000)).toBe(0); expect(sliderFrac(r, 1e6)).toBe(1)
  })
  it('the filled part ends under the handle; a stepped slider has a dot at each step between the caps, passed ones lit', () => {
    const s = handleSliderParts(r, 0.5, 5), fillRight = Math.max(...s.fill.map((p) => p.dst.x + p.dst.w)), hc = s.handle.x + s.handle.w / 2
    expect(fillRight).toBeGreaterThanOrEqual(hc); expect(fillRight).toBeLessThanOrEqual(hc + 5 + 1)
    expect(s.dots).toHaveLength(3)
    expect(s.dots.map((d) => d.on)).toEqual([true, true, false])
    expect(handleSliderParts(r, 0.5).dots).toEqual([])
  })
  it('steps: nearest step and back', () => {
    expect(stepFromFrac(0, 4)).toBe(0); expect(stepFromFrac(1, 4)).toBe(3); expect(stepFromFrac(0.5, 4)).toBe(2) // (2 / 3 is nearer than 1 / 3)
    expect(stepFromFrac(0.3, 3)).toBe(1)
    for (let i = 0; i < 5; i++) expect(stepFromFrac(fracOfStep(i, 5), 5)).toBe(i)
  })
  it('the grab area is as tall as the row and wider than the track by the handle', () => {
    const g = sliderGrab(r, 40, 36)
    expect(g.y).toBe(40); expect(g.h).toBe(36); expect(g.x).toBeLessThan(r.x); expect(g.x + g.w).toBeGreaterThan(r.x + r.w)
  })
})

describe('slider rows in the menu (Q527)', () => {
  it('a click on the slider sets the volume in steps of 10, raising it switches sound on; Rumble too', () => {
    const at = (item: 'sound' | 'music' | 'strength', f: number, s = DEFAULT_SETTINGS) => { const its = MENU_ITEMS; return stepMenu(newState(), { move: 0, adjust: 0, select: false, back: false, pick: its.indexOf(item), pickSide: 0, pickFrac: f }, s, its).settings }
    expect(at('strength', 0.5).rumbleStrength).toBe(50); expect(at('strength', 0).rumbleStrength).toBe(0); expect(at('strength', 1).rumbleStrength).toBe(100)
    expect(at('sound', 0.73).soundVolume).toBe(70)
    expect(at('music', 0.9, { ...DEFAULT_SETTINGS, musicOn: false }).musicOn).toBe(true)
  })
  it('a click on a stepped slider picks the nearest option; the steps match the arrows\' options', () => {
    const its = MENU_ITEMS, mk = (item: (typeof its)[number], f: number, m = newState()) => ({ r: stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick: its.indexOf(item), pickSide: 0, pickFrac: f }, DEFAULT_SETTINGS, its), m })
    expect(mk('minimap', 0).r.settings.minimap).toBe('off'); expect(mk('minimap', 1).r.settings.minimap).toBe('far'); expect(mk('minimap', 0.34).r.settings.minimap).toBe('near')
    expect(mk('lanterns', 1).r.settings.shipLanterns).toBe('off'); expect(mk('quality', 1).r.settings.quality).toBe('low'); expect(mk('ao', 0.5).r.settings.ambientOcclusion).toBe('on')
    expect(mk('musicEngine', 0).r.settings.musicEngine).toBe('auto'); expect(mk('musicEngine', 0.5).r.settings.musicEngine).toBe('live'); expect(mk('musicEngine', 1).r.settings.musicEngine).toBe('recorded')
    expect(mk('controlsView', 1).m.panel).toBe('debug'); expect(mk('controllerView', 1).m.device).toBe('keyboard')
    for (const [item, n] of [['lanterns', 3], ['minimap', 4], ['ao', 3], ['quality', 4], ['musicEngine', 3], ['controlsView', 3], ['controllerView', 5]] as const) {
      expect(stepCount(item)).toBe(n)
      for (let i = 0; i < n; i++) { const { r, m } = mk(item, fracOfStep(i, n)); expect(stepIndex(item, r.settings, m), `${item} ${i}`).toBe(i) }
    }
    expect(stepCount('sound')).toBe(0)
  })
  it('a stepped picker gets a slider where there is room; arrows and the slider never overlap', () => {
    const p = layoutRow('picker', 560, 36, 1, 'Minimap', 'Mid (300 m)', fake, 4)
    expect(p.slider).toBeDefined()
    expect(p.slider!.x + p.slider!.w).toBeLessThan(p.arrowL!.x)
    expect(layoutRow('picker', 560, 36, 1, 'Minimap', 'Mid (300 m)', fake).slider).toBeUndefined()
    expect(layoutRow('picker', 220, 44, 0.62, 'Quality', 'Auto (medium)', fake, 4).slider).toBeUndefined() // (a narrow column: just the arrows)
  })
  const view = (touch: boolean, W: number, H: number, tab: number): MenuView => ({ menu: { ...newState(), tab }, settings: DEFAULT_SETTINGS, scene: undefined, family: null, w: W, h: H, touch, scale: touch ? 1 : undefined, items: menuItems(touch, true, tab), qualityLevel: 1 })
  it('hit-testing: the slider answers a point on it and around its handle in the row, not the label or the arrows', () => {
    for (const [touch, W, H] of [[false, 1280, 720], [true, 800, 330], [true, 844, 390]] as const) {
      const v = view(touch, W, H, 1), i = v.items.indexOf('sound') // the Sound tab
      const lay = menuLayout(W, H, touch, 1, layoutRows(touch, v.items)), row = menuRow(lay, W, i)
      let last = -1, hits = 0
      for (let x = 0; x < W; x += 1) {
        const f = menuSliderAt(v, i, x, row.cy, false, fake)
        if (f === undefined) continue
        hits++; expect(f).toBeGreaterThanOrEqual(last); last = f
        expect(x, 'inside the row').toBeGreaterThan(row.cx - lay.colW / 2); expect(x).toBeLessThan(row.cx + lay.colW / 2)
        expect(menuSliderAt(v, i, x, row.cy + lay.rowH, false, fake), 'a point below the row is not on the slider').toBeUndefined()
      }
      expect(hits, `${W}x${H} has a grabbable slider`).toBeGreaterThan(40)
      expect(last).toBe(1)
      expect(menuSliderAt(v, i, row.cx - lay.colW / 2 + 4, row.cy, false, fake), 'the label is not the slider').toBeUndefined()
    }
  })
  it('an arrow wins where its hit area overlaps the slider grab area (touch too)', () => {
    for (const [touch, W, H] of [[false, 1280, 720], [true, 800, 330], [true, 844, 390], [true, 1180, 820]] as const) for (const tab of [1, 2, 3]) {
      const v = view(touch, W, H, tab)
      v.items.forEach((item, i) => {
        const lay = menuLayout(W, H, touch, 1, layoutRows(touch, v.items)), row = menuRow(lay, W, i)
        for (let x = 0; x < W; x++) if (menuArrowAt(v, i, x, fake) !== 0) expect(menuSliderAt(v, i, x, row.cy, false, fake), `${W}x${H} tab ${tab} ${item} x=${x}`).toBeUndefined()
      })
    }
  })
  it('held: a drag follows x anywhere, even off the track', () => {
    const v = view(false, 1280, 720, 1), i = v.items.indexOf('sound')
    expect(menuSliderAt(v, i, -500, -500, true, fake)).toBe(0); expect(menuSliderAt(v, i, 5000, 5000, true, fake)).toBe(1)
    expect(menuSliderAt(v, v.items.indexOf('music'), 5000, 0, true, fake)).toBe(1)
    expect(menuSliderAt({ ...view(false, 1280, 720, 0) }, 0, 640, 100, true, fake)).toBeUndefined() // (Resume has no slider)
  })
})
