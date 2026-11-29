// The train menu's rows and status (Q312, src/sim/trainMenu.ts) and its layout / picking, which are the village menu's with no speaker window.
import { describe, expect, it } from 'vitest'
import { TRAIN_TEXT, trainName, trainText } from '../src/content/trains.ts'
import { repairText } from '../src/content/battle.ts'
import { TRAIN_LIST_ROWS, trainFirstEnabled, trainRows, trainSpec, trainStatus, trainTitle } from '../src/sim/trainMenu.ts'
import { rowsProblems } from '../src/sim/holdList.ts'
import { menuProblems } from '../src/sim/menuList.ts'
import { moveSel } from '../src/sim/uiKit.ts'
import { menuRowRects, villageHover, villageListRects, villageMenuLayout, villageMenuPick } from '../src/sim/villageMenu.ts'
import { touchLayout, type Rect } from '../src/input/touch.ts'

describe('train menu rows', () => {
  it('Q584: a valid hold list: at most TRAIN_LIST_ROWS rows, each with a short description; Undock last', () => {
    for (const kind of ['passenger', 'cargo'] as const) for (const hull of [undefined, { now: 5, max: 12, coins: 100 }, { now: 12, max: 12, coins: 0 }]) {
      const rows = trainRows({ kind, hull })
      expect(rowsProblems(rows, TRAIN_LIST_ROWS)).toEqual([])
      for (const r of rows) { expect(r.desc.trim().length, r.id).toBeGreaterThan(5); expect(r.desc.length, `${r.id} (placeholder text: at most 70 characters)`).toBeLessThanOrEqual(70) }
      expect(rows.at(-1)!.id).toBe('undock')
      expect(menuProblems(trainSpec(rows), TRAIN_LIST_ROWS)).toEqual([]); expect(trainSpec(rows)).toMatchObject({ choose: 'press', circle: 'none', pin: true }) // (Q591: Undock is not a Back row: Circle does nothing)
      expect(trainSpec(rows).rows.map((r) => `${r.id}:${r.choose}`)).toEqual(rows.map((r) => `${r.id}:${r.id === 'repair' || r.id === 'ride' ? 'hold' : 'press'}`)) // (Q679: Repair, which costs coins, is held; Q702: Ride along (coupling) too)
    }
  })
  it('Q584: the six row places fit the screen, desktop (with the description box under them) and phone (two columns, the card in the top band)', () => {
    for (const [w, h, touch] of [[1280, 720, false], [852, 393, false], [800, 330, true], [932, 430, true]] as const) {
      const r = villageListRects(w, h, touch, 1, false, undefined, [], TRAIN_LIST_ROWS)
      expect(r.rows.length).toBe(TRAIN_LIST_ROWS)
      for (const q of [...r.rows, r.desc]) { expect(q.x).toBeGreaterThanOrEqual(0); expect(q.y).toBeGreaterThanOrEqual(0); expect(q.x + q.w).toBeLessThanOrEqual(w); expect(q.y + q.h).toBeLessThanOrEqual(h + 0.5) }
      for (let i = 0; i < r.rows.length; i++) for (let j = i + 1; j < r.rows.length; j++) { const a = r.rows[i]!, b = r.rows[j]!; const e = 0.01; expect(a.x + a.w <= b.x + e || b.x + b.w <= a.x + e || a.y + a.h <= b.y + e || b.y + b.h <= a.y + e, `${w}x${h} rows ${i} ${j} overlap`).toBe(true) }
    }
  })
  it('one menu per TRAIN (Q329): Ride along (Q597), then the Express offers Talk / Passengers / Trade, the Freight Trade / Cargo / Talk, both then Repair and Undock; everything else says soon', () => {
    expect(trainRows({ kind: 'passenger' }).map((r) => r.id)).toEqual(['ride', 'talk', 'passengers', 'trade', 'repair', 'undock'])
    expect(trainRows({ kind: 'cargo' }).map((r) => r.id)).toEqual(['ride', 'trade', 'cargo', 'talk', 'repair', 'undock'])
    for (const kind of ['passenger', 'cargo'] as const) {
      const rows = trainRows({ kind }), u = rows.length - 1
      for (const r of rows.slice(1, u)) { expect(r.enabled).toBe(false); expect(r.note).toBe(TRAIN_TEXT.noteSoon) }
      expect(rows[0]).toMatchObject({ id: 'ride', enabled: true }); expect(rows[u]).toMatchObject({ id: 'undock', enabled: true })
      expect(trainFirstEnabled(rows)).toBe(0) // (the menu opens on Ride along)
      expect(moveSel(rows, u, 1)).toBe(0); expect(moveSel(rows, 0, 1)).toBe(u) // (only Ride along and Undock to move between)
    }
  })
  it('the title is the train\'s name and the status says the people aboard (no car numbers, Q329); all words come from src/content/trains.ts', () => {
    expect(trainTitle({ kind: 'passenger' })).toBe(trainName('passenger'))
    expect(trainTitle({ kind: 'cargo' })).toBe(trainName('cargo'))
    expect(trainName('cargo')).toBe(TRAIN_TEXT.nameFreight)
    expect(trainStatus({ kind: 'passenger', aboard: 3 })).toEqual([trainText('statusAboard', { n: 3 })])
    expect(trainText('captionApproach', { train: 'X' })).toBe(trainText('captionApproach', { train: 'X' }))
  })
})

