// Q384: the ship's book (src/sim/book.ts): the tabs, the information tabs' rows, the strip's rectangles and that everything fits at the four screen sizes.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { TUNING } from '../src/sim/tuning.ts'
import { battleText } from '../src/content/battle.ts'
import { tradeText } from '../src/content/trade.ts'
import { COLOUR_NAMES, ICON_NAMES } from '../src/content/logo.ts'
import { bookText, CAPTAIN_ROLE, MATE_ROLE, DINGHY_ROLE } from '../src/content/book.ts'
import { eventRows, type LogEvent } from '../src/sim/eventLog.ts'
import { almanacRows, ALMANAC_ORDER } from '../src/sim/almanac.ts'
import { focusRow, menuProblems, menuView, newMenu, openMenu, scrollMarks, stepMenu, type MenuSpec } from '../src/sim/menuList.ts'
import { bookTabs, isBookHoldRow, BOOK_HOLD_ROWS, BOOK_TABS, freeTravellers, mateSpots, pruneMates, setMate, workTaken, bookInfoRows, bookInfoStatus, bookTabAt, bookTabRects, firstRowOf, isInfoTab, stepBookTab, travellerRoom, type BookInfo } from '../src/sim/book.ts'
import { questCap, QUEST_ROWS_MAX } from '../src/sim/quests.ts'
import { menuRowRects, villageMenuLayout, villageMenuPick } from '../src/sim/villageMenu.ts'
import { menuSafe, touchLayout } from '../src/input/touch.ts'

const info = (o: Partial<BookInfo> = {}): BookInfo => ({ vessel: 'ship', timber: 3, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, ...o })

describe('tab model', () => {
  it('nine tabs in order: Quests, Log, Almanac, Photos, Inventory, Personnel, Purse, Ship, Villages (Q660 S1c); Inventory to Ship are information tabs (Q405: Purse, Q544: Almanac, Q655: Villages = fast travel)', () => {
    expect(BOOK_TABS).toEqual(['quests', 'news', 'almanac', 'photos', 'inventory', 'personnel', 'purse', 'ship', 'races', 'villages'])
    expect(BOOK_TABS.map(isInfoTab)).toEqual([false, false, false, false, true, true, true, true, false, false])
  })
  it('switching wraps both ways', () => {
    expect(stepBookTab(0, 1)).toBe(1)
    expect(stepBookTab(9, 1)).toBe(0) // (ten tabs with the Races tab, Q239)
    expect(stepBookTab(0, -1)).toBe(9)
    expect(stepBookTab(2, -1)).toBe(1)
  })
  it('the selection after a switch is the first enabled row (row 0 on an information tab with nothing to choose; Q636: the first Mate spot when someone aboard could take it)', () => {
    for (const tab of ['personnel', 'purse', 'ship'] as const) { const rows = bookInfoRows(tab, info()); expect(firstRowOf(rows), tab).toBe(0); expect(rows.some((r) => r.id === 'close'), tab).toBe(false) }
    const inv = bookInfoRows('inventory', info()); expect(inv[firstRowOf(inv)]!.id).toBe('timber') // (Q474: timber aboard can be tossed)
    const none = bookInfoRows('inventory', info({ timber: 0 })); expect(firstRowOf(none)).toBe(0); expect(none.map((r) => r.id)).toEqual(['timber'])
    const crew = bookInfoRows('personnel', info({ travellers: [{ id: 2, name: 'Ada', village: 'V' }] })); expect(crew[firstRowOf(crew)]!.id).toBe('spot:0')
  })
})

