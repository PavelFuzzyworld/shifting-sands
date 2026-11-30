import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BIOMES } from '../src/sim/biomes.ts'
import { ISLAND_RGB, BIOME_RGB, FOG_RGB, ROCK_RGB, RIFT_RGB, OUTCROP_RGB, FOREST_RGB } from '../src/sim/mapView.ts'
import { LEGEND, MAP_ARG_KINDS, MINIMAP_ARG_KINDS, MARK_RGB, LEGEND_MAX_SHARE, LEGEND_MAX_SHARE_SHORT, legendLayout, legendPanel, legendRows, legendTop, legendLabels, nextLegendPage, nextLegendStep, parseLegendSetting, resolveLegend, rgbHex, type GroundKind, type MarkKind } from '../src/sim/mapLegend.ts'
import { touchLayout } from '../src/input/touch.ts'

// Every kind, listed once here; the `satisfies` makes a missing or extra kind a compile error.
const MARKS = ['ship', 'village', 'villageCount', 'aboard', 'stranded', 'route', 'trader', 'pirate', 'pirateBase', 'pirateRoute', 'storm', 'find', 'statue', 'trainPassenger', 'trainCargo', 'railPlan', 'outcrop', 'lighthouse', 'forestPost', 'herd', 'cat', 'housecat', 'ghost', 'waypoint', 'cursor', 'wind', 'north', 'scale', 'marina', 'raceCourse'] as const satisfies readonly MarkKind[]
const GROUNDS = ['fog', 'dunes', 'flats', 'badlands', 'green', 'rim', 'rift', 'outcropGround', 'forest', 'islandGreen', 'islandWooded', 'islandRock', 'islandSpires', 'islandMesa'] as const satisfies readonly GroundKind[]
const OPTS = { wind: false, trainPlan: false }
const all = { wind: true, trainPlan: true }

describe('legend data', () => {
  it('has every mark and ground kind exactly once, with unique non-empty labels', () => {
    expect(LEGEND.map((e) => e.id).sort()).toEqual([...MARKS, ...GROUNDS].sort())
    expect(new Set(LEGEND.map((e) => e.label)).size).toBe(LEGEND.length)
    for (const e of LEGEND) expect(e.label.trim().length, e.id).toBeGreaterThan(0)
    expect(LEGEND.filter((e) => (MARKS as readonly string[]).includes(e.id)).every((e) => e.page === 'marks')).toBe(true)
    expect(LEGEND.filter((e) => (GROUNDS as readonly string[]).includes(e.id)).every((e) => e.page === 'ground' && e.rgb)).toBe(true)
  })
  it('nothing is planned any more: the marina row (Q238, "houseboat village") is drawn and shown', () => {
    expect(LEGEND.filter((e) => e.planned).map((e) => e.id)).toEqual([])
    expect(legendRows('on', all).some((e) => e.id === 'marina')).toBe(true)
  })
  it('the wind and train-plan rows depend on their options; off has no rows', () => {
    const ids = (o: typeof OPTS): string[] => legendRows('on', o).map((e) => e.id)
    expect(ids(OPTS)).not.toContain('wind'); expect(ids(OPTS)).not.toContain('railPlan')
    expect(ids({ wind: true, trainPlan: false })).toContain('wind'); expect(ids({ wind: true, trainPlan: false })).not.toContain('railPlan')
    expect(ids({ wind: false, trainPlan: true })).toContain('railPlan')
    expect(legendRows('off', all)).toEqual([])
  })
  it('the legend rows are the marks then the ground colours, together (2026-11-18)', () => {
    const rows = legendRows('on', all), firstGround = rows.findIndex((e) => e.page === 'ground')
    expect(firstGround).toBeGreaterThan(0)
    expect(rows.slice(0, firstGround).every((e) => e.page === 'marks') && rows.slice(firstGround).every((e) => e.page === 'ground')).toBe(true)
    expect(rows.slice(firstGround).map((e) => e.id)).toEqual([...GROUNDS])
    for (const e of rows.slice(firstGround)) expect(e.short && e.short.length <= 13, e.id).toBeTruthy()
  })
  it('the legend key toggles shown <-> hidden', () => {
    expect(nextLegendPage('off')).toBe('on'); expect(nextLegendPage('on')).toBe('off')
  })
  it('the default is auto: hidden on a touch device, shown on desktop / pad; a saved choice is kept on both; junk parses to auto; the OLD saved pages marks / ground decode to on', () => {
    expect(resolveLegend('auto', true)).toBe('off'); expect(resolveLegend('auto', false)).toBe('on')
    for (const p of ['off', 'on'] as const) for (const t of [true, false]) expect(resolveLegend(p, t)).toBe(p)
    expect(parseLegendSetting('auto')).toBe('auto'); expect(parseLegendSetting('on')).toBe('on'); expect(parseLegendSetting('off')).toBe('off')
    expect(parseLegendSetting('marks')).toBe('on'); expect(parseLegendSetting('ground')).toBe('on')
    for (const v of [undefined, null, 3, 'x', {}]) expect(parseLegendSetting(v)).toBe('auto')
  })
  it('every biome and island ground has a ground row whose colour IS the map exports (same reference)', () => {
    const rgbs = new Map(LEGEND.filter((e) => e.rgb).map((e) => [e.rgb, e.id]))
    BIOMES.forEach((_, i) => expect(rgbs.has(BIOME_RGB[i]!), BIOMES[i]).toBe(true))
    for (const [k, c] of Object.entries(ISLAND_RGB)) expect(rgbs.has(c), `island ${k}`).toBe(true)
    for (const c of [FOG_RGB, ROCK_RGB, RIFT_RGB, OUTCROP_RGB, FOREST_RGB]) expect(rgbs.has(c)).toBe(true)
    expect(rgbHex(MARK_RGB.ship)).toBe('rgb(255,230,64)')
  })
})

