import { describe, expect, it } from 'vitest'
import { decide, type Ctl, type Frame } from '../src/input/controlMode.ts'
import { TOUCH_CONTROLS } from '../src/input/bindings.ts'
import { TITLE_TEXT } from '../src/content/menu.ts'
import { newTitle, showTitle, stepTitle, storyFinished, titleHover, titleLayout, titleRows, type TitleGate, type TitleInput } from '../src/sim/titleMenu.ts'
import { menuRowRects, villageMenuPick } from '../src/sim/villageMenu.ts'

const none: TitleInput = { move: 0, select: false, back: false }
const gate = (o: Partial<TitleGate> = {}): TitleGate => ({ scene: false, webdriver: false, forced: false, skipped: false, seenInTab: false, restored: false, ...o })

describe('title menu rows (Q373)', () => {
  it('a new player sees New game only; a returning player Resume then New game; a finished story adds Free roam and Race', () => {
    expect(titleRows({ returning: false, storyDone: false })).toEqual(['new'])
    expect(titleRows({ returning: true, storyDone: false })).toEqual(['resume', 'new'])
    expect(titleRows({ returning: true, storyDone: false, dev: true })).toEqual(['resume', 'new', 'utopia']) // (Q378: local runs only, always last)
    expect(titleRows({ returning: false, storyDone: true, dev: true }).at(-1)).toBe('utopia')
    expect(titleRows({ returning: true, storyDone: true, dev: false })).not.toContain('utopia')
    expect(titleRows({ returning: true, storyDone: true })).toEqual(['resume', 'new', 'freeRoam', 'race'])
    expect(titleRows({ returning: false, storyDone: true })).toEqual(['resume', 'new', 'freeRoam', 'race']) // (a finished story implies a saved world)
  })
  it('every row has words', () => {
    for (const id of titleRows({ returning: true, storyDone: true })) expect(TITLE_TEXT.rows[id].length).toBeGreaterThan(0)
  })
  it('the story is never finished until something sets it; ?story=done previews it', () => {
    expect(storyFinished(null)).toBe(false)
    expect(storyFinished('x')).toBe(false)
    expect(storyFinished('done')).toBe(true)
  })
})

describe('title menu stepping', () => {
  const rows = titleRows({ returning: true, storyDone: true })
  it('opens with the first row selected (Resume for a returning player)', () => {
    expect(newTitle()).toEqual({ sel: 0, confirming: false })
    const t = newTitle(), r = stepTitle(t, rows, { ...none, select: true }, true)
    expect(r.choose).toBe('resume')
  })
  it('moves with wrap-around', () => {
    const t = newTitle()
    stepTitle(t, rows, { ...none, move: -1 }, true)
    expect(t.sel).toBe(3)
    stepTitle(t, rows, { ...none, move: 1 }, true)
    expect(t.sel).toBe(0)
  })
  it('a new player\'s New game starts at once', () => {
    expect(stepTitle(newTitle(), ['new'], { ...none, select: true }, false).choose).toBe('new')
  })
  it('a returning player\'s New game needs a second press; moving or backing out cancels it', () => {
    const t = newTitle()
    stepTitle(t, rows, { ...none, move: 1 }, true)
    expect(stepTitle(t, rows, { ...none, select: true }, true)).toEqual({})
    expect(t.confirming).toBe(true)
    stepTitle(t, rows, { ...none, back: true }, true)
    expect(t.confirming).toBe(false)
    stepTitle(t, rows, { ...none, select: true }, true)
    stepTitle(t, rows, { ...none, move: 1 }, true)
    expect(t.confirming).toBe(false)
    stepTitle(t, rows, { ...none, move: -1 }, true)
    stepTitle(t, rows, { ...none, select: true }, true)
    expect(t.confirming).toBe(true)
    expect(stepTitle(t, rows, { ...none, select: true }, true).choose).toBe('new')
    expect(t.confirming).toBe(false)
  })
  it('a click or tap picks a row and chooses it; New game again on the same row confirms, another row cancels', () => {
    const t = newTitle()
    expect(stepTitle(t, rows, { ...none, pick: 1 }, true)).toEqual({})
    expect(t).toEqual({ sel: 1, confirming: true })
    expect(stepTitle(t, rows, { ...none, pick: 2 }, true).choose).toBe('freeRoam')
    expect(t.confirming).toBe(false)
    stepTitle(t, rows, { ...none, pick: 1 }, true)
    expect(stepTitle(t, rows, { ...none, pick: 1 }, true).choose).toBe('new')
    expect(stepTitle(newTitle(), rows, { ...none, pick: 3 }, true).choose).toBe('race')
    expect(stepTitle(newTitle(), rows, { ...none, pick: 9 }, true)).toEqual({})
    expect(stepTitle(newTitle(), rows, { ...none, pick: -1 }, true)).toEqual({})
  })
  it('hover selects the row and drops a pending confirm; the same row is no change', () => {
    const t = { sel: 1, confirming: true }
    expect(titleHover(t, 1, 4)).toBe(false)
    expect(t.confirming).toBe(true)
    expect(titleHover(t, 2, 4)).toBe(true)
    expect(t).toEqual({ sel: 2, confirming: false })
    expect(titleHover(t, -1, 4)).toBe(false)
    expect(titleHover(t, 4, 4)).toBe(false)
  })
  it('clamps a stale selection into the rows', () => {
    const t = { sel: 3, confirming: false }
    expect(stepTitle(t, ['new'], { ...none, select: true }, false).choose).toBe('new')
  })
})

