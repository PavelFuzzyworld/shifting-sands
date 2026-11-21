// The "now playing" title on the pause screen (Pavel, 2026-11-16) and the About row / panel text (Pavel, 2026-11-16: "an info button ... version, and link to the repo").
import { describe, expect, it } from 'vitest'
import { ABOUT_PAGES, ABOUT_TEXT, SOURCE_URL, TRACKS, fillAbout } from '../src/content/about.ts'
import { menuSound } from '../src/audio/uiSounds.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'
import { nowPlayingLayout } from '../src/sim/nowPlaying.ts'
import { ABOUT_PAGE_COUNT, ABOUT_TEXT_SLOTS, MENU_TABS, VALUE_ROWS, maxTabRows, menuItems, menuLayout, menuPanel, newMenu, stepMenu } from '../src/sim/pauseMenu.ts'
import { rowKind } from '../src/sim/pauseMenuRows.ts'

const fake = (t: string, which: 'label' | 'title' | 'composer'): number => t.length * (which === 'title' ? 0.5 : 0.55)
const track = TRACKS.reverie!

describe('now playing title', () => {
  it('the music file reverie has a title and composer', () => {
    expect(track).toMatchObject({ title: 'Rêverie', composer: 'Claude Debussy' })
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
  it('a long title shrinks to fit the column', () => {
    const panel = menuPanel(menuLayout(1280, 720), 1280, false)
    const l = nowPlayingLayout(1280, 720, panel, 1, 'NOW PLAYING', 'Prélude à l\'après-midi d\'un faune', 'Claude Debussy', fake)!
    expect(l.titleSize).toBeLessThan(64)
    expect(l.x + fake('Prélude à l\'après-midi d\'un faune', 'title') * l.titleSize).toBeLessThanOrEqual(panel.x + 1e-6)
  })
  it('touch: the single column of rows (Q362) leaves room left of the panel at 800x330 and 844x390, so the title goes there; at 667x375 it goes in the strip above the panel or nowhere', () => {
    const at = (w: number, h: number, k: number) => { const panel = menuPanel(menuLayout(w * k, h * k, true, k), w * k, true); return { panel, l: nowPlayingLayout(w * k, h * k, panel, k, 'NOW PLAYING', track.title, track.composer, fake) } }
    for (const [w, h] of [[800, 330], [844, 390]] as const) { const { panel, l } = at(w, h, 1); expect(l, `${w}x${h}`).not.toBeNull(); expect(l!.labelSize).toBeGreaterThan(0); expect(l!.x + fake(track.title, 'title') * l!.titleSize).toBeLessThanOrEqual(panel.x + 1e-6) }
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as const) { // a phone at DPR 3 behaves like DPR 1, sizes x 3
      const a = at(w, h, 1).l, b = at(w, h, 3).l
      expect(b === null, `${w}x${h}`).toBe(a === null)
      if (a && b) expect(b.titleSize).toBeCloseTo(3 * a.titleSize)
    }
    expect(nowPlayingLayout(800, 330, { x: 2, y: 8, w: 796, h: 320 }, 1, 'NOW PLAYING', track.title, track.composer, fake)).toBeNull()
  })
})

describe('About tab (Q362; it replaced the About row and the pop-up panel)', () => {
  it('the About tab is the last tab with a Page row and a Source code row; the Game tab has no About row; Cross on Source code asks to open the link, left / right do not', () => {
    expect(MENU_TABS[MENU_TABS.length - 1]).toBe('about')
    for (const touch of [false, true]) {
      const about = menuItems(touch, false, MENU_TABS.indexOf('about'))
      expect(about).toEqual(['aboutPage', 'diary', 'source'])
      for (const t of [0, 1, 2, 3]) expect(menuItems(touch, true, t) as readonly string[]).not.toContain('about')
      const m = newMenu(); m.tab = 4; m.sel = 2
      const r = stepMenu(m, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, about)
      expect(r.source).toBe(true)
      expect(r.diary).toBe(false)
      const d = newMenu(); d.tab = 4; d.sel = 1 // Q574: What's new
      const rd = stepMenu(d, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, about)
      expect(rd.diary).toBe(true); expect(rd.source).toBe(false)
      expect(stepMenu(d, { move: 0, adjust: 1, select: false, back: false }, DEFAULT_SETTINGS, about).diary).toBe(false)
      expect(menuSound({ sel: 1, confirming: false }, { sel: 1, confirming: false }, DEFAULT_SETTINGS, r, { back: false, select: true })).toBe('select')
      expect(stepMenu(m, { move: 0, adjust: 1, select: false, back: false }, DEFAULT_SETTINGS, about).source).toBe(false)
    }
    expect(rowKind('source')).toBe('action'); expect(rowKind('diary')).toBe('action'); expect(rowKind('aboutPage')).toBe('picker')
  })
  it('the Page row turns the pages with left / right / Cross (wrapping), arrows only on a tap; ABOUT_PAGES has ABOUT_PAGE_COUNT pages that each fit a few lines', () => {
    expect(ABOUT_PAGES).toHaveLength(ABOUT_PAGE_COUNT)
    const m = newMenu(); m.tab = 4
    const rows = menuItems(false, false, 4), step = (i: object) => stepMenu(m, { move: 0, adjust: 0, select: false, back: false, ...i }, DEFAULT_SETTINGS, rows)
    step({ adjust: 1 }); expect(m.page).toBe(1)
    step({ select: true }); expect(m.page).toBe(2)
    step({ adjust: -1 }); step({ adjust: -1 }); step({ adjust: -1 }); expect(m.page).toBe(ABOUT_PAGE_COUNT - 1) // wraps
    expect(menuSound({ sel: 0, confirming: false, page: 0 }, { sel: 0, confirming: false, page: 1 }, DEFAULT_SETTINGS, step({}), { back: false, select: false })).toBe('move')
    expect(VALUE_ROWS.has('aboutPage')).toBe(true)
    for (const p of ABOUT_PAGES) { expect(p.title).not.toBe(''); expect(p.lines.length).toBeLessThanOrEqual(3); expect(p.lines.join(' ').length).toBeLessThan(480) }
  })
  it('the text slots fit: the layout leaves ABOUT_TEXT_SLOTS rows under the three About rows on every device', () => {
    for (const touch of [false, true]) expect(maxTabRows(touch)).toBeGreaterThanOrEqual(3 + ABOUT_TEXT_SLOTS) // (Q574: Page, What's new, Source code)
  })
  it('the version line names the version, the build and its date; the source link is the public code browser', () => {
    expect(fillAbout(ABOUT_TEXT.version, { version: '0.0.1', build: 'd2b58ce', date: '2026-11-15' })).toBe('Version 0.0.1, build d2b58ce (2026-11-15)')
    expect(SOURCE_URL).toBe('https://code.fuzzyworld.net/shifting-sands/')
    expect(ABOUT_TEXT.credits.join(' ')).toMatch(/xUMR.*CC BY 4\.0/) // (the controller drawings need their credit)
    expect(ABOUT_PAGES.flatMap((p) => p.lines).join(' ')).toMatch(/xUMR/) // and it is on a page
  })
})
