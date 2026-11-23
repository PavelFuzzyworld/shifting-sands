// Q384: the ship's book (src/sim/book.ts): the tabs, the information tabs' rows, the strip's rectangles and that everything fits at the four screen sizes.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { eventRows, type LogEvent } from '../src/sim/eventLog.ts'
import { almanacRows, ALMANAC_ORDER } from '../src/sim/almanac.ts'
import { focusRow, menuProblems, menuView, newMenu, openMenu, scrollMarks, stepMenu, type MenuSpec } from '../src/sim/menuList.ts'
import { BOOK_HOLD_ROWS, BOOK_TABS, bookInfoRows, bookInfoStatus, bookTabAt, bookTabRects, firstRowOf, isInfoTab, stepBookTab, travellerRoom, type BookInfo } from '../src/sim/book.ts'
import { questCap, QUEST_ROWS_MAX } from '../src/sim/quests.ts'
import { menuRowRects, villageMenuLayout, villageMenuPick } from '../src/sim/villageMenu.ts'
import { menuSafe, touchLayout } from '../src/input/touch.ts'

const info = (o: Partial<BookInfo> = {}): BookInfo => ({ vessel: 'ship', timber: 3, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, ...o })

describe('tab model', () => {
  it('seven tabs in order: Quests, Log, Almanac, Inventory, Personnel, Purse, Ship; the last four are display-only (Q405: Purse, Q544: Almanac)', () => {
    expect(BOOK_TABS).toEqual(['quests', 'news', 'almanac', 'inventory', 'personnel', 'purse', 'ship'])
    expect(BOOK_TABS.map(isInfoTab)).toEqual([false, false, false, true, true, true, true])
  })
  it('switching wraps both ways', () => {
    expect(stepBookTab(0, 1)).toBe(1)
    expect(stepBookTab(6, 1)).toBe(0)
    expect(stepBookTab(0, -1)).toBe(6)
    expect(stepBookTab(2, -1)).toBe(1)
  })
  it('the selection after a switch is the first enabled row (Close on an information tab)', () => {
    for (const tab of ['personnel', 'purse', 'ship'] as const) { const rows = bookInfoRows(tab, info()); expect(rows[firstRowOf(rows)]!.id, tab).toBe('close') }
    const inv = bookInfoRows('inventory', info()); expect(inv[firstRowOf(inv)]!.id).toBe('timber') // (Q474: timber aboard can be tossed)
    const none = bookInfoRows('inventory', info({ timber: 0 })); expect(none[firstRowOf(none)]!.id).toBe('close')
  })
})

