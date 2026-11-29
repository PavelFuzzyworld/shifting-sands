// The Music tab's piece list (Pavel, 2026-11-18; on the Sound tab before Q735): the playlist with pieces switched off, the saved off-set, the rows, Select all / Deselect all.
import { describe, expect, it } from 'vitest'
import { decodeMusicResume, encodeMusicResume, nextEnabledTrack } from '../src/audio/mix.ts'
import { MUSIC_MENU_TEXT, TRACKS } from '../src/content/about.ts'
import { DEFAULT_SETTINGS, decodeSettings, encodeSettings } from '../src/settings.ts'
import { MENU_TABS, layoutRows, maxTabRows, menuItems, followScroll, layoutTail, menuBounds, menuLayout, menuPanel, menuSpareRect, menuPick, menuRow, newMenu, showPieces, stepMenu, trackItem, type MenuInput, type MenuItem } from '../src/sim/pauseMenu.ts'
import { rowKind } from '../src/sim/pauseMenuRows.ts'
import { menuLabel, menuValue } from '../src/ui/pauseMenu.ts'

const SOUND = MENU_TABS.indexOf('sound'), MUSIC = MENU_TABS.indexOf('music'), none: MenuInput = { move: 0, adjust: 0, select: false, back: false }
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

describe('Sound and Music tab rows (Q735: the pieces on their own Music tab)', () => {
  it('Sound: music off: the five rows; music on: + Instrument (+ the five areas By region); Music: Select all and one check box per piece, in TRACKS order, music on or off', () => {
    for (const touch of [false, true]) {
      expect(menuItems(touch, false, SOUND)).toEqual(['allSound', 'sound', 'musicOn', 'music', 'musicEngine']) // (Q561: the two check boxes)
      expect(menuItems(touch, false, SOUND, true)).toEqual(['allSound', 'sound', 'musicOn', 'music', 'musicEngine', 'musicInstrument'])
      expect(menuItems(touch, false, SOUND, 'regions')).toEqual(['allSound', 'sound', 'musicOn', 'music', 'musicEngine', 'musicInstrument', 'musicDunes', 'musicFlats', 'musicBadlands', 'musicGreen', 'musicForest'])
      for (const p of [false, true, 'regions'] as const) expect(menuItems(touch, false, MUSIC, p)).toEqual(['musicAll', ...stems.map(trackItem)])
      expect(menuItems(touch, false, SOUND, true)).toBe(menuItems(touch, true, SOUND, true)) // constant lists
      expect(menuItems(touch, false, MUSIC)).toBe(menuItems(touch, false, MUSIC, true))
      expect(menuItems(touch, false, SOUND)).toBe(menuItems(touch, false, SOUND))
      expect(menuItems(touch, false, 0, true)).toBe(menuItems(touch, false, 0)) // other tabs ignore the flag
      expect(layoutRows(touch, menuItems(touch, false, MUSIC))).toBeGreaterThanOrEqual(1 + stems.length + 1) // room for the piece list and the credit lines
      expect(layoutRows(touch, menuItems(touch, false, 0, false, false))).toBe(maxTabRows(touch)) // the other tabs keep their size
      for (const p of [false, true, 'regions'] as const) expect(layoutRows(touch, menuItems(touch, false, SOUND, p))).toBe(Math.max(maxTabRows(touch), 11)) // (Q735 review: the Sound tab is always laid out for By region: no rearranging under a finger)
    }
    expect(showPieces({ musicOn: true, musicVolume: 50 })).toBe(true)
    expect(showPieces({ musicOn: false, musicVolume: 50 })).toBe(false)
    expect(showPieces({ musicOn: true, musicVolume: 0 })).toBe(false)
    const k = stems[0]!
    expect(rowKind(trackItem(k))).toBe('toggle')
    expect(menuLabel(trackItem(k))).toBe(`${TRACKS[k]!.title} - ${TRACKS[k]!.composer}`)
    for (const t of Object.values(TRACKS)) expect(t.score).toMatch(/^Score: .*(Public Domain|CC BY 3\.0)$/)
    expect(TRACKS['mendelssohn-gondellied-op19-6']!.score).toContain('CC BY 3.0') // the one credit that is REQUIRED
  })
})

