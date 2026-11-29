// The "now playing" title on the pause screen (Pavel, 2026-11-16) and the About row / panel text (Pavel, 2026-11-16: "an info button ... version, and link to the repo").
import { describe, expect, it } from 'vitest'
import { ABOUT_SECTIONS, ABOUT_TEXT, MUSIC_AREA_NAME, MUSIC_INSTRUMENT_TEXT, SOURCE_URL, TRACKS, fillAbout } from '../src/content/about.ts'
import { menuSound } from '../src/audio/uiSounds.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'
import { nowPlayingLayout, stripLine } from '../src/sim/nowPlaying.ts'
import { AREA_KINDS, MUSIC_AREAS } from '../src/sim/musicArea.ts'
import { ABOUT_ROWS, ABOUT_SCROLL_STEP, ABOUT_TEXT_SLOTS, MENU_TABS, aboutTextRect, menuPick, VALUE_ROWS, maxTabRows, menuItems, menuLayout, menuPanel, newMenu, stepMenu } from '../src/sim/pauseMenu.ts'
import { rowKind } from '../src/sim/pauseMenuRows.ts'

const fake = (t: string, which: 'label' | 'title' | 'composer'): number => t.length * (which === 'title' ? 0.5 : 0.55)
const track = TRACKS.reverie!

describe('now playing title', () => {
  it('the music file reverie has a title and composer', () => {
    expect(track).toMatchObject({ title: expect.any(String), composer: expect.any(String) }); expect(track.title.length).toBeGreaterThan(0); expect(track.composer.length).toBeGreaterThan(0)
  })
  it('desktop 1280x720: three lines in the upper left, left of the menu panel, the title big (up to 64 px; Q527: the 1.35 x larger menu panel leaves a bit less room, so it shrinks to fit)', () => {
    const lay = menuLayout(1280, 720), panel = menuPanel(lay, 1280, false)
    const l = nowPlayingLayout(1280, 720, panel, 1, 'NOW PLAYING', track.title, track.composer, fake)!
    expect(l.titleSize).toBeGreaterThan(48); expect(l.titleSize).toBeLessThanOrEqual(64)
    expect(l.x).toBe(24)
    expect(l.labelY).toBeLessThan(l.titleY); expect(l.titleY).toBeLessThan(l.composerY)
    for (const [t, size, w] of [[track.title, l.titleSize, 'title'], [track.composer, l.composerSize, 'composer'], ['NOW PLAYING', l.labelSize, 'label']] as const)
      expect(l.x + fake(t, w) * size, t).toBeLessThanOrEqual(panel.x)
    expect(l.composerY + l.composerSize / 2).toBeLessThan(200)
  })
  it('Q730: the instrument and area line goes under the composer, inside the column; the phone strip carries it at the end of its one line', () => {
    const panel = menuPanel(menuLayout(1280, 720), 1280, false)
    const l = nowPlayingLayout(1280, 720, panel, 1, 'NOW PLAYING', track.title, track.composer, fake, 'Harp · Dunes')!
    expect(l.areaSize).toBeGreaterThan(11); expect(l.areaY - l.areaSize / 2).toBeGreaterThan(l.composerY + l.composerSize / 2)
    expect(l.x + fake('Harp · Dunes', 'composer') * l.areaSize).toBeLessThanOrEqual(panel.x)
    expect(nowPlayingLayout(1280, 720, panel, 1, 'NOW PLAYING', track.title, track.composer, fake)!.areaSize).toBe(0)
    expect(stripLine(track.title, track.composer, 'Harp · Dunes')).toBe(`${track.title} — ${track.composer} · Harp · Dunes`)
    expect(stripLine(track.title, track.composer)).toBe(`${track.title} — ${track.composer}`)
    for (const [w, h] of [[375, 667], [568, 320], [667, 375], [844, 390], [800, 330]] as const) for (const t of Object.values(TRACKS)) { // adding the area never turns a drawn title into nothing: it is dropped first
      const panel = menuPanel(menuLayout(w, h, true, 1), w, true)
      const bare = nowPlayingLayout(w, h, panel, 1, 'NOW PLAYING', t.title, t.composer, fake), withArea = nowPlayingLayout(w, h, panel, 1, 'NOW PLAYING', t.title, t.composer, fake, 'Flute · Green land')
      expect(withArea === null, `${w}x${h} ${t.title}`).toBe(bare === null)
    }
    expect(Object.keys(MUSIC_INSTRUMENT_TEXT).sort()).toEqual([...MUSIC_AREAS].sort())
    expect(Object.keys(MUSIC_AREA_NAME).sort()).toEqual([...AREA_KINDS].sort())
  })
  it('a long title shrinks to fit the column', () => {
    const panel = menuPanel(menuLayout(1280, 720), 1280, false)
    const l = nowPlayingLayout(1280, 720, panel, 1, 'NOW PLAYING', 'Prélude à l\'après-midi d\'un faune', 'Claude Debussy', fake)!
    expect(l.titleSize).toBeLessThan(64)
    expect(l.x + fake('Prélude à l\'après-midi d\'un faune', 'title') * l.titleSize).toBeLessThanOrEqual(panel.x + 1e-6)
  })
  it('touch: the single column of rows (Q362) leaves room left of the panel at 844x390 (at 800x330 the 7th row of the Display tab, Q717, makes two columns: the title shrinks and loses its NOW PLAYING label there), so the title goes there; at 667x375 it goes in the strip above the panel or nowhere', () => {
    const at = (w: number, h: number, k: number) => { const panel = menuPanel(menuLayout(w * k, h * k, true, k), w * k, true); return { panel, l: nowPlayingLayout(w * k, h * k, panel, k, 'NOW PLAYING', track.title, track.composer, fake) } }
    { const l = at(800, 330, 1).l; expect(l).not.toBeNull(); expect(l!.labelSize).toBe(0) } // (Q717: two columns now: only the title and composer fit)
    for (const [w, h] of [[844, 390]] as const) { const { panel, l } = at(w, h, 1); expect(l, `${w}x${h}`).not.toBeNull(); expect(l!.labelSize).toBeGreaterThan(0); expect(l!.x + fake(track.title, 'title') * l!.titleSize).toBeLessThanOrEqual(panel.x + 1e-6) }
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as const) { // a phone at DPR 3 behaves like DPR 1, sizes x 3
      const a = at(w, h, 1).l, b = at(w, h, 3).l
      expect(b === null, `${w}x${h}`).toBe(a === null)
      if (a && b) expect(b.titleSize).toBeCloseTo(3 * a.titleSize)
    }
    expect(nowPlayingLayout(800, 330, { x: 2, y: 8, w: 796, h: 320 }, 1, 'NOW PLAYING', track.title, track.composer, fake)).toBeNull()
  })
})

