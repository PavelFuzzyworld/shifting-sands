import { describe, expect, it } from 'vitest'
import { decodeUi, encodeUi, userPaused, type UiState } from '../src/sim/uiRestore.ts'
import { MENU_TABS } from '../src/sim/pauseMenu.ts'
import { TUNING } from '../src/sim/tuning.ts'

const pause: UiState = { screen: 'pause', seed: 7, sel: 4, pausedBefore: false }
const map: UiState = { screen: 'map', seed: 7, sel: 0, pausedBefore: true, cx: 120.5, cz: -300, zoom: 2.25, kx: 10, kz: -20 }

describe('uiRestore', () => {
  it('round-trips the pause menu and the map', () => {
    expect(decodeUi(encodeUi({ ...pause, tab: 2 }), 7, 12)).toMatchObject({ tab: 2 }) // Q362: the open tab survives a reload
    expect(decodeUi(encodeUi(pause), 7, 12)).toEqual({ ...pause, tab: 0, cx: undefined, cz: undefined, zoom: undefined, kx: undefined, kz: undefined })
    expect(decodeUi(encodeUi(map), 7, 12)).toEqual(map)
  })
  it('an old pause record without a tab selects Resume; the tab is clamped to the tabs there are (Q362 review)', () => {
    expect(decodeUi(JSON.stringify({ v: 1, s: 'pause', d: 7, sel: 9 }), 7, 12)).toMatchObject({ screen: 'pause', sel: 0, tab: 0 })
    expect(decodeUi(encodeUi({ ...pause, tab: 0, sel: 2 }), 7, 12)).toMatchObject({ sel: 2, tab: 0 }) // a new record always has its tab
    expect(decodeUi(encodeUi({ ...pause, tab: 99 }), 7, 12)?.tab).toBe(MENU_TABS.length - 1)
  })
  it('no screen encodes to null and decodes to nothing', () => {
    expect(encodeUi(undefined)).toBeNull()
    expect(decodeUi(null, 7, 12)).toBeUndefined()
    expect(decodeUi('', 7, 12)).toBeUndefined()
  })
  it('ignores garbage, unknown versions and screens, and another seed', () => {
    for (const bad of ['{', 'null', '[]', '5', '{"v":2,"s":"pause","d":7}', '{"v":1,"s":"dock","d":7}', '{"v":1,"s":null,"d":7}', '{"v":1,"s":"pause","d":8}', '{"v":1,"s":"pause"}']) expect(decodeUi(bad, 7, 12)).toBeUndefined()
  })
  it('clamps the selection into the rows and the zoom into its limits', () => {
    expect(decodeUi('{"v":1,"s":"pause","d":7,"tab":1,"sel":99}', 7, 12)!.sel).toBe(11)
    expect(decodeUi('{"v":1,"s":"pause","d":7,"tab":1,"sel":-3}', 7, 12)!.sel).toBe(0)
    expect(decodeUi('{"v":1,"s":"pause","d":7,"sel":"x"}', 7, 12)!.sel).toBe(0)
    expect(decodeUi('{"v":1,"s":"map","d":7,"zoom":9999}', 7, 12)!.zoom).toBe(TUNING.map.zoomMax)
    expect(decodeUi('{"v":1,"s":"map","d":7,"zoom":0}', 7, 12)!.zoom).toBe(TUNING.map.zoomMin)
  })
  it('drops non-number view fields and ignores unknown fields', () => {
    const d = decodeUi('{"v":1,"s":"map","d":7,"cx":"a","cz":null,"zoom":2,"extra":1}', 7, 12)!
    expect(d.cx).toBeUndefined(); expect(d.cz).toBeUndefined(); expect(d.zoom).toBe(2)
  })
})

describe('which pause is saved (Pavel 2026-11-15, the tab hid while playing)', () => {
  it('only the user\'s pause counts', () => {
    expect(userPaused(false, false)).toBe(false) // playing: nothing saved
    expect(userPaused(true, false)).toBe(true) // the user paused: the pause menu comes back
    expect(userPaused(true, true)).toBe(false) // the tab hid while playing: it comes back playing
    expect(userPaused(false, true)).toBe(false)
  })
})