describe('Q735: the Sound and Music tabs fit a phone, and the Sound tab keeps its layout', () => {
  it('every Sound list and the Music tab lie inside the screen with rows >= 44 at the phone sizes; switching Instrument or Music on leaves every row where it was', () => {
    for (const [w, h] of [[667, 300], [667, 375], [800, 330], [844, 390], [740, 320], [852, 310]] as const) {
      const lists = [menuItems(true, false, SOUND), menuItems(true, false, SOUND, true), menuItems(true, false, SOUND, 'regions'), menuItems(true, false, MUSIC)]
      for (const items of lists) {
        const l = menuLayout(w, h, true, 1, layoutRows(true, items))
        expect(l.rowH, `${w}x${h}`).toBeGreaterThanOrEqual(44)
        expect(menuBounds(l).bottom, `${w}x${h} ${items.length}`).toBeLessThanOrEqual(h)
        expect(menuBounds(l).top, `${w}x${h} ${items.length}`).toBeGreaterThanOrEqual(0)
        for (let i = 0; i < items.length; i++) { const r = menuRow(l, w, i); expect(r.cy + r.h / 2, `${w}x${h} row ${i}`).toBeLessThanOrEqual(h) }
      }
      const at = (items: readonly MenuItem[], i: number) => menuRow(menuLayout(w, h, true, 1, layoutRows(true, items)), w, i)
      for (let i = 0; i < 6; i++) expect(at(lists[1]!, i), `${w}x${h} row ${i}`).toEqual(at(lists[2]!, i))
      for (let i = 0; i < 5; i++) expect(at(lists[0]!, i)).toEqual(at(lists[2]!, i))
    }
  })
})