describe('information tabs', () => {
  it('Inventory (Q474, Q608, Q635): Seats s of N and Hold used of cap; timber xn (2 each, choosable), no Close row (Q696); no Travellers, Coins or More goods row', () => {
    const b = info({ travellers: [{ name: 'Ada', village: 'Saltwick' }] })
    const rows = bookInfoRows('inventory', b)
    expect(rows.map((r) => r.id)).toEqual(['timber']) // (Q635, Pavel: "remove 'coins' and 'travellers' entries, no reason to have these")
    expect(rows.map((r) => r.label)).toEqual([bookText('timber', { n: 3 })])
    expect(rows.map((r) => r.note ?? '')).toEqual([bookText('eachToss', { size: 2 })])
    expect(bookInfoStatus('inventory', b)).toEqual([bookText('inventoryStatus', { s: 1, seats: 8, n: 6, cap: 12 })]) // (Q608: the traveller sits; 3 loads x 2)
    expect(bookInfoRows('inventory', info({ timber: 0 })).find((r) => r.id === 'timber')!.enabled).toBe(false)
  })
  it('Inventory: the lumber row is choosable while there is lumber and says it is held to toss one (Q591 slice 7: a HOLD row, BOOK_HOLD_ROWS)', () => {
    expect(bookInfoRows('inventory', info({ timber: 2 }))[0]).toMatchObject({ id: 'timber', label: bookText('timber', { n: 2 }), enabled: true, note: bookText('eachToss', { size: 2 }) })
    expect(bookInfoRows('inventory', info({ timber: 0 }))[0]).toMatchObject({ id: 'timber', label: bookText('timber', { n: 0 }), enabled: false, note: bookText('each', { size: 2 }) })
    expect(BOOK_HOLD_ROWS.has('timber')).toBe(true)
  })
  it('Inventory: an overfull hold (a sand-ship save moved to the sailboat) says so instead of a plain "10 of 8"; travellers past the seats ride in the hold', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ name: `P${i}`, village: 'X' }))
    const b = info({ vessel: 'sailboat', holdCap: 8, timber: 4, travellers: six })
    expect(bookInfoStatus('inventory', b)).toEqual([bookText('inventoryOver', { s: 4, seats: 4, n: 10, cap: 8 })]) // (2 in the hold + 4 loads x 2)
    expect(bookInfoStatus('inventory', { ...b, timber: 1 })).toEqual([bookText('inventoryStatus', { s: 4, seats: 4, n: 4, cap: 8 })])
    const crew = bookInfoRows('personnel', b, 12)
    expect(crew.find((r) => r.label === 'P3')!.note).toBe(bookText('from', { village: 'X' })); expect(crew.find((r) => r.label === 'P4')!.note).toBe(bookText('fromInHold', { village: 'X' }))
    // (Q608: seating follows the order they came aboard: when a seated traveller steps off, the first one in the hold moves up into the free seat)
    const after = info({ ...b, travellers: six.filter((t) => t.name !== 'P1') })
    const crew2 = bookInfoRows('personnel', after, 12)
    expect(crew2.find((r) => r.label === 'P4')!.note).toBe(bookText('from', { village: 'X' })); expect(crew2.find((r) => r.label === 'P5')!.note).toBe(bookText('fromInHold', { village: 'X' }))
  })
  it('Personnel (Q636): the captain, one Mate row per working spot, the rower of the dinghy, then each traveller not working with their home village', () => {
    const ship = bookInfoRows('personnel', info({ travellers: [{ id: 4, name: 'Ada', village: 'Saltwick' }] }), 9)
    expect(ship.map((r) => r.label)).toEqual([CAPTAIN_ROLE, MATE_ROLE, MATE_ROLE, 'Ada'])
    expect(ship.map((r) => r.note)).toEqual(['you', 'empty', 'empty', 'from Saltwick'])
    expect(ship.map((r) => r.enabled)).toEqual([false, true, true, false]) // (an empty spot is choosable while someone aboard is free)
    expect(bookInfoRows('personnel', info({ vessel: 'dinghy' })).map((r) => r.label)).toEqual([DINGHY_ROLE])
  })
  it('Personnel (Q636): the list is not cut ("and n more" is gone: the tab scrolls); the status line counts the working spots taken, not who is aboard', () => {
    const folk = Array.from({ length: 6 }, (_, i) => ({ id: i, name: `P${i}`, village: 'V' }))
    const rows = bookInfoRows('personnel', info({ travellers: folk }), 4)
    expect(rows.map((r) => r.label)).toEqual([CAPTAIN_ROLE, MATE_ROLE, MATE_ROLE, 'P0', 'P1', 'P2', 'P3', 'P4', 'P5'])
    expect(bookInfoStatus('personnel', info({ travellers: folk }))).toEqual([bookText('crewStatus', { n: 1, cap: 3 })])
    expect(bookInfoStatus('personnel', info({ travellers: folk, mates: [2] }))).toEqual([bookText('crewStatus', { n: 2, cap: 3 })])
  })
  it('Ship (Q608): the vessel, the logo names, top speed, working spots taken of all, the room (seats and hold), the hull (Q376 slice 2: it was a soon row)', () => {
    const rows = bookInfoRows('ship', info({ hull: { now: 12, max: 12 } }))
    expect(rows.map((r) => r.id)).toEqual(['vessel', 'logo', 'speed', 'work', 'room', 'hull'])
    expect(rows[0]!.note).toBe(bookText('vesselShip'))
    expect(rows[1]!.note).toBe(bookText('logoNote', { emblem: ICON_NAMES.crown_a ?? 'Crown', colour: COLOUR_NAMES.crimson ?? 'Crimson' }))
    expect(rows[2]!.note).toBe(bookText('speedNote', { speed: 28 }))
    expect(rows[3]!.note).toBe(bookText('workNote', { n: 1, cap: 3 })) // Working spots: the captain's of 3 (Q608 / Q636: no Mates in this fixture)
    expect(rows[4]!.note).toBe(bookText('roomNote', { n: 8, cap: 12 })) // Room
    expect(rows[5]!.note).toBe(battleText('hullNote', { n: 12, max: 12 }))
    const dinghy = bookInfoRows('ship', info({ vessel: 'dinghy', topSpeed: 9, holdCap: 0 }))
    expect(dinghy[0]!.note).toBe(bookText('vesselDinghy'))
    expect(dinghy[3]!.note).toBe(bookText('workNote', { n: 1, cap: 1 }))
    expect(dinghy[4]!.note).toBe(bookText('roomNoSeats', { cap: 0 }))
    expect(travellerRoom('dinghy')).toBe(0)
    const boat = bookInfoRows('ship', info({ vessel: 'sailboat', topSpeed: 15, holdCap: 8 }))
    expect(boat[0]!.note).toBe(bookText('vesselSailboat'))
    expect(boat[3]!.note).toBe(bookText('workNote', { n: 1, cap: 2 }))
    expect(boat[4]!.note).toBe(bookText('roomNote', { n: 4, cap: 8 }))
    expect(travellerRoom('sailboat')).toBe(4)
  })
  it('Ship (Q608): short of room (a phone) the logo, the vessel, the speed and the working spots go first; Room and the Hull stay and the list always fits', () => {
    const b = info({ hull: { now: 9, max: 12 } })
    expect(bookInfoRows('ship', b, 4).map((r) => r.id)).toEqual(['speed', 'work', 'room', 'hull'])
    expect(bookInfoRows('ship', b, 2).map((r) => r.id)).toEqual(['room', 'hull'])
    expect(bookInfoRows('ship', b, 1).map((r) => r.id)).toEqual(['room', 'more']) // (never happens: a phone holds at least 2)
  })
})

