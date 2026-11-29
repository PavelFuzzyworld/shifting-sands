import { describe, expect, it } from 'vitest'
import { moneyText } from '../src/content/money.ts'
import { shoutText } from '../src/content/shout.ts'
import { tradeText } from '../src/content/trade.ts'
import { villageText } from '../src/content/village.ts'
import { menuButtons, menuSafe, touchLayout, type Rect } from '../src/input/touch.ts'
import { pickRect } from '../src/sim/uiKit.ts'
import { questCap, QUEST_ROWS_MAX } from '../src/sim/quests.ts'
import { COMPACT_ROW_H, dockTopNoStatus, visitCompact, menuRowRects, scrollGutterW, scrollMarkRects, listSlots, DESKTOP_FIT_HARD, DESKTOP_FIT_MIN, VISIT_ROWS_DESKTOP, VISIT_ROWS_TOUCH, VISIT_SLOTS, VISIT_SLOTS_TOUCH, desktopFit, statusLines, villageListAt, villageListRects, villageMenuLayout, visitPlaces, villageMenuPick, type VillageInfo } from '../src/sim/villageMenu.ts'

const base: VillageInfo = { name: 'Saltwick', slot: 1, slots: 3, people: 12, lost: 2, home: 1, trading: false, aboardHere: 0 }

describe('village status lines', () => {
  it("'Lumber aboard' only where the village asked for lumber (Q538), in the shout form and docked", () => {
    for (const shout of [true, false]) {
      const i = { ...base, shout, timber: { aboard: 3, asked: false } }
      expect(statusLines(i).some((l) => l.includes(shoutText('timberAboard', { n: 3 }))), `shout ${shout}`).toBe(false)
      expect(statusLines({ ...i, timber: { aboard: 3, asked: true } }).some((l) => l === shoutText('timberAboard', { n: 3 })), `shout ${shout} asked`).toBe(true)
    }
  })
  it('Q686 (Pavel 2026-11-24: "in a store there is no indication of how many coins I have"): the Store status starts with the purse', () => {
    const trade = { open: true, missing: 0, buy: { n: 0, cost: 0 } as never, coins: 150, sale: { n: 0, gross: 0, profit: 0, pct: 0 }, back: { n: 0, capital: 0 }, aboard: 8, used: 8, cap: 8, editing: true }
    const lines = statusLines({ ...base, trade })
    expect(lines[0]!.startsWith(moneyText('purseStatus', { n: 150 }))).toBe(true)
    expect(lines[1]).toBe(tradeText('statusAboard', { n: 8, used: 8, cap: 8 }))
    const closed = statusLines({ ...base, trade: { ...trade, open: false, missing: 2 } })
    expect(closed).toHaveLength(5) // (desktop shows exactly 5 status lines: STATUS_LINES_DESKTOP)
    expect(closed[0]!.startsWith(moneyText('purseStatus', { n: 150 }))).toBe(true); expect(closed[1]).toBe(tradeText('statusClosed', { n: 2 })); expect(closed[2]).toBe(tradeText('statusAboard', { n: 8, used: 8, cap: 8 }))
  })
  it('people, lost / home, trading, goods (Q683: no dock slot line)', () => {
    expect(statusLines(base)).toEqual([villageText('statusPeople', { n: 12 }), villageText('statusHome', { n: 1, lost: 2 }), villageText('statusNoTrade')])
    expect(statusLines({ ...base, lost: 0, trading: true, goods: 4, shipped: 9 })).toEqual([villageText('statusPeople', { n: 12 }), villageText('statusNoLost'), villageText('statusTrading'), villageText('statusGoods', { n: 4, shipped: 9 })])
  })
})

describe('village menu layout', () => {
  it('row centres map to their index and the backdrop to -1 (1280x720 and touch 800x330)', () => {
    for (const [w, h, touch] of [[1280, 720, false], [800, 330, true]] as const) {
      const lay = villageMenuLayout(w, h, 4, touch)
      expect(lay.y).toBeGreaterThanOrEqual(0); expect(lay.y + lay.h).toBeLessThanOrEqual(h)
      for (let i = 0; i < 4; i++) expect(villageMenuPick(lay, w / 2, lay.top + (i + 0.5) * lay.rowH, 4)).toBe(i)
      expect(villageMenuPick(lay, 2, lay.top + 10, 4)).toBe(-1)
      expect(villageMenuPick(lay, w / 2, lay.top - 5, 4)).toBe(-1)
      expect(villageMenuPick(lay, w / 2, lay.top + 4 * lay.rowH + 5, 4)).toBe(-1)
    }
  })
})