describe('train menu layout, picking and hover (the village menu\'s, no speaker)', () => {
  it('desktop and touch: every row picks at its own slot (touch 800x330: two columns, Q329), outside the slots is -1; hover selects an enabled row only', () => {
    const rows = trainRows({ kind: 'passenger' })
    for (const touch of [false, true]) {
      const lay = villageMenuLayout(touch ? 800 : 1280, touch ? 330 : 720, rows.length, touch, 1, false)
      expect(lay.portrait).toBeUndefined()
      expect(lay.cols).toBe(touch ? 2 : 1)
      const rects = menuRowRects(lay, rows.length)
      rects.forEach((r, i) => expect(villageMenuPick(lay, r.x + r.w / 2, r.y + r.h / 2, rows.length)).toBe(i))
      expect(villageMenuPick(lay, lay.x + lay.w / 2, lay.top - 5, rows.length)).toBe(-1)
      expect(villageMenuPick(lay, lay.x + lay.w / 2, Math.max(...rects.map((r) => r.y + r.h)) + 1, rows.length)).toBe(-1)
      for (const r of rects) { expect(r.x).toBeGreaterThanOrEqual(lay.x); expect(r.x + r.w).toBeLessThanOrEqual(lay.x + lay.w + 1e-9) }
      expect(villageHover(rows, 5, 1)).toBe(5) // (a disabled row keeps the selection)
      expect(villageHover(rows, 5, 5)).toBe(5)
    }
  })
  it('touch (Q329): the six rows stay at least 44 CSS px, the panel fits the screen and misses Pause, Map and ? on every phone size; an odd count leaves the last slot empty', () => {
    const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as const) {
      const t = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), lay = villageMenuLayout(w, h, 6, true, 1)
      expect(lay.rowH, `${w}x${h}`).toBeGreaterThanOrEqual(44)
      expect(lay.y + lay.h, `${w}x${h}`).toBeLessThanOrEqual(h)
      for (const b of [t.pause, t.map, t.buttons.help]) expect(hit({ x: lay.x, y: lay.y, w: lay.w, h: lay.h }, b), `${w}x${h}`).toBe(false)
    }
    const lay = villageMenuLayout(800, 330, 5, true, 1)
    expect(lay.cols).toBe(2)
    const r = menuRowRects(lay, 5)
    expect(villageMenuPick(lay, r[4]!.x + r[4]!.w / 2, r[2]!.y + r[2]!.h / 2, 5)).toBe(-1) // (column 2, row 3: no row there)
    expect(villageMenuLayout(800, 330, 4, true, 1).cols).toBe(1) // (the village menu's four rows still fit in one column)
    expect(villageMenuLayout(2100, 866, 4, true, 2.625).cols).toBe(1) // (the same phone at a fractional device pixel ratio: the canvas rounds a hair short)
    expect(villageMenuLayout(800, 329, 4, true, 1).cols).toBe(1)
    const sp = villageMenuLayout(800, 330, 6, true, 1, true) // (with a speaker portrait: two columns beside the window, the portrait as tall as the panel)
    expect(sp.cols).toBe(2); expect(sp.portrait!.win.h).toBe(sp.h); expect(sp.portrait!.win.x + sp.portrait!.win.w).toBeLessThanOrEqual(sp.x)
    for (const r of menuRowRects(sp, 6)) expect(r.w).toBeGreaterThan(100)
  })

})

describe('the train menu\'s Repair row (Q376 slice 2)', () => {
  it('works on the ship\'s hull when it is given: enabled while damaged (hull in the note), disabled when whole; without a hull it still says soon', () => {
    const rep = (hull?: { now: number; max: number; coins: number }): ReturnType<typeof trainRows>[number] => trainRows({ kind: 'cargo', hull }).find((r) => r.id === 'repair')!
    expect(rep()).toMatchObject({ enabled: false, note: TRAIN_TEXT.noteSoon })
    expect(rep({ now: 5, max: 12, coins: 100 })).toMatchObject({ enabled: true, note: expect.stringContaining('+3') }); expect(rep({ now: 5, max: 12, coins: 100 }).note).toContain('15') // (Q692: a pack of 3 for 15)
    expect(rep({ now: 5, max: 12, coins: 12 })).toMatchObject({ enabled: false, note: expect.stringContaining('15') }) // (Q692: no part pack)
    expect(rep({ now: 5, max: 12, coins: 3 })).toMatchObject({ enabled: false, note: expect.stringContaining(repairText('poor', { cost: 15 })) }) // (Pavel 2026-11-20: repairs cost coins)
    expect(rep({ now: 12, max: 12, coins: 100 }).enabled).toBe(false)
    expect(trainFirstEnabled(trainRows({ kind: 'passenger', hull: { now: 5, max: 12, coins: 100 } }))).toBe(0) // (Q597: Ride along comes first)
  })
})