describe('layout at the four sizes', () => {
  it('the strip has every tab (ten, Q239) equal inside the panel, none overlapping a row, each tappable', () => {
    const sizes: [number, number, boolean, number][] = [[1280, 720, false, 0], [800, 330, true, 0], [667, 375, true, 47], [844, 390, true, 47]]
    for (const [w, h, touch, ins] of sizes) {
      const t = touch ? touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }, 1) : undefined, safe = t ? menuSafe(t) : undefined
      for (const rows of [2, 4, 7, 9]) {
        const lay = villageMenuLayout(w, h, rows, touch, 1, false, safe, true), strip = lay.tabs!
        expect(strip, `${w}x${h}`).toBeDefined()
        expect(strip.x).toBeGreaterThanOrEqual(lay.x)
        expect(strip.x + strip.w).toBeLessThanOrEqual(lay.x + lay.w)
        expect(strip.y).toBeGreaterThanOrEqual(lay.y)
        expect(strip.y + strip.h, `${w}x${h}`).toBeLessThanOrEqual(lay.status.y + 0.5) // (above the status line / block)
        const rects = bookTabRects(strip)
        expect(rects.length).toBe(BOOK_TABS.length) // (ten with the Races tab: the strip must still fit them, Q239)
        rects.forEach((r, i) => { expect(bookTabAt(strip, r.x + r.w / 2, r.y + r.h / 2), `${w}x${h} tab ${i}`).toBe(i); expect(r.h).toBeGreaterThanOrEqual(30) })
        expect(bookTabAt(strip, strip.x - 3, strip.y + 5)).toBe(-1)
        for (const r of menuRowRects(lay, rows)) expect(r.y, `${w}x${h}`).toBeGreaterThanOrEqual(strip.y + strip.h)
        if (!touch) expect(lay.tabGlyph).toBeDefined()
        // Q704: the desktop close square: on screen, at the panel's top right corner, clear of the strip and the R1 glyph; none on touch (the Book button closes it)
        if (touch) expect(lay.close, `${w}x${h}`).toBeUndefined()
        else {
          const c = lay.close!, g = lay.tabGlyph!, gx = (strip.x - lay.x - lay.pad) / 2, r1 = { x: strip.x + strip.w + gx - g.size / 2, y: g.cy - g.size / 2, w: g.size, h: g.size }
          const apart = (a: typeof c, b: typeof c): boolean => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
          expect(c.x, `${w}x${h}`).toBeGreaterThanOrEqual(0); expect(c.y).toBeGreaterThanOrEqual(0); expect(c.x + c.w).toBeLessThanOrEqual(w)
          expect(c.x).toBeLessThan(lay.x + lay.w); expect(c.x + c.w).toBeGreaterThan(lay.x + lay.w) // (it straddles the right edge)
          expect(apart(c, strip), `${w}x${h} close / strip`).toBe(true); expect(apart(c, r1), `${w}x${h} close / R1`).toBe(true)
          expect(c.w).toBeGreaterThanOrEqual(22)
        }
      }
    }
  })
  it('on a phone every tab of the book fits below the buttons: Quests and Inventory/Personnel/Ship rows and the Log / Almanac slots (the 3 extra), rows at least 43 px, the strip never moves between tabs', () => {
    for (const [w, h, ins] of [[800, 330, 0], [844, 390, 47], [667, 375, 47]] as const) {
      const t = touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }, 1), safe = menuSafe(t)
      let stripY: number | undefined
      for (const extra of [1, 3]) {
        const cap = questCap(w, h, true, 1, safe, extra), lay = villageMenuLayout(w, h, cap + extra, true, 1, false, safe, true)
        expect(cap, `${w}x${h} +${extra}`).toBeGreaterThanOrEqual(2)
        expect(lay.y + lay.h, `${w}x${h} +${extra}`).toBeLessThanOrEqual(safe.y + safe.h + 0.5)
        expect(lay.rowH).toBeGreaterThanOrEqual(43)
        stripY ??= lay.tabs!.y
        expect(lay.tabs!.y, `${w}x${h}`).toBe(stripY)
        const rows = bookInfoRows('inventory', info(), cap) // (Q636: the Crew tab scrolls like the Log, its slots are the 3-extra case)
        expect(rows.length).toBeLessThanOrEqual(cap + 1)
        expect(bookInfoRows('ship', info({ vessel: 'shipLarge', hull: { now: 18, max: 18 } }), cap).length, `${w}x${h} ship`).toBeLessThanOrEqual(cap + 1) // (Q608: the Ship tab honours the cap too)
        const rects = menuRowRects(lay, rows.length)
        rects.forEach((r, i) => expect(villageMenuPick(lay, r.x + r.w / 2, r.y + r.h / 2, rows.length)).toBe(i))
      }
    }
  })
  it('the desktop panel with the strip still fits 1280x720 with the longest tab (6 entries + 3 extra slots)', () => {
    const lay = villageMenuLayout(1280, 720, QUEST_ROWS_MAX + 3, false, 1, false, undefined, true)
    expect(lay.y + lay.h).toBeLessThanOrEqual(720)
    expect(villageMenuLayout(1280, 720, 4, false, 1).tabs).toBeUndefined() // (the village menu has no strip)
  })
})

