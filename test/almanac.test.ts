// Q544 / Q547: the Almanac (src/sim/almanac.ts): the entries, their save, the list and the opened entry's pages, the layout at the screen sizes, the notice.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ALMANAC_ORDER, almanacKey, almanacLinesFit, almanacPagePick, almanacPageRects, almanacPictureLayout, almanacPages, almanacRows, almanacStatus, almanacTextMetrics, backfill, decodeAlmanac, emptyAlmanac, encodeAlmanac, firstNewInSight, markRead, unlock, type AlmanacState } from '../src/sim/almanac.ts'
import { ALMANAC_TEXT, almanacText } from '../src/content/almanac.ts'
import { MESSAGES, newMessageLog, noticeShowing, pushMessage, stepMessages } from '../src/sim/messages.ts'
import { questCap } from '../src/sim/quests.ts'
import { villageMenuLayout } from '../src/sim/villageMenu.ts'
import { menuSafe, touchLayout } from '../src/input/touch.ts'
import { TUNING } from '../src/sim/tuning.ts'

const some = (u: string[], n: string[] = []): AlmanacState => ({ unlocked: u as AlmanacState['unlocked'], unread: n as AlmanacState['unread'] })
const measureFake = (size: number) => (s: string): number => s.length * size * 0.55

describe('entries and their save', () => {
  it('every id has a title (up to 22 characters) and a text (under 500 characters); the words themselves are Pavel\'s (Q776), so no test pins them', () => {
    for (const id of ALMANAC_ORDER) { const e = ALMANAC_TEXT[id]; expect(e.title.length, id).toBeGreaterThan(0); expect(e.title.length, id).toBeLessThanOrEqual(22); expect(e.text.trim().length, id).toBeGreaterThan(0); expect(e.text.length, id).toBeLessThan(500) }
    expect(Object.keys(ALMANAC_TEXT).sort()).toEqual([...ALMANAC_ORDER].sort())
  })
  it('unlock is idempotent: the first time returns the new state (unread), a repeat returns undefined', () => {
    const a = unlock(emptyAlmanac(), 'cats')!
    expect(a).toEqual(some(['cats'], ['cats']))
    expect(unlock(a, 'cats')).toBeUndefined()
    const b = unlock(a, 'villages')!
    expect(b.unlocked).toEqual(['cats', 'villages'])
    expect(b.unread).toEqual(['cats', 'villages'])
  })
  it('markRead clears only that entry\'s new mark', () => {
    const s = some(['cats', 'villages'], ['cats', 'villages'])
    expect(markRead(s, 'cats')).toEqual(some(['cats', 'villages'], ['villages']))
    expect(markRead(s, 'storms')).toBe(s)
  })
  it('backfill unlocks what an older world has seen, quietly (nothing unread), and never twice', () => {
    const s = backfill(emptyAlmanac(), { village: true, pirate: true, train: false, find: true })
    expect(s).toEqual(some(['villages', 'pirates', 'finds']))
    expect(backfill(s, { village: true, pirate: true, train: true, find: true }).unlocked).toEqual(['villages', 'pirates', 'finds', 'trains'])
    expect(backfill(emptyAlmanac(), { village: false, pirate: false, train: false, find: false })).toEqual(emptyAlmanac())
  })
  it('save: round trip; unknown ids dropped; garbage and another version are undefined', () => {
    const s = some(['villages', 'storms'], ['storms'])
    expect(JSON.parse(encodeAlmanac(s))).toEqual({ v: 1, u: ['villages', 'storms'], n: ['storms'] })
    expect(decodeAlmanac(encodeAlmanac(s))).toEqual(s)
    expect(decodeAlmanac(JSON.stringify({ v: 1, u: ['villages', 'dragons', 3], n: ['dragons', 'villages', 'cats'] }))).toEqual(some(['villages'], ['villages']))
    for (const bad of [null, undefined, '', 'nope', '{', '[]', '7', JSON.stringify({ v: 2, u: ['cats'], n: [] })]) expect(decodeAlmanac(bad), String(bad)).toBeUndefined()
    expect(decodeAlmanac(JSON.stringify({ v: 1 }))).toEqual(emptyAlmanac())
    expect(almanacKey(7)).toBe('shifting-sands:almanac:v1:seed7')
  })
})

