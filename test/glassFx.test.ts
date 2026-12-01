import { describe, expect, it } from 'vitest'
import { focusTarget, glassFxValues, newGlassFx, stepGlassFx, swayAt } from '../src/sim/glassFx.ts'
import { unpackDepth } from '../src/render/centreDepth.ts'
import { TUNING } from '../src/sim/tuning.ts'

const K = TUNING.spyglass.fx
const run = (f: ReturnType<typeof newGlassFx>, secs: number, i: Parameters<typeof stepGlassFx>[2]) => { for (let n = 0; n < secs * 60; n++) stepGlassFx(f, 1 / 60, i) }

describe('Q814 the hand-held sway', () => {
  it('stays inside its amplitude, for any time', () => {
    for (let t = 0; t < 600; t += 0.37) { const s = swayAt(t, 0.01); expect(Math.abs(s.x)).toBeLessThanOrEqual(0.01 + 1e-12); expect(Math.abs(s.y)).toBeLessThanOrEqual(0.01 + 1e-12) }
  })
  it('is smooth: a frame never moves it more than a sliver of its amplitude, and it really moves', () => {
    let prev = swayAt(0, 1), lo = 0, hi = 0
    for (let n = 1; n < 60 * 120; n++) { const s = swayAt(n / 60, 1); expect(Math.hypot(s.x - prev.x, s.y - prev.y)).toBeLessThan(0.08); lo = Math.min(lo, s.x); hi = Math.max(hi, s.x); prev = s }
    expect(hi - lo).toBeGreaterThan(1) // (it covers most of its box over two minutes)
  })
  it('is zero at zero amplitude; the default is a tiny part of the screen', () => {
    expect(Math.abs(swayAt(3, 0).x) + Math.abs(swayAt(3, 0).y)).toBe(0)
    expect(K.sway.amp).toBeLessThanOrEqual(0.006)
  })
  it('settles while the view rests and to nothing for a photo; turning brings it back', () => {
    const f = newGlassFx(); run(f, 3, { on: true, moving: true, hold: false, target: 100 })
    expect(f.steady).toBeCloseTo(1, 1)
    run(f, 3, { on: true, moving: false, hold: false, target: 100 }); expect(f.steady).toBeCloseTo(K.sway.still, 1)
    run(f, 3, { on: true, moving: false, hold: true, target: 100 }); expect(f.steady).toBeLessThan(0.01)
    run(f, 3, { on: true, moving: true, hold: false, target: 100 }); expect(f.steady).toBeGreaterThan(0.95)
  })
  it('the numbers are zero for the Rumble row at 0 % (swayScale 0) and scale with it; the hold gives zero sway', () => {
    const f = newGlassFx(); run(f, 3, { on: true, moving: true, hold: false, target: 100 })
    const full = glassFxValues(f, 3, 720, 1)!, off = glassFxValues(f, 3, 720, 0)!, half = glassFxValues(f, 3, 720, 0.5)!
    expect(Math.abs(off.swayX)).toBe(0); expect(Math.abs(off.swayY)).toBe(0)
    expect(Math.abs(half.swayX)).toBeCloseTo(Math.abs(full.swayX) / 2, 9)
    expect(off.blur).toBeGreaterThan(0) // (the focus effect is not a motion: it stays)
    run(f, 3, { on: true, moving: false, hold: true, target: 100 })
    const held = glassFxValues(f, 3, 720, 1)!; expect(Math.abs(held.swayX)).toBeLessThan(1e-3)
  })
})

describe('Q815 the depth of field', () => {
  it('the focus target is the depth read under the crosshair, in range; sky = far; no reading = keep what it was', () => {
    expect(focusTarget({ dist: 80, sky: false })).toBe(80)
    expect(focusTarget({ dist: 1, sky: false })).toBe(K.dof.near); expect(focusTarget({ dist: 5000, sky: false })).toBe(K.dof.far)
    expect(focusTarget({ dist: 0, sky: true })).toBe(K.dof.far); expect(focusTarget({ dist: 300, sky: true })).toBe(K.dof.far)
    expect(focusTarget({ dist: NaN, sky: false })).toBe(K.dof.far)
    expect(focusTarget(undefined, 120)).toBe(120); expect(focusTarget(undefined)).toBe(K.dof.far)
  })
  it('the depth bytes unpack to metres (16 bits over 1024 m) and the sky flag', () => {
    expect(unpackDepth([0, 0, 0, 255]).dist).toBe(0)
    expect(unpackDepth([255, 255, 0, 255]).dist).toBeCloseTo(1024, 6)
    expect(unpackDepth([0x18, 0xff, 0, 255]).dist).toBeCloseTo(100, 0)
    expect(unpackDepth([10, 20, 255, 255])).toEqual({ dist: 0, sky: true })
  })
  it('the first focus snaps; later ones ease monotonically toward the target without overshoot (in the log of the distance)', () => {
    const f = newGlassFx(); stepGlassFx(f, 1 / 60, { on: true, moving: false, hold: false, target: 50 }); expect(f.focus).toBe(50)
    let prev = f.focus!
    for (let n = 0; n < 600; n++) { stepGlassFx(f, 1 / 60, { on: true, moving: false, hold: false, target: 800 }); expect(f.focus!).toBeGreaterThanOrEqual(prev); expect(f.focus!).toBeLessThanOrEqual(800 + 1e-9); prev = f.focus! }
    expect(f.focus!).toBeCloseTo(800, 0)
    stepGlassFx(f, 1 / 60, { on: true, moving: false, hold: false, target: 20 }); expect(f.focus!).toBeLessThan(800); expect(f.focus!).toBeGreaterThan(400) // (a step is a small part of the way)
  })
  it('the band widens with the distance; the blur grows with the zoom, is capped and scales with the canvas height', () => {
    const at = (focus: number, zoom: number, h = 720) => { const f = newGlassFx(); run(f, 2, { on: true, moving: false, hold: false, target: focus }); return glassFxValues(f, zoom, h, 1)! }
    expect(at(600, 3).range).toBeGreaterThan(at(60, 3).range)
    expect(at(60, 3).range).toBeGreaterThanOrEqual(K.dof.rangeMin)
    expect(at(100, 8).blur).toBeGreaterThan(at(100, 2).blur)
    expect(at(100, 8).blur).toBeLessThanOrEqual(K.dof.blurMax + 1e-9)
    expect(at(100, 3, 1440).blur).toBeCloseTo(2 * at(100, 3, 720).blur, 6)
    expect(at(100, 8, 8000).blur).toBeLessThanOrEqual(32)
  })
})

describe('Q814 / Q815 off when the glass is closed', () => {
  it('a fresh state gives nothing; opening fades in; closing fades out fast and forgets the focus', () => {
    const f = newGlassFx(); expect(glassFxValues(f, 3, 720, 1)).toBeUndefined()
    stepGlassFx(f, 1 / 60, { on: true, moving: false, hold: false, target: 100 })
    const early = glassFxValues(f, 3, 720, 1)!; run(f, 1, { on: true, moving: true, hold: false, target: 100 }); const late = glassFxValues(f, 3, 720, 1)!
    expect(late.blur).toBeGreaterThan(early.blur)
    run(f, K.fadeOut + 0.05, { on: false, moving: false, hold: false, target: 100 })
    expect(glassFxValues(f, 3, 720, 1)).toBeUndefined(); expect(f.focus).toBeUndefined()
  })
})