describe('the Ship tab\'s hull (Q376 slice 2)', () => {
  it('shows the hull points now and when whole for the sand ship (it was a "soon" row); the dinghy has no hull row', () => {
    const ship = bookInfoRows('ship', { ...info(), vessel: 'ship', hull: { now: 9, max: 12 } })
    expect(ship.find((r) => r.id === 'hull')).toMatchObject({ enabled: false, note: '9 of 12' })
    expect(bookInfoRows('ship', { ...info(), vessel: 'dinghy', hull: { now: 9, max: 12 } }).map((r) => r.id)).not.toContain('hull')
    expect(bookInfoRows('ship', { ...info(), vessel: 'ship' }).map((r) => r.id)).not.toContain('hull')
    expect(ship.map((r) => r.note ?? '')).not.toContain('soon')
    expect(bookInfoRows('ship', { ...info(), vessel: 'sailboat', hull: { now: 5, max: 5 } }).find((r) => r.id === 'hull')).toMatchObject({ note: '5 of 5' }) // (Q750: the sailboat has a hull too)
  })
})

describe('Personnel: a rider (Q550)', () => {
  it('a traveller riding a trader is listed as on a trade ship to the village', () => {
    const rows = bookInfoRows('personnel', info({ apart: [{ name: 'Emma', riding: 'Saltwick' }] }), 9)
    expect(rows.find((r) => r.label === 'Emma')?.note).toBe(bookText('riding', { village: 'Saltwick' }))
  })
})