describe('the list', () => {
  it('shows only the unlocked entries in ALMANAC_ORDER, an unread one noted "new" (no Close row, Q696)', () => {
    const s = some(['finds', 'villages', 'trains'], ['trains'])
    const { rows } = almanacRows(s)
    expect(rows.map((r) => r.label)).toEqual([ALMANAC_TEXT.villages.title, ALMANAC_TEXT.trains.title, ALMANAC_TEXT.finds.title])
    expect(rows.map((r) => r.note)).toEqual([undefined, almanacText('new'), undefined])
    expect(rows.map((r) => r.entry)).toEqual(['villages', 'trains', 'finds'])
    expect(rows.every((r) => r.enabled)).toBe(true)
    expect(almanacRows(emptyAlmanac()).rows.map((r) => r.kind)).toEqual(['none']) // (nothing found: one greyed row, never zero rows)
  })
  it('Q634: ONE list, every unlocked entry in order (no Close row, Q696); nothing missing or repeated, no More / Earlier rows', () => {
    const all = some([...ALMANAC_ORDER]), { rows } = almanacRows(all)
    expect(rows.map((r) => r.kind)).toEqual([...Array<string>(ALMANAC_ORDER.length).fill('entry')])
    expect(rows.filter((r) => r.entry).map((r) => r.entry)).toEqual(ALMANAC_ORDER); expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length)
    expect(ALMANAC_ORDER).toHaveLength(16)
    expect(almanacRows(emptyAlmanac()).rows.map((r) => [r.id, r.enabled])).toEqual([['empty', false]])
  })
  it('the status line counts the entries found', () => {
    expect(almanacStatus(some(['villages', 'cats']))).toBe(almanacText('status', { n: 2, of: ALMANAC_ORDER.length }))
    expect(almanacText('statusEntry', { title: ALMANAC_TEXT.trains.title, n: 1, of: 2 })).toBe(`${ALMANAC_TEXT.trains.title} (1/2)`)
  })
})

describe('an opened entry\'s pages', () => {
  it('each page has at most `lines` lines no wider than the box, and no word is lost', () => {
    const text = 'One two three four five six seven eight nine ten eleven twelve.\nA second paragraph that is longer, with several words in it, to fill more lines than one.'
    const m = measureFake(10), pages = almanacPages(text, 200, 3, m)
    expect(pages.length).toBeGreaterThan(1)
    for (const p of pages) { expect(p.length).toBeLessThanOrEqual(3); for (const l of p) expect(m(l)).toBeLessThanOrEqual(200) }
    expect(pages.flat().join(' ').split(/\s+/)).toEqual(text.split(/\s+/))
    expect(almanacPages('', 200, 3, m)).toEqual([['']])
  })
  const SIZES: [number, number, boolean, number][] = [[1280, 720, false, 0], [800, 330, true, 0], [667, 375, true, 47], [844, 390, true, 47]]
  const lay = (w: number, h: number, touch: boolean, ins: number) => {
    const t = touch ? touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }, 1) : undefined, safe = t ? menuSafe(t) : undefined, sc = t?.scale ?? 1
    const slots = questCap(w, h, touch, sc, safe, 3) + 3
    return { l: villageMenuLayout(w, h, slots, touch, sc, false, safe, true), slots, sc }
  }
  it('every entry fits in at most three pages at each screen size (the real font is about 0.5 of its size wide)', () => {
    for (const [w, h, touch, ins] of SIZES) {
      const { l, slots, sc } = lay(w, h, touch, ins), r = almanacPageRects(l, slots, 1), m = almanacTextMetrics(touch, sc), fit = almanacLinesFit(r.text, touch, sc)
      for (const id of ALMANAC_ORDER) expect(almanacPages(ALMANAC_TEXT[id].text, r.text.w - 2 * m.padX, fit, measureFake(m.size)).length, `${w}x${h} ${id}`).toBeLessThanOrEqual(3)
    }
  })
  it('the text box is inside the panel and above the buttons, which sit in the last row, side by side, never overlapping, and at least 44 px high on a phone', () => {
    for (const [w, h, touch, ins] of SIZES) {
      const { l, slots, sc } = lay(w, h, touch, ins)
      for (const n of [1, 2] as const) {
        const r = almanacPageRects(l, slots, n), tag = `${w}x${h} x${n}`
        expect(r.buttons).toHaveLength(n)
        expect(r.text.x, tag).toBeGreaterThanOrEqual(l.x); expect(r.text.x + r.text.w, tag).toBeLessThanOrEqual(l.x + l.w)
        expect(r.text.y, tag).toBeGreaterThanOrEqual(l.top); expect(r.text.h, tag).toBeGreaterThan(0)
        expect(almanacLinesFit(r.text, touch, sc), tag).toBeGreaterThanOrEqual(2)
        for (const b of r.buttons) { expect(b.y, tag).toBeGreaterThanOrEqual(r.text.y + r.text.h - 0.5); expect(b.y + b.h, tag).toBeLessThanOrEqual(l.y + l.h + 0.5); expect(b.x, tag).toBeGreaterThanOrEqual(l.x); expect(b.x + b.w, tag).toBeLessThanOrEqual(l.x + l.w); if (touch) expect(b.h / sc, tag).toBeGreaterThanOrEqual(43) }
        if (n === 2) expect(r.buttons[0]!.x + r.buttons[0]!.w, tag).toBeLessThanOrEqual(r.buttons[1]!.x)
        r.buttons.forEach((b, i) => expect(almanacPagePick(r, b.x + b.w / 2, b.y + b.h / 2), tag).toBe(i))
        expect(almanacPagePick(r, r.text.x + 3, r.text.y + 3), tag).toBe(-1)
      }
    }
  })
})

