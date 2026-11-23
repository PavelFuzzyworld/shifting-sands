// Q497 / Q585: the targeting panel's layout (src/sim/aimLayout.ts): everything inside the screen, nothing overlapping, touch targets at least 44, a stage for the labels, and what a tap hits.
import { describe, expect, it } from 'vitest'
import { aimLayout, listDesc, listRowAt, listRows, pickAim, ringOf, rowAt, type AimLayout } from '../src/sim/aimLayout.ts'
import type { Rect } from '../src/sim/uiKit.ts'
import { TOUCH } from '../src/input/touch.ts'

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6
const inScreen = (r: Rect, W: number, H: number): boolean => r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= W + 1e-6 && r.y + r.h <= H + 1e-6
const within = (r: Rect, p: Rect): boolean => r.x >= p.x - 1e-6 && r.y >= p.y - 1e-6 && r.x + r.w <= p.x + p.w + 1e-6 && r.y + r.h <= p.y + p.h + 1e-6
/** The rectangles on screen together in each state: the aim screen, the Yield question, the outcome screens (the hold rows stand where the strip's first rows stand; touch: the description is the card at the top of the view, outside the parchment). */
const desc = (l: AimLayout, n: number): Rect[] => (l.touch ? [] : [listDesc(l, n)])
const sets = (l: AimLayout): Record<string, Rect[]> => ({
  aim: [l.title, ...l.status, ...l.strip.map((s) => s.rect), l.odds],
  question: [l.title, ...l.status, ...listRows(l, 2), ...desc(l, 2), l.odds],
  outcomeLoot: [l.title, ...l.status, ...listRows(l, 2), ...desc(l, 2)],
  outcomeOne: [l.title, ...l.status, ...listRows(l, 1), ...desc(l, 1)],
})

describe.each([
  ['touch 800x330', 800, 330, 1, true, 60],
  ['touch 667x375 (iPhone SE / 8 landscape)', 667, 375, 1, true, 60],
  ['touch 844x390 (iPhone 12-14 landscape)', 844, 390, 1, true, 60],
  ['desktop 1280x720', 1280, 720, 1, false, 0],
  ['desktop 1920x1080 scaled 1.5', 1920, 1080, 1.5, false, 0],
  ['desktop 800x600 (UI scale 0.625)', 800, 600, 0.625, false, 0],
])('the layout: %s', (_n, W, H, k, touch, left) => {
  const l = aimLayout(W, H, k, touch, left)
  it('every rectangle is inside the screen and inside the parchment (the stage is outside it)', () => {
    expect(inScreen(l.parch, W, H)).toBe(true)
    for (const rs of Object.values(sets(l))) for (const r of rs) { expect(inScreen(r, W, H)).toBe(true); expect(within(r, l.parch)).toBe(true) }
    expect(inScreen(l.stage, W, H)).toBe(true); expect(overlaps(l.stage, l.parch)).toBe(false)
  })
  it('nothing that is on screen together overlaps', () => {
    for (const [name, rs] of Object.entries(sets(l))) for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) expect(overlaps(rs[i]!, rs[j]!), `${name}: ${i} / ${j}`).toBe(false)
  })
  it('the mini map card sits in the stage\'s top right corner (inside the screen, clear of the parchment); on touch it is smaller; it may be dropped when it would not fit', () => {
    if (!l.minimap) { expect(touch).toBe(true); return }
    expect(inScreen(l.minimap, W, H)).toBe(true); expect(overlaps(l.minimap, l.parch)).toBe(false); expect(l.minimap.w).toBe(l.minimap.h)
    expect(l.minimap.x).toBeGreaterThanOrEqual(l.stage.x); expect(l.minimap.w).toBeGreaterThanOrEqual(touch ? 70 * k * 0.9 : 120 * k)
  })
  it('the description box: on a desktop under the strip and above the odds on the parchment; on touch at the top of the view, clear of the parchment and the mini map, the labels\' stage under it', () => {
    expect(inScreen(l.desc, W, H)).toBe(true); expect(l.desc.h).toBeGreaterThan(0)
    if (touch) { expect(overlaps(l.desc, l.parch)).toBe(false); expect(l.stage.y).toBeGreaterThanOrEqual(l.desc.y + l.desc.h); if (l.minimap) expect(overlaps(l.minimap, l.desc)).toBe(false) }
    else { expect(within(l.desc, l.parch)).toBe(true); expect(l.desc.y).toBeGreaterThanOrEqual(Math.max(...l.strip.map((s) => s.rect.y + s.rect.h))); expect(l.odds.y).toBeGreaterThanOrEqual(l.desc.y + l.desc.h) }
  })
  it('the strip has an entry per weapon / action in order, and the stage is at least 40 % of the width; the parchment keeps clear of the pause button', () => {
    expect(l.strip.map((s) => s.id)).toEqual(['cannons', 'defence', 'interact', 'leave']); expect(l.stage.w / W).toBeGreaterThanOrEqual(0.4); expect(l.parch.x).toBeGreaterThanOrEqual(left)
    expect(l.chip.w).toBeGreaterThan(0); expect(l.chip.h).toBeGreaterThan(0)
  })
  if (touch) it(`every button is at least ${TOUCH.minTarget} px high and wide`, () => {
    for (const r of [...l.strip.map((s) => s.rect), ...l.values.flatMap((v) => [v.left, v.right]), ...listRows(l, 2)]) { expect(r.w).toBeGreaterThanOrEqual(TOUCH.minTarget * k); expect(r.h).toBeGreaterThanOrEqual(TOUCH.minTarget * k) }
  })
  else it('a desktop has the footer line inside the parchment and the strip as one column', () => {
    expect(l.footer.cy).toBeLessThan(l.parch.y + l.parch.h); expect(new Set(l.strip.map((s) => s.rect.x)).size).toBe(1)
  })
})