describe('Personnel after a lost fight (Q395)', () => {
  it('scattered travellers are listed after the others and are not counted aboard', () => {
    const b = info({ travellers: [{ id: 1, name: 'Ada', village: 'Saltwick' }], apart: [{ name: 'Bo' }, { name: 'Cy', village: 'Dune' }] })
    const rows = bookInfoRows('personnel', b, 9)
    expect(rows.map((r) => r.label)).toEqual([CAPTAIN_ROLE, MATE_ROLE, MATE_ROLE, 'Ada', 'Bo', 'Cy'])
    expect(rows.map((r) => r.note)).toEqual([bookText('you'), bookText('spotEmpty'), bookText('spotEmpty'), bookText('from', { village: 'Saltwick' }), bookText('missing'), bookText('waitingAt', { village: 'Dune' })])
  })
})

describe('Q636: the Crew tab\'s working spots', () => {
  const folk = [{ id: 7, name: 'Ada', village: 'Saltwick' }, { id: 3, name: 'Bo', village: 'Dune' }, { id: 9, name: 'Cy', village: 'Ember' }]
  it('Mate spots by tier: the vessel\'s work less the captain\'s (sailboat 1, small ship 1, sand ship 2, large ship 3, dinghy 0)', () => {
    expect((['sailboat', 'shipSmall', 'ship', 'shipLarge', 'dinghy'] as const).map(mateSpots)).toEqual([1, 1, 2, 3, 0])
  })
  it('a filled spot names its traveller (choosable: choosing frees it), who leaves the travellers\' list; the Ship tab counts the spots taken', () => {
    const b = info({ travellers: folk, mates: [3] }), rows = bookInfoRows('personnel', b)
    expect(rows.map((r) => [r.id, r.label, r.note, r.enabled])).toEqual([['crew:0', CAPTAIN_ROLE, bookText('you'), false], ['spot:0', MATE_ROLE, 'Bo', true], ['spot:1', MATE_ROLE, bookText('spotEmpty'), true], ['traveller:0', 'Ada', bookText('from', { village: 'Saltwick' }), false], ['traveller:2', 'Cy', bookText('from', { village: 'Ember' }), false]])
    expect(bookInfoRows('ship', b).find((r) => r.id === 'work')!.note).toBe(bookText('workNote', { n: 2, cap: 3 }))
    expect(workTaken('ship', [3, 9])).toBe(3); expect(workTaken('sailboat', [3, 9])).toBe(2) // (spots past the vessel's are not counted)
  })
  it('an empty spot is greyed when nobody aboard is free (no travellers, or all working)', () => {
    expect(bookInfoRows('personnel', info({ travellers: [] })).filter((r) => r.id.startsWith('spot:')).map((r) => r.enabled)).toEqual([false, false])
    const one = info({ vessel: 'sailboat', travellers: folk.slice(0, 1), mates: [7] })
    expect(bookInfoRows('personnel', one).find((r) => r.id === 'spot:0')).toMatchObject({ note: 'Ada', enabled: true })
    expect(bookInfoRows('personnel', { ...info({ travellers: folk.slice(0, 1), mates: [7] }) }).find((r) => r.id === 'spot:1')!.enabled).toBe(false)
  })
  it('the picker lists the travellers aboard who are not working, then Back; its status asks who works there', () => {
    const b = info({ travellers: folk, mates: [3], crewPick: 1 })
    expect(bookInfoRows('personnel', b).map((r) => [r.id, r.label, r.enabled])).toEqual([['pick:7', 'Ada', true], ['pick:9', 'Cy', true], ['back', bookText('pickBack'), true]])
    expect(bookInfoStatus('personnel', b)).toEqual([bookText('pickStatus')])
    expect(freeTravellers(folk, [3], 'ship').map((t) => t.id)).toEqual([7, 9])
  })
  it('setMate fills and frees a spot, moves a traveller from another spot, trims trailing empties', () => {
    expect(setMate([], 1, 7)).toEqual([-1, 7])
    expect(setMate([-1, 7], 0, 7)).toEqual([7]) // (one traveller, one spot)
    expect(setMate([7, 3], 0, -1)).toEqual([-1, 3])
    expect(setMate([7, 3], 1, -1)).toEqual([7])
  })
  it('pruneMates: a traveller no longer aboard leaves their spot; a smaller vessel drops its extra spots; unchanged = the same array', () => {
    const m = [7, 3, 9]
    expect(pruneMates(m, [7, 3, 9], 3)).toBe(m)
    expect(pruneMates(m, [7, 9], 3)).toEqual([7, -1, 9])
    expect(pruneMates(m, [7, 3, 9], 1)).toEqual([7])
    expect(pruneMates([3], [], 3)).toEqual([])
  })
  it('main.ts: choosing a spot goes through chooseCrew, Circle in the picker goes back to the list, the spots are saved with the rescues and pruned in applyRescue and applyVessel', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/tab === 'personnel'\) chooseCrew/)
    expect(src).toMatch(/else if \(crewPick !== undefined\) crewBack\(crewPick\)/)
    expect(src).toMatch(/mates: \[\.\.\.mates\]/)
    expect(src).toMatch(/mates = pruneMates\(fromSelf \? mates : r\.mates \?\? \[\], rescued/)
    expect(src).toMatch(/pruneMates\(mateSpotsFor\(mates, purse\.hires\), rescued, mateSpots\(playerVessel\)\)/) // (Q657 S3: a spot a hire holds cannot also hold a traveller)
  })
})

