// The Sound tab's piece list (Pavel, 2026-11-18): the playlist with pieces switched off, the saved off-set, the rows, Select all / Deselect all.
import { describe, expect, it } from 'vitest'
import { decodeMusicResume, encodeMusicResume, nextEnabledTrack } from '../src/audio/mix.ts'
import { TRACKS } from '../src/content/about.ts'
import { DEFAULT_SETTINGS, decodeSettings, encodeSettings } from '../src/settings.ts'
import { MENU_TABS, layoutRows, maxTabRows, menuItems, newMenu, showPieces, stepMenu, trackItem, type MenuInput } from '../src/sim/pauseMenu.ts'
import { rowKind } from '../src/sim/pauseMenuRows.ts'
import { menuLabel, menuValue } from '../src/ui/pauseMenu.ts'

const SOUND = MENU_TABS.indexOf('sound'), none: MenuInput = { move: 0, adjust: 0, select: false, back: false }
const stems = Object.keys(TRACKS)

describe('playlist with pieces off', () => {
  const order = ['a', 'b', 'c']
  it('picks the next enabled piece, wrapping round', () => {
    expect(nextEnabledTrack(order, 'a', [])).toBe('b')
    expect(nextEnabledTrack(order, 'a', ['b'])).toBe('c')
    expect(nextEnabledTrack(order, 'c', ['a'])).toBe('b')
    expect(nextEnabledTrack(order, null, ['a'])).toBe('b')
  })
  it('one enabled piece loops; all off gives none', () => {
    expect(nextEnabledTrack(order, 'b', ['a', 'c'])).toBe('b')
    expect(nextEnabledTrack(order, 'a', ['a', 'b', 'c'])).toBeNull()
  })
  it('a piece that is not in the off-set (a new one) is enabled; unknown stems in the off-set change nothing', () => {
    expect(nextEnabledTrack(['a', 'b', 'new'], 'b', ['a', 'gone'])).toBe('new')
  })
})

describe('musicOff setting', () => {
  it('defaults to nothing off (new pieces play), round-trips, and drops junk and duplicates', () => {
    expect(DEFAULT_SETTINGS.musicOff).toEqual([])
    expect(decodeSettings('{}').musicOff).toEqual([])
    expect(decodeSettings(encodeSettings({ ...DEFAULT_SETTINGS, musicOff: ['reverie'] })).musicOff).toEqual(['reverie'])
    expect(decodeSettings('{"musicOff":["a",3,null,"a","",{}]}').musicOff).toEqual(['a'])
    expect(decodeSettings('{"musicOff":"reverie"}').musicOff).toEqual([])
  })
})

describe('Sound tab rows', () => {
  it('music off: Sound, Music; music on: + Select all and one check box per piece, in TRACKS order', () => {
    for (const touch of [false, true]) {
      expect(menuItems(touch, false, SOUND)).toEqual(['allSound', 'sound', 'musicOn', 'music']) // (Q561: the two check boxes)
      expect(menuItems(touch, false, SOUND, true)).toEqual(['allSound', 'sound', 'musicOn', 'music', 'musicAll', ...stems.map(trackItem)])
      expect(menuItems(touch, false, SOUND, true)).toBe(menuItems(touch, true, SOUND, true)) // constant lists
      expect(menuItems(touch, false, SOUND)).toBe(menuItems(touch, false, SOUND))
      expect(menuItems(touch, false, 0, true)).toBe(menuItems(touch, false, 0)) // other tabs ignore the flag
      expect(layoutRows(touch, menuItems(touch, false, SOUND, true))).toBeGreaterThanOrEqual(2 + 1 + stems.length + 1) // room for the piece list and the credit lines
      expect(layoutRows(touch, menuItems(touch, false, SOUND))).toBe(maxTabRows(touch)) // the other tabs keep their size
    }
  })
  it('the list shows only while music is on and audible', () => {
    expect(showPieces({ musicOn: true, musicVolume: 50 })).toBe(true)
    expect(showPieces({ musicOn: false, musicVolume: 50 })).toBe(false)
    expect(showPieces({ musicOn: true, musicVolume: 0 })).toBe(false)
  })
  it('a piece row is a check box labelled title - composer, ticked unless it is off; every piece has a score credit', () => {
    const k = stems[0]!
    expect(rowKind(trackItem(k))).toBe('toggle')
    expect(menuLabel(trackItem(k))).toBe(`${TRACKS[k]!.title} - ${TRACKS[k]!.composer}`)
    for (const t of Object.values(TRACKS)) expect(t.score).toMatch(/^Score: .*(Public Domain|CC BY 3\.0)$/)
    expect(TRACKS['mendelssohn-gondellied-op19-6']!.score).toContain('CC BY 3.0') // the one credit that is REQUIRED
  })
})

describe('toggling pieces', () => {
  const rows = menuItems(false, false, SOUND, true)
  const press = (row: string, s = DEFAULT_SETTINGS) => { const m = newMenu(); m.tab = SOUND; m.sel = rows.indexOf(row as never); return stepMenu(m, { ...none, select: true }, s, rows).settings }
  it('Cross on a piece switches it off, again on', () => {
    const k = stems[1]!, off = press(trackItem(k))
    expect(off.musicOff).toEqual([k])
    expect(press(trackItem(k), off).musicOff).toEqual([])
    expect(press(trackItem(k)).musicOn).toBe(true) // (the Music row is untouched)
  })
  it('Select all / Deselect all: any piece off turns all on, else all off; the label says which', () => {
    expect(menuValue('musicAll', DEFAULT_SETTINGS, undefined, false)).toBe('Deselect all')
    const all = press('musicAll')
    expect(all.musicOff).toEqual(stems)
    expect(menuValue('musicAll', all, undefined, false)).toBe('Select all')
    const some = { ...DEFAULT_SETTINGS, musicOff: [stems[2]!] }
    expect(menuValue('musicAll', some, undefined, false)).toBe('Select all')
    expect(press('musicAll', some).musicOff).toEqual([])
    expect(press('musicAll', all).musicOff).toEqual([])
  })
})

describe('music resumes after a reload (Q507)', () => {
  const order = ['a', 'b', 'c']
  it('round-trips the piece and position (tenths of a second)', () => {
    expect(decodeMusicResume(encodeMusicResume('b', 83.456), order)).toEqual({ stem: 'b', t: 83.5 })
  })
  it('starts the playlist as usual for nothing, junk, another version, a piece no longer in the list, or one switched off', () => {
    expect(decodeMusicResume(null, order)).toBeNull()
    expect(decodeMusicResume('not json', order)).toBeNull()
    expect(decodeMusicResume(JSON.stringify({ v: 2, stem: 'a', t: 1 }), order)).toBeNull()
    expect(decodeMusicResume(JSON.stringify({ v: 1, stem: 'a', t: -1 }), order)).toBeNull()
    expect(decodeMusicResume(encodeMusicResume('gone', 10), order)).toBeNull()
    expect(decodeMusicResume(encodeMusicResume('c', 10), order, ['c'])).toBeNull()
  })
})