describe('the touch 800x330 panel in detail', () => {
  const l = aimLayout(800, 330, 1, true, 60)
  it('Cannons, Defence, Interact and Back to the helm are ONE full-width column, in order, with room in the parchment (Q585, Q637)', () => {
    const r = l.strip.map((s) => s.rect)
    expect(l.strip.map((s) => s.id)).toEqual(['cannons', 'defence', 'interact', 'leave'])
    for (let i = 0; i < 4; i++) { expect(r[i]!.w).toBe(r[0]!.w); expect(r[i]!.x).toBe(r[0]!.x); if (i) expect(r[i]!.y).toBeGreaterThan(r[i - 1]!.y) }
    expect(r[3]!.y + r[3]!.h).toBeLessThanOrEqual(l.parch.y + l.parch.h)
  })
  it('Q637: every value row has its own arrows (44 px targets) and a slot of at least ~60 px for the choice, at every touch size', () => {
    for (const [w, h] of [[667, 375], [800, 330], [844, 390]] as const) {
      const t = aimLayout(w, h, 1, true, 60)
      expect(t.values.map((v) => v.id)).toEqual(['cannons', 'defence', 'interact'])
      for (const v of t.values) {
        const r = t.strip.find((s) => s.id === v.id)!.rect
        expect(v.slot.w, `${v.id} ${w}x${h}`).toBeGreaterThanOrEqual(60); expect(v.left.w).toBeGreaterThanOrEqual(44); expect(v.right.w).toBeGreaterThanOrEqual(44); expect(v.left.h).toBe(r.h)
        expect(v.left.x).toBeGreaterThanOrEqual(r.x); expect(v.left.x + v.left.w).toBeLessThanOrEqual(v.slot.x + 1e-6); expect(v.slot.x + v.slot.w).toBeLessThanOrEqual(v.right.x + 1e-6); expect(v.right.x + v.right.w).toBeLessThanOrEqual(ringOf(r, 1, true).x + 1e-6)
      }
    }
  })
  it('the title row holds the title and, right of it, the odds (no X any more)', () => {
    expect(l.odds.x).toBeGreaterThanOrEqual(l.title.x + l.title.w); expect(l.odds.y).toBeLessThan(l.status[0]!.y); expect(l.odds.x + l.odds.w).toBeLessThanOrEqual(l.parch.x + l.parch.w)
  })
  it('the ammunition arrows are two non-overlapping targets on the Cannons row, left of the ring, with room for the ammunition\'s name between them', () => {
    const c = l.strip[0]!.rect, a = l.values[0]!, ring = ringOf(c, 1, true)
    expect(a.left.x + a.left.w).toBeLessThanOrEqual(a.slot.x + 1e-6); expect(a.slot.x + a.slot.w).toBeLessThanOrEqual(a.right.x + 1e-6); expect(a.right.x + a.right.w).toBeLessThanOrEqual(ring.x + 1e-6)
    expect(a.left.x).toBeGreaterThanOrEqual(c.x); expect(a.left.w).toBeGreaterThanOrEqual(44); expect(a.right.h).toBe(c.h)
  })
  it('a strip without Cannons is three full-width lines; two ships side by side, four in two rows', () => {
    const o = aimLayout(800, 330, 1, true, 60, ['defence', 'interact', 'leave'])
    expect(o.values.map((v) => v.id)).toEqual(['defence', 'interact']); expect(o.strip[0]!.rect.w).toBeCloseTo(o.strip[1]!.rect.w, 6); expect(o.strip[1]!.rect.y).toBeGreaterThan(o.strip[0]!.rect.y); expect(o.strip[2]!.rect.y).toBeGreaterThan(o.strip[1]!.rect.y)
    expect(l.status).toHaveLength(2); expect(l.status[0]!.y).toBe(l.status[1]!.y)
    const four = aimLayout(1280, 720, 1, false, 0, undefined, 4); expect(four.status).toHaveLength(4); expect(four.status[2]!.y).toBeGreaterThan(four.status[0]!.y)
  })
})