describe('village menu layout vs the touch buttons (Q296)', () => {
  const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  it('touch: every row is at least 44 CSS px and the panel misses Pause, Map and ?', () => {
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as const) {
      const t = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), lay = villageMenuLayout(w, h, 4, true, 1)
      expect(lay.rowH, `${w}x${h}`).toBeGreaterThanOrEqual(44)
      expect(lay.y).toBeGreaterThanOrEqual(0); expect(lay.y + lay.h).toBeLessThanOrEqual(h)
      const panel: Rect = { x: lay.x, y: lay.y, w: lay.w, h: lay.h }
      for (const b of [t.pause, t.map, t.buttons.help]) expect(hit(panel, b), `${w}x${h}`).toBe(false)
      for (let i = 0; i < 4; i++) expect(pickRect([{ x: lay.x, y: lay.top + i * lay.rowH, w: lay.w, h: lay.rowH }], w / 2, lay.top + (i + 0.5) * lay.rowH)).toBe(0)
    }
  })
  it('scaled touch (2x canvas): rows stay at least 44 CSS px and the panel fits', () => {
    const lay = villageMenuLayout(1688, 780, 4, true, 2)
    expect(lay.rowH).toBeGreaterThanOrEqual(88); expect(lay.y + lay.h).toBeLessThanOrEqual(780)
  })
  it('desktop: the panel fits 1280x720 and 1920x1080 above the controls panel area', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080]] as const) { const lay = villageMenuLayout(w, h, 4, false, 1); expect(lay.y + lay.h).toBeLessThanOrEqual(h) }
  })
})