describe('information tabs', () => {
  it('Inventory (Q474, Q608, Q635): Seats s of N and Hold used of cap; timber xn (2 each, choosable), then Close; no Travellers, Coins or More goods row', () => {
    const b = info({ travellers: [{ name: 'Ada Moss', village: 'Saltwick' }] })
    const rows = bookInfoRows('inventory', b)
    expect(rows.map((r) => r.id)).toEqual(['timber', 'close']) // (Q635, Pavel: "remove 'coins' and 'travellers' entries, no reason to have these")
    expect(rows.map((r) => r.label)).toEqual(['Lumber x3', 'Close'])
    expect(rows.map((r) => r.note ?? '')).toEqual(['2 each · hold to toss one', ''])
    expect(bookInfoStatus('inventory', b)).toEqual(['Seats: 1 of 8 · Hold: 6 of 12']) // (Q608: the traveller sits; 3 loads x 2)
    expect(bookInfoRows('inventory', info({ timber: 0 })).find((r) => r.id === 'timber')!.enabled).toBe(false)
  })
  it('Inventory: the lumber row is choosable while there is lumber and says it is held to toss one (Q591 slice 7: a HOLD row, BOOK_HOLD_ROWS)', () => {
    expect(bookInfoRows('inventory', info({ timber: 2 }))[0]).toMatchObject({ id: 'timber', label: 'Lumber x2', enabled: true, note: '2 each · hold to toss one' })
    expect(bookInfoRows('inventory', info({ timber: 0 }))[0]).toMatchObject({ id: 'timber', label: 'Lumber x0', enabled: false, note: '2 each' })
    expect(BOOK_HOLD_ROWS.has('timber')).toBe(true)
  })
  it('Inventory: an overfull hold (a sand-ship save moved to the sailboat) says so instead of a plain "10 of 8"; travellers past the seats ride in the hold', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ name: `P${i}`, village: 'X' }))
    const b = info({ vessel: 'sailboat', holdCap: 8, timber: 4, travellers: six })
    expect(bookInfoStatus('inventory', b)).toEqual(['Seats: 4 of 4 · Hold: 10 of 8: over capacity, nothing new fits']) // (2 in the hold + 4 loads x 2)
    expect(bookInfoStatus('inventory', { ...b, timber: 1 })).toEqual(['Seats: 4 of 4 · Hold: 4 of 8'])
    const crew = bookInfoRows('personnel', b, 12)
    expect(crew.find((r) => r.label === 'P3')!.note).toBe('from X'); expect(crew.find((r) => r.label === 'P4')!.note).toBe('from X, in the hold')
    // (Q608: seating follows the order they came aboard: when a seated traveller steps off, the first one in the hold moves up into the free seat)
    const after = info({ ...b, travellers: six.filter((t) => t.name !== 'P1') })
    const crew2 = bookInfoRows('personnel', after, 12)
    expect(crew2.find((r) => r.label === 'P4')!.note).toBe('from X'); expect(crew2.find((r) => r.label === 'P5')!.note).toBe('from X, in the hold')
  })
  it('Personnel (Q608): the captain, the unassigned working spots, the rower of the dinghy, then each traveller with their home village', () => {
    const ship = bookInfoRows('personnel', info({ travellers: [{ name: 'Ada Moss', village: 'Saltwick' }] }), 9)
    expect(ship.map((r) => r.label)).toEqual(['Captain', 'Working spots', 'Ada Moss', 'Close'])
    expect(ship.map((r) => r.note)).toEqual(['you', '2 unassigned', 'from Saltwick', undefined])
    expect(bookInfoRows('personnel', info({ vessel: 'dinghy' })).map((r) => r.label)).toEqual(['Rower', 'Close'])
  })
  it('Personnel: when the people do not fit, the last row says how many more are aboard (the total is still counted)', () => {
    const folk = Array.from({ length: 6 }, (_, i) => ({ name: `P${i}`, village: 'V' }))
    const rows = bookInfoRows('personnel', info({ travellers: folk }), 4)
    expect(rows.length).toBe(5) // the captain, 2 travellers, 'and n more', Close (Q608: short of room, the working spots row is left out: 'and n more' counts people only)
    expect(rows[3]!.label).toBe('and 4 more aboard')
    expect(bookInfoRows('personnel', info({ travellers: folk.slice(0, 2) }), 3).map((r) => r.label)).toEqual(['Captain', 'P0', 'P1', 'Close'])
    expect(bookInfoStatus('personnel', info({ travellers: folk }))[0]).toMatch(/7/) // the captain + 6
  })
  it('Ship (Q608): the vessel, the logo names, top speed, working spots taken of all, the room (seats and hold), the hull (Q376 slice 2: it was a soon row)', () => {
    const rows = bookInfoRows('ship', info({ hull: { now: 12, max: 12 } }))
    expect(rows.map((r) => r.id)).toEqual(['vessel', 'logo', 'speed', 'work', 'room', 'hull', 'close'])
    expect(rows[0]!.note).toBe('Sand ship')
    expect(rows[1]!.note).toBe('Crown, Crimson')
    expect(rows[2]!.note).toBe('28 m/s')
    expect(rows[3]!.note).toBe('1 of 3') // Working spots: the captain's of 3 (Q608: the others unassigned)
    expect(rows[4]!.note).toBe('8 seats · hold 12') // Room
    expect(rows[5]!.note).toBe('12 of 12')
    const dinghy = bookInfoRows('ship', info({ vessel: 'dinghy', topSpeed: 9, holdCap: 0 }))
    expect(dinghy[0]!.note).toBe('Dinghy')
    expect(dinghy[3]!.note).toBe('1 of 1')
    expect(dinghy[4]!.note).toBe('no seats · hold 0')
    expect(travellerRoom('dinghy')).toBe(0)
    const boat = bookInfoRows('ship', info({ vessel: 'sailboat', topSpeed: 15, holdCap: 8 }))
    expect(boat[0]!.note).toBe('Sailboat')
    expect(boat[3]!.note).toBe('1 of 2')
    expect(boat[4]!.note).toBe('4 seats · hold 8')
    expect(travellerRoom('sailboat')).toBe(4)
  })
  it('Ship (Q608): short of room (a phone) the logo, the vessel, the speed and the working spots go first; Room and the Hull stay and Close is always last', () => {
    const b = info({ hull: { now: 9, max: 12 } })
    expect(bookInfoRows('ship', b, 4).map((r) => r.id)).toEqual(['speed', 'work', 'room', 'hull', 'close'])
    expect(bookInfoRows('ship', b, 2).map((r) => r.id)).toEqual(['room', 'hull', 'close'])
    expect(bookInfoRows('ship', b, 1).map((r) => r.id)).toEqual(['room', 'more', 'close']) // (never happens: a phone holds at least 2)
  })
})