describe('the legend cannot drift from the maps', () => {
  const fieldsOf = (file: string, iface: string): string[] => {
    const src = readFileSync(new URL(`../src/ui/${file}`, import.meta.url), 'utf8')
    const body = src.slice(src.indexOf(`export interface ${iface} {`)).split('\n}')[0]!
    return [...body.matchAll(/^ {2}([a-zA-Z]+)\??:/gm)].map((m) => m[1]!)
  }
  const ids = new Set<string>(LEGEND.map((e) => e.id))
  for (const [file, iface, kinds] of [['map.ts', 'MapArgs', MAP_ARG_KINDS], ['minimap.ts', 'MinimapArgs', MINIMAP_ARG_KINDS]] as const)
    it(`${iface}: every field is classified and every mark it draws is in the legend`, () => {
      const f = fieldsOf(file, iface)
      expect(f.length).toBeGreaterThan(10)
      expect([...f].sort()).toEqual(Object.keys(kinds).sort())
      for (const v of Object.values(kinds)) if (v !== 'none') for (const k of v) expect(ids.has(k), k).toBe(true)
    })
  it('the minimap has no hex colour literal for a mark (only outline strokes)', () => {
    const src = readFileSync(new URL('../src/ui/minimap.ts', import.meta.url), 'utf8')
    const allowed = new Set(['#000', '#fff', '#1a120a', '#06201a', '#2a1a14', '#2a2418', '#0f2a12'])
    for (const m of src.matchAll(/'(#[0-9a-fA-F]{3,6})'/g)) expect(allowed.has(m[1]!), m[1]).toBe(true)
  })
})

describe('both maps show the same marks (2026-11-15, Pavel asked)', () => {
  const drawn = (kinds: Record<string, MarkKind[] | 'none'>): Set<string> => new Set(Object.values(kinds).flatMap((v) => (v === 'none' ? [] : v)))
  const onMap = drawn(MAP_ARG_KINDS), onMini = drawn(MINIMAP_ARG_KINDS)
  // The ONLY marks one screen draws and the other does not (with the reason). Adding a mark to one map without the other fails here.
  const MAP_ONLY = ['villageCount', 'cursor', 'scale', 'pirateRoute'] // (pirateRoute: the warning band on the routes where pirates were seen, Q376) // names beside the houses, the crosshair, the 200 m bar: a zoomable full-screen map only
  const MINIMAP_ONLY: string[] = [] // (the rim arrows for the ghost and the waypoint are part of those marks, not separate kinds)
  it('the kinds drawn on one screen and not the other are exactly the documented allow-lists', () => {
    expect([...onMap].filter((k) => !onMini.has(k)).sort()).toEqual([...MAP_ONLY].sort())
    expect([...onMini].filter((k) => !onMap.has(k)).sort()).toEqual([...MINIMAP_ONLY].sort())
  })
  it('every legend mark row says `both` unless it is on the allow-list, and a map-only row is on the allow-list', () => {
    for (const e of LEGEND.filter((x) => x.page === 'marks' && !x.planned)) {
      const where = onMap.has(e.id) && onMini.has(e.id) ? 'both' : onMap.has(e.id) ? 'map' : 'minimap'
      expect(e.where, e.id).toBe(where)
    }
  })
})

