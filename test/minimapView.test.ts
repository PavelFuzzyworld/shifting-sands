import { describe, expect, it } from 'vitest'
import { DEFAULT_MINIMAP_MODE, ghostMarkStrength, insideDisc, desktopMinimapRect, miniToWorld, needsSnapshot, nextMinimapMode, nextTapMode, parseMinimapMode, positionLines, rangeOf, rimPoint, rotationOf, stepMinimapMode, worldToMini, type SnapshotKey } from '../src/sim/minimapView.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('minimap maths', () => {
  it('heading up: the ship\'s forward vector lands straight up on the disc, whatever the heading; north up leaves the world as it is', () => {
    for (const h of [0, 0.7, 1.6, Math.PI, -2.4, 5]) {
      const f: [number, number] = [-Math.sin(h), -Math.cos(h)], R = 100, range = 300
      const [mx, my] = worldToMini(10 + f[0] * 50, 20 + f[1] * 50, 10, 20, rotationOf(h, false), R, range)
      expect(mx, `heading ${h}`).toBeCloseTo(0, 9)
      expect(my, `heading ${h}`).toBeCloseTo(-50 * R / range, 9) // up = negative screen y
      const [nx, ny] = worldToMini(10 + f[0] * 50, 20 + f[1] * 50, 10, 20, rotationOf(h, true), R, range)
      expect([nx, ny][0]).toBeCloseTo(f[0] * 50 * R / range, 9) // north up: just the scaled offset
      expect(ny).toBeCloseTo(f[1] * 50 * R / range, 9)
    }
    expect(rotationOf(1.2, true)).toBe(0)
    expect(rotationOf(1.2, false)).toBe(1.2)
  })
  it('world <-> disc round trip, at any rotation', () => {
    for (const theta of [0, 0.9, -2, 4]) {
      const [mx, my] = worldToMini(123, -45, 80, 10, theta, 90, 600)
      const [x, z] = miniToWorld(mx, my, 80, 10, theta, 90, 600)
      expect(x).toBeCloseTo(123, 9)
      expect(z).toBeCloseTo(-45, 9)
    }
  })
  it('a point at the range lands on the rim; the centre is the player', () => {
    const [mx, my] = worldToMini(300 * Math.cos(0.4), 300 * Math.sin(0.4), 0, 0, 1.1, 70, 300)
    expect(Math.hypot(mx, my)).toBeCloseTo(70, 9)
    expect(worldToMini(5, 6, 5, 6, 2, 70, 300)).toEqual([0, 0].map((v) => expect.closeTo(v, 9)))
  })
  it('N sits where north (-z) lands after the rotation: straight up north-up, and follows the heading otherwise', () => {
    const [x0, y0] = rimPoint(200, 300, 50, 0)
    expect(x0).toBeCloseTo(200, 9); expect(y0).toBeCloseTo(250, 9)
    for (const h of [0.5, 2, -1]) {
      const [mx, my] = worldToMini(0, -1000, 0, 0, h, 50, 1000), [x, y] = rimPoint(0, 0, 50, h)
      expect(x).toBeCloseTo(mx, 9); expect(y).toBeCloseTo(my, 9)
    }
  })
  it('the ranges are 150 / 300 / 600 m and off is 0', () => {
    expect([rangeOf('near'), rangeOf('mid'), rangeOf('far'), rangeOf('off')]).toEqual([150, 300, 600, 0])
  })
  it('pad / key cycle: near, mid, far, off, near; a tap never reaches off; the menu steps off, near, mid, far and wraps', () => {
    expect(['near', 'mid', 'far', 'off', 'near'].map((_, i, a) => (i ? nextMinimapMode(a[i - 1] as never) : 'near'))).toEqual(['near', 'mid', 'far', 'off', 'near'])
    expect(nextTapMode('near')).toBe('mid'); expect(nextTapMode('mid')).toBe('far'); expect(nextTapMode('far')).toBe('near'); expect(nextTapMode('off')).toBe('near')
    expect(stepMinimapMode('off', 1)).toBe('near'); expect(stepMinimapMode('far', 1)).toBe('off'); expect(stepMinimapMode('off', -1)).toBe('far'); expect(stepMinimapMode('mid', -1)).toBe('near')
  })
  it('parses the four words, anything else is the default (mid)', () => {
    expect(DEFAULT_MINIMAP_MODE).toBe('mid')
    expect(parseMinimapMode('near')).toBe('near'); expect(parseMinimapMode('off')).toBe('off')
    expect(parseMinimapMode('big')).toBe('mid'); expect(parseMinimapMode(undefined)).toBe('mid'); expect(parseMinimapMode(3)).toBe('mid')
  })
  it('Q328: the desktop disc is at the top left, radius 0.13 H up to 100 x k (150 at 1080 p), at least 70; with the debug text on it is at the top right', () => {
    const d = desktopMinimapRect(1280, 720)
    expect(d.r).toBeCloseTo(93.6, 9); expect(d.cx).toBeCloseTo(16 + 93.6, 9); expect(d.cy).toBeCloseTo(16 + 93.6, 9)
    expect(desktopMinimapRect(800, 300).r).toBe(70)
    expect(desktopMinimapRect(1920, 1080).r).toBeCloseTo(140.4, 9)
    expect(desktopMinimapRect(2560, 1440).r).toBe(150)
    expect(d.cx - d.r).toBeGreaterThanOrEqual(16) // inside the corner
    expect(d.cy - d.r).toBeGreaterThanOrEqual(16)
    const g = desktopMinimapRect(1280, 720, true)
    expect(g.cx + g.r).toBeLessThanOrEqual(1280 - 16)
  })
})

