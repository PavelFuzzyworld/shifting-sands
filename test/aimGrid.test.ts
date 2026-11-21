// Q497: the label grid (src/sim/aimGrid.ts): compass slots round a ship's screen box, the part -> slot assignment, and the pad's move between labels by screen position.
import { describe, expect, it } from 'vitest'
import { freeSpot, assignSlots, buildGrid, clampInto, neighbour, shipBoxOf, slotRects, SLOTS, type Dir, type GridShip, type GridSlot, type Pt } from '../src/sim/aimGrid.ts'
import { PARTS, type Part } from '../src/sim/battle.ts'
import { aimLayout } from '../src/sim/aimLayout.ts'
import type { Rect } from '../src/sim/uiKit.ts'

const STAGE_D: Rect = { x: 404, y: 0, w: 876, h: 720 }
const chip = { w: 110, h: 24 }
/** A ship's screen box with its parts' typical screen points: sails up, hull down at the waterline, guns amidships on the near side, crew aft. */
const ship = (id: string, x: number, y: number, w = 300, h = 160, over: Partial<Record<Part, Pt>> = {}): GridShip => ({
  ship: id, box: { x, y, w, h }, gone: { hull: false, sails: false, gun: false, crew: false },
  anchors: { sails: { x: x + w * 0.5, y: y + h * 0.1 }, hull: { x: x + w * 0.5, y: y + h * 0.9 }, gun: { x: x + w * 0.4, y: y + h * 0.7 }, crew: { x: x + w * 0.85, y: y + h * 0.55 }, ...over },
})
const dirs: Dir[] = ['up', 'down', 'left', 'right']
const centre = (s: GridSlot): Pt => ({ x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 })
const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (r: Rect, s: Rect): boolean => r.x >= s.x - 1e-6 && r.y >= s.y - 1e-6 && r.x + r.w <= s.x + s.w + 1e-6 && r.y + r.h <= s.y + s.h + 1e-6

describe('slots', () => {
  it('eight slots round a box, `gap` off it, all `w` x `h`; ok = inside the stage and clear of other boxes', () => {
    const box = { x: 700, y: 300, w: 300, h: 160 }, r = slotRects(box, 110, 24, 8, STAGE_D)
    expect(r.map((s) => s.id)).toEqual([...SLOTS]); expect(r.every((s) => s.ok && s.rect.w === 110 && s.rect.h === 24)).toBe(true)
    const by = Object.fromEntries(r.map((s) => [s.id, s.rect]))
    expect(by.n).toEqual({ x: 795, y: 268, w: 110, h: 24 }); expect(by.e!.x).toBe(1008); expect(by.w!.x + by.w!.w).toBe(692); expect(by.s!.y).toBe(468)
    expect(slotRects(box, 110, 24, 8, { ...STAGE_D, x: 760 }).find((s) => s.id === 'w')!.ok).toBe(false) // (under the parchment)
    expect(slotRects(box, 110, 24, 8, STAGE_D, [{ x: 1000, y: 330, w: 100, h: 100 }]).find((s) => s.id === 'e')!.ok).toBe(false)
  })
  it('the ship box is the box round the projected points', () => { expect(shipBoxOf([{ x: 10, y: 50 }, { x: 110, y: 20 }, { x: 60, y: 80 }], 5)).toEqual({ x: 5, y: 15, w: 110, h: 70 }) })
  it('clampInto moves a rect inside the stage without resizing it', () => { expect(clampInto({ x: 0, y: -9, w: 10, h: 10 }, { x: 5, y: 0, w: 50, h: 50 })).toEqual({ x: 5, y: 0, w: 10, h: 10 }) })
})

describe('assignSlots', () => {
  it('typical anchors land: sails n, hull s, guns toward the near side, crew e / se; no shared slot', () => {
    const s = ship('pir:0', 700, 300), a = assignSlots(s.box, s.anchors, slotRects(s.box, 110, 24, 8, STAGE_D))
    expect(a.sails).toBe('n'); expect(a.hull).toBe('s'); expect(['sw', 'w', 's']).toContain(a.gun); expect(['e', 'se', 'ne']).toContain(a.crew)
    expect(new Set(Object.values(a)).size).toBe(4)
  })
  it('PARTS order decides who gets a contested slot; the later part takes the nearest free one; deterministic', () => {
    const s = ship('x', 700, 300, 300, 160, { sails: { x: 850, y: 300 }, hull: { x: 850, y: 310 } }) // both point straight up
    const a = assignSlots(s.box, s.anchors, slotRects(s.box, 110, 24, 8, STAGE_D))
    expect(a.hull).toBe('n'); expect(['ne', 'nw']).toContain(a.sails)
    expect(assignSlots(s.box, s.anchors, slotRects(s.box, 110, 24, 8, STAGE_D))).toEqual(a)
  })
  it('a w column under the parchment (slots dropped): every part is still assigned, to a slot that is ok', () => {
    const s = ship('x', 440, 300, 300, 160), stage = { ...STAGE_D, x: 404 }, r = slotRects(s.box, 110, 24, 8, stage)
    expect(r.find((x) => x.id === 'w')!.ok).toBe(false)
    const a = assignSlots(s.box, s.anchors, r)
    expect(Object.keys(a)).toHaveLength(4); for (const p of PARTS) expect(r.find((x) => x.id === a[p])!.ok).toBe(true)
  })
  it('a part without an anchor gets nothing', () => { const s = ship('x', 700, 300); expect(Object.keys(assignSlots(s.box, { hull: s.anchors.hull }, slotRects(s.box, 110, 24, 8, STAGE_D)))).toEqual(['hull']) })
})

