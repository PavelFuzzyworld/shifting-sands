// Q655 (Pavel 2026-11-23: "please add fast travel to villages with docks from within the map, from the pause screen, and from the logbook"): the places, the pause menu's Travel row, the Logbook's Villages tab and the map's hold.
import { describe, expect, it } from 'vitest'
import { stepTravelChoice, stepMapHold, travelPlaces, travelRows, type MapHold, type TravelWorld } from '../src/sim/fastTravel.ts'
import { MENU_ITEMS, MENU_TABS, TOUCH_MENU_ITEMS, maxTabRows, menuItems, newMenu, pauseSpec, stepMenu, type MenuInput } from '../src/sim/pauseMenu.ts'
import { BOOK_HOLD_ROWS, BOOK_TABS, BOOK_TRAVEL_ROW, firstRowOf, villageOfRow, villagesRows } from '../src/sim/book.ts'
import { menuProblems, menuView, newMenu as newList, stepMenu as stepList } from '../src/sim/menuList.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { TRAVEL_TEXT } from '../src/content/menu.ts'
import { menuValue } from '../src/ui/pauseMenu.ts'

const docks = (n: Record<number, number>) => (vi: number): number => n[vi] ?? 0
const world = (o: Partial<TravelWorld> = {}): TravelWorld => ({ found: [2, 0, 3, 1], docks: docks({ 0: 2, 1: 0, 2: 1, 3: 4 }), ...o })

describe('the places fast travel offers', () => {
  it('found villages with a built dock, in the order found', () => {
    expect(travelPlaces(world())).toEqual([2, 0, 3]) // (1 has no dock yet)
  })
  it('not the village the ship is docked at', () => {
    expect(travelPlaces(world({ here: 0 }))).toEqual([2, 3])
  })
  it('blocked (a fight, a scene): no place at all', () => {
    expect(travelPlaces(world({ blocked: 'fight' }))).toEqual([])
    expect(travelPlaces(world({ blocked: 'scene' }))).toEqual([])
  })
  it('a village never found is not a place, repeats and bad numbers are ignored', () => {
    expect(travelPlaces(world({ found: [0, 0, -1, 1.5, 9] }))).toEqual([0])
  })
  it('the choice steps among the places, wrapping; a place no longer offered goes back to the first; none when empty', () => {
    expect(stepTravelChoice([2, 0, 3], undefined, 0)).toBe(2)
    expect(stepTravelChoice([2, 0, 3], 2, 1)).toBe(0)
    expect(stepTravelChoice([2, 0, 3], 3, 1)).toBe(2)
    expect(stepTravelChoice([2, 0, 3], 2, -1)).toBe(3)
    expect(stepTravelChoice([2, 0, 3], 7, 1)).toBe(2)
    expect(stepTravelChoice([2, 0, 3], 0, 0)).toBe(0)
    expect(stepTravelChoice([], 2, 1)).toBeUndefined()
  })
  it('the Logbook lists every found village in order, a greyed one says why', () => {
    expect(travelRows(world({ here: 3 }))).toEqual([{ vi: 2 }, { vi: 0 }, { vi: 3, why: 'here' }, { vi: 1, why: 'noDock' }])
    expect(travelRows(world({ blocked: 'fight' })).every((r) => r.why === 'fight')).toBe(true)
    expect(travelRows(world({ blocked: 'scene' })).every((r) => r.why === 'scene')).toBe(true)
  })
})