describe('Q633 / Q634: the Log and the Almanac list are one scrolled list (no Close row, Q696)', () => {
  const names = ['Sandhaven', 'Dry Wells']
  const log = Array.from({ length: 40 }, (_, i): LogEvent => ({ kind: 'timberLoaded', v: i % 2, n: i }))
  const specOf = (rows: { id: string; label: string; enabled: boolean }[], limit: number): MenuSpec => ({ id: 'book:news', rows, choose: 'press', circle: 'back', limit })
  it('at every touch size the list shows `limit` rows scrolls, and passes menuProblems', () => {
    for (const [w, h, ins] of [[800, 330, 0], [844, 390, 47], [667, 375, 47]] as const) {
      const t = touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }, 1), limit = questCap(w, h, true, 1, menuSafe(t), 3) + 3
      const m = specOf(eventRows(log, names).rows, limit), s = newMenu(m)
      expect(menuProblems(m), `${w}x${h}`).toEqual([])
      const v = menuView(s, m)
      expect(v.rows, `${w}x${h}`).toHaveLength(limit); expect(v.rows.some((r) => r.id === 'close')).toBe(false); expect(v.marks).toEqual({ up: false, down: true, pinned: false })
      for (let i = 0; i < 12; i++) stepMenu(s, m, { move: 1, hold: false }, 1 / 60)
      const v2 = menuView(s, m); expect(v2.focus).toBeGreaterThanOrEqual(0); expect(v2.first).toBeGreaterThan(0); expect(scrollMarks(s, m)!.up).toBe(true)
    }
  })
  it('the Almanac with every entry (16 entries) is one list too; back from an entry focuses that entry\'s row on screen', () => {
    const rows = almanacRows({ unlocked: [...ALMANAC_ORDER], unread: [] }).rows, m = specOf(rows, 7), s = newMenu(m)
    expect(menuProblems(m)).toEqual([]); expect(menuView(s, m).rows).toHaveLength(7)
    for (const id of ALMANAC_ORDER) { openMenu(s, m, `entry:${id}`); const v = menuView(s, m); expect(v.focus, id).toBeGreaterThanOrEqual(0); expect(v.rows[v.focus]!.id).toBe(`entry:${id}`) }
    focusRow(s, m, 3); expect(s.focusId).toBe('entry:pirateLine')
  })
  it('wiring: no logPage / almanacPage / almanacPer in main.ts; the Log and Almanac list specs scroll and nothing is pinned (no Close row, Q696); the Log rows are memoised', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).not.toMatch(/\blogPage\b|\balmanacPage\b|\balmanacPer\b/)
    expect(src).toMatch(/limit: scrolls \? bookListSlots\(\)/); expect(src).not.toMatch(/pin: true/)
    expect(src).toMatch(/logMemo/)
    expect(src).toMatch(/listIndex\(w, o\.press\)/); expect(src).toMatch(/listIndex\(w, o\.over\)/) // (runMenu maps the pointer's slots on screen to list rows)
  })
})

