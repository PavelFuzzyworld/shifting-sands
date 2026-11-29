import { describe, expect, it } from 'vitest'
import { CHANNEL_TEXT } from '../src/content/menu.ts'
import { channelOf, channelUrl, otherChannel } from '../src/sim/channel.ts'
import { menuItems, newMenu, stepMenu, MENU_TABS, type MenuInput } from '../src/sim/pauseMenu.ts'
import { menuValue } from '../src/ui/pauseMenu.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'

describe('stable / upcoming versions (Q371)', () => {
  it('the base path names the copy; the row switches stable <-> upcoming (a dev build goes to upcoming)', () => {
    expect(channelOf('/shifting-sands/')).toBe('stable')
    expect(channelOf('/shifting-sands-next/')).toBe('next')
    expect(channelOf('/')).toBe('dev'); expect(channelOf('./')).toBe('dev')
    expect(otherChannel('stable')).toBe('next'); expect(otherChannel('next')).toBe('stable'); expect(otherChannel('dev')).toBe('next')
    expect(channelUrl('stable')).toBe('https://apps.fuzzyworld.net/shifting-sands/')
    expect(channelUrl('next')).toBe('https://apps.fuzzyworld.net/shifting-sands-next/')
  })
  it('the Version row is on the Game tab (desktop and touch) and needs two presses; moving away cancels', () => {
    const game = MENU_TABS.indexOf('game')
    for (const touch of [false, true]) expect(menuItems(touch, false, game)).toContain('channel')
    const items = menuItems(false, false, game), m = newMenu(), none: MenuInput = { move: 0, adjust: 0, select: false, back: false }
    m.sel = items.indexOf('channel')
    expect(stepMenu(m, { ...none, select: true }, DEFAULT_SETTINGS, items).channel).toBe(false)
    expect(m.armed).toBe('channel')
    expect(stepMenu(m, { ...none, select: true }, DEFAULT_SETTINGS, items).channel).toBe(true)
    stepMenu(m, { ...none, select: true }, DEFAULT_SETTINGS, items)
    stepMenu(m, { ...none, move: 1 }, DEFAULT_SETTINGS, items)
    expect(m.armed).toBeUndefined()
  })
  it('two taps on the row switch (the touch / mouse path); a tap elsewhere in between cancels', () => {
    const items = menuItems(true, false, MENU_TABS.indexOf('game')), m = newMenu(), none: MenuInput = { move: 0, adjust: 0, select: false, back: false }, row = items.indexOf('channel')
    expect(stepMenu(m, { ...none, pick: row }, DEFAULT_SETTINGS, items).channel).toBe(false)
    expect(stepMenu(m, { ...none, pick: row }, DEFAULT_SETTINGS, items).channel).toBe(true)
    stepMenu(m, { ...none, pick: row }, DEFAULT_SETTINGS, items); stepMenu(m, { ...none, pick: 0 }, DEFAULT_SETTINGS, items)
    expect(m.armed).toBeUndefined()
  })
  it('the row shows this copy, and the other one while it waits for the second press', () => {
    const v = (confirming: boolean, ch: 'stable' | 'next' | 'dev'): string => menuValue('channel', DEFAULT_SETTINGS, undefined, confirming, false, 0, false, 'running', 'auto', 'connected', ch)
    expect(v(false, 'stable')).toBe(CHANNEL_TEXT.stable); expect(v(false, 'next')).toBe(CHANNEL_TEXT.next); expect(v(false, 'dev')).toBe(CHANNEL_TEXT.dev)
    expect(v(true, 'stable')).toBe(CHANNEL_TEXT.confirm.replace('{other}', CHANNEL_TEXT.next)); expect(v(true, 'next')).toBe(CHANNEL_TEXT.confirm.replace('{other}', CHANNEL_TEXT.stable))
  })
})