describe('the village list layout (Q471 / Q583)', () => {
  const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  it('touch (Q746): five row places in one column (the compact layout), each at least 40 CSS px high, none overlapping, inside the screen (800x330, 844x390, 667x375, 2x canvas)', () => {
    expect(VISIT_ROWS_TOUCH).toBe(5); expect(VISIT_ROWS_DESKTOP).toBe(5); expect(VISIT_SLOTS).toBe(VISIT_ROWS_DESKTOP + 1); expect(VISIT_SLOTS_TOUCH).toBe(VISIT_ROWS_TOUCH)
    for (const [w, h, scale] of [[800, 330, 1], [844, 390, 1], [667, 375, 1], [1688, 780, 2]] as const) {
      const r = villageListRects(w, h, true, scale, true, undefined, [], VISIT_ROWS_TOUCH, undefined, visitCompact(true, VISIT_ROWS_TOUCH))
      expect(r.rows).toHaveLength(5)
      expect(villageMenuLayout(w, h, VISIT_SLOTS_TOUCH, true, scale, true, undefined, false, true).cols, `${w}x${h}: one column`).toBe(1)
      expect(villageMenuLayout(800, 330, VISIT_SLOTS_TOUCH, true, 1, true).cols, 'without compact five would be two columns at 800x330').toBe(2)
      for (const b of r.rows) { expect(b.h, `${w}x${h}`).toBeGreaterThanOrEqual(COMPACT_ROW_H * scale - 0.01); expect(b.w).toBeGreaterThan(80 * scale); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(w); expect(b.y + b.h).toBeLessThanOrEqual(h + 0.01) }
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(hit(r.rows[i]!, r.rows[j]!), `${i} ${j}`).toBe(false)
      for (let i = 1; i < 5; i++) expect(r.rows[i]!.y).toBeGreaterThan(r.rows[i - 1]!.y)
    }
  })
  it('touch: the description card is in the top band, clear of Pause, Map, ? and the other buttons, the rows and the speaker window', () => {
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as const) {
      const t = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), avoid = menuButtons(t), r = villageListRects(w, h, true, 1, true, menuSafe(t), avoid, VISIT_ROWS_TOUCH, undefined, true), lay = villageMenuLayout(w, h, VISIT_SLOTS_TOUCH, true, 1, true, menuSafe(t), false, true)
      expect(r.desc.w, `${w}x${h}`).toBeGreaterThan(150); expect(r.desc.h).toBeGreaterThan(40)
      for (const b of avoid) expect(hit(r.desc, b), `${w}x${h} button`).toBe(false)
      for (const b of r.rows) expect(hit(r.desc, b)).toBe(false)
      expect(hit(r.desc, lay.portrait!.win)).toBe(false)
      expect(r.desc.x).toBeGreaterThanOrEqual(0); expect(r.desc.x + r.desc.w).toBeLessThanOrEqual(w); expect(r.desc.y).toBeGreaterThanOrEqual(0)
    }
  })
  it('Q591 slice 4: a screen with six rows gets six places (two columns on a short touch screen), each at least 44 CSS px, beside the speaker, inside the screen; ordinary screens keep five (Q723 / Q746); past six the list scrolls', () => {
    expect([0, 3, 4, 5, 6, 7, 12].map((n) => visitPlaces(n, true))).toEqual([5, 5, 5, 5, 6, 6, 6]); expect([0, 3, 4, 5, 6, 7, 12].map((n) => visitPlaces(n, false))).toEqual([5, 5, 5, 5, 6, 6, 6]) // (Q723: desktop five on every ordinary screen; Q746: touch too)
    for (const n of [6]) for (const [w, h, scale] of [[800, 330, 1], [844, 390, 1], [667, 375, 1], [1688, 780, 2]] as const) {
      const t = touchLayout(w / scale, h / scale, { top: 0, right: 0, bottom: 0, left: 0 }, 1), r = villageListRects(w, h, true, scale, true, undefined, [], n), lay = villageMenuLayout(w, h, n, true, scale, true)
      expect(r.rows, `${w}x${h} ${n}`).toHaveLength(n); if (w === 800) expect(lay.cols, `${w}x${h} ${n}: two columns`).toBe(2) // (a taller screen may fit them in one)
      for (const b of r.rows) { expect(b.h, `${w}x${h} ${n}`).toBeGreaterThanOrEqual(44 * scale - 0.01); expect(b.w, `${w}x${h} ${n}`).toBeGreaterThan(80 * scale); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(w); expect(b.y + b.h).toBeLessThanOrEqual(h + 0.01); expect(hit(b, lay.portrait!.win), 'the speaker window').toBe(false) }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(hit(r.rows[i]!, r.rows[j]!), `${w}x${h} ${i} ${j}`).toBe(false)
      if (scale === 1) for (const b of [t.pause, t.map, t.buttons.help]) for (const d of r.rows) expect(hit(d, b), `${w}x${h} button`).toBe(false)
    }
    for (const n of [5, 6]) for (const [w, h] of [[1280, 720], [1920, 1080], [852, 393]] as const) { // (desktop: one column, the box under the rows, the panel on screen)
      const r = villageListRects(w, h, false, 1, true, undefined, [], n), lay = villageMenuLayout(w, h, n + 1, false, 1, true)
      expect(lay.y + lay.h, `${w}x${h} ${n}`).toBeLessThanOrEqual(h); expect(r.desc.y).toBeGreaterThanOrEqual(r.rows[n - 1]!.y + r.rows[n - 1]!.h - 0.01)
    }
  })
  it('Q725 / Q746: on touch a five-place village screen stays in ONE column: no status row, rows at least 40 CSS px, inside the screen, clear of Pause, Map and ?; the real dock\'s top screen shows no status line at all', () => {
    expect(visitCompact(true, 5)).toBe(true); expect(visitCompact(false, 5)).toBe(false); expect(visitCompact(true, 6)).toBe(false); expect(visitCompact(true, 4)).toBe(false)
    expect(dockTopNoStatus(true, 'top', {})).toBe(true); expect(dockTopNoStatus(false, 'top', {})).toBe(false); expect(dockTopNoStatus(true, 'inn', {})).toBe(false); expect(dockTopNoStatus(true, 'store', {})).toBe(false)
    expect(dockTopNoStatus(true, 'top', { shout: true })).toBe(false); expect(dockTopNoStatus(true, 'top', { dinghy: true })).toBe(false); expect(dockTopNoStatus(true, 'top', { marina: {} })).toBe(false)
    for (const [w, h, scale] of [[800, 330, 1], [844, 390, 1], [667, 375, 1], [1688, 780, 2]] as const) {
      const t = touchLayout(w / scale, h / scale, { top: 0, right: 0, bottom: 0, left: 0 }, 1), r = villageListRects(w, h, true, scale, true, undefined, [], 5, undefined, true), lay = villageMenuLayout(w, h, 5, true, scale, true, undefined, false, true)
      expect(lay.cols, `${w}x${h}: one column`).toBe(1); expect(lay.status.h).toBe(0); expect(r.rows).toHaveLength(5)
      for (const b of r.rows) { expect(b.h, `${w}x${h}`).toBeGreaterThanOrEqual(COMPACT_ROW_H * scale - 0.01); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(w); expect(b.y + b.h).toBeLessThanOrEqual(h + 0.01); expect(hit(b, lay.portrait!.win)).toBe(false) }
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(hit(r.rows[i]!, r.rows[j]!)).toBe(false)
      if (scale === 1) for (const b of [t.pause, t.map, t.buttons.help]) for (const d of r.rows) expect(hit(d, b), `${w}x${h} button`).toBe(false)
    }
    expect(villageMenuLayout(800, 330, 5, true, 1, true).cols, 'without compact: still two columns').toBe(2)
    for (const n of [3, 4, 5]) expect(visitCompact(true, visitPlaces(n, true)), `${n} rows get five places, so the screen is compact`).toBe(true)
    for (const [w, h, ins] of [[844, 390, { top: 0, right: 47, bottom: 21, left: 47 }], [667, 375, { top: 0, right: 47, bottom: 21, left: 47 }], [800, 330, { top: 0, right: 0, bottom: 0, left: 0 }]] as const) { // (the real safe area and touch buttons, notch included)
      const t = touchLayout(w, h, ins, 1), safe = menuSafe(t), avoid = menuButtons(t), r = villageListRects(w, h, true, 1, true, safe, avoid, 5, undefined, true), lay = villageMenuLayout(w, h, 5, true, 1, true, safe, false, true)
      expect(lay.cols, `${w}x${h} insets`).toBe(1)
      for (const b of r.rows) { expect(b.h).toBeGreaterThanOrEqual(COMPACT_ROW_H - 0.01); expect(b.y + b.h, `${w}x${h} bottom`).toBeLessThanOrEqual(safe.y + safe.h + 0.01); expect(b.x).toBeGreaterThanOrEqual(safe.x); expect(b.x + b.w).toBeLessThanOrEqual(safe.x + safe.w); for (const a of avoid) expect(hit(b, a), `${w}x${h} button`).toBe(false) }
    }
  })
  it('the list panel misses the touch Pause, Map and ? buttons and keeps clear of a notch (safe area)', () => {
    const t = touchLayout(800, 330, { top: 0, right: 0, bottom: 0, left: 0 }, 1), r = villageListRects(800, 330, true, 1, true)
    for (const b of [t.pause, t.map, t.buttons.help]) for (const d of r.rows) expect(hit(d, b)).toBe(false)
    const safe = { x: 44, y: 0, w: 712, h: 330 }, rs = villageListRects(800, 330, true, 1, true, safe)
    for (const d of [...rs.rows, rs.desc]) { expect(d.x).toBeGreaterThanOrEqual(safe.x); expect(d.x + d.w).toBeLessThanOrEqual(safe.x + safe.w) }
  })
  it('desktop (Q723): five rows and the box under them fit 1280x720, 1920x1080 and 852x393, and villageListAt finds the rows (and nothing outside)', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [852, 393]] as const) {
      const r = villageListRects(w, h, false, 1, true)
      expect(r.rows).toHaveLength(5)
      r.rows.forEach((b, i) => { expect(b.y + b.h).toBeLessThanOrEqual(h); expect(villageListAt(r, 5, b.x + b.w / 2, b.y + b.h / 2)).toBe(i); expect(villageListAt(r, i, b.x + b.w / 2, b.y + b.h / 2), 'rows past the count do not hit').toBe(-1) })
      expect(r.desc.y).toBeGreaterThanOrEqual(r.rows[4]!.y + r.rows[4]!.h - 0.01); expect(r.desc.y + r.desc.h).toBeLessThanOrEqual(h)
      const lay = villageMenuLayout(w, h, VISIT_SLOTS, false, 1, true); expect(lay.y + lay.h, `${w}x${h} panel`).toBeLessThanOrEqual(h)
      expect(villageListAt(r, 5, 3, 3)).toBe(-1)
      expect(villageListAt(r, 5, r.desc.x + 5, r.desc.y + 5), 'the description box is no row').toBe(-1)
    }
  })
})

