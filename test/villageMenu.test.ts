import { describe, expect, it } from 'vitest'
import { touchLayout, type Rect } from '../src/input/touch.ts'
import { pickRect } from '../src/sim/uiKit.ts'
import { DIRS, dialAt } from '../src/sim/dial.ts'
import { questCap, QUEST_ROWS_MAX } from '../src/sim/quests.ts'
import { menuRowRects, DESKTOP_FIT_HARD, DESKTOP_FIT_MIN, DIAL_ROWS, desktopFit, statusLines, villageDialRects, villageMenuLayout, villageMenuPick, type VillageInfo } from '../src/sim/villageMenu.ts'

const base: VillageInfo = { name: 'Saltwick', slot: 1, slots: 3, people: 12, lost: 2, home: 1, trading: false, aboardHere: 0 }

describe('village status lines', () => {
  it("'Lumber aboard' only where the village asked for lumber (Q538), in the shout form and docked", () => {
    for (const shout of [true, false]) {
      const i = { ...base, shout, timber: { aboard: 3, asked: false } }
      expect(statusLines(i).some((l) => l.includes('Lumber aboard')), `shout ${shout}`).toBe(false)
      expect(statusLines({ ...i, timber: { aboard: 3, asked: true } }).some((l) => l.includes('Lumber aboard: 3')), `shout ${shout} asked`).toBe(true)
    }
  })
  it('slot, people, lost / home, trading, goods', () => {
    expect(statusLines(base)).toEqual(['Dock 2 of 3', 'People: 12', 'Home again: 1 of 2 lost', 'No trade until everyone is home'])
    expect(statusLines({ ...base, lost: 0, trading: true, goods: 4, shipped: 9 })).toEqual(['Dock 2 of 3', 'People: 12', 'Nobody from here is lost', 'Trading', 'Goods in store: 4 (shipped 9)'])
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

describe('the village dial layout (Q471)', () => {
  const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  it('four buttons in a diamond, none overlapping, each at least 44 CSS px high on touch (800x330, 667x375, 2x canvas) and inside the screen', () => {
    for (const [w, h, scale] of [[800, 330, 1], [844, 390, 1], [667, 375, 1], [1688, 780, 2]] as const) {
      const r = villageDialRects(w, h, true, scale, true), list = [r.up, r.left, r.right, r.down]
      for (const b of list) { expect(b.h, `${w}x${h}`).toBeGreaterThanOrEqual(44 * scale - 0.01); expect(b.w).toBeGreaterThan(80 * scale); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(w); expect(b.y + b.h).toBeLessThanOrEqual(h) }
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(hit(list[i]!, list[j]!), `${i} ${j}`).toBe(false)
      expect(r.up.y).toBeLessThan(r.left.y); expect(r.left.y).toBeLessThan(r.down.y); expect(r.left.x).toBeLessThan(r.right.x)
    }
  })
  it('the dial panel misses the touch Pause, Map and ? buttons and keeps clear of a notch (safe area)', () => {
    const t = touchLayout(800, 330, { top: 0, right: 0, bottom: 0, left: 0 }, 1), r = villageDialRects(800, 330, true, 1, true)
    for (const b of [t.pause, t.map, t.buttons.help]) for (const d of [r.up, r.left, r.right, r.down]) expect(hit(d, b)).toBe(false)
    const safe = { x: 44, y: 0, w: 712, h: 330 }, rs = villageDialRects(800, 330, true, 1, true, safe)
    for (const d of [rs.up, rs.left, rs.right, rs.down]) { expect(d.x).toBeGreaterThanOrEqual(safe.x); expect(d.x + d.w).toBeLessThanOrEqual(safe.x + safe.w) }
  })
  it('desktop: the dial fits 1280x720 and 1920x1080 and the hit test finds the buttons', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080]] as const) {
      const r = villageDialRects(w, h, false, 1, true)
      for (const d of DIRS) { const b = r[d]; expect(b.y + b.h).toBeLessThanOrEqual(h); expect(dialAt(r, b.x + b.w / 2, b.y + b.h / 2)).toBe(d) }
      expect(dialAt(r, 3, 3)).toBeUndefined()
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
  it('the other desktop menus (dial, Ships list, train menu, with the speaker window) fit too', () => {
    for (const [w, h] of sizes) for (const rows of [DIAL_ROWS, 4, 5, 6]) {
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
