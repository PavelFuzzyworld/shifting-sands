import { describe, expect, it } from 'vitest'
import { decide } from '../src/input/controlMode.ts'
import { TOUCH_CONTROLS, KEY_CONTROLS, KEY_DEBUG_CONTROLS, PAD_CONTROLS, PAD_DEBUG_CONTROLS } from '../src/input/bindings.ts'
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
    for (const k of [...KEY_CONTROLS, ...KEY_DEBUG_CONTROLS]) for (const g of k.glyphs) expect(GLYPH_IDS, g).toContain(g)
    const dslots = PAD_DEBUG_CONTROLS.map((c) => c.slot)
    expect(new Set(dslots).size).toBe(dslots.length)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const) for (const c of PAD_DEBUG_CONTROLS) expect(GLYPH_IDS).toContain(padGlyphId(f, c.slot))
  })
  it('pins the play rows: R2 throttle, L2 brake, R1 reset camera, L1 debug mode, Triangle panel, Circle rumble, Cross interact, Square planned (no gears, no boost placeholders)', () => {
    const row = (slot: string) => PAD_CONTROLS.find((c) => c.slot === slot)!
    expect(row('r2').label).toMatch(/throttle/i)
    expect(row('l2').label).toMatch(/brake/i)
    expect(row('r1').label).toMatch(/reset camera/i)
    expect(row('l1').label).toMatch(/debug mode/i)
    expect(row('north').label).toMatch(/panel/i)
    expect(row('east').label).toMatch(/rumble/i)
    expect(row('south').works).toBe(true)
    expect(row('south').label).toMatch(/interact/i)
    expect(row('west').works).toBe(false)
    expect(row('west').label).toMatch(/horn/i)
    for (const c of PAD_CONTROLS) expect(c.label, c.slot).not.toMatch(/gear|afterburner|ludicrous/i)
    for (const k of KEY_CONTROLS) expect(k.label).not.toMatch(/gear|afterburner|ludicrous/i)
  })
  it('pins the debug rows: Cross freeze time, Triangle ludicrous speed, D-pad scenes, Square / Circle time, Share info; and L3 is used nowhere', () => {
    const row = (slot: string) => PAD_DEBUG_CONTROLS.find((c) => c.slot === slot)!
    expect(row('south').label).toMatch(/freeze/i)
    expect(row('north').label).toMatch(/ludicrous/i)
    expect(row('dpad').label).toMatch(/scene/i)
    expect(row('west').label).toMatch(/time.*back/i)
    expect(row('east').label).toMatch(/time.*forward/i)
    expect(row('share').label).toMatch(/info/i)
    expect(row('dpad').label).toMatch(/burn/i)
    expect(KEY_DEBUG_CONTROLS.map((k) => k.label).join()).toMatch(/burn/i)
    expect(row('l1').label).toMatch(/debug/i)
    for (const c of [...PAD_CONTROLS, ...PAD_DEBUG_CONTROLS]) expect(c.label).not.toMatch(/\bL3\b/)
    expect(KEY_DEBUG_CONTROLS.map((k) => k.label).join()).toMatch(/Freeze.*Ludicrous.*scene.*Time of day.*info/i)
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

describe('touch controls table', () => {
  it('has a touch route for every Actions field, once each, planned ones marked', () => {
    const actions = Object.keys(decide({ mapOpen: false, held: new Set(), pressed: new Set(), throttle: 0, brake: 0 }))
    const rows = TOUCH_CONTROLS.map((c) => c.action as string).filter((a) => a !== 'tilt' && a !== 'fullscreen')
    expect(new Set(rows).size).toBe(rows.length)
    for (const a of actions) expect(rows, a).toContain(a)
    for (const r of rows) expect(actions, r).toContain(r)
    for (const c of TOUCH_CONTROLS) if (!c.works) expect(c.gesture, c.action).toMatch(/planned: stage 3/) // stage 2 is built: only the debug rows are still planned
    expect(TOUCH_CONTROLS.map((c) => c.action)).toEqual(expect.arrayContaining(['tilt', 'fullscreen']))
  })
})