describe('an entry\'s picture (Q576)', () => {
  const SZ: [number, number, boolean, number][] = [[800, 330, true, 0], [667, 375, true, 47], [852, 393, false, 0], [1280, 720, false, 0]]
  const lay = (w: number, h: number, touch: boolean, ins: number) => {
    const t = touch ? touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }, 1) : undefined, safe = t ? menuSafe(t) : undefined, sc = t?.scale ?? 1
    const slots = questCap(w, h, touch, sc, safe, 3) + 3
    return { l: villageMenuLayout(w, h, slots, touch, sc, false, safe, true), slots, sc }
  }
  const inside = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5
  const apart = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5
  it('no picture: the text takes the whole box', () => {
    const { l, slots, sc } = lay(800, 330, true, 0), r = almanacPageRects(l, slots, 1)
    expect(almanacPictureLayout(r.text, true, sc, false)).toEqual({ body: r.text, above: false })
  })
  it('the picture and the text are inside the text box, do not overlap, keep the 16:10 shape and leave the text some width, at every screen size', () => {
    for (const [w, h, touch, ins] of SZ) {
      const { l, slots, sc } = lay(w, h, touch, ins), r = almanacPageRects(l, slots, 1), m = almanacTextMetrics(touch, sc), pl = almanacPictureLayout(r.text, touch, sc, true), tag = `${w}x${h}`
      expect(pl.picture, tag).toBeDefined()
      const pic = pl.picture!
      expect(inside(pic, r.text), tag).toBe(true); expect(inside(pl.body, r.text), tag).toBe(true)
      expect(apart(pic, pl.body), tag).toBe(true)
      expect(pic.w / pic.h, tag).toBeCloseTo(1.6, 3)
      expect(pl.body.w - 2 * m.padX, tag).toBeGreaterThan(0)
      expect(almanacLinesFit(pl.body, touch, sc), tag).toBeGreaterThanOrEqual(2)
      if (!pl.above) { expect(pic.x, tag).toBeLessThan(pl.body.x); expect(pic.w / r.text.w, tag).toBeLessThanOrEqual(0.41) }
    }
  })
  it('every entry still fits in at most three pages with the narrowed width', () => {
    for (const [w, h, touch, ins] of SZ) {
      const { l, slots, sc } = lay(w, h, touch, ins), r = almanacPageRects(l, slots, 1), m = almanacTextMetrics(touch, sc), pl = almanacPictureLayout(r.text, touch, sc, true), fit = almanacLinesFit(pl.body, touch, sc)
      for (const id of ALMANAC_ORDER) expect(almanacPages(ALMANAC_TEXT[id].text, pl.body.w - 2 * m.padX, fit, measureFake(m.size)).length, `${w}x${h} ${id}`).toBeLessThanOrEqual(3)
    }
  })
  it('a box too narrow for text beside the picture puts the picture above', () => {
    const pl = almanacPictureLayout({ x: 0, y: 0, w: 200, h: 300 }, false, 1, true)
    expect(pl.above).toBe(true); expect(pl.picture!.y + pl.picture!.h).toBeLessThanOrEqual(pl.body.y + 0.5); expect(pl.body.h).toBeGreaterThan(0)
  })
})

