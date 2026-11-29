import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decide, type Ctl, type Frame } from '../src/input/controlMode.ts'
import { TOUCH_CONTROLS } from '../src/input/bindings.ts'
import { TITLE_TEXT } from '../src/content/menu.ts'
import { newTitle, resumeVillages, seenTrains, showTitle, stepResumeChoice, stepRideChoice, storyFinished, titleLayout, titleRows, titleSpec, type TitleGate } from '../src/sim/titleMenu.ts'
import { getWorld } from '../src/sim/world.ts'
import { newTrains } from '../src/sim/trains.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { newTrainDock, resumeRide, switchRide, trainRiding } from '../src/sim/trainDock.ts'
import { decodeStory, encodeStory, firstSeen } from '../src/sim/story.ts'
import { menuProblems, stepMenu, type MenuInput, type MenuResult, type MenuSpec, type MenuState } from '../src/sim/menuList.ts'
import { adjustArrows, adjustAt, menuRowRects, villageMenuPick } from '../src/sim/villageMenu.ts'

const gate = (o: Partial<TitleGate> = {}): TitleGate => ({ scene: false, webdriver: false, forced: false, skipped: false, ...o })

describe('title menu rows (Q373)', () => {
  it('a new player sees New game only; a returning player Resume then New game; a finished story adds Free roam and Race', () => {
    expect(titleRows({ returning: false, storyDone: false })).toEqual(['new'])
    expect(titleRows({ returning: true, storyDone: false })).toEqual(['resume', 'new'])
    expect(titleRows({ returning: true, storyDone: false, dev: true })).toEqual(['resume', 'new', 'utopia', 'musicListen']) // (Q378: local runs only, at the end; Q777: then the music listening page)
    expect(titleRows({ returning: false, storyDone: true, dev: true }).slice(-2)).toEqual(['utopia', 'musicListen'])
    expect(titleRows({ returning: true, storyDone: true, dev: false })).not.toContain('utopia')
    expect(titleRows({ returning: true, storyDone: true, dev: false, fullscreen: true })).not.toContain('musicListen') // (Q777: a production build never shows it)
    expect(TITLE_TEXT.rows.musicListen).toBe('Music listening page')
    expect(titleRows({ returning: true, storyDone: true })).toEqual(['resume', 'new', 'freeRoam', 'race'])
    // (Pavel 2026-11-26: the Fullscreen checkbox, where the page can go fullscreen: after the game rows, before the dev row)
    expect(titleRows({ returning: false, storyDone: false, fullscreen: true })).toEqual(['new', 'fullscreen'])
    expect(titleRows({ returning: true, storyDone: false, dev: true, fullscreen: true })).toEqual(['resume', 'new', 'fullscreen', 'utopia', 'musicListen'])
    expect(TITLE_TEXT.rows.fullscreen).toBe('Fullscreen')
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

describe('title menu stepping (Q591 slice 7: the shared core, titleSpec)', () => {
  const rows = titleRows({ returning: true, storyDone: true }), spec = titleSpec(rows, true), DT = 1 / 60
  const tick = (t: MenuState, sp: MenuSpec, i: Partial<MenuInput> = {}): MenuResult => stepMenu(t, sp, { move: 0, hold: false, ...i }, DT)
  /** Cross goes down (this tick's answer), then up. */
  const press = (t: MenuState, sp: MenuSpec, i: Partial<MenuInput> = {}): MenuResult => { const r = tick(t, sp, { ...i, hold: true }); tick(t, sp); return r }
  /** A new menu, Cross up once (a new menu is latched until then). */
  const fresh = (sp: MenuSpec = spec): MenuState => { const t = newTitle(); tick(t, sp); return t }
  it('opens with the first row focused (Resume for a returning player), latched: a Cross held from before does nothing until released', () => {
    expect(newTitle()).toMatchObject({ focus: 0, latch: true })
    const t = newTitle()
    expect(tick(t, spec, { hold: true }).kind).toBe('none')
    tick(t, spec)
    expect(press(t, spec)).toMatchObject({ kind: 'picked', row: { id: 'resume' } })
  })
  it('moves with wrap-around', () => {
    const t = fresh()
    tick(t, spec, { move: -1 })
    expect(t.focus).toBe(3)
    tick(t, spec, { move: 1 })
    expect(t.focus).toBe(0)
  })
  it('a new player\'s New game starts at once (no press-twice: nothing to erase)', () => {
    const sp = titleSpec(['new'], false)
    expect(press(fresh(sp), sp)).toMatchObject({ kind: 'picked', row: { id: 'new' } })
  })
  it('a returning player\'s New game needs a second press; moving or Circle takes it back (Circle never leaves the menu)', () => {
    const t = fresh()
    tick(t, spec, { move: 1 })
    expect(press(t, spec).kind).toBe('armed')
    expect(t.armed).toBe('new')
    expect(tick(t, spec, { back: true }).kind).toBe('none')
    expect(t.armed).toBeUndefined()
    expect(tick(t, spec, { back: true }).kind).toBe('none') // (nothing armed: Circle does nothing, the menu cannot be left)
    press(t, spec)
    tick(t, spec, { move: 1 })
    expect(t.armed).toBeUndefined()
    tick(t, spec, { move: -1 })
    press(t, spec)
    expect(t.armed).toBe('new')
    expect(press(t, spec)).toMatchObject({ kind: 'picked', row: { id: 'new' } })
    expect(t.armed).toBeUndefined()
  })
  it('a click or finger down on a row focuses and chooses it; New game again on the same row confirms, another row takes it back', () => {
    const t = fresh(), at = (i: number): MenuResult => { const r = tick(t, spec, { press: i, pointerRow: i }); tick(t, spec, { pointerRow: -1 }); return r }
    expect(at(1).kind).toBe('armed')
    expect(t).toMatchObject({ focus: 1, armed: 'new' })
    expect(at(2)).toMatchObject({ kind: 'picked', row: { id: 'freeRoam' } })
    expect(t.armed).toBeUndefined()
    at(1)
    expect(at(1)).toMatchObject({ kind: 'picked', row: { id: 'new' } })
    expect(at(9).kind).toBe('none')
  })
  it('hover focuses the row and takes a pending confirm back; the same row is no change', () => {
    const t = fresh()
    tick(t, spec, { move: 1 }); press(t, spec)
    tick(t, spec, { hover: 1 })
    expect(t.armed).toBe('new')
    tick(t, spec, { hover: 2 })
    expect(t).toMatchObject({ focus: 2, armed: undefined })
  })
  it('clamps a stale focus into the rows', () => {
    const sp = titleSpec(['new'], false), t = fresh(sp)
    t.focus = 3
    expect(press(t, sp)).toMatchObject({ kind: 'picked', row: { id: 'new' } })
  })
  it('is a valid menu: only New game is press-twice, and only for a returning player', () => {
    expect(menuProblems(spec)).toEqual([])
    expect(spec.rows.filter((r) => r.confirm).map((r) => r.id)).toEqual(['new'])
    expect(titleSpec(rows, false).rows.some((r) => r.confirm)).toBe(false)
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
  it('a reload mid-play shows it too (Pavel, 2026-11-21): nothing in the gate remembers that this tab already played', () => {
    expect(Object.keys(gate()).sort()).toEqual(['forced', 'scene', 'skipped', 'webdriver'])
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
    expect(decide(frame(['menuDown'])).title).toEqual({ move: 1, select: false, hold: false, adjust: 0, back: false })
    expect(decide(frame([], { held: new Set<Ctl>(['doHold']) })).title.hold).toBe(true) // (Q591 slice 7: Cross held: the shared core chooses as it goes down)
    expect(decide(frame(['menuUp'])).title.move).toBe(-1)
    expect(decide(frame(['menuUp', 'menuDown'])).title.move).toBe(0)
    expect(decide(frame(['menuSelect'])).title.select).toBe(true)
    for (const c of ['circle', 'mapClose', 'escape'] as const) expect(decide(frame([c])).title.back).toBe(true)
  })
  it('it owns every control: nothing from play, pause, the map, quests or debug works behind it', () => {
    const a = decide(frame(['pause', 'map', 'quests', 'triangle', 'controls', 'interact', 'resetCamera', 'lanterns', 'minimap', 'northUp', 'peace'], { held: new Set<Ctl>(['debug', 'interactHold']), throttle: 1, brake: 1, quests: true, paused: true, mapOpen: true }))
    expect(a.mode).toBe('title')
    expect(a).toMatchObject({ togglePause: false, openMap: false, closeMap: false, openQuests: false, toggleControls: false, interact: false, dockHold: false, resetCamera: false, cycleLanterns: false, cycleMinimap: false, toggleNorthUp: false, togglePirates: false, throttle: 0, brake: 0, boost: 0 })
  })
  it('the title field is empty in every other mode', () => {
    expect(decide({ ...frame(['menuDown']), title: false }).title).toEqual({ move: 0, select: false, back: false })
    expect(decide({ ...frame(['menuDown']), title: false, paused: true }).title.move).toBe(0)
  })
  it('there is a touch route for it', () => expect(TOUCH_CONTROLS.some((c) => c.action === 'title' && c.works)).toBe(true))
})

describe('Q640: Ride a train (Pavel 2026-11-23: "after discovering either train, add a new launch game type to the main menu: ride on the train")', () => {
  it('the row shows after Resume, only for a returning player who has seen a train', () => {
    expect(titleRows({ returning: true, storyDone: false, trains: [1] })).toEqual(['resume', 'ride', 'new'])
    expect(titleRows({ returning: true, storyDone: false, trains: [] })).toEqual(['resume', 'new'])
    expect(titleRows({ returning: true, storyDone: false })).toEqual(['resume', 'new'])
    expect(titleRows({ returning: false, storyDone: false, trains: [0] })).toEqual(['new']) // (no save: nothing to ride from)
    expect(titleRows({ returning: true, storyDone: true, dev: true, trains: [0, 1] })).toEqual(['resume', 'ride', 'new', 'freeRoam', 'race', 'utopia', 'musicListen'])
    expect(TITLE_TEXT.rows.ride.length).toBeGreaterThan(0)
  })
  it('seenTrains: the saved sightings; backfilled to BOTH trains when the Almanac has the entry but there is no record', () => {
    expect(seenTrains(undefined, false, 2)).toEqual([])
    expect(seenTrains([1], false, 2)).toEqual([1])
    expect(seenTrains([1, 1, 0], true, 2)).toEqual([0, 1])
    expect(seenTrains(undefined, true, 2)).toEqual([0, 1]) // (the backfill)
    expect(seenTrains([], true, 2)).toEqual([0, 1])
    expect(seenTrains([5], true, 2)).toEqual([0, 1]) // (an id the world does not have is no record)
    expect(seenTrains([0], true, 2)).toEqual([0]) // (a record wins over the backfill)
  })
  it('the seen record is the story flags: saved, loaded, and cleared by a reset (a fresh { intro: false })', () => {
    const f = firstSeen(firstSeen({ intro: true }, 'train', 1)!, 'train', 0)!
    expect(decodeStory(encodeStory(f))?.trains).toEqual([1, 0])
    expect(seenTrains(decodeStory(encodeStory(f))?.trains, false, 2)).toEqual([0, 1])
    expect(seenTrains(({ intro: false } as { trains?: number[] }).trains, false, 2)).toEqual([])
  })
  it('Left / Right step among the SEEN trains only, wrapping; a choice not seen falls to the first', () => {
    expect(stepRideChoice([], undefined, 1)).toBeUndefined()
    expect(stepRideChoice([1], 1, 1)).toBe(1)
    expect(stepRideChoice([0, 1], undefined, 0)).toBe(0)
    expect(stepRideChoice([0, 1], 0, 1)).toBe(1)
    expect(stepRideChoice([0, 1], 1, 1)).toBe(0)
    expect(stepRideChoice([0, 1], 0, -1)).toBe(1)
    expect(stepRideChoice([1], 0, 0)).toBe(1) // (the choice 0 was not seen)
  })
  it('the menu: Left / Right adjust the row when several trains were seen, Cross CHOOSES it (a value row with pick); one train: a plain press row', () => {
    const rows = titleRows({ returning: true, storyDone: false, trains: [0, 1] }), sp = titleSpec(rows, true, { name: 'Express', several: true })
    expect(menuProblems(sp, 6)).toEqual([])
    const t = newTitle(), DT = 1 / 60
    stepMenu(t, sp, { move: 0, hold: false }, DT)
    stepMenu(t, sp, { move: 1, hold: false }, DT) // (to the Ride row)
    expect(rows[t.focus]).toBe('ride')
    expect(stepMenu(t, sp, { move: 0, hold: false, adjust: 1 }, DT)).toMatchObject({ kind: 'adjust', dir: 1, row: { id: 'ride' } })
    expect(stepMenu(t, sp, { move: 0, hold: false, adjust: -1 }, DT)).toMatchObject({ kind: 'adjust', dir: -1 })
    expect(stepMenu(t, sp, { move: 0, hold: true }, DT)).toMatchObject({ kind: 'picked', row: { id: 'ride' } }) // (Cross chooses: it starts the ride)
    expect(titleSpec(rows, true, { name: 'Express', several: false }).rows.find((r) => r.id === 'ride')?.value).toBeUndefined()
  })
  it('the pad / keys: D-pad / arrow keys left / right give title.adjust (only in the main menu)', () => {
    const frame = (pressed: Ctl[]): Frame => ({ mapOpen: false, held: new Set(), pressed: new Set(pressed), throttle: 0, brake: 0, title: true })
    expect(decide(frame(['menuRight'])).title.adjust).toBe(1)
    expect(decide(frame(['menuLeft'])).title.adjust).toBe(-1)
    expect(decide({ ...frame(['menuLeft']), title: false }).title.adjust).toBeUndefined()
  })
  it('choosing it rides the chosen train: a boat far away is put into its END; a save already riding the OTHER train has that train\'s ride cleared', () => {
    const st = newTrains(makeTrainCtx(getWorld(1))), boat = { len: 3, hw: 1, centre: 0 }
    const far = { x: 3000, z: 3000 } // (where the boat was: resumeRide never looks at it)
    const s = newTrainDock(), p = switchRide(s, st, 1, 1, boat)!
    expect(trainRiding(s)).toBe(true); expect(s.train).toBe(1)
    expect(Math.hypot(p.x - st.trains[1]!.x, p.z - st.trains[1]!.z)).toBeLessThan(200)
    expect(Math.hypot(p.x - far.x, p.z - far.z)).toBeGreaterThan(100)
    expect(resumeRide(s, st, 0, 1, boat)).toBeDefined() // (the reload resumed train 0 ...)
    expect(st.trains[0]!.ride?.on).toBe(true)
    expect(switchRide(s, st, 1, 1, boat)).toBeDefined() // (... and the menu picks train 1)
    expect(st.trains[0]!.ride).toBeUndefined(); expect(st.trains[1]!.ride).toMatchObject({ on: true }); expect(s.train).toBe(1)
    const sunk = newTrains(makeTrainCtx(getWorld(1))); sunk.trains[1]!.sinkDir = 1
    const s2 = newTrainDock(); expect(switchRide(s2, sunk, 1, 1, boat)).toBeUndefined(); expect(trainRiding(s2)).toBe(false)
  })
  it('a press on the Ride row\'s arrows (the real row slots) is an arrow, not a ride: left -1, right +1; elsewhere on the row 0', () => {
    const rows = titleRows({ returning: true, storyDone: false, trains: [0, 1] }), lay = titleLayout(1280, 720, rows.length, false).lay, slot = menuRowRects(lay, rows.length)[rows.indexOf('ride')]!
    const ar = adjustArrows(slot)
    expect(adjustAt(slot, ar.l.x + ar.l.w / 2, 0.25)).toBe(-1)
    expect(adjustAt(slot, ar.r.x + ar.r.w / 2, 0.25)).toBe(1)
    expect(adjustAt(slot, slot.x + 60, 0.25)).toBe(0)
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/runMenu\(title, spec, \{ rows: menuRowRects\(tl\.lay, rows\.length\) \}/) // (an empty rects list made every arrow press a pick)
  })
  it('main.ts wires it: seen record from the story flags + Almanac, offered only with a world of the player\'s own, the ride started through resumeRide with a declared jump', async () => {
    const { readFileSync } = await import('node:fs'), src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/titleTrainsNow = \(\): number\[\] => \(SCENE \|\| UTOPIA \|\| introPending/)
    expect(src).toMatch(/seenTrains\(storyFlags\.trains, almanac\.unlocked\.includes\('trains'\)/)
    expect(src).toMatch(/function rideTrainFromTitle[\s\S]*switchRide[\s\S]*jumpWatch\.respawn\('player'\)/)
    expect(src).toMatch(/r\.kind === 'adjust' && r\.row\.id === 'ride'/)
  })
})

describe('Q651: Resume from the last location or a village', () => {
  it('the villages offered are the found ones with a built dock, in the order found, each once', () => {
    const docks = (vi: number): number => (vi === 2 ? 0 : 1)
    expect(resumeVillages([3, 0, 2, 3, 5], docks)).toEqual([3, 0, 5])
    expect(resumeVillages([], docks)).toEqual([])
  })
  it('Left / Right step from the last location (undefined) through the villages and wrap; a place no longer offered falls back to the last location', () => {
    expect(stepResumeChoice([4, 1], undefined, 0)).toBeUndefined()
    expect(stepResumeChoice([4, 1], undefined, 1)).toBe(4)
    expect(stepResumeChoice([4, 1], 4, 1)).toBe(1)
    expect(stepResumeChoice([4, 1], 1, 1)).toBeUndefined() // (wraps to the last location)
    expect(stepResumeChoice([4, 1], undefined, -1)).toBe(1)
    expect(stepResumeChoice([4, 1], 7, 0)).toBeUndefined()
    expect(stepResumeChoice([], undefined, 1)).toBeUndefined()
  })
  it('the Resume row is a value row that still chooses (pick) only when there is a village to offer; its words read "Resume from last location"', () => {
    const rows = titleRows({ returning: true, storyDone: false })
    const plain = titleSpec(rows, true, undefined, { name: TITLE_TEXT.lastLocation, several: false }).rows.find((r) => r.id === 'resume')!
    expect(plain.value).toBeUndefined()
    const choice = titleSpec(rows, true, undefined, { name: 'Saltwick', several: true }).rows.find((r) => r.id === 'resume')!
    expect(choice.value?.text).toBe('Saltwick'); expect(choice.pick).toBe(true)
    expect(TITLE_TEXT.resumeRow.replace('{label}', TITLE_TEXT.rows.resume).replace('{name}', TITLE_TEXT.lastLocation)).toBe('Resume from last location')
  })
})

