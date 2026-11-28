// Q741 (Pavel 2026-11-28): the storm on the map and minimap: no heading triangle in its middle; a stronger storm is darker (toward a deep brown) and less see-through.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STORM_FILL_ALPHA, stormMarkStyle } from '../src/sim/mapLegend.ts'
import { newStorms, spawnStormOnTop, stormMarks, withRegion } from '../src/sim/storms.ts'
import { TIER_ORDER } from '../src/sim/stormTiers.ts'

const rgba = (s: string): number[] => (s.match(/[\d.]+/g) ?? []).map(Number)
const lum = (s: string): number => { const [r, g, b] = rgba(s); return 0.3 * r! + 0.59 * g! + 0.11 * b! }

describe('Q741 storm marks by severity', () => {
  it('each tier is darker and more solid than the one below it', () => {
    for (let i = 1; i < 4; i++) {
      const lo = stormMarkStyle(i - 1), hi = stormMarkStyle(i)
      expect(lum(hi.fill)).toBeLessThan(lum(lo.fill))
      expect(lum(hi.edge)).toBeLessThan(lum(lo.edge))
      expect(rgba(hi.fill)[3]!).toBeGreaterThan(rgba(lo.fill)[3]!)
    }
    expect(STORM_FILL_ALPHA[3]).toBeGreaterThanOrEqual(0.75) // a Fury is mostly solid
    expect(stormMarkStyle(9)).toBe(stormMarkStyle(3)); expect(stormMarkStyle(-1)).toBe(stormMarkStyle(0))
  })
  it('stormMarks carries the tier as the severity; the perpetual storm is drawn as a Haboob', () => {
    TIER_ORDER.forEach((tier, i) => {
      const st = newStorms(5)
      spawnStormOnTop(st, 0, 0, { dx: 1, dz: 0 }, tier)
      expect(stormMarks(st, 0, 0, 0)[0]!.sev).toBe(i)
    })
    const st = withRegion(newStorms(1), 1)
    const r = st.region!
    expect(r).toBeDefined()
    const m = stormMarks(st, r.polygon[0]![0], r.polygon[0]![1], 0)
    expect(m.length).toBe(1); expect(m[0]!.sev).toBe(2)
  })
  it('the maps draw no heading arrow on a storm, colour it by severity, and draw it UNDER the marks', () => {
    for (const [f, start, mark] of [['src/ui/map.ts', 'for (const st of a.storms', 'drawVillageIcon('], ['src/ui/minimap.ts', 'if (a.storms?.length)', 'house(ctx']] as const) {
      const src = readFileSync(f, 'utf8'), i = src.indexOf(start), block = src.slice(i, src.indexOf('\n  }\n', i))
      expect(i).toBeGreaterThan(0)
      expect(block).toContain('stormMarkStyle(st.sev)')
      expect(block).not.toMatch(/rrow\(/)
      expect(i).toBeLessThan(src.indexOf(mark)) // the fill first, every mark on top
    }
  })
  it('the compass strip shows one storm blob, the legend two', () => {
    expect(readFileSync('src/ui/compass.ts', 'utf8')).toMatch(/case 'storm': drawStormSymbol\(x, y, k, 1\)/)
  })
})