describe('Supplies in the book (Q662)', () => {
  it('Inventory lists one display-only row per lot, after the lumber, and the status counts them in the hold', () => {
    const b = info({ timber: 1, goods: [{ n: 5, village: 'Saltwick' }, { n: 3, village: 'Dunmere' }], holdCap: 12 })
    const rows = bookInfoRows('inventory', b)
    expect(rows.map((r) => r.id)).toEqual(['timber', 'goods:0', 'goods:1'])
    expect(rows[1]).toMatchObject({ label: tradeText('inventory', { n: 5 }), enabled: true }); expect(rows[1]!.note).toBe(tradeText('inventoryToss', { village: 'Saltwick' })); expect(rows[2]!.note).toBe(tradeText('inventoryToss', { village: 'Dunmere' }))
    expect(bookInfoStatus('inventory', b)[0]).toBe(bookText('inventoryStatus', { s: 0, seats: 8, n: 10, cap: 12 })) // (1 lumber = 2 units + 8 supplies)
    expect(bookInfoRows('inventory', info()).some((r) => r.id.startsWith('goods'))).toBe(false)
  })
  it('a supplies row is a HELD row (isBookHoldRow), like the lumber row; the villages are not', () => {
    expect(isBookHoldRow('goods:0')).toBe(true); expect(isBookHoldRow('goods:12')).toBe(true); expect(isBookHoldRow('timber')).toBe(true)
    expect(isBookHoldRow('goods')).toBe(false); expect(isBookHoldRow('village:1')).toBe(false)
  })
  it('an overfull hold because of supplies says so', () => {
    expect(bookInfoStatus('inventory', info({ timber: 0, goods: [{ n: 9, village: 'A' }], holdCap: 8 }))[0]).toBe(bookText('inventoryOver', { s: 0, seats: 8, n: 9, cap: 8 }))
  })
  it('the Purse shows the supplies bought (a payment) and sold (shared like a job)', () => {
    const rows = bookInfoRows('purse', info({ coins: 50, ledger: [{ kind: 'goods', gross: 80, kept: -80, village: 'Saltwick' }, { kind: 'trade', gross: 92, kept: 90, village: 'Dunmere' }] }))
    const lines = rows.filter((r) => r.id.startsWith('ledger'))
    expect(lines[0]!.label).toContain('sold'); expect(lines[0]!.note).toContain('92'); expect(lines[0]!.note).toContain('-2 for crew') // (Q684)
    expect(lines[1]!.label).toContain('bought'); expect(lines[1]!.note).toContain('-80')
  })
})