describe('layout at the four sizes', () => {
  it('the strip has seven equal tabs inside the panel, none overlapping a row, each tappable', () => {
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
        expect(rects.length).toBe(7)
        rects.forEach((r, i) => { expect(bookTabAt(strip, r.x + r.w / 2, r.y + r.h / 2), `${w}x${h} tab ${i}`).toBe(i); expect(r.h).toBeGreaterThanOrEqual(30) })
        expect(bookTabAt(strip, strip.x - 3, strip.y + 5)).toBe(-1)
        for (const r of menuRowRects(lay, rows)) expect(r.y, `${w}x${h}`).toBeGreaterThanOrEqual(strip.y + strip.h)
        if (!touch) expect(lay.tabGlyph).toBeDefined()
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
        const rows = bookInfoRows('personnel', info({ travellers: Array.from({ length: 8 }, (_, i) => ({ name: `P${i}`, village: 'V' })) }), cap)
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
  })
})

describe('Personnel: a rider (Q550)', () => {
  it('a traveller riding a trader is listed as on a trade ship to the village', () => {
    const rows = bookInfoRows('personnel', info({ apart: [{ name: 'Emma Perez', riding: 'Saltwick' }] }), 9)
    expect(rows.find((r) => r.label === 'Emma Perez')?.note).toBe('on a trade ship to Saltwick')
  })
})

describe('Personnel after a lost fight (Q395)', () => {
  it('scattered travellers are listed after the others and are not counted aboard', () => {
    const b = info({ travellers: [{ name: 'Ada Moss', village: 'Saltwick' }], apart: [{ name: 'Bo Lee' }, { name: 'Cy Fox', village: 'Dune' }] })
    const rows = bookInfoRows('personnel', b, 9)
    expect(rows.map((r) => r.label)).toEqual(['Captain', 'Working spots', 'Ada Moss', 'Bo Lee', 'Cy Fox', 'Close'])
    expect(rows.map((r) => r.note)).toEqual(['you', '2 unassigned', 'from Saltwick', 'missing in the desert', 'waiting at Dune', undefined])
    expect(bookInfoStatus('personnel', b)[0]).toMatch(/2/) // the captain + 1 traveller aboard
  })
})

describe('Q633 / Q634: the Log and the Almanac list are one scrolled list with Close pinned', () => {
  const names = ['Sandhaven', 'Dry Wells']
  const log = Array.from({ length: 40 }, (_, i): LogEvent => ({ kind: 'timberLoaded', v: i % 2, n: i }))
  const specOf = (rows: { id: string; label: string; enabled: boolean }[], limit: number): MenuSpec => ({ id: 'book:news', rows, choose: 'press', circle: 'back', limit, pin: true })
  it('at every touch size the list shows `limit` rows with Close last, scrolls, and passes menuProblems', () => {
    for (const [w, h, ins] of [[800, 330, 0], [844, 390, 47], [667, 375, 47]] as const) {
      const t = touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }, 1), limit = questCap(w, h, true, 1, menuSafe(t), 3) + 3
      const m = specOf(eventRows(log, names).rows, limit), s = newMenu(m)
      expect(menuProblems(m), `${w}x${h}`).toEqual([])
      const v = menuView(s, m)
      expect(v.rows, `${w}x${h}`).toHaveLength(limit); expect(v.rows[limit - 1]!.id).toBe('close'); expect(v.marks).toEqual({ up: false, down: true, pinned: true })
      for (let i = 0; i < 12; i++) stepMenu(s, m, { move: 1, hold: false }, 1 / 60)
      const v2 = menuView(s, m); expect(v2.rows[limit - 1]!.id).toBe('close'); expect(v2.focus).toBeGreaterThanOrEqual(0); expect(v2.first).toBeGreaterThan(0); expect(scrollMarks(s, m)!.up).toBe(true)
    }
  })
  it('the Almanac with every entry (13 + Close) is one list too; back from an entry focuses that entry\'s row on screen', () => {
    const rows = almanacRows({ unlocked: [...ALMANAC_ORDER], unread: [] }).rows, m = specOf(rows, 7), s = newMenu(m)
    expect(menuProblems(m)).toEqual([]); expect(menuView(s, m).rows).toHaveLength(7)
    for (const id of ALMANAC_ORDER) { openMenu(s, m, `entry:${id}`); const v = menuView(s, m); expect(v.focus, id).toBeGreaterThanOrEqual(0); expect(v.rows[v.focus]!.id).toBe(`entry:${id}`) }
    focusRow(s, m, 3); expect(s.focusId).toBe('entry:trains')
  })
  it('wiring: no logPage / almanacPage / almanacPer in main.ts; the Log and Almanac list specs are pinned; the Log rows are memoised', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).not.toMatch(/\blogPage\b|\balmanacPage\b|\balmanacPer\b/)
    expect(src).toMatch(/limit: scrolls \? bookListSlots\(\)/); expect(src).toMatch(/\.\.\.\(scrolls \? \{ pin: true \}/)
    expect(src).toMatch(/logMemo/)
    expect(src).toMatch(/listIndex\(w, o\.press\)/); expect(src).toMatch(/listIndex\(w, o\.over\)/) // (runMenu maps the pointer's slots on screen to list rows)
  })
})