describe('toggling pieces', () => {
  const rows = menuItems(false, false, MUSIC)
  const press = (row: string, s = DEFAULT_SETTINGS) => { const m = newMenu(); m.tab = MUSIC; m.sel = rows.indexOf(row as never); return stepMenu(m, { ...none, select: true }, s, rows).settings }
  it('Cross on a piece switches it off, again on', () => {
    const k = stems[1]!, off = press(trackItem(k))
    expect(off.musicOff).toEqual([k])
    expect(press(trackItem(k), off).musicOff).toEqual([])
    expect(press(trackItem(k)).musicOn).toBe(true) // (the Music row is untouched)
  })
  it('Select all / Deselect all: any piece off turns all on, else all off; the label says which', () => {
    expect(menuValue('musicAll', DEFAULT_SETTINGS, undefined, false)).toBe(MUSIC_MENU_TEXT.deselectAll)
    const all = press('musicAll')
    expect(all.musicOff).toEqual(stems)
    expect(menuValue('musicAll', all, undefined, false)).toBe(MUSIC_MENU_TEXT.selectAll)
    const some = { ...DEFAULT_SETTINGS, musicOff: [stems[2]!] }
    expect(menuValue('musicAll', some, undefined, false)).toBe(MUSIC_MENU_TEXT.selectAll)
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

describe('desktop scrolling (Q596: 11 pieces ran off the bottom at 1280 x 720; Pavel: no size change, scrolling, the credit always visible)', () => {
  const MUSIC_I = MENU_TABS.indexOf('music'), base = (w: number, h: number) => Math.min(1.35 * Math.min(w / 1280, h / 720), 0.95 * Math.min(w / 600, h / 400))
  const lay = (w: number, h: number, items: readonly import('../src/sim/pauseMenu.ts').MenuItem[], scroll: number) => menuLayout(w, h, false, 1, layoutRows(false, items), scroll, layoutTail(items))
  it('every tab keeps the Q527 scale and the panel ends above the window bottom', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [1440, 900], [1366, 768], [1280, 600], [2560, 1440]] as const) {
      for (let t = 0; t < MENU_TABS.length; t++) for (const pieces of [false, true]) for (const scroll of [0, 5, 99]) {
        const items = menuItems(false, false, t, pieces), l = lay(w, h, items, scroll), p = menuPanel(l, w, false)
        expect(l.s).toBeCloseTo(base(w, h))
        expect(p.y + p.h).toBeLessThanOrEqual(h)
        expect(l.first).toBeGreaterThanOrEqual(0)
        expect(l.first + l.view).toBeLessThanOrEqual(l.total)
      }
    }
  })
  it('at 1280 x 720 the piece list scrolls: the selection stays in view, going back up moves as little as possible; the credit slots stay under the shown rows', () => {
    const items = menuItems(false, false, MUSIC_I), at = (scroll: number) => lay(1280, 720, items, scroll)
    expect(at(0).view).toBeLessThan(items.length) // (it does not all fit)
    expect(at(0).count).toBe(at(0).view + layoutTail(items)) // the panel holds the shown rows + the credit
    let scroll = 0
    for (let sel = 0; sel < items.length; sel++) { scroll = followScroll(sel, at(scroll)); const l = at(scroll); expect(sel).toBeGreaterThanOrEqual(l.first); expect(sel).toBeLessThan(l.first + l.view) }
    expect(at(scroll).first + at(scroll).view).toBe(items.length)
    const bottom = scroll
    expect(followScroll(items.length - 2, at(scroll))).toBe(bottom) // one up: still in view, no jump
    expect(followScroll(0, at(scroll))).toBe(0)
  })
  it('a click hits the drawn rows only: a scrolled-away row cannot be picked, a shown one is', () => {
    const items = menuItems(false, false, MUSIC_I), l = lay(1280, 720, items, 99)
    expect(l.first).toBeGreaterThan(0)
    const r = menuRow(l, 1280, l.first)
    expect(menuPick(l, 1280, r.cx, r.cy, false, false, items.length)).toMatchObject({ kind: 'row', row: l.first })
    for (let i = 0; i < l.first; i++) { const q = menuRow(l, 1280, i); const t = menuPick(l, 1280, q.cx, q.cy, false, false, items.length); expect(t.kind === 'row' && t.row === i).toBe(false) }
  })
})

describe('the controls diagram inside the desktop panel (Q606)', () => {
  const CONTROLS_I = MENU_TABS.indexOf('controls')
  it('the Controls tab fills the window inside the panel; the room for the diagram is under its rows and inside the panel; the rows keep the Q527 size', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [1366, 768], [1280, 600], [2560, 1440]] as const) for (const dev of [false, true]) {
      const items = menuItems(false, false, CONTROLS_I, false, dev), tail = layoutTail(items), l = menuLayout(w, h, false, 1, layoutRows(false, items), 0, tail)
      expect(tail).toBeLessThan(0)
      const p = menuPanel(l, w, false), box = menuSpareRect(l, w, items.length), last = menuRow(l, w, items.length - 1)
      expect(p.y + p.h).toBeLessThanOrEqual(h)
      expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x + p.w).toBeLessThanOrEqual(w)
      expect(box.y).toBeGreaterThanOrEqual(last.cy + last.h / 2 - 1)
      expect(box.x).toBeGreaterThanOrEqual(p.x); expect(box.x + box.w).toBeLessThanOrEqual(p.x + p.w)
      expect(box.y + box.h).toBeLessThanOrEqual(p.y + p.h)
      expect(box.h).toBeGreaterThan(4 * l.rowH) // room for a drawing
      expect(l.s).toBeCloseTo(menuLayout(w, h, false, 1).s)
      expect(p.w).toBeCloseTo(menuPanel(menuLayout(w, h, false, 1), w, false).w) // (as wide as the other tabs: Pavel wanted multi-line callouts, not a wider panel)
    }
  })
  it('the other tabs are unchanged (no diagram room)', () => {
    for (let t = 0; t < MENU_TABS.length; t++) if (t !== CONTROLS_I) expect(layoutTail(menuItems(false, false, t))).toBeGreaterThanOrEqual(0)
  })
})