describe('About tab (Q362; it replaced the About row and the pop-up panel)', () => {
  it('the About tab is the last tab: What\'s new, Source code, then the text row (Q646); the Game tab has no About row; Cross on Source code asks to open the link, left / right do not', () => {
    expect(MENU_TABS[MENU_TABS.length - 1]).toBe('about')
    for (const touch of [false, true]) {
      const about = menuItems(touch, false, MENU_TABS.indexOf('about'))
      expect(about).toEqual(['diary', 'source', 'aboutText'])
      for (const t of [0, 1, 2, 3]) expect(menuItems(touch, true, t) as readonly string[]).not.toContain('about')
      const m = newMenu(); m.tab = 5; m.sel = 1
      const r = stepMenu(m, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, about)
      expect(r.source).toBe(true)
      expect(r.diary).toBe(false)
      const d = newMenu(); d.tab = 5; d.sel = 0 // Q574: What's new
      const rd = stepMenu(d, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, about)
      expect(rd.diary).toBe(true); expect(rd.source).toBe(false)
      expect(stepMenu(d, { move: 0, adjust: 1, select: false, back: false }, DEFAULT_SETTINGS, about).diary).toBe(false)
      expect(menuSound({ sel: 1 }, { sel: 1 }, DEFAULT_SETTINGS, r, { back: false, select: true })).toBe('select')
      expect(stepMenu(m, { move: 0, adjust: 1, select: false, back: false }, DEFAULT_SETTINGS, about).source).toBe(false)
    }
    expect(rowKind('source')).toBe('action'); expect(rowKind('diary')).toBe('action'); expect(rowKind('aboutText')).toBe('action')
    expect(VALUE_ROWS.has('aboutText')).toBe(false)
  })
  it('Q646: up / down on the focused text scroll it ABOUT_SCROLL_STEP lines; at its top / bottom they move on to the next row (wrapping as usual)', () => {
    const rows = menuItems(false, false, 5), m = newMenu(); m.tab = 5; m.sel = 1
    const step = (i: object) => stepMenu(m, { move: 0, adjust: 0, select: false, back: false, textMax: 5, ...i }, DEFAULT_SETTINGS, rows)
    step({ move: 1 }); expect(m.sel).toBe(2); expect(m.aboutTop).toBe(0) // onto the text (Source code -> text)
    step({ move: 1 }); expect(m.aboutTop).toBe(ABOUT_SCROLL_STEP); expect(m.sel).toBe(2)
    step({ move: 1 }); step({ move: 1 }); expect(m.aboutTop).toBe(5) // clamped to the last first line
    step({ move: 1 }); expect(m.sel).toBe(0); expect(m.aboutTop).toBe(5) // at the bottom: on to the next row (wraps to What's new); the text keeps its place
    step({ move: -1 }); expect(m.sel).toBe(2) // back onto the text (wrapping up)
    step({ move: -1 }); step({ move: -1 }); step({ move: -1 }); expect(m.aboutTop).toBe(0); expect(m.sel).toBe(2)
    step({ move: -1 }); expect(m.sel).toBe(1) // at the top: on to Source code
    expect(menuSound({ sel: 2, aboutTop: 0 }, { sel: 2, aboutTop: 2 }, DEFAULT_SETTINGS, step({}), { back: false, select: false })).toBe('move')
  })
  it('Q646: the text does not scroll when it all fits (textMax 0), and a smaller textMax clamps the shown line', () => {
    const rows = menuItems(true, false, 5), m = newMenu(); m.tab = 5; m.sel = 2
    stepMenu(m, { move: 1, adjust: 0, select: false, back: false, textMax: 0 }, DEFAULT_SETTINGS, rows); expect(m.sel).toBe(0); expect(m.aboutTop).toBe(0)
    m.sel = 2; m.aboutTop = 9
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, textMax: 4 }, DEFAULT_SETTINGS, rows); expect(m.aboutTop).toBe(4)
  })
  it('Q646: the wheel / a drag (textScroll) focus the text row and scroll it, clamped to 0..textMax', () => {
    const rows = menuItems(false, false, 5), m = newMenu(); m.tab = 5; m.sel = 0
    const r = stepMenu(m, { move: 0, adjust: 0, select: false, back: false, textScroll: 3, textMax: 10 }, DEFAULT_SETTINGS, rows)
    expect(m.sel).toBe(2); expect(m.aboutTop).toBe(3); expect(r.diary).toBe(false)
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, textScroll: -8, textMax: 10 }, DEFAULT_SETTINGS, rows); expect(m.aboutTop).toBe(0)
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, textScroll: 40, textMax: 10 }, DEFAULT_SETTINGS, rows); expect(m.aboutTop).toBe(10)
  })
  it('Q646 review: a tap or click on any About row keeps the scrolled text where it is', () => {
    const rows = menuItems(true, false, 5)
    for (const pick of [0, 1, 2]) {
      const m = newMenu(); m.tab = 5; m.sel = 2; m.aboutTop = 6
      stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick, pickSide: 1, textMax: 10 }, DEFAULT_SETTINGS, rows)
      expect(m.aboutTop, `pick ${pick}`).toBe(6)
    }
  })
  it('Q646: a tap or click anywhere on the text box picks the text row (its box is the row)', () => {
    for (const [W, H, touch] of [[1280, 720, false], [800, 330, true], [667, 300, true]] as const) {
      const l = menuLayout(W, H, touch, 1), b = aboutTextRect(l, W)
      expect(menuPick(l, W, b.x + b.w / 2, b.y + b.h * 0.8, false, touch, 3, 2)).toEqual({ kind: 'row', row: 2, side: 1 })
    }
  })
  it('the text fits: the layout leaves the text row and ABOUT_TEXT_SLOTS more under the two About rows on every device; every section has a heading and text', () => {
    for (const touch of [false, true]) expect(maxTabRows(touch)).toBeGreaterThanOrEqual(ABOUT_ROWS + 1 + ABOUT_TEXT_SLOTS)
    for (const sec of ABOUT_SECTIONS) { expect(sec.title).not.toBe(''); expect(sec.lines.length).toBeGreaterThan(0) }
  })
  it('the version line names the version, the build and its date; the source link is the public code browser', () => {
    expect(fillAbout(ABOUT_TEXT.version, { version: '0.0.1', build: 'd2b58ce', date: '2026-11-15' })).toBe('Version 0.0.1, build d2b58ce (2026-11-15)')
    expect(SOURCE_URL).toBe('https://github.com/PavelFuzzyworld/shifting-sands')
    expect(ABOUT_TEXT.credits.join(' ')).toMatch(/xUMR.*CC BY 4\.0/) // (the controller drawings need their credit)
    expect(ABOUT_SECTIONS.flatMap((p) => p.lines).join(' ')).toMatch(/xUMR/) // and it is in the text
  })
})