describe('desktop panels on short windows (Q579)', () => {
  const sizes: [number, number][] = [[852, 393], [800, 600], [1280, 720]]
  it('the Logbook with the most rows (and its footer) lies inside the screen at 852x393, 800x600 and 1280x720', () => {
    for (const [w, h] of sizes) for (const extra of [1, 3]) {
      const per = questCap(w, h, false, 1, undefined, extra), rows = per + extra, lay = villageMenuLayout(w, h, rows, false, 1, false, undefined, true)
      const footY = lay.top + rows * lay.rowH + 22 * (lay.fit ?? 1) // (the key footer's line, src/ui/villageMenu.ts)
      expect(lay.y, `${w}x${h} +${extra}`).toBeGreaterThanOrEqual(0)
      expect(lay.y + lay.h, `${w}x${h} +${extra} bottom`).toBeLessThanOrEqual(h)
      expect(footY, `${w}x${h} +${extra} footer`).toBeLessThanOrEqual(lay.y + lay.h)
      expect(lay.tabs!.y + lay.tabs!.h).toBeLessThan(lay.top)
      expect(lay.x).toBeGreaterThanOrEqual(0); expect(lay.x + lay.w).toBeLessThanOrEqual(w)
    }
  })
  it('the other desktop menus (village list with the Ships screen, train menu, with the speaker window) fit too', () => {
    for (const [w, h] of sizes) for (const rows of [4, 5, VISIT_SLOTS, 7]) { // (VISIT_SLOTS = the village list's 5 places and the box, Q723; 7 = six places and the box)
      const lay = villageMenuLayout(w, h, rows, false, 1, true)
      expect(lay.y + lay.h, `${w}x${h} ${rows} rows`).toBeLessThanOrEqual(h)
      if (lay.portrait) { expect(lay.portrait.win.y + lay.portrait.win.h).toBeLessThanOrEqual(h); expect(lay.portrait.win.x).toBeGreaterThanOrEqual(0) }
    }
  })
  it('the 1280x720 look is unchanged (full size up to the Logbook\'s nine rows), a short window shrinks it but never below the floor', () => {
    for (const rows of [1, 3, 5, QUEST_ROWS_MAX + 3]) { const l = villageMenuLayout(1280, 720, rows, false, 1, false, undefined, true); expect(l.fit).toBe(1); expect(l.rowH).toBe(48); expect(l.header).toBe(196) }
    const short = villageMenuLayout(852, 393, 5, false, 1)
    expect(short.fit!).toBeLessThan(1); expect(short.fit!).toBeGreaterThanOrEqual(DESKTOP_FIT_MIN)
    expect(desktopFit(100, 9)).toBe(DESKTOP_FIT_MIN); expect(villageMenuLayout(100, 100, 9, false, 1).fit).toBe(DESKTOP_FIT_HARD)
    expect(villageMenuLayout(852, 393, 5, true, 1).fit).toBeUndefined() // (touch has its own sizing)
  })
  it('every row slot of a shrunk panel picks itself, and the 1280x720 questCap is unchanged', () => {
    for (const speaker of [false, true]) for (const rows of [3, 5, 6, 9]) {
      const lay = villageMenuLayout(852, 393, rows, false, 1, speaker)
      menuRowRects(lay, rows).forEach((r, i) => expect(villageMenuPick(lay, r.x + r.w / 2, r.y + r.h / 2, rows), `${rows} rows, slot ${i}`).toBe(i))
    }
    expect(questCap(1280, 720, false, 1, undefined, 1)).toBe(QUEST_ROWS_MAX)
    expect(questCap(1280, 720, false, 1, undefined, 3)).toBe(QUEST_ROWS_MAX)
  })
})

