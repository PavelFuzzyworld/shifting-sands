import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearProgress } from '../src/mapStore.ts'
import { progressKey } from '../src/sim/explored.ts'
import { DEFAULT_SETTINGS, clampStrength, clampVolume, decodeSettings, encodeSettings, loadSettings, parseAmmo, saveSettings } from '../src/settings.ts'
import { DEVICE_MODES, MENU_ITEMS, TOUCH_MENU_ITEMS, VALUE_ROWS, shownControls, shownFamily, menuItems, newMenu, soundRows, stepCount, stepIndex, stepMenu, stepStates, tabOf, type MenuInput, type MenuItem, type MenuState } from '../src/sim/pauseMenu.ts'
import { menuLabel, menuValue } from '../src/ui/pauseMenu.ts'
import { INSTRUMENT_ORDER, MUSIC_AREAS } from '../src/sim/musicArea.ts'
import { MUSIC_AREA_NAME, MUSIC_INSTRUMENT_MENU, MUSIC_INSTRUMENT_TEXT } from '../src/content/about.ts'
import { PANEL_MODE_NAMES } from '../src/content/menu.ts'

describe('settings', () => {
  it('defaults: rumble at 100 %, invert look on, controls panel shown', () => {
    expect(decodeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS).toEqual({ rumbleStrength: 100, invertY: true, touchHelp: false, shipLanterns: 'auto', tiltSteering: false, minimap: 'mid', minimapNorthUp: false, compass: true, ambientOcclusion: 'off', quality: 'auto', allSound: true, soundOn: true, soundVolume: 30, musicOn: true, musicVolume: 70, musicEngine: 'auto', musicInstrument: 'regions', musicRegions: { dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute', forest: 'oboe' }, musicOff: [], mapLegend: 'auto', cannonAmmo: 'round' })
  })
  it('round-trips', () => {
    const s = { rumbleStrength: 40, invertY: false, touchHelp: true, shipLanterns: 'on' as const, tiltSteering: true, minimap: 'far' as const, minimapNorthUp: true, compass: false, ambientOcclusion: 'off' as const, quality: 'medium' as const, allSound: false, soundOn: false, soundVolume: 30, musicOn: false, musicVolume: 80, musicEngine: 'recorded' as const, musicInstrument: 'flute' as const, musicRegions: { dunes: 'oboe' as const, flats: 'piano' as const, badlands: 'harp' as const, green: 'choir' as const, forest: 'flute' as const }, musicOff: ['reverie'], mapLegend: 'on' as const, cannonAmmo: 'chain' as const }
    expect(decodeSettings(encodeSettings(s))).toEqual(s)
  })
  it('the cannons\' ammunition (Pavel 2026-11-20): chain survives a round trip; old data and junk give round', () => {
    expect(decodeSettings(encodeSettings({ ...DEFAULT_SETTINGS, cannonAmmo: 'chain' })).cannonAmmo).toBe('chain')
    expect(decodeSettings('{}').cannonAmmo).toBe('round'); expect(decodeSettings('{"cannonAmmo":"grape"}').cannonAmmo).toBe('round'); expect(decodeSettings('{"cannonAmmo":3}').cannonAmmo).toBe('round'); expect(parseAmmo('chain')).toBe('chain')
  })
  it('map legend (Q299): old data and junk give auto (hidden on touch, marks elsewhere); on and off are kept, the old pages marks / ground read as on', () => {
    expect(decodeSettings('{}').mapLegend).toBe('auto')
    expect(decodeSettings('{"mapLegend":"sparkly"}').mapLegend).toBe('auto')
    expect(decodeSettings('{"mapLegend":7}').mapLegend).toBe('auto')
    for (const m of ['off', 'on']) expect(decodeSettings(`{"mapLegend":"${m}"}`).mapLegend).toBe(m)
    for (const m of ['marks', 'ground']) expect(decodeSettings(`{"mapLegend":"${m}"}`).mapLegend).toBe('on')
  })
  it('ambient occlusion: old data and junk give off; the three words are kept', () => {
    expect(decodeSettings('{}').ambientOcclusion).toBe('off')
    expect(decodeSettings('{"ambientOcclusion":"sparkly"}').ambientOcclusion).toBe('off')
    for (const m of ['auto', 'on', 'off']) expect(decodeSettings(`{"aoV2":true,"ambientOcclusion":"${m}"}`).ambientOcclusion).toBe(m)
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
  it('Q717 the compass strip: on by default (old saves too), only a boolean loads, the Display row toggles it', () => {
    expect(DEFAULT_SETTINGS.compass).toBe(true)
    expect(decodeSettings('{"rumbleOn":false}').compass).toBe(true)
    expect(decodeSettings('{"compass":"no"}').compass).toBe(true)
    expect(decodeSettings('{"compass":false}').compass).toBe(false)
    const m = newMenu()
    m.sel = MENU_ITEMS.indexOf('compass')
    expect(stepMenu(m, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS).settings.compass).toBe(false)
    expect(stepMenu(m, { move: 0, adjust: 0, select: true, back: false }, { ...DEFAULT_SETTINGS, compass: false }).settings.compass).toBe(true)
    expect(stepMenu(m, { move: 0, adjust: 1, select: false, back: false }, DEFAULT_SETTINGS).settings.compass).toBe(false) // (Right / Left toggle it like the other check boxes: 'compass' is a value row)
    expect(stepMenu(m, { move: 0, adjust: -1, select: false, back: false }, { ...DEFAULT_SETTINGS, compass: false }).settings.compass).toBe(true)
    expect(menuValue('compass', DEFAULT_SETTINGS, undefined, false)).toBe('On')
    expect(menuValue('compass', { ...DEFAULT_SETTINGS, compass: false }, undefined, false)).toBe('Off')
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
    const s = { rumbleStrength: 30, invertY: false, touchHelp: true, shipLanterns: 'on' as const, tiltSteering: true, minimap: 'far' as const, minimapNorthUp: true, compass: false, ambientOcclusion: 'off' as const, quality: 'medium' as const, allSound: false, soundOn: false, soundVolume: 30, musicOn: false, musicVolume: 80, musicEngine: 'recorded' as const, musicInstrument: 'flute' as const, musicRegions: { dunes: 'oboe' as const, flats: 'piano' as const, badlands: 'harp' as const, green: 'choir' as const, forest: 'flute' as const }, musicOff: ['reverie'], mapLegend: 'on' as const, cannonAmmo: 'chain' as const }
    expect(saveSettings(s)).toBe(true)
    expect(loadSettings()).toEqual(s)
    store.set(progressKey(7), 'x')
    expect(clearProgress(7)).toBe(true)
    expect(store.has(progressKey(7))).toBe(false)
  })
})

describe('pause menu', () => {
  const none: MenuInput = { move: 0, adjust: 0, select: false, back: false, circle: false }
  const at = (item: (typeof MENU_ITEMS)[number]): MenuState => ({ sel: MENU_ITEMS.indexOf(item), tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 })
  const S = DEFAULT_SETTINGS
  it('starts on Resume; up / down move with wrap; Cross on Resume resumes', () => {
    const m = newMenu(), game = menuItems(false, false, 0)
    expect(game[m.sel]).toBe('resume')
    stepMenu(m, { ...none, move: -1 }, S, game)
    expect(game[m.sel]).toBe('channel')
    stepMenu(m, { ...none, move: 1 }, S, game)
    expect(m.sel).toBe(0)
    expect(stepMenu(m, { ...none, select: true }, S, game).resume).toBe(true)
    expect(stepMenu(m, { ...none, adjust: 1 }, S, game).resume).toBe(false)
  })
  it('Circle / Options (back) resumes', () => {
    expect(stepMenu(newMenu(), { ...none, back: true }, S).resume).toBe(true)
    expect(stepMenu(newMenu(), { ...none, back: true, circle: true }, S).resume).toBe(true)
  })
  it('there is no separate rumble on / off row (the Rumble row at 0 % is the switch)', () => {
    expect(MENU_ITEMS).not.toContain('rumble' as never)
    expect(TOUCH_MENU_ITEMS).not.toContain('rumble' as never)
    expect(MENU_ITEMS).toContain('strength')
    expect(TOUCH_MENU_ITEMS).toContain('strength')
  })
  it('an old save with rumbleOn: false decodes to strength 0 (rumbleOn: true keeps the strength); the key is no longer written', () => {
    expect(decodeSettings('{"rumbleOn":false}').rumbleStrength).toBe(0)
    expect(decodeSettings('{"rumbleOn":false,"rumbleStrength":40}').rumbleStrength).toBe(0)
    expect(decodeSettings('{"rumbleOn":true,"rumbleStrength":40}').rumbleStrength).toBe(40)
    expect(decodeSettings('{"rumbleOn":true}').rumbleStrength).toBe(100)
    expect(encodeSettings(DEFAULT_SETTINGS)).not.toContain('rumbleOn')
    expect(decodeSettings('{"rumbleOn":false,"invertY":false}')).toEqual({ ...DEFAULT_SETTINGS, rumbleStrength: 0, invertY: false })
  })
  it('strength steps by 10 within 0..100, only with left / right', () => {
    expect(stepMenu(at('strength'), { ...none, adjust: -1 }, S).settings.rumbleStrength).toBe(90)
    expect(stepMenu(at('strength'), { ...none, adjust: 1 }, S).settings.rumbleStrength).toBe(100)
    expect(stepMenu(at('strength'), { ...none, adjust: -1 }, { ...S, rumbleStrength: 0 }).settings.rumbleStrength).toBe(0)
    expect(stepMenu(at('strength'), { ...none, select: true }, S).settings.rumbleStrength).toBe(0) // Cross: Off (the stop route on a pad)
    expect(stepMenu(at('strength'), { ...none, select: true }, { ...S, rumbleStrength: 0 }).settings.rumbleStrength).toBe(100) // ... and back to full
    let v = S.rumbleStrength
    for (let i = 0; i < 10; i++) v = stepMenu(at('strength'), { ...none, adjust: -1 }, { ...S, rumbleStrength: v }).settings.rumbleStrength
    expect(v).toBe(0) // ten left presses reach 0 % = Off
  })
  it('invert look toggles; there is no Controls panel row any more (Pavel, 2026-11-16: the Controls tab always shows the panel), the touch help is off by default and an old showControls save is ignored', () => {
    expect(stepMenu(at('invert'), { ...none, select: true }, S).settings.invertY).toBe(false)
    expect(MENU_ITEMS).not.toContain('controls' as never)
    expect(DEFAULT_SETTINGS.touchHelp).toBe(false)
    expect(decodeSettings('{"showControls":true}').touchHelp).toBe(false) // (old saves with the help on start clean)
    expect(decodeSettings('{"touchHelp":true}').touchHelp).toBe(true)
  })
  it('Q362 Controls tab: the Controller shown row steps Connected -> PlayStation -> Xbox -> Nintendo -> Keyboard (wrapping, Cross = next), changes no setting; only the panel follows it', () => {
    const m = newMenu(); m.tab = 3; m.sel = 3
    const rows = menuItems(false, false, 3), step = (i: Partial<MenuInput>) => stepMenu(m, { ...none, ...i }, S, rows)
    expect(rows[3]).toBe('controllerView'); expect(VALUE_ROWS.has('controllerView')).toBe(true)
    const seen: string[] = []
    for (let k = 0; k < 5; k++) { expect(step({ adjust: 1 }).settings).toEqual(S); seen.push(m.device) }
    expect(seen).toEqual(['playstation', 'xbox', 'nintendo', 'keyboard', 'connected'])
    step({ adjust: -1 }); expect(m.device).toBe('keyboard')
    step({ select: true }); expect(m.device).toBe('connected')
    expect(DEVICE_MODES).toHaveLength(5)
    expect(shownFamily('connected', 'xbox')).toBe('xbox'); expect(shownFamily('connected', null)).toBeNull()
    expect(shownFamily('playstation', 'xbox')).toBe('playstation'); expect(shownFamily('keyboard', 'xbox')).toBeNull(); expect(shownFamily('nintendo', null)).toBe('nintendo')
    expect(menuValue('controllerView', S, undefined, false, false, 0, false, 'running', 'auto', 'nintendo')).toBe('Nintendo')
    expect(menuValue('controllerView', S, undefined, false)).toBe('Connected')
    expect(newMenu().device).toBe('connected') // not saved: a new pause starts on the real device
  })
  it('Q362 Controls tab: the Controls shown row steps Auto -> Regular -> Debug (left / right wrap, Cross = next), changes no setting, and the panel follows the mode and (in Auto) the time', () => {
    const m = newMenu(); m.tab = 3; m.sel = 2
    const rows = menuItems(false, false, 3)
    expect(rows).toEqual(['strength', 'invert', 'controlsView', 'controllerView']); expect(menuItems(true, false, 3)).toEqual(['strength', 'invert', 'tilt'])
    const step = (i: Partial<MenuInput>) => stepMenu(m, { ...none, ...i }, S, rows)
    expect(step({ adjust: 1 }).settings).toEqual(S); expect(m.panel).toBe('regular')
    step({ select: true }); expect(m.panel).toBe('debug')
    step({ adjust: 1 }); expect(m.panel).toBe('auto')
    step({ adjust: -1 }); expect(m.panel).toBe('debug')
    expect(menuValue('controlsView', S, undefined, false, false, 0, false, 'running', 'regular')).toBe(PANEL_MODE_NAMES.regular)
    expect(menuValue('controlsView', S, undefined, false)).toBe(PANEL_MODE_NAMES.auto)
    expect(VALUE_ROWS.has('controlsView')).toBe(true) // arrows only on a tap or click
    const tap = stepMenu({ ...m, sel: 0 }, { ...none, pick: 2, pickSide: 0 }, S, rows); expect(tap.settings).toEqual(S) // away from the arrows: only selects
    expect(shownControls('regular', 99)).toBe('regular'); expect(shownControls('debug', 0)).toBe('debug')
    expect([0, 3.9, 4, 7.9, 8, 12].map((t) => shownControls('auto', t))).toEqual(['regular', 'regular', 'debug', 'debug', 'regular', 'debug'])
  })
  it('scene: left = previous, right or Cross = next', () => {
    expect(stepMenu(at('scene'), { ...none, adjust: -1 }, S).scene).toBe(-1)
    expect(stepMenu(at('scene'), { ...none, adjust: 1 }, S).scene).toBe(1)
    expect(stepMenu(at('scene'), { ...none, select: true }, S).scene).toBe(1)
  })
  it('the Version row needs a second press; moving, adjusting or Circle cancels the first; Circle cancelling does not resume, Options / P do', () => {
    const m = at('channel')
    expect(stepMenu(m, { ...none, select: true }, S).channel).toBe(false)
    expect(m.armed).toBe('channel')
    const back = stepMenu(m, { ...none, back: true, circle: true }, S)
    expect(back).toMatchObject({ resume: false, channel: false })
    expect(m.armed).toBeUndefined()
    stepMenu(m, { ...none, select: true }, S)
    stepMenu(m, { ...none, adjust: 1 }, S)
    expect(m.armed).toBeUndefined() // changing a value on the Version row cancels too
    stepMenu(m, { ...none, select: true }, S)
    const opt = stepMenu(m, { ...none, back: true }, S) // Options / P: always resumes
    expect(opt).toMatchObject({ resume: true, channel: false })
    stepMenu(m, { ...none, move: -1 }, S)
    expect(m.armed).toBeUndefined()
    const m2 = at('channel')
    stepMenu(m2, { ...none, select: true }, S)
    expect(stepMenu(m2, { ...none, select: true }, S)).toMatchObject({ channel: true, resume: false })
    expect(m2.armed).toBeUndefined()
    stepMenu(m2, { ...none, select: true }, S) // armed again, then Options / P resume: the menu's reset (Object.assign(menu, newMenu()) in main.ts) drops it
    stepMenu(m2, { ...none, back: true }, S)
    expect(m2.armed).toBe('channel') // (a resume alone keeps it: the reset below clears it)
    Object.assign(m2, newMenu())
    expect(m2.armed).toBeUndefined()
  })
  it('never changes the settings it was given', () => {
    const s = { ...S }
    stepMenu(at('strength'), { ...none, select: true }, s)
    expect(s).toEqual(S)
  })
  it('row values read clearly', () => {
    expect(menuValue('strength', S, undefined, false)).toBe('100%')
    expect(menuValue('strength', { ...S, rumbleStrength: 0 }, undefined, false)).toBe('Off')
    expect(menuValue('strength', { ...S, rumbleStrength: 30 }, undefined, false)).toBe('30%')
    expect(menuValue('scene', S, undefined, false)).toBe('free sailing')
    expect(menuValue('scene', S, 'rim', false)).toBe('rim')
    expect(menuValue('channel', S, undefined, true)).toMatch(/again/i)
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
    const m: MenuState = { sel: MENU_ITEMS.indexOf('quality'), tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }
    let st = DEFAULT_SETTINGS
    const seen: string[] = []
    for (let i = 0; i < 4; i++) { st = press(m, { adjust: 1 }, st).settings; seen.push(st.quality) }
    expect(seen).toEqual(['high', 'medium', 'low', 'auto'])
    expect(press(m, { select: true }, st).settings.quality).toBe('high')
    expect(press(m, { adjust: -1 }, st).settings.quality).toBe('low')
  })
  it('the report row exists only when a report is ready, is the last row (after the Version row), and activating it opens the panel (nothing else changes)', () => {
    for (const touch of [false, true]) {
      expect(menuItems(touch)).not.toContain('perfReport')
      const items = menuItems(touch, true)
      expect(items.indexOf('perfReport')).toBe(items.indexOf('channel') + 1)
      expect(menuItems(touch, true)).toBe(menuItems(touch, true)) // a constant list: its identity is how main.ts notices a change
      const m: MenuState = { sel: items.indexOf('perfReport'), tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }
      const r = press(m, { select: true }, DEFAULT_SETTINGS, items)
      expect(r.report).toBe(true); expect(r.settings).toEqual(DEFAULT_SETTINGS); expect(r.channel).toBe(false)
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

describe('sound settings (Q195)', () => {
  const press = (m: MenuState, input: Partial<MenuInput>, st = DEFAULT_SETTINGS, items = MENU_ITEMS) => stepMenu(m, { move: 0, adjust: 0, select: false, back: false, ...input }, st, items)
  it('old saved data has sound on at 30 % (Q689; was 60 %); junk falls back; the volume rounds and clamps', () => {
    expect(decodeSettings('{"rumbleOn":false}')).toMatchObject({ soundOn: true, soundVolume: 30, mapLegend: 'auto' })
    expect(decodeSettings('{"soundOn":"no","soundVolume":"loud"}')).toMatchObject({ soundOn: true, soundVolume: 30, mapLegend: 'auto' })
    expect(decodeSettings('{"soundOn":false,"soundVolume":37}')).toMatchObject({ soundOn: false, soundVolume: 40 })
    expect(clampVolume(250)).toBe(100); expect(clampVolume(-4)).toBe(0)
  })
  it('All sound is the first row of the Sound tab (Q561; was Sound, Q362), Resume the first of the Game tab, in the desktop and touch lists', () => {
    for (const touch of [false, true]) { expect(menuItems(touch, false, 0)[0]).toBe('resume'); expect(menuItems(touch, false, 1)[0]).toBe('allSound') }
  })
  it('left / right change the volume by 10; raising switches sound on; Cross toggles on / off and keeps the volume', () => {
    const m: MenuState = { sel: MENU_ITEMS.indexOf('sound'), tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }
    expect(press(m, { adjust: 1 }).settings.soundVolume).toBe(40)
    expect(press(m, { adjust: -1 }).settings.soundVolume).toBe(20)
    expect(press(m, { adjust: 1 }, { ...DEFAULT_SETTINGS, soundOn: false }).settings.soundOn).toBe(true)
    const off = press(m, { select: true }).settings
    expect(off).toMatchObject({ soundOn: false, soundVolume: 30 })
    expect(press(m, { select: true }, off).settings).toMatchObject({ soundOn: true, soundVolume: 30, mapLegend: 'auto' })
    expect(press(m, { adjust: 1 }, { ...DEFAULT_SETTINGS, soundVolume: 100 }).settings.soundVolume).toBe(100)
  })
  it('the value reads Off at volume 0 or when off, else the percent; while the engine is locked it says how to start it', () => {
    expect(menuValue('sound', DEFAULT_SETTINGS, undefined, false)).toBe('30%')
    expect(menuValue('sound', { ...DEFAULT_SETTINGS, soundOn: false }, undefined, false)).toBe('Off')
    expect(menuValue('sound', { ...DEFAULT_SETTINGS, soundVolume: 0 }, undefined, false)).toBe('Off')
    expect(menuValue('sound', DEFAULT_SETTINGS, undefined, false, false, 0, false, 'locked')).toBe('30% (click or tap to start)')
    expect(menuValue('sound', DEFAULT_SETTINGS, undefined, false, false, 0, true, 'locked')).toBe('30% (tap)')
    expect(menuValue('sound', { ...DEFAULT_SETTINGS, soundOn: false }, undefined, false, false, 0, false, 'locked')).toBe('Off')
  })
  it('Q735 instruments: old saves get By region with Pavel\'s map; junk falls back; the Instrument row and (By region) one row per area sit under the engine (the pieces: the Music tab); they step and read', () => {
    expect(decodeSettings('{}')).toMatchObject({ musicInstrument: 'regions', musicRegions: { dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute', forest: 'oboe' } })
    expect(decodeSettings('{"musicInstrument":"kazoo","musicRegions":{"dunes":"choir","flats":"kazoo","forest":7}}')).toMatchObject({ musicInstrument: 'regions', musicRegions: { dunes: 'choir', flats: 'piano', badlands: 'choir', green: 'flute', forest: 'oboe' } })
    expect(decodeSettings('{"musicRegions":null}').musicRegions).toEqual({ dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute', forest: 'oboe' })
    const one = { ...DEFAULT_SETTINGS, musicInstrument: 'oboe' as const }
    expect(decodeSettings(encodeSettings(one)).musicInstrument).toBe('oboe')
    expect(soundRows(DEFAULT_SETTINGS)).toBe('regions'); expect(soundRows(one)).toBe(true); expect(soundRows({ ...DEFAULT_SETTINGS, musicOn: false })).toBe(false)
    for (const touch of [false, true]) {
      const reg = menuItems(touch, false, 1, 'regions'), single = menuItems(touch, false, 1, true)
      expect(reg.slice(0, 11)).toEqual(['allSound', 'sound', 'musicOn', 'music', 'musicEngine', 'musicInstrument', 'musicDunes', 'musicFlats', 'musicBadlands', 'musicGreen', 'musicForest'])
      expect(reg).toHaveLength(11)
      expect(single.slice(4)).toEqual(['musicEngine', 'musicInstrument'])
      expect(menuItems(touch, false, 2, 'regions')[0]).toBe('musicAll') // (the pieces: the Music tab)
      expect(menuItems(touch, false, 1, 'regions')).toBe(reg) // (lists keep their identity)
    }
    const items = menuItems(false, false, 1, 'regions'), at = (item: MenuItem): MenuState => ({ sel: items.indexOf(item), tab: 1, panel: 'auto', device: 'connected', aboutTop: 0 })
    const step = (item: MenuItem, i: Partial<MenuInput>, s = DEFAULT_SETTINGS) => stepMenu(at(item), { move: 0, adjust: 0, select: false, back: false, ...i }, s, items).settings
    expect(step('musicInstrument', { adjust: 1 }).musicInstrument).toBe('piano')
    expect(step('musicInstrument', { adjust: -1 }).musicInstrument).toBe('harpsichord') // (Q778: the last of the 24)
    expect(step('musicInstrument', { select: true }).musicInstrument).toBe('piano') // (Cross = right)
    expect(step('musicInstrument', { adjust: 1 }, { ...one, musicInstrument: 'harpsichord' }).musicInstrument).toBe('regions') // (wraps)
    const d = step('musicDunes', { adjust: 1 })
    expect(d.musicRegions).toEqual({ dunes: 'choir', flats: 'piano', badlands: 'choir', green: 'flute', forest: 'oboe' }) // (harp -> choir: piano, harp, choir, flute, oboe)
    expect(DEFAULT_SETTINGS.musicRegions.dunes).toBe('harp') // (the default object is never changed in place)
    expect(step('musicForest', { adjust: 1 }).musicRegions.forest).toBe('strings') // (oboe -> strings, Q778)
    expect(step('musicForest', { adjust: 1 }, { ...DEFAULT_SETTINGS, musicRegions: { ...DEFAULT_SETTINGS.musicRegions, forest: 'harpsichord' } }).musicRegions.forest).toBe('piano') // (wraps)
    expect(menuValue('musicInstrument', DEFAULT_SETTINGS, undefined, false)).toBe(MUSIC_INSTRUMENT_MENU.regions); expect(menuValue('musicInstrument', one, undefined, false)).toBe(MUSIC_INSTRUMENT_TEXT.oboe)
    expect(menuValue('musicGreen', DEFAULT_SETTINGS, undefined, false)).toBe(MUSIC_INSTRUMENT_TEXT.flute); expect(menuLabel('musicGreen')).toBe(MUSIC_AREA_NAME.green); expect(menuLabel('musicInstrument')).toBe(MUSIC_INSTRUMENT_MENU.row)
    expect(stepCount('musicInstrument')).toBe(25); expect(stepCount('musicBadlands')).toBe(24); expect(stepIndex('musicBadlands', DEFAULT_SETTINGS, at('musicBadlands'))).toBe(2)
    expect(stepStates('musicFlats', DEFAULT_SETTINGS, at('musicFlats')).map((x) => x.s.musicRegions.flats)).toEqual([...INSTRUMENT_ORDER])
    // Q778: 24 instruments: each has a label (short, so the value column holds it on the phone too), and every one shows as a region's value and as the single choice
    for (const a of MUSIC_AREAS) { expect(MUSIC_INSTRUMENT_TEXT[a].length).toBeGreaterThan(0); expect(MUSIC_INSTRUMENT_TEXT[a].length).toBeLessThanOrEqual(12); expect(menuValue('musicInstrument', { ...one, musicInstrument: a }, undefined, true)).toBe(MUSIC_INSTRUMENT_TEXT[a]); expect(menuValue('musicDunes', { ...DEFAULT_SETTINGS, musicRegions: { ...DEFAULT_SETTINGS.musicRegions, dunes: a } }, undefined, true)).toBe(MUSIC_INSTRUMENT_TEXT[a]) }
    expect(new Set(MUSIC_AREAS.map((a) => MUSIC_INSTRUMENT_TEXT[a])).size).toBe(24)
    { let st = DEFAULT_SETTINGS; const seen = new Set<string>(); for (let i = 0; i < 25; i++) { seen.add(st.musicInstrument); st = step('musicInstrument', { adjust: 1 }, st) } expect(seen.size).toBe(25); expect(st.musicInstrument).toBe('regions') } // (right 25 times: every choice once, back at the start)
    { let st = DEFAULT_SETTINGS; for (let i = 0; i < INSTRUMENT_ORDER.length; i++) st = step('musicGreen', { adjust: -1 }, st); expect(st.musicRegions.green).toBe('flute') } // (left all the way round)
    // (old saves: written with five instruments, still valid and unchanged; a saved new instrument round-trips)
    expect(decodeSettings(JSON.stringify({ musicInstrument: 'oboe', musicRegions: { dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute', forest: 'oboe' } })).musicInstrument).toBe('oboe')
    expect(decodeSettings(encodeSettings({ ...DEFAULT_SETTINGS, musicInstrument: 'ocarina', musicRegions: { ...DEFAULT_SETTINGS.musicRegions, forest: 'marimba' } }))).toMatchObject({ musicInstrument: 'ocarina', musicRegions: { forest: 'marimba' } })
    expect(decodeSettings(JSON.stringify({ musicInstrument: 'theremin', musicRegions: { forest: 'theremin' } }))).toMatchObject({ musicInstrument: 'regions', musicRegions: { forest: 'oboe' } })
    expect(tabOf('musicDunes')).toBe(1); expect(tabOf('musicInstrument')).toBe(1); expect(tabOf('musicAll')).toBe(2)
  })
  it('Music (Q333): old saved data has music on at 70 % (Q689; was 50); junk falls back; the row is right after Sound and works like it', () => {
    // Q349 S2: the music engine setting: old saves and junk give 'auto', the three words are kept, the row steps through them
    expect(decodeSettings('{}').musicEngine).toBe('auto')
    expect(decodeSettings('{"musicEngine":"turbo"}').musicEngine).toBe('auto')
    expect(decodeSettings('{"musicEngine":3}').musicEngine).toBe('auto')
    for (const m of ['auto', 'live', 'recorded']) expect(decodeSettings(`{"musicEngine":"${m}"}`).musicEngine).toBe(m)
    expect(decodeSettings(encodeSettings({ ...DEFAULT_SETTINGS, musicEngine: 'live' })).musicEngine).toBe('live')
    expect(menuItems(false, false, 1)[4]).toBe('musicEngine')
    const eng = (s: typeof DEFAULT_SETTINGS, adjust: -1 | 1) => press({ sel: MENU_ITEMS.indexOf('musicEngine'), tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }, { adjust }, s).settings.musicEngine
    expect(eng(DEFAULT_SETTINGS, 1)).toBe('live'); expect(eng({ ...DEFAULT_SETTINGS, musicEngine: 'live' }, 1)).toBe('recorded'); expect(eng({ ...DEFAULT_SETTINGS, musicEngine: 'recorded' }, 1)).toBe('auto'); expect(eng(DEFAULT_SETTINGS, -1)).toBe('recorded')
    expect(menuValue('musicEngine', DEFAULT_SETTINGS, undefined, false)).toBe('Auto'); expect(menuValue('musicEngine', { ...DEFAULT_SETTINGS, musicEngine: 'recorded' }, undefined, false)).toBe('Recorded')
    expect(decodeSettings('{"soundOn":false}')).toMatchObject({ musicOn: true, musicVolume: 70 })
    expect(decodeSettings('{"musicOn":"no","musicVolume":"loud"}')).toMatchObject({ musicOn: true, musicVolume: 70 })
    expect(decodeSettings('{"musicOn":false,"musicVolume":73}')).toMatchObject({ musicOn: false, musicVolume: 70 })
    expect(decodeSettings(encodeSettings({ ...DEFAULT_SETTINGS, musicOn: false, musicVolume: 20 }))).toMatchObject({ musicOn: false, musicVolume: 20 })
    for (const touch of [false, true]) expect(menuItems(touch, false, 1)).toEqual(['allSound', 'sound', 'musicOn', 'music', 'musicEngine']) // (the Sound tab: All sound, Sound, Music on, Music, Music engine; Q561, Q349)
    const m: MenuState = { sel: MENU_ITEMS.indexOf('music'), tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }
    expect(press(m, { adjust: 1 }).settings.musicVolume).toBe(80)
    expect(press(m, { adjust: -1 }).settings).toMatchObject({ musicVolume: 60, soundVolume: 30 })
    expect(press(m, { adjust: 1 }, { ...DEFAULT_SETTINGS, musicOn: false }).settings.musicOn).toBe(true)
    const off = press(m, { select: true }).settings
    expect(off).toMatchObject({ musicOn: false, musicVolume: 70, soundOn: true })
    expect(press(m, { select: true }, { ...off, musicVolume: 0 }).settings).toMatchObject({ musicOn: true, musicVolume: 70 })
    const tm: MenuState = { sel: 0, tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }, ti = menuItems(true), row = ti.indexOf('music') // a tap on the left `<` / right `>` arrow of the row (src/ui/pauseMenu.ts menuArrowAt)
    for (const item of ['music', 'sound', 'strength', 'quality'] as const) { // (Pavel, 2026-11-16: a tap or click on a value row away from its arrows only selects it: nothing changes)
      const m0: MenuState = { sel: 0, tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }, k = ti.indexOf(item), r0 = stepMenu(m0, { move: 0, adjust: 0, select: false, back: false, pick: k, pickSide: 0 }, DEFAULT_SETTINGS, ti)
      expect(r0.settings, item).toEqual(DEFAULT_SETTINGS)
      expect(m0.sel, item).toBe(k)
    }
    expect(stepMenu(tm, { move: 0, adjust: 0, select: false, back: false, pick: row, pickSide: -1 }, DEFAULT_SETTINGS, ti).settings.musicVolume).toBe(60)
    expect(stepMenu(tm, { move: 0, adjust: 0, select: false, back: false, pick: row, pickSide: 1 }, DEFAULT_SETTINGS, ti).settings.musicVolume).toBe(80)
    expect(menuValue('music', DEFAULT_SETTINGS, undefined, false)).toBe('70%')
    expect(menuValue('music', { ...DEFAULT_SETTINGS, musicOn: false }, undefined, false)).toBe('Off')
    expect(menuValue('music', DEFAULT_SETTINGS, undefined, false, false, 0, true, 'locked')).toBe('70% (tap)')
  })
  it('ambient occlusion: an old save with a stored value (no aoV2 mark) is reset once to off; a save made now keeps the choice', () => {
    expect(decodeSettings('{"ambientOcclusion":"auto"}').ambientOcclusion).toBe('off')
    expect(decodeSettings('{"ambientOcclusion":"on"}').ambientOcclusion).toBe('off')
    const saved = encodeSettings({ ...DEFAULT_SETTINGS, ambientOcclusion: 'on' })
    expect(decodeSettings(saved).ambientOcclusion).toBe('on')
  })
})

describe('All sound and Music on (Q561)', () => {
  it('old saved data has no All sound and gets it on; junk is ignored', () => {
    expect(decodeSettings('{"soundOn":true}').allSound).toBe(true)
    expect(decodeSettings('{"allSound":"no"}').allSound).toBe(true)
    expect(decodeSettings('{"allSound":false}').allSound).toBe(false)
  })
})
describe('All sound silences everything (Q561)', () => {
  it('the world, the music and the menu clicks are 0 while All sound is off, and keep their levels otherwise', async () => {
    const { masterGain, musicGain } = await import('../src/audio/mix.ts')
    const { uiGain } = await import('../src/audio/uiSounds.ts')
    const on = { ...DEFAULT_SETTINGS }, off = { ...DEFAULT_SETTINGS, allSound: false }
    expect(masterGain(off, false, false, false)).toBe(0); expect(musicGain(off, false)).toBe(0); expect(uiGain(off, false)).toBe(0)
    expect(masterGain(on, false, false, false)).toBeGreaterThan(0); expect(musicGain(on, false)).toBeGreaterThan(0); expect(uiGain(on, false)).toBeGreaterThan(0)
  })
})

describe('the All sound and Music on check boxes (Q561)', () => {
  const press = (m: MenuState, input: Partial<MenuInput>, st = DEFAULT_SETTINGS, items = MENU_ITEMS) => stepMenu(m, { move: 0, adjust: 0, select: false, back: false, ...input }, st, items)
  it('Cross toggles them; Music on switched on at volume 0 restores the default volume', () => {
    const at = (item: 'allSound' | 'musicOn'): MenuState => ({ sel: MENU_ITEMS.indexOf(item), tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 })
    expect(press(at('allSound'), { select: true }).settings.allSound).toBe(false)
    expect(press(at('allSound'), { select: true }, { ...DEFAULT_SETTINGS, allSound: false }).settings.allSound).toBe(true)
    expect(press(at('musicOn'), { select: true }).settings.musicOn).toBe(false)
    expect(press(at('musicOn'), { select: true }, { ...DEFAULT_SETTINGS, musicOn: false, musicVolume: 0 }).settings).toMatchObject({ musicOn: true, musicVolume: 70 })
  })
})
