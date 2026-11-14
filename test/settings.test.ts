import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearProgress } from '../src/mapStore.ts'
import { progressKey } from '../src/sim/explored.ts'
import { DEFAULT_SETTINGS, clampStrength, decodeSettings, encodeSettings, loadSettings, saveSettings } from '../src/settings.ts'
import { MENU_ITEMS, menuItems, newMenu, stepMenu, type MenuInput, type MenuState } from '../src/sim/pauseMenu.ts'
import { menuValue } from '../src/ui/pauseMenu.ts'

describe('settings', () => {
  it('defaults: rumble on at 100 %, invert look on, controls panel shown', () => {
    expect(decodeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS).toEqual({ rumbleOn: true, rumbleStrength: 100, invertY: true, showControls: true, shipLanterns: 'auto', tiltSteering: false, minimap: 'mid', minimapNorthUp: false, ambientOcclusion: 'auto', quality: 'auto' })
  })
  it('round-trips', () => {
    const s = { rumbleOn: false, rumbleStrength: 40, invertY: false, showControls: false, shipLanterns: 'on' as const, tiltSteering: true, minimap: 'far' as const, minimapNorthUp: true, ambientOcclusion: 'off' as const, quality: 'medium' as const }
    expect(decodeSettings(encodeSettings(s))).toEqual(s)
  })
  it('ambient occlusion: old data and junk give auto; the three words are kept', () => {
    expect(decodeSettings('{}').ambientOcclusion).toBe('auto')
    expect(decodeSettings('{"ambientOcclusion":"sparkly"}').ambientOcclusion).toBe('auto')
    for (const m of ['auto', 'on', 'off']) expect(decodeSettings(`{"ambientOcclusion":"${m}"}`).ambientOcclusion).toBe(m)
  })
  it('garbage, wrong types and out-of-range values fall back or clamp', () => {
    expect(decodeSettings('not json')).toEqual(DEFAULT_SETTINGS)
    expect(decodeSettings('123')).toEqual(DEFAULT_SETTINGS)
    expect(decodeSettings('{"rumbleOn":"yes","invertY":1}')).toEqual(DEFAULT_SETTINGS)
    expect(decodeSettings('{"rumbleStrength":250}').rumbleStrength).toBe(100)
    expect(decodeSettings('{"rumbleStrength":-5}').rumbleStrength).toBe(0)
    expect(decodeSettings('{"rumbleStrength":"x"}').rumbleStrength).toBe(100)
    expect(decodeSettings('{"invertY":false}')).toEqual({ ...DEFAULT_SETTINGS, invertY: false })
  })
  it('ship lanterns: old saved data without the field loads as auto; unknown words fall back; valid words load', () => {
    expect(decodeSettings('{"rumbleOn":false,"rumbleStrength":40,"invertY":false,"showControls":false}').shipLanterns).toBe('auto')
    expect(decodeSettings('{"shipLanterns":"maybe"}').shipLanterns).toBe('auto')
    expect(decodeSettings('{"shipLanterns":3}').shipLanterns).toBe('auto')
    expect(decodeSettings('{"shipLanterns":"off"}').shipLanterns).toBe('off')
    expect(decodeSettings('{"shipLanterns":"on"}').shipLanterns).toBe('on')
  })
  it('minimap: old saved data loads as mid / heading up; unknown words fall back; valid words load; the menu rows change them', () => {
    expect(decodeSettings('{"rumbleOn":false}').minimap).toBe('mid')
    expect(decodeSettings('{"rumbleOn":false}').minimapNorthUp).toBe(false)
    expect(decodeSettings('{"minimap":"huge"}').minimap).toBe('mid')
    expect(decodeSettings('{"minimap":7}').minimap).toBe('mid')
    expect(decodeSettings('{"minimapNorthUp":"yes"}').minimapNorthUp).toBe(false)
    for (const m of ['off', 'near', 'mid', 'far']) expect(decodeSettings(`{"minimap":"${m}"}`).minimap).toBe(m)
    expect(decodeSettings('{"minimapNorthUp":true}').minimapNorthUp).toBe(true)
    const inp = (o: Partial<MenuInput>): MenuInput => ({ move: 0, adjust: 0, select: false, back: false, ...o })
    const m = newMenu()
    m.sel = MENU_ITEMS.indexOf('minimap')
    expect(stepMenu(m, inp({ adjust: 1 }), DEFAULT_SETTINGS).settings.minimap).toBe('far')
    expect(stepMenu(m, inp({ adjust: -1 }), { ...DEFAULT_SETTINGS, minimap: 'off' }).settings.minimap).toBe('far') // wraps
    expect(stepMenu(m, inp({ select: true }), { ...DEFAULT_SETTINGS, minimap: 'far' }).settings.minimap).toBe('off')
    m.sel = MENU_ITEMS.indexOf('minimapNorth')
    expect(stepMenu(m, inp({ select: true }), DEFAULT_SETTINGS).settings.minimapNorthUp).toBe(true)
    expect(menuValue('minimap', DEFAULT_SETTINGS, undefined, false)).toBe('Mid (300 m)')
    expect(menuValue('minimapNorth', DEFAULT_SETTINGS, undefined, false)).toBe('Off')
  })
  it('the pause menu row changes the ship lanterns with left / right (wrapping) and Cross', () => {
    const m = newMenu()
    m.sel = MENU_ITEMS.indexOf('lanterns')
    const inp = (o: Partial<MenuInput>): MenuInput => ({ move: 0, adjust: 0, select: false, back: false, ...o })
    expect(stepMenu(m, inp({ adjust: 1 }), DEFAULT_SETTINGS).settings.shipLanterns).toBe('on')
    expect(stepMenu(m, inp({ adjust: -1 }), DEFAULT_SETTINGS).settings.shipLanterns).toBe('off')
    expect(stepMenu(m, inp({ select: true }), { ...DEFAULT_SETTINGS, shipLanterns: 'off' }).settings.shipLanterns).toBe('auto')
    expect(menuValue('lanterns', DEFAULT_SETTINGS, undefined, false)).toBe('Auto')
  })
  it('strength snaps to steps of 10', () => {
    expect(clampStrength(44)).toBe(40)
    expect(clampStrength(45)).toBe(50)
    expect(clampStrength(Number.NaN)).toBe(100)
  })
  afterEach(() => { vi.unstubAllGlobals() })
  it('storage that is missing does not break loading or saving', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS) // no localStorage in node
    expect(saveSettings(DEFAULT_SETTINGS)).toBe(false)
  })
  it('a stubbed storage: setItem throwing gives false, garbage or a throwing getItem gives the defaults, good data loads, clearProgress removes the key', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{{{', setItem: () => { throw new Error('quota') }, removeItem: () => { throw new Error('blocked') } })
    expect(saveSettings(DEFAULT_SETTINGS)).toBe(false)
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    expect(clearProgress(1)).toBe(false)
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied') } })
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
    const s = { rumbleOn: false, rumbleStrength: 30, invertY: false, showControls: false, shipLanterns: 'on' as const, tiltSteering: true, minimap: 'far' as const, minimapNorthUp: true, ambientOcclusion: 'off' as const, quality: 'medium' as const }
    expect(saveSettings(s)).toBe(true)
    expect(loadSettings()).toEqual(s)
    store.set(progressKey(7), 'x')
    expect(clearProgress(7)).toBe(true)
    expect(store.has(progressKey(7))).toBe(false)
  })
})