describe('the pause menu\'s Travel row', () => {
  const inp = (o: Partial<MenuInput> = {}): MenuInput => ({ move: 0, adjust: 0, select: false, back: false, ...o })
  const game = (touch: boolean, travel: boolean) => menuItems(touch, false, MENU_TABS.indexOf('game'), false, false, true, travel)
  it('desktop: after World map; touch: after Resume; absent while there is no place', () => {
    expect(game(false, true).indexOf('travel')).toBe(game(false, true).indexOf('worldMap') + 1)
    expect(game(true, true).indexOf('travel')).toBe(1)
    expect(game(true, true)[0]).toBe('resume')
    expect(game(false, false)).not.toContain('travel')
    expect(game(true, false)).not.toContain('travel')
    expect(MENU_ITEMS).not.toContain('travel'); expect(TOUCH_MENU_ITEMS).not.toContain('travel') // (the flat views list rows that are always there)
  })
  it('the lists keep their identity between frames (with and without the row)', () => {
    expect(game(false, true)).toBe(game(false, true))
    expect(game(false, false)).toBe(game(false, false))
    expect(game(false, false)).not.toBe(game(false, true))
    expect(menuItems(false, false, 0, false, true, false, true)).toBe(menuItems(false, false, 0, false, true, false, true)) // (no Reload and Travel)
  })
  it('the other tabs are the same lists with or without it', () => {
    for (const t of [1, 2, 3, 4]) expect(menuItems(false, false, t, false, true, true, true)).toBe(menuItems(false, false, t, false, true, true, false))
  })
  it('the panel is not made taller by the row: a published Game tab with it is no longer than the longest tab, on desktop and touch', () => {
    for (const touch of [false, true]) expect(game(touch, true).length).toBeLessThanOrEqual(maxTabRows(touch))
  })
  it('Right / Left step the place (Cross does not travel on an arrow), Cross travels', () => {
    const items = game(false, true), m = newMenu(); m.tab = MENU_TABS.indexOf('game'); m.sel = items.indexOf('travel')
    expect(stepMenu(m, inp({ adjust: 1 }), DEFAULT_SETTINGS, items)).toMatchObject({ travelStep: 1, travel: false })
    expect(stepMenu(m, inp({ adjust: -1 }), DEFAULT_SETTINGS, items)).toMatchObject({ travelStep: -1, travel: false })
    expect(stepMenu(m, inp({ select: true }), DEFAULT_SETTINGS, items)).toMatchObject({ travelStep: 0, travel: true })
  })
  it('a tap: an arrow steps, anywhere else on the row travels (touch)', () => {
    const items = game(true, true), m = newMenu(); m.tab = MENU_TABS.indexOf('game')
    const row = items.indexOf('travel')
    expect(stepMenu(m, inp({ pick: row, pickSide: 1 }), DEFAULT_SETTINGS, items)).toMatchObject({ travelStep: 1, travel: false })
    expect(stepMenu(m, inp({ pick: row, pickSide: -1 }), DEFAULT_SETTINGS, items)).toMatchObject({ travelStep: -1, travel: false })
    expect(stepMenu(m, inp({ pick: row, pickSide: 0 }), DEFAULT_SETTINGS, items)).toMatchObject({ travel: true })
  })
  it('the row is a value row of the shared core whose Cross chooses; nothing else sets travel', () => {
    const row = pauseSpec(game(false, true)).rows.find((r) => r.id === 'travel')!
    expect(row.value).toBeDefined(); expect(row.pick).toBe(true)
    const m = newMenu(); m.sel = 0
    const r = stepMenu(m, inp({ select: true }), DEFAULT_SETTINGS, game(false, true))
    expect(r.travel).toBe(false); expect(r.travelStep).toBe(0)
  })
  it('shows the village name as its value', () => {
    expect(menuValue('travel', DEFAULT_SETTINGS, undefined, false, false, 0, false, 'running', 'auto', 'connected', undefined, 'Ember Quay')).toBe('Ember Quay')
    expect(menuValue('travel', DEFAULT_SETTINGS, undefined, false)).toBe('')
  })
})

