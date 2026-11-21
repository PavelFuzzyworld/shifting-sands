// Q497: the targeting panel's layout (src/sim/aimLayout.ts): everything inside the screen, nothing overlapping, touch targets at least 44, a stage for the labels, and what a tap hits.
import { describe, expect, it } from 'vitest'
import { onDo, aimLayout, pickAim, type AimLayout } from '../src/sim/aimLayout.ts'
import { ENTRIES } from '../src/sim/weapons.ts'
import type { Rect } from '../src/sim/uiKit.ts'
import { TOUCH } from '../src/input/touch.ts'

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6
const inScreen = (r: Rect, W: number, H: number): boolean => r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= W + 1e-6 && r.y + r.h <= H + 1e-6
const within = (r: Rect, p: Rect): boolean => r.x >= p.x - 1e-6 && r.y >= p.y - 1e-6 && r.x + r.w <= p.x + p.w + 1e-6 && r.y + r.h <= p.y + p.h + 1e-6
/** The rectangles on screen together in each state: the aim screen, the Yield question, the outcome screens. */
const sets = (l: AimLayout): Record<string, Rect[]> => ({
  aim: [l.close, l.title, ...l.status, ...l.strip.map((s) => s.rect), l.doBtn, l.odds],
  question: [l.close, l.title, ...l.status, l.yes, l.no, l.odds],
  outcomeLoot: [l.close, l.title, ...l.status, l.yes, l.no],
  outcomeOne: [l.close, l.title, ...l.status, l.again],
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
  it('the strip has an entry per weapon / action in order, and the stage is at least 40 % of the width; the parchment keeps clear of the pause button', () => {
    expect(l.strip.map((s) => s.id)).toEqual([...ENTRIES]); expect(l.stage.w / W).toBeGreaterThanOrEqual(0.4); expect(l.parch.x).toBeGreaterThanOrEqual(left)
    expect(l.chip.w).toBeGreaterThan(0); expect(l.chip.h).toBeGreaterThan(0)
  })
  if (touch) it(`every button is at least ${TOUCH.minTarget} px high and wide`, () => {
    for (const r of [l.close, ...l.strip.map((s) => s.rect), l.doBtn, l.yes, l.no, l.again]) { expect(r.w).toBeGreaterThanOrEqual(TOUCH.minTarget * k); expect(r.h).toBeGreaterThanOrEqual(TOUCH.minTarget * k) }
  })
  else it('a desktop has the footer line inside the parchment and the strip as one column', () => {
    expect(l.footer.cy).toBeLessThan(l.parch.y + l.parch.h); expect(new Set(l.strip.map((s) => s.rect.x)).size).toBe(1)
  })
})

describe('the touch 800x330 panel in detail', () => {
  const l = aimLayout(800, 330, 1, true, 60)
  it('the strip is two columns and the DO button takes the sixth cell', () => {
    expect(new Set(l.strip.map((s) => s.rect.x)).size).toBe(2); expect(l.doBtn.w).toBeCloseTo(l.strip[0]!.rect.w, 6); expect(l.doBtn.y).toBe(l.strip[4]!.rect.y); expect(l.doBtn.x).not.toBe(l.strip[4]!.rect.x)
  })
  it('an odd number of cells makes the DO button the full width; two ships side by side, four in two rows', () => {
    const o = aimLayout(800, 330, 1, true, 60, ['cannons', 'brace', 'patch', 'yield'])
    expect(o.doBtn.w).toBeGreaterThan(o.strip[0]!.rect.w * 1.5)
    expect(l.status).toHaveLength(2); expect(l.status[0]!.y).toBe(l.status[1]!.y)
    const four = aimLayout(1280, 720, 1, false, 0, undefined, 4); expect(four.status).toHaveLength(4); expect(four.status[2]!.y).toBeGreaterThan(four.status[0]!.y)
  })
})

describe('what a tap hits', () => {
  const l = aimLayout(1280, 720, 1, false, 0), mid = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const
  const slot = { ship: 'pir:0', part: 'sails' as const, id: 'n' as const, rect: { x: 700, y: 100, w: 110, h: 24 }, hit: { x: 700, y: 100, w: 110, h: 24 }, anchor: { x: 760, y: 200 }, gone: false }
  it('X, a strip entry, the DO button and a label; the Yield question\'s buttons only while it is up', () => {
    expect(pickAim(l, [slot], 'aim', false, ...mid(l.close))).toEqual({ kind: 'close' })
    for (const s of l.strip) expect(pickAim(l, [slot], 'aim', false, ...mid(s.rect))).toEqual({ kind: 'entry', entry: s.id })
    expect(pickAim(l, [slot], 'aim', false, ...mid(l.doBtn))).toEqual({ kind: 'do' }); expect(onDo(l, ...mid(l.doBtn))).toBe(true); expect(onDo(l, 5, 5)).toBe(false)
    expect(pickAim(l, [slot], 'aim', false, 750, 110)).toEqual({ kind: 'label', ship: 'pir:0', part: 'sails' }); expect(pickAim(l, [slot], 'aim', false, 1200, 650)).toBeUndefined()
    expect(pickAim(l, [slot], 'aim', true, ...mid(l.yes))).toEqual({ kind: 'yes' }); expect(pickAim(l, [slot], 'aim', true, ...mid(l.no))).toEqual({ kind: 'no' })
    expect(pickAim(l, [slot], 'aim', true, ...mid(l.strip[1]!.rect))).not.toEqual({ kind: 'entry', entry: 'brace' }) // (the question covers the strip)
  })
  it('the outcome screens: Take / Let go with loot, Again / Continue without', () => {
    expect(pickAim(l, [], 'outcome', false, ...mid(l.yes), true)).toEqual({ kind: 'yes' }); expect(pickAim(l, [], 'outcome', false, ...mid(l.no), true)).toEqual({ kind: 'no' })
    expect(pickAim(l, [], 'outcome', false, ...mid(l.again))).toBe('again'); expect(pickAim(l, [], 'outcome', false, 5, 700)).toBeUndefined()
  })
})

describe('the desktop panel (Q497): the village menu\'s sizes, as tall as its content', () => {
  const l = aimLayout(1280, 720, 1, false, 0)
  it('48 px rows, a 52 px DO button, 21 px status lines; the parchment ends under the footer, well short of the screen\'s bottom margin... and the ships stay visible (the stage is over 60 % of the width)', () => {
    for (const s of l.strip) expect(s.rect.h).toBe(48)
    expect(l.doBtn.h).toBe(52); expect(l.statLine).toBe(21)
    expect(l.parch.y + l.parch.h).toBeLessThanOrEqual(720 - 12 + 1e-6)
    expect(l.parch.y + l.parch.h).toBeGreaterThan(l.footer.cy)
    expect(l.stage.w / 1280).toBeGreaterThan(0.6)
  })
  it('a smaller window scales it all down (no overflow) and the panel is content-high, not screen-high, when there is room', () => {
    const big = aimLayout(1920, 1440, 1, false, 0), small = aimLayout(1280, 720, 1, false, 0)
    expect(big.parch.h).toBe(small.parch.h); expect(big.parch.h).toBeLessThan(1440 - 24)
  })
})