describe('when the menu shows', () => {
  it('on a plain page load', () => expect(showTitle(gate())).toBe(true))
  it('not in a test scene (even with ?title) nor with ?notitle', () => {
    expect(showTitle(gate({ scene: true }))).toBe(false)
    expect(showTitle(gate({ scene: true, forced: true }))).toBe(false)
    expect(showTitle(gate({ skipped: true }))).toBe(false)
    expect(showTitle(gate({ skipped: true, forced: true }))).toBe(false)
  })
  it('not under a headless browser unless ?title forces it', () => {
    expect(showTitle(gate({ webdriver: true }))).toBe(false)
    expect(showTitle(gate({ webdriver: true, forced: true }))).toBe(true)
  })
  it('not on a reload of a tab that already played, nor when the pause menu / map is restored; ?title beats both', () => {
    expect(showTitle(gate({ seenInTab: true }))).toBe(false)
    expect(showTitle(gate({ restored: true }))).toBe(false)
    expect(showTitle(gate({ seenInTab: true, restored: true, forced: true }))).toBe(true)
  })
})

describe('title layout', () => {
  const sizes: [string, number, number, boolean, number][] = [['desktop', 1280, 720, false, 1], ['small desktop', 800, 600, false, 0.8], ['phone', 800, 330, true, 1]]
  for (const [name, w, h, touch, s] of sizes) for (const rows of [1, 2, 4])
    it(`${name}, ${rows} rows: the panel and the title are on screen and the rows can be picked`, () => {
      const tl = titleLayout(w, h, rows, touch, s), lay = tl.lay
      expect(lay.x).toBeGreaterThanOrEqual(0); expect(lay.x + lay.w).toBeLessThanOrEqual(w)
      expect(lay.y + lay.h).toBeLessThanOrEqual(h)
      expect(tl.titleY - tl.titleSize / 2).toBeGreaterThanOrEqual(0)
      expect(tl.titleY + tl.titleSize / 2).toBeLessThanOrEqual(lay.y) // (the title sits above the panel)
      menuRowRects(lay, rows).forEach((r, i) => expect(villageMenuPick(lay, r.x + r.w / 2, r.y + r.h / 2, rows)).toBe(i))
      expect(villageMenuPick(lay, lay.x + lay.w / 2, lay.y - 5, rows)).toBe(-1)
    })
  it('touch rows are at least 34 px high at the phone size with four rows', () => expect(titleLayout(800, 330, 4, true, 1).lay.rowH).toBeGreaterThanOrEqual(34))
})

describe('control mode "title"', () => {
  const frame = (pressed: Ctl[], o: Partial<Frame> = {}): Frame => ({ mapOpen: false, held: new Set(), pressed: new Set(pressed), throttle: 0, brake: 0, title: true, ...o })
  it('D-pad / arrows move, Cross / Enter choose, Circle / Backspace / Esc cancel', () => {
    expect(decide(frame(['menuDown'])).title).toEqual({ move: 1, select: false, back: false })
    expect(decide(frame(['menuUp'])).title.move).toBe(-1)
    expect(decide(frame(['menuUp', 'menuDown'])).title.move).toBe(0)
    expect(decide(frame(['menuSelect'])).title.select).toBe(true)
    for (const c of ['circle', 'mapClose', 'escape'] as const) expect(decide(frame([c])).title.back).toBe(true)
  })
  it('it owns every control: nothing from play, pause, the map, quests or debug works behind it', () => {
    const a = decide(frame(['pause', 'map', 'quests', 'triangle', 'controls', 'interact', 'resetCamera', 'lanterns', 'minimap', 'northUp', 'buildDock'], { held: new Set<Ctl>(['debug', 'interactHold']), throttle: 1, brake: 1, quests: true, paused: true, mapOpen: true }))
    expect(a.mode).toBe('title')
    expect(a).toMatchObject({ togglePause: false, openMap: false, closeMap: false, openQuests: false, toggleControls: false, interact: false, dockHold: false, resetCamera: false, cycleLanterns: false, cycleMinimap: false, toggleNorthUp: false, buildDock: false, throttle: 0, brake: 0, boost: 0 })
  })
  it('the title field is empty in every other mode', () => {
    expect(decide({ ...frame(['menuDown']), title: false }).title).toEqual({ move: 0, select: false, back: false })
    expect(decide({ ...frame(['menuDown']), title: false, paused: true }).title.move).toBe(0)
  })
  it('there is a touch route for it', () => expect(TOUCH_CONTROLS.some((c) => c.action === 'title' && c.works)).toBe(true))
})
