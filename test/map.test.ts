import { describe, expect, it } from 'vitest'
import { cellIndex, decodeProgress, deserializeExplored, encodeProgress, exploredCount, isExplored, newExplored, reveal, revealAlong, serializeExplored } from '../src/sim/explored.ts'
import { cellColors, clampView, mapToWorld, newPauseState, openView, panView, scaleOf, togglePause, toggleMap, worldToMap, zoomView } from '../src/sim/mapView.ts'
import { getWorld } from '../src/sim/world.ts'
import { discover, newDiscovery } from '../src/sim/discovery.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { LEGEND_MAX_SHARE, LEGEND_MAX_SHARE_SHORT, legendPanel } from '../src/sim/mapLegend.ts'
import { KEY_CONTROLS, PAD_CONTROLS, mapFooter } from '../src/input/bindings.ts'

describe('explored grid', () => {
  it('reveals the cells whose centre is within the radius, and nothing else', () => {
    const e = newExplored()
    const n = reveal(e, 0, 0, 100)
    expect(n).toBe(exploredCount(e))
    expect(n).toBeGreaterThan(40)
    expect(n).toBeLessThan(Math.PI * (100 / 24) ** 2 * 1.3)
    expect(e.bits[cellIndex(e, 0, 0)]).toBe(1)
    expect(e.bits[cellIndex(e, 60, 60)]).toBe(1)
    expect(e.bits[cellIndex(e, 150, 0)]).toBe(0)
    expect(isExplored(e, -1, 0)).toBe(false)
  })
  it('is idempotent: revealing again at the same spot finds nothing new', () => {
    const e = newExplored()
    reveal(e, 300, -200)
    expect(reveal(e, 300, -200)).toBe(0)
  })
  it('is safe at and beyond the edge of the world', () => {
    const e = newExplored()
    expect(() => reveal(e, 5000, 5000)).not.toThrow()
    expect(exploredCount(e)).toBe(0)
    reveal(e, -768, 768, 100)
    expect(isExplored(e, 0, e.n - 1)).toBe(true)
    expect(cellIndex(e, 800, 0)).toBe(-1)
  })
  it('reveals along a path without gaps', () => {
    const e = newExplored()
    revealAlong(e, [[0, 0], [400, 0]], 50)
    for (let x = 0; x <= 400; x += 12) expect(e.bits[cellIndex(e, x, 0)], `x=${x}`).toBe(1)
  })
  it('serialises and restores exactly', () => {
    const e = newExplored()
    reveal(e, 10, 20); reveal(e, -500, 600, 60)
    const back = deserializeExplored(serializeExplored(e))!
    expect(back.bits).toEqual(e.bits)
    expect(exploredCount(back)).toBe(exploredCount(e))
  })
  it('tolerates garbage: wrong type, length, digits, JSON, other sizes', () => {
    const good = serializeExplored(newExplored())
    for (const bad of [undefined, null, 5, {}, '', 'zz', good.slice(1), good + '0', 'g'.repeat(good.length)]) expect(deserializeExplored(bad)).toBeUndefined()
    for (const bad of [undefined, null, 'not json', '{}', '[]', 'null', '{"v":2,"found":[],"explored":""}', JSON.stringify({ v: 1, found: 'x', explored: good }), JSON.stringify({ v: 1, found: [], explored: 'ab' })])
      expect(decodeProgress(bad as string, 6)).toBeUndefined()
    expect(deserializeExplored(good, TUNING.world.size, 48)).toBeUndefined() // saved with another cell size
  })
  it('round-trips progress and drops village indices that do not exist', () => {
    const e = newExplored()
    reveal(e, 0, 300)
    const p = decodeProgress(encodeProgress({ found: [0, 2, 2, 9, -1, 1.5], explored: e }), 6)!
    expect(p.found).toEqual([0, 2])
    expect(p.explored.bits).toEqual(e.bits)
  })
})

describe('map view', () => {
  const W = 1280, H = 720
  it('world -> map -> world is the identity', () => {
    for (const v of [{ cx: 0, cz: 0, zoom: 1 }, { cx: -300, cz: 210, zoom: 3.3 }]) {
      for (const [x, z] of [[0, 0], [123, -456], [-700, 700]] as const) {
        const [sx, sy] = worldToMap(v, W, H, x, z)
        const [bx, bz] = mapToWorld(v, W, H, sx, sy)
        expect(bx).toBeCloseTo(x, 6)
        expect(bz).toBeCloseTo(z, 6)
      }
    }
  })
  it('puts north (-z) up and east (+x) right, and the view centre in the middle', () => {
    const v = { cx: 50, cz: 80, zoom: 2 }
    expect(worldToMap(v, W, H, 50, 80)).toEqual([W / 2, H / 2])
    expect(worldToMap(v, W, H, 50, 0)[1]).toBeLessThan(H / 2)
    expect(worldToMap(v, W, H, 100, 80)[0]).toBeGreaterThan(W / 2)
  })
  it('zoom 1 fits the whole world on screen; the limits hold; the world stays on screen', () => {
    const v = openView(0, 300, W, H, 1)
    const s = scaleOf(v, W, H)
    expect(TUNING.world.size * s).toBeLessThanOrEqual(H)
    expect(v.cx).toBe(0); expect(v.cz).toBe(0) // more than the world is visible: pinned to the middle
    zoomView(v, W, H, 1000)
    expect(v.zoom).toBe(TUNING.map.zoomMax)
    zoomView(v, W, H, 1e-6)
    expect(v.zoom).toBe(TUNING.map.zoomMin)
    const z = openView(0, 0, W, H, 4)
    panView(z, W, H, 1e6, -1e6)
    const half = TUNING.world.size / 2
    expect(z.cx).toBeLessThanOrEqual(half); expect(z.cz).toBeGreaterThanOrEqual(-half)
    const [sx, sy] = worldToMap(z, W, H, half, -half)
    expect(sx).toBeGreaterThanOrEqual(W - 1); expect(sy).toBeLessThanOrEqual(1) // the world's corner has reached the screen's corner, no further
  })
  it('opens centred on the ship when the zoom allows', () => {
    const v = openView(-200, 100, W, H, 3)
    expect(v.cx).toBeCloseTo(-200); expect(v.cz).toBeCloseTo(100)
    expect(clampView({ ...v }, W, H)).toEqual(v)
  })
  it('colours every cell, cached, dunes-only differing from the biome world', () => {
    const a = cellColors(1), b = cellColors(1)
    expect(b).toBe(a)
    expect(a.rgb.every((x) => x >= 0 && x <= 1)).toBe(true)
    expect(cellColors(1, true)).not.toBe(a)
  })
})