describe('pause menu', () => {
  const none: MenuInput = { move: 0, adjust: 0, select: false, back: false, circle: false }
  const at = (item: (typeof MENU_ITEMS)[number]): MenuState => ({ sel: MENU_ITEMS.indexOf(item), confirming: false })
  const S = DEFAULT_SETTINGS
  it('starts on Resume; up / down move with wrap; Cross on Resume resumes', () => {
    const m = newMenu()
    expect(MENU_ITEMS[m.sel]).toBe('resume')
    stepMenu(m, { ...none, move: -1 }, S)
    expect(MENU_ITEMS[m.sel]).toBe('reset')
    stepMenu(m, { ...none, move: 1 }, S)
    expect(m.sel).toBe(0)
    expect(stepMenu(m, { ...none, select: true }, S).resume).toBe(true)
    expect(stepMenu(m, { ...none, adjust: 1 }, S).resume).toBe(false)
  })
  it('Circle / Options (back) resumes', () => {
    expect(stepMenu(newMenu(), { ...none, back: true }, S).resume).toBe(true)
    expect(stepMenu(newMenu(), { ...none, back: true, circle: true }, S).resume).toBe(true)
  })
  it('rumble: left / right / Cross toggle it', () => {
    expect(stepMenu(at('rumble'), { ...none, adjust: 1 }, S).settings.rumbleOn).toBe(false)
    expect(stepMenu(at('rumble'), { ...none, select: true }, S).settings.rumbleOn).toBe(false)
    expect(stepMenu(at('rumble'), { ...none, adjust: -1 }, { ...S, rumbleOn: false }).settings.rumbleOn).toBe(true)
  })
  it('strength steps by 10 within 0..100, only with left / right', () => {
    expect(stepMenu(at('strength'), { ...none, adjust: -1 }, S).settings.rumbleStrength).toBe(90)
    expect(stepMenu(at('strength'), { ...none, adjust: 1 }, S).settings.rumbleStrength).toBe(100)
    expect(stepMenu(at('strength'), { ...none, adjust: -1 }, { ...S, rumbleStrength: 0 }).settings.rumbleStrength).toBe(0)
    expect(stepMenu(at('strength'), { ...none, select: true }, S).settings.rumbleStrength).toBe(100)
  })
  it('invert look and controls panel toggle', () => {
    expect(stepMenu(at('invert'), { ...none, select: true }, S).settings.invertY).toBe(false)
    expect(stepMenu(at('controls'), { ...none, adjust: 1 }, S).settings.showControls).toBe(false)
  })
  it('scene: left = previous, right or Cross = next', () => {
    expect(stepMenu(at('scene'), { ...none, adjust: -1 }, S).scene).toBe(-1)
    expect(stepMenu(at('scene'), { ...none, adjust: 1 }, S).scene).toBe(1)
    expect(stepMenu(at('scene'), { ...none, select: true }, S).scene).toBe(1)
  })
  it('reset map needs a second press; moving, adjusting or Circle cancels the first; Circle cancelling does not resume, Options / P do', () => {
    const m = at('reset')
    expect(stepMenu(m, { ...none, select: true }, S).resetMap).toBe(false)
    expect(m.confirming).toBe(true)
    const back = stepMenu(m, { ...none, back: true, circle: true }, S)
    expect(back).toMatchObject({ resume: false, resetMap: false })
    expect(m.confirming).toBe(false)
    stepMenu(m, { ...none, select: true }, S)
    stepMenu(m, { ...none, adjust: 1 }, S)
    expect(m.confirming).toBe(false) // changing a value on the Reset row cancels too
    stepMenu(m, { ...none, select: true }, S)
    const opt = stepMenu(m, { ...none, back: true }, S) // Options / P: always resumes
    expect(opt).toMatchObject({ resume: true, resetMap: false })
    stepMenu(m, { ...none, move: -1 }, S)
    expect(m.confirming).toBe(false)
    const m2 = at('reset')
    stepMenu(m2, { ...none, select: true }, S)
    expect(stepMenu(m2, { ...none, select: true }, S)).toMatchObject({ resetMap: true, resume: false })
    expect(m2.confirming).toBe(false)
  })
  it('never changes the settings it was given', () => {
    const s = { ...S }
    stepMenu(at('rumble'), { ...none, select: true }, s)
    expect(s).toEqual(S)
  })
  it('row values read clearly', () => {
    expect(menuValue('rumble', S, undefined, false)).toBe('On')
    expect(menuValue('strength', { ...S, rumbleStrength: 30 }, undefined, false)).toBe('30%')
    expect(menuValue('scene', S, undefined, false)).toBe('free sailing')
    expect(menuValue('scene', S, 'rim', false)).toBe('rim')
    expect(menuValue('reset', S, undefined, true)).toMatch(/again/)
    expect(menuValue('controls', { ...S, showControls: false, shipLanterns: 'on' as const, tiltSteering: true, minimap: 'far' as const, minimapNorthUp: true, ambientOcclusion: 'off' as const, quality: 'medium' as const }, undefined, false)).toBe('Hidden')
  })
})