describe('Q627: the scroll markers column (Pavel 2026-11-23: small buttons right of the rows, inside the panel)', () => {
  const sizes = [[1280, 720, false, 0, 0], [1280, 600, false, 0, 0], [800, 330, true, 0, 0], [667, 375, true, 47, 21], [844, 390, true, 0, 0]] as const
  for (const [w, h, touch, side, bottom] of sizes) for (const n of [5, 6]) for (const speaker of [false, true]) {
    it(`${w}x${h} ${n} places${speaker ? ' with the speaker' : ''}: both cells inside the panel, right of every row, apart, 44 px on touch; the rows narrow by exactly the gutter; the desktop box keeps its width`, () => {
      const t = touchLayout(w, h, { top: 0, right: side, bottom, left: side }, 1), safe = touch ? menuSafe(t) : undefined, avoid = touch ? menuButtons(t) : []
      const lay = villageMenuLayout(w, h, listSlots(n, touch), touch, 1, speaker, safe), plain = villageListRects(w, h, touch, 1, speaker, safe, avoid, n)
      for (const pinned of [true, false]) {
        const r = villageListRects(w, h, touch, 1, speaker, safe, avoid, n, { pinned }), m = r.marks
        expect(m, 'marks').toBeDefined(); if (!m) continue
        for (const c of [m.up, m.down]) {
          expect(c.x).toBeGreaterThanOrEqual(lay.x); expect(c.x + c.w).toBeLessThanOrEqual(lay.x + lay.w - lay.pad + 0.01); expect(c.y).toBeGreaterThanOrEqual(lay.top - 0.01); expect(c.y + c.h).toBeLessThanOrEqual(lay.y + lay.h + 0.01)
          for (const b of r.rows) expect(c.x, 'right of a row').toBeGreaterThanOrEqual(b.x + b.w - 0.01)
          if (touch) { expect(c.w).toBeGreaterThanOrEqual(44 - 0.01); expect(c.h).toBeGreaterThanOrEqual(43) }
        }
        expect(m.up.y + m.up.h).toBeLessThanOrEqual(m.down.y + 0.01) // (up above down, no overlap)
        expect(Math.max(...r.rows.map((b) => b.x + b.w)), 'narrowed by the gutter').toBeCloseTo(Math.max(...plain.rows.map((b) => b.x + b.w)) - scrollGutterW(lay, touch, 1), 4)
        if (!touch) { expect(r.desc.w).toBeCloseTo(plain.desc.w, 4); expect(r.desc.x).toBeCloseTo(plain.desc.x, 4) }
      }
      expect(plain.marks).toBeUndefined()
    })
  }
  it('menuRowRects narrows by exactly `right`, and scrollMarkRects of a one-line list has no down cell', () => {
    const lay = villageMenuLayout(1280, 720, 6, false), a = menuRowRects(lay, 6), b = menuRowRects(lay, 6, 30)
    expect(a[0]!.w - b[0]!.w).toBeCloseTo(30, 6); expect(b[0]!.x).toBe(a[0]!.x)
    expect(scrollMarkRects(lay, 1, false, 1, false)).toBeUndefined(); expect(scrollMarkRects(lay, 2, false, 1, true)).toBeUndefined()
  })
})

describe('the held value row keeps its ring clear of the arrows (Q669)', () => {
  it('the right arrow and its hit area never reach the ring, at the smallest and largest row heights, desktop and touch', async () => {
    const { adjustArrows, heldValueInset } = await import('../src/sim/villageMenu.ts'), { ringOf } = await import('../src/sim/holdList.ts')
    for (const [touch, k, grow] of [[true, 1, 0.6], [true, 1.5, 0.6], [false, 1, 0.25], [false, 0.75, 0.25]] as const) for (const h of [44 * k, 56 * k, 48 * k]) {
      const slot = { x: 100, y: 50, w: 400, h }, gap = (touch ? 1 : 2) * k, ring = ringOf({ x: slot.x, y: slot.y + gap, w: slot.w, h: h - 2 * gap }, k, touch), ar = adjustArrows(slot, heldValueInset(slot, k, touch, grow))
      expect(ar.r.x + ar.r.w + ar.r.w * grow, `${touch} ${k} ${h}`).toBeLessThanOrEqual(ring.x)
    }
  })
})
