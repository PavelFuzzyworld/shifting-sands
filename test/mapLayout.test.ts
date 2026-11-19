import { describe, expect, it } from 'vitest'
import { footerHeight, inRect, mapLayout, toMap } from '../src/sim/mapLayout.ts'
import { exploredFade, mapToWorld, openView, worldToMap } from '../src/sim/mapView.ts'
import { cursorAt, onCursor } from '../src/sim/mapCursor.ts'
import { touchLayout } from '../src/input/touch.ts'
import { newExplored, reveal } from '../src/sim/explored.ts'

const opts = { wind: true, trainPlan: true }
const inside = (o: { x: number; y: number; w: number; h: number }, r: { x: number; y: number; w: number; h: number }): boolean => o.x >= r.x - 0.5 && o.y >= r.y - 0.5 && o.x + o.w <= r.x + r.w + 0.5 && o.y + o.h <= r.y + r.h + 0.5
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('the world map on a parchment (Q449)', () => {
  it('desktop: map, legend, readout and footer sit inside the parchment and do not overlap', () => {
    for (const [w, h] of [[1280, 720], [1024, 600], [1920, 1080]] as const)
      for (const page of ['on', 'off'] as const) {
        const l = mapLayout(w, h, page, 0, opts), ctx = `${w}x${h} ${page}`
        expect(inside(l.parch, { x: 0, y: 0, w, h }), ctx).toBe(true)
        for (const r of [l.map, l.footer, l.title, l.readout!]) expect(inside(r, l.inner), ctx).toBe(true)
        expect(overlap(l.map, l.footer), ctx).toBe(false); expect(overlap(l.map, l.readout!), ctx).toBe(false); expect(overlap(l.map, l.title), ctx).toBe(false)
        expect(l.map.w, ctx).toBeLessThan(w); expect(l.map.h, ctx).toBeLessThan(h)
        expect(l.footer.h).toBe(footerHeight(w, h))
        if (page === 'off') expect(l.legend.L).toBeUndefined()
        else {
          const r = l.legend.L!.rect
          expect(inside(r, l.inner), ctx).toBe(true); expect(overlap(r, l.map), ctx).toBe(false); expect(overlap(r, l.footer), ctx).toBe(false)
          expect(l.map.x + l.map.w).toBeLessThanOrEqual(r.x)
        }
        expect(l.legend.mapW).toBe(l.map.w)
      }
  })
  it('legend off gives the map the parchment\'s whole width', () => {
    const off = mapLayout(1280, 720, 'off', 0, opts), on = mapLayout(1280, 720, 'on', 0, opts)
    expect(off.map.w).toBe(off.inner.w); expect(off.map.w).toBeGreaterThan(on.map.w)
  })
  it('touch: the map and the writing stay off the X / WP / LEGEND buttons, and everything fits the parchment', () => {
    for (const [w, h] of [[800, 330], [667, 375], [844, 390]] as const)
      for (const page of ['on', 'off'] as const) {
        const t = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1)
        const btns = { x: t.legend.x, y: t.mapClose.y, w: t.mapClose.x + t.mapClose.w - t.legend.x, h: t.mapClose.h }
        const l = mapLayout(w, h, page, 0, opts, t.mapClose, btns, 1), ctx = `${w}x${h} ${page}`
        for (const b of [t.mapClose, t.waypoint, t.legend]) {
          expect(overlap(l.map, b), ctx).toBe(false); expect(overlap(l.title, b), ctx).toBe(false)
          if (l.legend.L) expect(overlap(l.legend.L.rect, b), ctx).toBe(false)
        }
        expect(inside(l.map, l.inner), ctx).toBe(true); expect(inside(l.footer, l.inner), ctx).toBe(true); expect(overlap(l.map, l.footer), ctx).toBe(false)
        expect(l.map.h, ctx).toBeGreaterThan(h * 0.6)
      }
  })
  it('world <-> map inside the rectangle: a screen point goes through toMap, the round trip holds, clicks outside the rectangle are ignored', () => {
    const l = mapLayout(1280, 720, 'on', 0, opts), r = l.map, v = openView(0, 0, r.w, r.h, 2)
    const [lx, ly] = toMap(r, r.x + r.w / 2, r.y + r.h / 2)
    expect([lx, ly]).toEqual([r.w / 2, r.h / 2])
    const [x, z] = mapToWorld(v, r.w, r.h, lx, ly)
    expect(worldToMap(v, r.w, r.h, x, z)[0]).toBeCloseTo(lx, 6)
    const c = cursorAt(v, r.w, r.h, ...toMap(r, r.x + r.w / 2 + 40, r.y + r.h / 2))
    expect(onCursor(c, v, r.w, r.h, r.w / 2 + 40, r.h / 2)).toBe(true)
    expect(inRect(r, r.x + 1, r.y + 1)).toBe(true)
    expect(inRect(r, r.x - 1, r.y + 5)).toBe(false) // the parchment's border
    expect(inRect(r, r.x + r.w + 1, r.y + 5)).toBe(false) // the legend side
    expect(inRect(r, r.x + 5, l.footer.y + 5)).toBe(false) // the footer
  })
})

describe('the explored part fades out into the parchment (Q449)', () => {
  it('unexplored cells have no ink, the middle of the explored part full ink, its edge less', () => {
    const e = newExplored(2000, 20)
    reveal(e, 0, 0, 400)
    const a = exploredFade(e.bits, e.n), mid = Math.floor(e.n / 2), at = (i: number, j: number): number => a[j * e.n + i]!
    expect(at(0, 0)).toBe(0)
    expect(at(mid, mid)).toBe(255)
    const edge = mid + 19 // ~ 380 m from the centre: the last explored cell on this row
    expect(at(edge, mid)).toBeGreaterThan(0); expect(at(edge, mid)).toBeLessThan(200)
    expect(at(edge - 1, mid)).toBeGreaterThan(at(edge, mid))
    expect(at(edge - 4, mid)).toBe(255)
  })
})