describe('Q294 slice C: the Quality setting and the report row', () => {
  const press = (m: MenuState, input: Partial<MenuInput>, st = DEFAULT_SETTINGS, items = MENU_ITEMS) => stepMenu(m, { move: 0, adjust: 0, select: false, back: false, ...input }, st, items)
  it('quality defaults to auto; an old save without it (or with garbage) decodes to auto; the four modes round-trip', () => {
    expect(DEFAULT_SETTINGS.quality).toBe('auto')
    expect(decodeSettings('{"rumbleOn":false,"minimap":"far"}').quality).toBe('auto')
    expect(decodeSettings('{"quality":"ultra"}').quality).toBe('auto')
    expect(decodeSettings('{"quality":5}').quality).toBe('auto')
    for (const q of ['auto', 'high', 'medium', 'low'] as const) expect(decodeSettings(encodeSettings({ ...DEFAULT_SETTINGS, quality: q })).quality).toBe(q)
  })
  it('the Quality row follows Ambient occlusion and steps auto -> high -> medium -> low -> auto (right / Cross), left goes back', () => {
    for (const touch of [false, true]) { const items = menuItems(touch); expect(items.indexOf('quality')).toBe(items.indexOf('ao') + 1) }
    const m: MenuState = { sel: MENU_ITEMS.indexOf('quality'), confirming: false }
    let st = DEFAULT_SETTINGS
    const seen: string[] = []
    for (let i = 0; i < 4; i++) { st = press(m, { adjust: 1 }, st).settings; seen.push(st.quality) }
    expect(seen).toEqual(['high', 'medium', 'low', 'auto'])
    expect(press(m, { select: true }, st).settings.quality).toBe('high')
    expect(press(m, { adjust: -1 }, st).settings.quality).toBe('low')
  })
  it('the report row exists only when a report is ready, sits before Reset everything, and activating it opens the panel (nothing else changes)', () => {
    for (const touch of [false, true]) {
      expect(menuItems(touch)).not.toContain('perfReport')
      const items = menuItems(touch, true)
      expect(items.indexOf('perfReport')).toBe(items.indexOf('reset') - 1)
      expect(menuItems(touch, true)).toBe(menuItems(touch, true)) // a constant list: its identity is how main.ts notices a change
      const m: MenuState = { sel: items.indexOf('perfReport'), confirming: false }
      const r = press(m, { select: true }, DEFAULT_SETTINGS, items)
      expect(r.report).toBe(true); expect(r.settings).toEqual(DEFAULT_SETTINGS); expect(r.resetMap).toBe(false)
      expect(press(m, { adjust: 1 }, DEFAULT_SETTINGS, items).report).toBe(false)
    }
  })
  it('the Quality row value: Auto (medium) shows the band of the current level; fixed modes show their name', () => {
    expect(menuValue('quality', DEFAULT_SETTINGS, undefined, false, false, 0)).toBe('Auto (high)')
    expect(menuValue('quality', DEFAULT_SETTINGS, undefined, false, false, 3)).toBe('Auto (medium)')
    expect(menuValue('quality', DEFAULT_SETTINGS, undefined, false, false, 9)).toBe('Auto (low)')
    expect(menuValue('quality', { ...DEFAULT_SETTINGS, quality: 'low' }, undefined, false, false, 0)).toBe('Low')
  })
})