describe('what a tap hits', () => {
  const l = aimLayout(1280, 720, 1, false, 0), mid = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const
  const slot = { ship: 'pir:0', part: 'sails' as const, id: 'n' as const, rect: { x: 700, y: 100, w: 110, h: 24 }, hit: { x: 700, y: 100, w: 110, h: 24 }, anchor: { x: 760, y: 200 }, gone: false }
  it('an ammunition arrow, a strip row (Back to the helm too) and a label; the question\'s rows only while it is up', () => {
    for (const s of l.strip) expect(pickAim(l, [slot], 'aim', false, s.rect.x + 6, s.rect.y + s.rect.h / 2)).toEqual({ kind: 'entry', entry: s.id })
    const [cv, dv, iv] = l.values as [typeof l.values[0], typeof l.values[0], typeof l.values[0]]
    expect(pickAim(l, [slot], 'aim', false, ...mid(cv.left))).toEqual({ kind: 'value', entry: 'cannons', dir: -1 }); expect(pickAim(l, [slot], 'aim', false, ...mid(cv.right))).toEqual({ kind: 'value', entry: 'cannons', dir: 1 })
    expect(pickAim(l, [slot], 'aim', false, ...mid(dv.left))).toEqual({ kind: 'value', entry: 'defence', dir: -1 }); expect(pickAim(l, [slot], 'aim', false, ...mid(iv.right))).toEqual({ kind: 'value', entry: 'interact', dir: 1 }) // (Q637)
    expect(rowAt(l, ...mid(l.strip[2]!.rect))).toBe('interact'); expect(rowAt(l, ...mid(l.strip[3]!.rect))).toBe('leave'); expect(rowAt(l, 5, 5)).toBeUndefined(); expect(pickAim(l, [slot], 'aim', true, ...mid(cv.left))).not.toEqual({ kind: 'value', entry: 'cannons', dir: -1 })
    expect(pickAim(l, [slot], 'aim', false, 750, 110)).toEqual({ kind: 'label', ship: 'pir:0', part: 'sails' }); expect(pickAim(l, [slot], 'aim', false, 1200, 650)).toBeUndefined()
    const q = listRows(l, 2)
    expect(pickAim(l, [slot], 'aim', true, ...mid(q[0]!))).toEqual({ kind: 'row', i: 0 }); expect(pickAim(l, [slot], 'aim', true, ...mid(q[1]!))).toEqual({ kind: 'row', i: 1 })
    expect(pickAim(l, [slot], 'aim', true, ...mid(l.strip[2]!.rect))).toBeUndefined() // (the question covers the strip's lower rows)
  })
  it('the outcome panel: its rows (two with loot, one without); stacked full-width rows where the strip starts', () => {
    const two = listRows(l, 2)
    expect(two[0]!.x).toBe(l.strip[0]!.rect.x); expect(two[0]!.y).toBe(l.strip[0]!.rect.y); expect(two[1]!.y).toBeGreaterThan(two[0]!.y + two[0]!.h - 1e-6); expect(two[0]!.w).toBe(l.strip[0]!.rect.w)
    expect(pickAim(l, [], 'outcome', false, ...mid(two[0]!), 2)).toEqual({ kind: 'row', i: 0 }); expect(pickAim(l, [], 'outcome', false, ...mid(two[1]!), 2)).toEqual({ kind: 'row', i: 1 })
    expect(pickAim(l, [], 'outcome', false, ...mid(two[1]!), 1)).toBeUndefined(); expect(pickAim(l, [], 'outcome', false, ...mid(two[0]!), 1)).toEqual({ kind: 'row', i: 0 }); expect(pickAim(l, [], 'outcome', false, 5, 700, 1)).toBeUndefined()
    expect(listRowAt(l, 2, ...mid(two[1]!))).toBe(1)
  })
})

describe('the desktop panel (Q497): the village menu\'s sizes, as tall as its content', () => {
  const l = aimLayout(1280, 720, 1, false, 0)
  it('48 px rows, 21 px status lines; the parchment ends under the footer, well short of the screen\'s bottom margin... and the ships stay visible (the stage is over 60 % of the width)', () => {
    for (const s of l.strip) expect(s.rect.h).toBe(48)
    expect(l.statLine).toBe(21)
    expect(l.parch.y + l.parch.h).toBeLessThanOrEqual(720 - 12 + 1e-6)
    expect(l.parch.y + l.parch.h).toBeGreaterThan(l.footer.cy)
    expect(l.stage.w / 1280).toBeGreaterThan(0.6)
  })
  it('a smaller window scales it all down (no overflow) and the panel is content-high, not screen-high, when there is room', () => {
    const big = aimLayout(1920, 1440, 1, false, 0), small = aimLayout(1280, 720, 1, false, 0)
    expect(big.parch.h).toBe(small.parch.h); expect(big.parch.h).toBeLessThan(1440 - 24)
  })
})
