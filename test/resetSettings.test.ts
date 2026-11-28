import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SETTINGS_KEY, decodeSettings, defaultSettings, encodeSettings, resetSettings } from '../src/settings.ts'
import { PERF_STORAGE_KEY } from '../src/sim/perfSave.ts'
import { MENU_TABS, menuItems, newMenu, stepMenu, type MenuInput } from '../src/sim/pauseMenu.ts'
import { COMPACT_LABEL, menuLabel, menuValue } from '../src/ui/pauseMenu.ts'
import { RESET_SETTINGS_TEXT } from '../src/content/menu.ts'

const none: MenuInput = { move: 0, adjust: 0, select: false, back: false }

describe('Reset settings (Q759)', () => {
  it('removes the settings and the perf monitor entries only, and returns fresh defaults', () => {
    const removed: string[] = []
    const s = resetSettings({ removeItem: (k) => { removed.push(k) } })
    expect(removed.sort()).toEqual([PERF_STORAGE_KEY, SETTINGS_KEY].sort())
    expect(s).toEqual(DEFAULT_SETTINGS)
    expect(decodeSettings(encodeSettings(s))).toEqual(DEFAULT_SETTINGS)
  })
  it('the defaults share no object with DEFAULT_SETTINGS (the music lists are edited in place)', () => {
    const a = defaultSettings()
    expect(a.musicRegions).not.toBe(DEFAULT_SETTINGS.musicRegions); expect(a.musicOff).not.toBe(DEFAULT_SETTINGS.musicOff)
    a.musicOff.push('x'); a.musicRegions.dunes = 'piano' as never
    expect(DEFAULT_SETTINGS.musicOff).toEqual([]); expect(defaultSettings()).toEqual(DEFAULT_SETTINGS)
  })
  it('blocked storage (removeItem throws) still gives the defaults', () => {
    expect(resetSettings({ removeItem: () => { throw new Error('blocked') } })).toEqual(DEFAULT_SETTINGS)
  })
  it('the Game tab has the row on desktop and touch, published builds too, and the flat views list it', () => {
    const g = MENU_TABS.indexOf('game')
    for (const touch of [false, true]) for (const debug of [false, true]) {
      expect(menuItems(touch, false, g, false, debug)).toContain('resetSettings')
      expect(menuItems(touch, false, undefined, false, debug)).toContain('resetSettings')
    }
  })
  it('it takes two presses (key, pad, click and tap all go through press / pick), a move or Esc in between cancels', () => {
    const items = menuItems(false, false, MENU_TABS.indexOf('game'), false, false), m = newMenu()
    m.sel = items.indexOf('resetSettings')
    expect(stepMenu(m, { ...none, select: true }, DEFAULT_SETTINGS, items).resetSettings).toBe(false)
    expect(m.armed).toBe('resetSettings')
    const r = stepMenu(m, { ...none, select: true }, DEFAULT_SETTINGS, items)
    expect(r.resetSettings).toBe(true); expect(r.channel).toBe(false)
    m.armed = 'resetSettings'; stepMenu(m, { ...none, move: 1 }, DEFAULT_SETTINGS, items); expect(m.armed).toBeUndefined() // (moving cancels)
    m.sel = items.indexOf('resetSettings'); m.armed = 'resetSettings'; stepMenu(m, { ...none, back: true, escape: true }, DEFAULT_SETTINGS, items)
    expect(m.armed).toBeUndefined()
    const t = menuItems(true, false, MENU_TABS.indexOf('game'), false, false), mt = newMenu(), row = t.indexOf('resetSettings')
    expect(stepMenu(mt, { ...none, pick: row }, DEFAULT_SETTINGS, t).resetSettings).toBe(false)
    expect(stepMenu(mt, { ...none, pick: row }, DEFAULT_SETTINGS, t).resetSettings).toBe(true)
  })
  it('labels and values: short enough for a phone, the same text on both devices', () => {
    expect(menuLabel('resetSettings')).toBe(RESET_SETTINGS_TEXT.label)
    expect(COMPACT_LABEL.resetSettings.length).toBeLessThanOrEqual(26)
    const v = (c: boolean, compact: boolean): string => menuValue('resetSettings', DEFAULT_SETTINGS, undefined, c, false, 0, compact)
    expect(v(false, false)).toBe(''); expect(v(true, false)).toBe(RESET_SETTINGS_TEXT.confirm); expect(v(true, true)).toBe(RESET_SETTINGS_TEXT.confirmCompact)
    expect(RESET_SETTINGS_TEXT.confirmCompact.length).toBeLessThanOrEqual(26); expect(RESET_SETTINGS_TEXT.label.length).toBeLessThanOrEqual(34)
  })
})
