// The "now playing" title on the pause screen (Pavel, 2026-11-16) and the About row / panel text (Pavel, 2026-11-16: "an info button ... version, and link to the repo").
import { describe, expect, it } from 'vitest'
import { ABOUT_TEXT, SOURCE_URL, TRACKS } from '../src/content/about.ts'
import { menuSound } from '../src/audio/uiSounds.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'
import { nowPlayingLayout } from '../src/sim/nowPlaying.ts'
import { menuItems, menuLayout, menuPanel, newMenu, stepMenu } from '../src/sim/pauseMenu.ts'
import { rowKind } from '../src/sim/pauseMenuRows.ts'
import { versionLine } from '../src/ui/aboutPanel.ts'

const fake = (t: string, which: 'label' | 'title' | 'composer'): number => t.length * (which === 'title' ? 0.5 : 0.55)
const track = TRACKS.reverie!

describe('now playing title', () => {
  it('the music file reverie has a title and composer', () => {
    expect(track).toEqual({ title: 'Rêverie', composer: 'Claude Debussy' })
  })
  it('desktop 1280x720: three lines in the upper left, left of the menu panel, the title big (64 px)', () => {
    const lay = menuLayout(1280, 720), panel = menuPanel(lay, 1280, false)
    const l = nowPlayingLayout(1280, 720, panel, 1, 'NOW PLAYING', track.title, track.composer, fake)!
    expect(l.titleSize).toBe(64)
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
  it('touch, where the panel fills the width: one line in the strip above the panel, or nothing when there is no room', () => {
    const at = (w: number, h: number, k: number) => { const panel = menuPanel(menuLayout(w * k, h * k, true, k, menuItems(true).length), w * k, true); return { panel, l: nowPlayingLayout(w * k, h * k, panel, k, 'NOW PLAYING', track.title, track.composer, fake) } }
    const { panel, l } = at(800, 330, 1) // three columns of 6 leave a strip above the panel: one line
    expect(l).not.toBeNull()
    expect(l!.labelSize).toBe(0); expect(l!.titleSize).toBeGreaterThanOrEqual(14)
    expect(l!.titleY + l!.titleSize / 2).toBeLessThanOrEqual(panel.y)
    expect(l!.x + fake(`${track.title} — ${track.composer}`, 'title') * l!.titleSize).toBeLessThanOrEqual(800)
    expect(at(844, 390, 1).l).toBeNull() // two columns fill the height
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as const) { // a phone at DPR 3 behaves like DPR 1, sizes x 3
      const a = at(w, h, 1).l, b = at(w, h, 3).l
      expect(b === null, `${w}x${h}`).toBe(a === null)
      if (a && b) expect(b.titleSize).toBeCloseTo(3 * a.titleSize)
    }
    expect(nowPlayingLayout(800, 330, { x: 2, y: 8, w: 796, h: 320 }, 1, 'NOW PLAYING', track.title, track.composer, fake)).toBeNull()
  })
})

describe('About row and panel', () => {
  it('both lists have an About row just before Reset everything (and before the report row when it shows); Cross opens the panel with a click', () => {
    for (const touch of [false, true]) {
      const items = menuItems(touch), i = items.indexOf('about')
      expect(items[i + 1]).toBe('reset')
      expect(menuItems(touch, true).slice(-3)).toEqual(['about', 'perfReport', 'reset'])
      const m = newMenu(); m.sel = i
      const r = stepMenu(m, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, items)
      expect(r.about).toBe(true)
      expect(menuSound({ sel: i, confirming: false }, { sel: i, confirming: false }, DEFAULT_SETTINGS, r, { back: false, select: true })).toBe('select')
      expect(stepMenu(m, { move: 0, adjust: 1, select: false, back: false }, DEFAULT_SETTINGS, items).about).toBe(false) // (left / right do nothing on it)
    }
    expect(rowKind('about')).toBe('action')
  })
  it('the version line names the version, the build and its date; the source link is the public code browser', () => {
    expect(versionLine('0.0.1', 'd2b58ce', '2026-11-15')).toBe('Version 0.0.1, build d2b58ce (2026-11-15)')
    expect(SOURCE_URL).toBe('https://code.fuzzyworld.net/shifting-sands/')
    expect(ABOUT_TEXT.credits.join(' ')).toMatch(/xUMR.*CC BY 4\.0/) // (the controller drawings need their credit)
  })
})

describe('About panel on the pad', () => {
  it('the controls panel shows Cross = source code and Circle = close while About is open, and no report rows', async () => {
    const { PAD_ABOUT_CONTROLS } = await import('../src/input/bindings.ts')
    const south = PAD_ABOUT_CONTROLS.find((c) => c.slot === 'south')!, east = PAD_ABOUT_CONTROLS.find((c) => c.slot === 'east')!
    expect(south.label).toMatch(/source code/i); expect(east.label).toMatch(/close/i)
    expect(PAD_ABOUT_CONTROLS.some((c) => /report/i.test(c.label))).toBe(false)
  })
})