describe('legend layout (marks and ground colours together, 2026-11-18)', () => {
  const sizes: [number, number][] = [[1920, 1080], [1280, 720], [1024, 600], [800, 330], [844, 390], [667, 375], [568, 320], [390, 844]]
  const layoutAt = (w: number, h: number) => {
    const touch = h < 500, rows = legendRows('on', all), lb = legendLabels(rows)
    const top = legendTop(touch ? touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1).mapClose : undefined)
    return { rows, touch, top, L: legendLayout(w, h, lb.marks, lb.grounds, top) }
  }
  for (const [w, h] of sizes)
    it(`fits at ${w}x${h}`, () => {
      const { rows, touch, L } = layoutAt(w, h), n = rows.length
      expect(L.parts.flat().map((r) => r.i).sort((a, b) => a - b)).toEqual([...Array(n).keys()]) // (every row once)
      expect(L.rect.w).toBeLessThanOrEqual(w * (touch ? LEGEND_MAX_SHARE_SHORT : LEGEND_MAX_SHARE) + 0.5) // (the map keeps the rest)
      expect(L.rect.x + L.rect.w).toBeLessThanOrEqual(w)
      expect(L.rect.y + L.rect.h).toBeLessThanOrEqual(h - (touch ? 40 : 90))
      if (!touch) expect(L.parts.length, 'a desktop screen shows the whole legend at once, no pages').toBe(1)
      for (const part of L.parts) {
        const sorted = [...part].sort((p, q) => p.col - q.col || p.y - q.y)
        sorted.forEach((r, j) => {
          const y = L.rect.y + L.header + r.y, x = L.rect.x + 8 + r.x
          expect(y + r.h).toBeLessThanOrEqual(L.rect.y + L.rect.h - L.foot); expect(x + r.w).toBeLessThanOrEqual(L.rect.x + L.rect.w + 0.5)
          const prev = sorted[j - 1]
          if (prev && prev.col === r.col && !!prev.g === !!r.g) expect(r.y, 'rows do not overlap').toBeGreaterThanOrEqual(prev.y + prev.h - 0.01)
        })
      }
      if (touch) {
        const t = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1)
        for (const r of [t.mapClose, t.waypoint, t.legend]) expect(r.y + r.h <= L.rect.y || r.x + r.w <= L.rect.x || r.x >= L.rect.x + L.rect.w, `${w}x${h}`).toBe(true)
      }
    })
  it('the desktop legend (1280x720, 1024x600) holds the marks AND the ground colours on one page: the ground colours are a compact swatch block under the marks', () => {
    for (const [w, h] of [[1280, 720], [1024, 600]] as const) {
      const { rows, L } = layoutAt(w, h), first = rows.findIndex((e) => e.page === 'ground')
      expect(L.parts.length).toBe(1)
      const slots = L.parts[0]!, grid = slots.filter((s) => s.g)
      expect(slots.length).toBe(rows.length); expect(grid.map((s) => s.i)).toEqual(rows.map((_, i) => i).slice(first))
      expect(L.groundHead).toBeDefined()
      const marksBottom = Math.max(...slots.filter((s) => !s.g).map((s) => s.y + s.h))
      expect(Math.min(...grid.map((s) => s.y))).toBeGreaterThanOrEqual(marksBottom) // (the swatch block sits under the marks)
      expect(L.textSize).toBeGreaterThanOrEqual(11)
    }
  })
  it('legendTop sits below the X button when there is one', () => { expect(legendTop({ x: 0, y: 12, w: 56, h: 56 })).toBe(80); expect(legendTop()).toBe(16) })
  it('a phone that cannot hold it all splits it into parts (marks, then ground colours) covering every row once, in order', () => {
    const opts = { wind: true, trainPlan: true }, rows = legendRows('on', opts), close = touchLayout(800, 330, { top: 0, right: 0, bottom: 0, left: 0 }, 1).mapClose
    const P0 = legendPanel(800, 330, 'on', 0, opts, close)
    expect(P0.parts).toBeGreaterThan(1)
    const seen = Array.from({ length: P0.parts }, (_, p) => legendPanel(800, 330, 'on', p, opts, close).slots.map((sl) => sl.i)).flat()
    expect(seen).toEqual(rows.map((_, i) => i))
  })
  it('the legend key steps through the parts of a phone legend, then hides it; a one-page legend just toggles', () => {
    expect(nextLegendStep('on', 0, 2)).toEqual({ page: 'on', part: 1 })
    expect(nextLegendStep('on', 1, 2)).toEqual({ page: 'off', part: 0 })
    expect(nextLegendStep('on', 0, 1)).toEqual({ page: 'off', part: 0 })
    expect(nextLegendStep('off', 0, 0)).toEqual({ page: 'on', part: 0 })
  })
})