describe('the grid', () => {
  it('four labels per ship, inside the stage, none overlapping, hit areas padded to 44 on touch', () => {
    const g = buildGrid([ship('pir:0', 700, 300)], STAGE_D, chip, 8, 44)
    expect(g).toHaveLength(4); expect(g.map((s) => s.part)).toEqual([...PARTS].sort((a, b) => PARTS.indexOf(a) - PARTS.indexOf(b)))
    for (const s of g) { expect(inside(s.rect, STAGE_D)).toBe(true); expect(s.hit.h).toBeGreaterThanOrEqual(44); expect(s.hit.w).toBeGreaterThanOrEqual(44) }
    for (const a of g) for (const b of g) if (a !== b) expect(overlaps(a.rect, b.rect)).toBe(false)
  })
  it('two ships keep to their own sides: no label overlaps the other ship\'s box or another label; the same input gives the same grid', () => {
    const ships = [ship('pir:0', 430, 280, 170), ship('pir:1', 860, 300, 170)], g = buildGrid(ships, STAGE_D, chip, 8)
    expect(g).toHaveLength(8); expect(buildGrid(ships, STAGE_D, chip, 8)).toEqual(g)
    for (const s of g) expect(overlaps(s.rect, ships.find((o) => o.ship !== s.ship)!.box)).toBe(false)
    for (const a of g) for (const b of g) if (a !== b) expect(overlaps(a.rect, b.rect)).toBe(false)
  })
  it('fits the touch screen: 800x330 with the parchment at the left, 44 px hits, labels inside the stage', () => {
    const l = aimLayout(800, 330, 1, true, 60), box = { x: l.stage.x + 130, y: 110, w: 160, h: 90 }
    const g = buildGrid([ship('pir:0', box.x, box.y, box.w, box.h)], l.stage, l.chip, 6, 44)
    expect(g).toHaveLength(4); for (const s of g) { expect(inside(s.rect, l.stage)).toBe(true); expect(s.hit.w).toBeGreaterThanOrEqual(44); expect(s.hit.h).toBeGreaterThanOrEqual(44) }
    for (const a of g) for (const b of g) if (a !== b) expect(overlaps(a.rect, b.rect)).toBe(false)
  })
})