describe('Q688: the Photos tab appears with the camera', () => {
  it('bookTabs(false) leaves Photos out; bookTabs(true) is the full list', () => {
    expect(bookTabs(false)).not.toContain('photos')
    expect(bookTabs(false).length).toBe(BOOK_TABS.length - 2) // (the Races tab is hidden until a finish too)
    expect(bookTabs(true, true)).toEqual(BOOK_TABS)
    expect(bookTabs(true)).toEqual(BOOK_TABS.filter((t) => t !== 'races')) // (Q239)
  })
  it('stepping over the visible list skips Photos', () => {
    const t = bookTabs(false), almanac = t.indexOf('almanac')
    expect(t[stepBookTab(almanac, 1, t.length)]).toBe('inventory')
    expect(t[stepBookTab(0, -1, t.length)]).toBe('villages')
  })
  it('hit-testing uses the visible count', () => {
    const strip = { x: 0, y: 0, w: 900, h: 10 }, n = bookTabs(false).length
    expect(bookTabRects(strip, n)).toHaveLength(8)
    expect(bookTabAt(strip, 899, 5, n)).toBe(n - 1)
    expect(bookTabAt(strip, 899, 5)).toBe(BOOK_TABS.length - 1)
  })
  it('main.ts builds the strip, the stepping and the hit-test from the camera state', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/const bookTabsNow = \(\)[^\n]*bookTabs\(cameraNow\(\)[,)]/)
    expect(src).toContain('names: bookTabsNow().map(bookTabName)')
    expect(src.split('\n').filter((l) => !l.startsWith('import') && /\bBOOK_TABS\b/.test(l))).toEqual([])
  })
})

describe('Q687: the undock lock is off', () => {
  it('TUNING.dock.undockLock is false and main.ts clears the lock on it', () => {
    expect(TUNING.dock.undockLock).toBe(false)
    expect(readFileSync('src/main.ts', 'utf8')).toContain('undockLock >= 0 && (!TUNING.dock.undockLock ||')
  })
})