describe('first sight of a kind', () => {
  const c = [{ id: 'cats' as const, x: 100, z: 0 }, { id: 'herds' as const, x: 50, z: 0 }, { id: 'liners' as const, x: 400, z: 0 }]
  it('the nearest locked kind in range that can be seen', () => {
    expect(firstNewInSight(c, emptyAlmanac(), { x: 0, z: 0 }, 220, () => true)).toBe('herds')
    expect(firstNewInSight(c, emptyAlmanac(), { x: 0, z: 0 }, 220, (x) => x > 60)).toBe('cats')
    expect(firstNewInSight(c, some(['herds']), { x: 0, z: 0 }, 220, () => true)).toBe('cats')
    expect(firstNewInSight(c, emptyAlmanac(), { x: 0, z: 0 }, 30, () => true)).toBeUndefined()
    expect(firstNewInSight(c, emptyAlmanac(), { x: 0, z: 0 }, 220, () => false)).toBeUndefined()
    expect(firstNewInSight(c, some(['cats', 'herds']), { x: 0, z: 0 }, 220, () => true)).toBeUndefined()
    expect(TUNING.almanac.sightRange).toBeGreaterThan(0)
  })
})

describe('the notice (Q547)', () => {
  it('shows while its message is held and fading, not after it is gone or was pushed out', () => {
    let log = pushMessage(newMessageLog(), 'Almanac: new entry: Big cats Q', 7)
    const id = log.list[0]!.id
    expect(noticeShowing(log, id)).toBe(true)
    expect(noticeShowing(log, id + 5)).toBe(false)
    log = stepMessages(log, 7.2)
    expect(noticeShowing(log, id)).toBe(true) // (fading)
    log = stepMessages(log, MESSAGES.fade + 0.5)
    expect(noticeShowing(log, id)).toBe(false)
    let crowded = pushMessage(newMessageLog(), 'notice', 30)
    const nid = crowded.list[0]!.id
    for (let i = 0; i < MESSAGES.max + 1; i++) crowded = pushMessage(crowded, `other ${i}`)
    crowded = stepMessages(crowded, 0.01)
    expect(noticeShowing(crowded, nid)).toBe(false) // (pushed out of the stack)
  })
  it('the notice text names the entry and the button', () => {
    const n = almanacText('notice', { title: 'Big cats', button: 'Q' }), t = almanacText('noticeTouch', { title: 'Big cats' })
    expect(n).toContain('Big cats'); expect(n).toContain('Q'); expect(n).not.toMatch(/[{}]/)
    expect(t).toContain('Big cats'); expect(t).not.toMatch(/[{}]/) // (touch: the short one, no button: it is on screen)
  })
})

describe('the wiring in main.ts', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('every unlock hook is in place', () => {
    for (const id of ['villages', 'pirates', 'pirateLine', 'trains', 'finds', 'storms', 'sandfish']) expect(src, id).toMatch(new RegExp(`unlockAlmanac\\('${id}'`))
    expect(src).toMatch(/const ALMANAC_POLL: readonly AlmanacId\[\] = \['marinas', 'liners', 'traders', 'skiffs', 'ghost', 'cats', 'housecats', 'herds', 'trains'\]/)
  })
  it('the Almanac is saved only in free sailing, cleared by Reset everything, and a notice opens its entry from openQuests', () => {
    expect(src).toMatch(/const saveAlmanacNow = \(\): void => \{ if \(!persistent \|\| !world \|\| SCENE \|\| UTOPIA\) return; if \(!titleReady \|\| titleUp\) \{ almanacDirty = true; return \}/) // (Q544 review: nothing written while the main menu is up)
    expect(src).toMatch(/clearAlmanac\(seed\), clearCargo\(seed\), clearCharacters\(seed\), clearRaces\(seed\), clearPhotoRequests\(seed\), clearTrophies\(seed\), clearRepairPile\(seed\), clearNamed\(seed\), clearBase\(seed\)\]\.every\(Boolean\)/)
    const open = src.slice(src.indexOf('function openQuests'), src.indexOf('const closeQuests'))
    expect(open).toMatch(/noticeShowing\(msgs, almanacNotice\.msg\)/)
    expect(open).toMatch(/openAlmanacEntry\(n\.id\)/)
  })
  it('the unarmed pirate sighting unlocks the entry before the Q535 skip, so a sailboat sees it too', () => {
    const loop = src.slice(src.indexOf('for (const q of res.fresh)'), src.indexOf('if (!vesselCls().guns && !isLineBand(q.id))'))
    expect(loop).toMatch(/unlockAlmanac\('pirates'/)
  })
})