describe('the pad: neighbour', () => {
  const g = buildGrid([ship('pir:0', 700, 300)], STAGE_D, chip, 8)
  const from = (part: Part) => ({ ship: 'pir:0', part })
  it('every move goes strictly further in the pressed direction, or stays: never backwards, no wrap', () => {
    for (const a of g) for (const d of dirs) {
      const to = neighbour(g, from(a.part), d), t = g.find((s) => s.part === to.part)!, ca = centre(a), ct = centre(t)
      if (to.part === a.part) continue
      const dx = ct.x - ca.x, dy = ct.y - ca.y
      expect(d === 'up' ? -dy : d === 'down' ? dy : d === 'left' ? -dx : dx).toBeGreaterThan(0)
    }
  })
  it('predictable: the sails label is on top (up from hull reaches higher labels, up from sails stays), hull below', () => {
    expect(neighbour(g, from('sails'), 'up')).toEqual(from('sails')); expect(neighbour(g, from('hull'), 'down')).toEqual(from('hull'))
    expect(neighbour(g, from('hull'), 'up').part).not.toBe('hull')
    const top = g.reduce((a, b) => (centre(a).y < centre(b).y ? a : b)), bottom = g.reduce((a, b) => (centre(a).y > centre(b).y ? a : b))
    expect(neighbour(g, from(bottom.part), 'up').part).not.toBe(bottom.part); expect(neighbour(g, from(top.part), 'up').part).toBe(top.part)
  })
  it('right then left returns to where you started when the labels stand in a row (a west / east pair), and up / down likewise for a column', () => {
    const mk = (part: Part, x: number, y: number): GridSlot => ({ ship: 'a', part, id: 'n', rect: { x: x - 5, y: y - 5, w: 10, h: 10 }, hit: { x: x - 5, y: y - 5, w: 10, h: 10 }, anchor: { x, y }, gone: false })
    const row = [mk('hull', 0, 0), mk('crew', 100, 8), mk('sails', 50, -60)]
    expect(neighbour(row, { ship: 'a', part: 'hull' }, 'right')).toEqual({ ship: 'a', part: 'crew' }); expect(neighbour(row, { ship: 'a', part: 'crew' }, 'left')).toEqual({ ship: 'a', part: 'hull' })
    expect(neighbour(row, { ship: 'a', part: 'hull' }, 'up')).toEqual({ ship: 'a', part: 'sails' }); expect(neighbour(row, { ship: 'a', part: 'sails' }, 'down')).toEqual({ ship: 'a', part: 'hull' })
  })
  it('walking the same way long enough stops at the edge (no wrap) in at most 4 steps', () => {
    for (const d of dirs) { let at = from('hull'); for (let i = 0; i < 4; i++) at = neighbour(g, at, d); expect(neighbour(g, at, d)).toEqual(at) }
  })
  it('skip: gone labels are never landed on; with everything skipped it stays; an unknown start stays', () => {
    const sk = (s: GridSlot) => s.part === 'sails'
    for (const a of g.filter((x) => x.part !== 'sails')) for (const d of dirs) expect(neighbour(g, from(a.part), d, sk).part).not.toBe('sails')
    expect(neighbour(g, from('hull'), 'up', () => true)).toEqual(from('hull')); expect(neighbour(g, { ship: 'nope', part: 'hull' }, 'up')).toEqual({ ship: 'nope', part: 'hull' })
  })
  it('two ships: right from the left ship\'s east label reaches the right ship; left from the right ship\'s west label comes back', () => {
    const two = buildGrid([ship('pir:0', 430, 280, 170), ship('pir:1', 860, 300, 170)], STAGE_D, chip, 8)
    const east = two.filter((s) => s.ship === 'pir:0').reduce((a, b) => (centre(a).x > centre(b).x ? a : b))
    const r = neighbour(two, { ship: east.ship, part: east.part }, 'right'); expect(r.ship).toBe('pir:1')
    const west = two.filter((s) => s.ship === 'pir:1').reduce((a, b) => (centre(a).x < centre(b).x ? a : b))
    expect(neighbour(two, { ship: west.ship, part: west.part }, 'left').ship).toBe('pir:0')
  })
  it('ties go to the same ship, then PARTS order (two labels the same distance away)', () => {
    const mk = (ship: string, part: Part, x: number, y: number): GridSlot => ({ ship, part, id: 'n', rect: { x: x - 5, y: y - 5, w: 10, h: 10 }, hit: { x: x - 5, y: y - 5, w: 10, h: 10 }, anchor: { x, y }, gone: false })
    const s = [mk('a', 'hull', 0, 0), mk('b', 'hull', 50, 0), mk('a', 'crew', 50, 0), mk('a', 'sails', 50, 0)]
    expect(neighbour(s, { ship: 'a', part: 'hull' }, 'right')).toEqual({ ship: 'a', part: 'sails' })
  })
})

describe('labels never overlap (Pavel 2026-11-20)', () => {
  it('a narrow ship box (narrower than a label) gives labels that keep clear of each other', () => {
    const stage = { x: 400, y: 0, w: 880, h: 720 }, chip = { w: 120, h: 28 }, gap = 6
    for (const bw of [20, 40, 60, 90, 140]) {
      const box = { x: 800, y: 300, w: bw, h: 160 }, c = { x: 800 + bw / 2, y: 380 }
      const anchors = { hull: { x: c.x + 5, y: c.y + 60 }, sails: { x: c.x, y: c.y - 70 }, gun: { x: c.x - 4, y: c.y + 55 }, crew: { x: c.x - 3, y: c.y - 60 } }
      const g = buildGrid([{ ship: 'pir:0', box, anchors, gone: { hull: false, sails: false, gun: false, crew: false } }], stage, chip, gap)
      expect(g.length).toBe(4)
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const a = g[i]!.rect, b = g[j]!.rect; expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `box ${bw}: ${g[i]!.part} / ${g[j]!.part}`).toBe(false) }
      for (const s of g) { expect(s.rect.x).toBeGreaterThanOrEqual(stage.x); expect(s.rect.x + s.rect.w).toBeLessThanOrEqual(stage.x + stage.w) }
    }
  })
  it('freeSpot keeps a clear rectangle where it is and moves a touching one by the least', () => {
    const stage = { x: 0, y: 0, w: 1000, h: 1000 }, r = { x: 100, y: 100, w: 100, h: 20 }
    expect(freeSpot(r, [{ x: 400, y: 400, w: 100, h: 20 }], stage, 4)).toEqual(r)
    const m = freeSpot(r, [{ x: 150, y: 100, w: 100, h: 20 }], stage, 4)
    expect(m).not.toEqual(r); expect(Math.abs(m.y - r.y) + Math.abs(m.x - r.x)).toBeLessThanOrEqual(104)
  })
})