describe('minimap snapshot rule', () => {
  const k = (o: Partial<SnapshotKey> = {}): SnapshotKey => ({ range: 300, fog: 1, found: 1, x: 0, z: 0, t: 0, ...o })
  const dt = 1 / TUNING.minimap.refreshHz
  it('draws the first one; a new range or a found village at once; the rest at most refreshHz times a second', () => {
    expect(needsSnapshot(undefined, k())).toBe(true)
    expect(needsSnapshot(k(), k({ range: 600, t: 0.001 }))).toBe(true)
    expect(needsSnapshot(k(), k({ found: 2, t: 0.001 }))).toBe(true)
    expect(needsSnapshot(k(), k({ fog: 2, t: dt * 0.5 }))).toBe(false) // new cells, but too soon
    expect(needsSnapshot(k(), k({ x: 100, t: dt * 0.5 }))).toBe(false) // moved far, too soon
  })
  it('after the interval: new fog redraws; the ship moving more than 0.15 R does; standing still does not', () => {
    expect(needsSnapshot(k(), k({ fog: 2, t: dt * 1.1 }))).toBe(true)
    expect(needsSnapshot(k(), k({ x: 0.15 * 300 + 1, t: dt * 1.1 }))).toBe(true)
    expect(needsSnapshot(k(), k({ x: 0.15 * 300 - 1, t: dt * 1.1 }))).toBe(false)
    expect(needsSnapshot(k(), k({ t: 5 }))).toBe(false)
    expect(needsSnapshot(k({ range: 150 }), k({ range: 150, x: 0.15 * 150 + 1, t: dt * 1.1 }))).toBe(true) // the distance scales with the range
  })
})

describe('position readout (Q275)', () => {
  it('rounds to whole metres, x east and z south, and names the seed', () => {
    expect(positionLines(-194.7, 163.6, 32)).toEqual(['E 573  N 604', 'seed 32']) // (east / north of the south-west corner, Pavel 2026-11-18: positive only)
    expect(positionLines(0.2, -0.4, 1)).toEqual(['E 768  N 768', 'seed 1'])
    expect(positionLines(-768, 768, 1)[0]).toBe('E 0  N 0')
    expect(positionLines(768, -768, 1)[0]).toBe('E 1536  N 1536')
  })
})

describe('insideDisc (stranded marks)', () => {
  it('keeps points inside the disc and drops those near or beyond the rim', () => {
    expect(insideDisc(0, 0, 60)).toBe(true)
    expect(insideDisc(30, 40, 60)).toBe(true)
    expect(insideDisc(51, 0, 60)).toBe(true)
    expect(insideDisc(52, 0, 60)).toBe(false)
    expect(insideDisc(100, 100, 60)).toBe(false)
  })
})

describe('the ghost mark', () => {
  it('follows the ghost alpha: none when invisible, full at the top alpha, in proportion between', () => {
    expect(ghostMarkStrength(0)).toBe(0)
    expect(ghostMarkStrength(0.002)).toBe(0)
    expect(ghostMarkStrength(TUNING.ghost.alpha)).toBe(1)
    expect(ghostMarkStrength(TUNING.ghost.alpha / 2)).toBeCloseTo(0.5, 6)
    expect(ghostMarkStrength(TUNING.ghost.alpha * 2)).toBe(1)
  })
})
