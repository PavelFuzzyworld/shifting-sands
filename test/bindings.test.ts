import { describe, expect, it } from 'vitest'
import { KEY_CONTROLS, PAD_CONTROLS } from '../src/input/bindings.ts'
import { existsSync } from 'node:fs'
import { GLYPH_IDS, dpadGlyphId, glyphUrls, padGlyphId } from '../src/ui/glyphs.ts'
import { PAD_LAYOUTS, padFamilyOf } from '../src/input/padLayouts.ts'

describe('controls table', () => {
  it('lists every pad slot once, and every glyph it uses exists', () => {
    const slots = PAD_CONTROLS.map((c) => c.slot)
    expect(new Set(slots).size).toBe(slots.length)
    expect(slots.length).toBe(13)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const)
      for (const c of PAD_CONTROLS) expect(GLYPH_IDS, `${f} ${c.slot}`).toContain(padGlyphId(f, c.slot))
    for (const k of KEY_CONTROLS) for (const g of k.glyphs) expect(GLYPH_IDS, g).toContain(g)
  })
  it('keeps at least one planned (dimmed) control of each kind', () => {
    expect(PAD_CONTROLS.some((c) => !c.works)).toBe(true)
    expect(KEY_CONTROLS.some((c) => !c.works)).toBe(true)
  })
  it('has a layout (every control placed inside the picture, L2/R2 just above it) for every family', () => {
    for (const l of Object.values(PAD_LAYOUTS)) {
      for (const c of PAD_CONTROLS) {
        const p = ({ l1: l.l1, r1: l.r1, l2: l.l2, r2: l.r2 } as Record<string, { x: number; y: number }>)[c.slot] ?? (l as unknown as Record<string, { x: number; y: number }>)[c.slot]
        expect(p, c.slot).toBeDefined()
        expect(p!.x).toBeGreaterThan(0)
        if (!['l2', 'r2'].includes(c.slot)) expect(p!.y).toBeGreaterThan(0)
        expect(p!.x).toBeLessThan(l.width)
        expect(p!.y).toBeLessThan(l.height)
      }
      expect(l.l2.y).toBeLessThan(0)
    }
  })
  it('recognises the pad families from Gamepad.id', () => {
    expect(padFamilyOf('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation')
    expect(padFamilyOf('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox')
    expect(padFamilyOf('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo')
    expect(padFamilyOf('something else')).toBe('xbox')
  })
  it('every image the game loads exists under public/assets, including the d-pad arms', () => {
    for (const url of glyphUrls('/')) expect(existsSync(`public${url}`), url).toBe(true)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const)
      for (const d of ['up', 'down', 'left', 'right'] as const) expect(GLYPH_IDS).toContain(dpadGlyphId(f, d))
  })
})