describe('the Logbook\'s Villages tab', () => {
  const name = (vi: number): string => `V${vi}`
  it('is the last tab', () => { expect(BOOK_TABS.at(-1)).toBe('villages') })
  it('a row per found village (found order), no Close row (Q696); the ones you can travel to say hold (village:N), the others say why (place:N: Q716, choosing one puts the waypoint on it); all can be selected (Square = waypoint)', () => {
    const rows = villagesRows(travelRows(world({ here: 3 })), name)
    expect(rows.map((r) => r.id)).toEqual(['village:2', 'village:0', 'place:3', 'place:1'])
    expect(rows.map((r) => r.enabled)).toEqual([true, true, true, true])
    expect(rows.map((r) => BOOK_TRAVEL_ROW.test(r.id))).toEqual([true, true, false, false])
    expect(rows.map((r) => villageOfRow(r.id))).toEqual([2, 0, 3, 1])
    expect(villageOfRow('empty')).toBeUndefined(); expect(villageOfRow('timber')).toBeUndefined()
    const here2 = villagesRows(travelRows(world({ here: 2 })), name)
    expect(here2[0]!.id).toBe('place:2'); expect(firstRowOf(here2)).toBe(1) // (the tab opens on its first village you can travel to)
    expect(rows.map((r) => r.note)).toEqual([TRAVEL_TEXT.hold, TRAVEL_TEXT.hold, TRAVEL_TEXT.here, TRAVEL_TEXT.noDock])
    expect(rows[0]!.label).toBe('V2')
  })
  it('while blocked every village says the reason and none is a travel row (a waypoint can still be put on them)', () => {
    const rows = villagesRows(travelRows(world({ blocked: 'fight' })), name)
    expect(rows.every((r) => r.enabled && !BOOK_TRAVEL_ROW.test(r.id) && r.note === TRAVEL_TEXT.fight)).toBe(true)
    expect(firstRowOf(rows)).toBe(0)
  })
  it('nothing found yet: one line', () => {
    expect(villagesRows([], name).map((r) => r.id)).toEqual(['empty'])
  })
  it('the village rows are matched by BOOK_TRAVEL_ROW and are not the lumber hold row', () => {
    expect(BOOK_TRAVEL_ROW.test('village:12')).toBe(true); expect(BOOK_TRAVEL_ROW.test('village:x')).toBe(false)
    expect(BOOK_HOLD_ROWS.has('village:1')).toBe(false)
  })
  it('as a menu on the shared core: held rows pick only after the hold time', () => {
    const rows = villagesRows(travelRows(world()), name).map((r) => (BOOK_TRAVEL_ROW.test(r.id) ? { ...r, choose: 'hold' as const } : r))
    const spec = { id: 'book:villages', rows, choose: 'press' as const, circle: 'back' as const, limit: rows.length }
    expect(menuProblems(spec)).toEqual([])
    const s = newList(spec); s.latch = false
    expect(menuView(s, spec).focus).toBe(0)
    let r = stepList(s, spec, { move: 0, hold: true }, 1 / 60)
    expect(r.kind).toBe('none') // (a hold row: not at once)
    for (let t = 0; t < TUNING.holdList.hold * 60 + 2 && r.kind !== 'picked'; t++) r = stepList(s, spec, { move: 0, hold: true }, 1 / 60)
    expect(r).toMatchObject({ kind: 'picked', row: { id: 'village:2' } })
  })
})

describe('the map\'s hold', () => {
  const NEED = TUNING.holdList.hold, DT = 1 / 60
  const run = (h: MapHold, frames: number, down = true, target: number | 'off' = h.vi): { hold?: MapHold; end: string } => {
    let cur: MapHold | undefined = h, end = 'none'
    for (let i = 0; i < frames && cur; i++) { const r = stepMapHold(cur, down, target === 'off' ? undefined : target, DT, NEED); cur = r.hold; end = r.end }
    return { hold: cur, end }
  }
  it('held to the end it travels', () => {
    expect(run({ src: 'key', vi: 2, t: 0, place: true }, Math.ceil(NEED * 60) + 2).end).toBe('travel')
  })
  it('let go early: a press that would set a waypoint sets it on release; others just cancel', () => {
    expect(run({ src: 'key', vi: 2, t: 0, place: true }, 10, false).end).toBe('place')
    expect(run({ src: 'finger', vi: 2, t: 0, place: false }, 10, false).end).toBe('cancel')
    expect(run({ src: 'wp', vi: 2, t: 0.1, place: false }, 1, false).end).toBe('cancel')
  })
  it('moved off the village (or onto another): cancelled, no waypoint', () => {
    expect(run({ src: 'key', vi: 2, t: 0.1, place: true }, 5, true, 'off').end).toBe('cancel')
    expect(run({ src: 'mouse', vi: 2, t: 0.1, place: true }, 5, true, 3).end).toBe('cancel')
  })
  it('keeps counting while held on the village', () => {
    const r = run({ src: 'key', vi: 2, t: 0, place: true }, 10)
    expect(r.end).toBe('none'); expect(r.hold!.t).toBeCloseTo(10 * DT, 5)
  })
})