describe('map and pause state', () => {
  it('the map pauses and closing it resumes', () => {
    const s = newPauseState()
    toggleMap(s)
    expect(s).toMatchObject({ map: true, paused: true })
    toggleMap(s)
    expect(s).toMatchObject({ map: false, paused: false })
  })
  it('closing the map returns to a game that was already paused', () => {
    const s = newPauseState()
    togglePause(s)
    toggleMap(s); toggleMap(s)
    expect(s).toMatchObject({ map: false, paused: true })
    togglePause(s)
    expect(s.paused).toBe(false)
  })
  it('Options with the map open closes it and resumes; without it toggles the pause', () => {
    const s = newPauseState()
    toggleMap(s); togglePause(s)
    expect(s).toMatchObject({ map: false, paused: false })
    togglePause(s)
    expect(s.paused).toBe(true)
  })
})

describe('villages on the map', () => {
  it('only the home village is known at the start, others once the ship has been near', () => {
    const w = getWorld(1)
    const centres = w.villages.map((v) => v.village)
    const d = newDiscovery([0])
    const known = (): boolean[] => centres.map((_, i) => d.found.includes(i))
    expect(known()).toEqual(centres.map((_, i) => i === 0))
    discover(d, centres, centres[1]!.cx + 50, centres[1]!.cz)
    expect(known().filter(Boolean).length).toBe(2)
    expect(known()[1]).toBe(true)
  })
})

describe('map controls', () => {
  it('lists the map on a pad row (touchpad) and a key row (M), and the map screen has its own table (Circle closes it)', () => {
    expect(PAD_CONTROLS.some((c) => c.works && /touchpad/i.test(c.label) && /map/i.test(c.label))).toBe(true)
    expect(KEY_CONTROLS.some((k) => k.works && k.glyphs.includes('key_m') && /map/i.test(k.label))).toBe(true)
    expect(mapFooter(true).replace('\n', '   ')).toContain('Circle / touchpad / Share: close   left stick: move cursor   right stick: pan   D-pad up / down: zoom')
    expect(mapFooter(false)).toContain('M / Esc / Backspace: close')
  })
})

describe('the legend never hides the map (Pavel, 2026-11-16; Q370)', () => {
  const H = 720, half = TUNING.world.size / 2
  it('the map is laid out in the width left of the legend: at any zoom and pan, no part of the world is drawn past it, and zoomed out the whole world fits there', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [800, 330], [844, 390]] as const) {
      const P = legendPanel(w, h, 'on', 0, { wind: true, trainPlan: true })
      expect(P.mapW).toBeLessThan(w); expect(P.mapW).toBeGreaterThanOrEqual(w * (1 - (h < 500 ? LEGEND_MAX_SHARE_SHORT : LEGEND_MAX_SHARE)) - 1)
      expect(P.mapW).toBeLessThanOrEqual(P.L!.rect.x)
      for (const zoom of [1, 2, 4]) {
        const v = clampView({ cx: 1e9, cz: 0, zoom }, P.mapW, h)
        const [east] = worldToMap(v, P.mapW, h, half, 0)
        expect(east, `${w}x${h} zoom ${zoom}`).toBeLessThanOrEqual(P.mapW + 0.5) // (the east edge can be brought into view)
        const [west] = worldToMap(clampView({ cx: -1e9, cz: 0, zoom }, P.mapW, h), P.mapW, h, -half, 0)
        expect(west, `${w}x${h} zoom ${zoom}`).toBeGreaterThanOrEqual(-0.5)
      }
      const whole = openView(0, 0, P.mapW, h, 1), [e0, n0] = worldToMap(whole, P.mapW, h, -half, -half), [e1, n1] = worldToMap(whole, P.mapW, h, half, half)
      expect(e0).toBeGreaterThanOrEqual(0); expect(e1).toBeLessThanOrEqual(P.mapW); expect(n0).toBeGreaterThanOrEqual(0); expect(n1).toBeLessThanOrEqual(h)
    }
    expect(legendPanel(1280, H, 'off', 0, { wind: false, trainPlan: false }).mapW).toBe(1280)
  })
})
