import { describe, expect, it } from 'vitest'
import { COMPASS_KEYS, compassRange, compassTicks, distanceAlpha, edgeAlpha, markScale, relBearing, stripMarks, stripOptions, stripX, type CompassPoint } from '../src/sim/compassStrip.ts'
import { raceArrowDir } from '../src/sim/raceFlow.ts'
import { TUNING } from '../src/sim/tuning.ts'

// Q717 (Pavel 2026-11-27): the compass strip's pure rules. North = -z, east = +x; the strip follows the camera yaw, positive = right of the middle of the screen.
const H = Math.PI / 2
describe('relBearing', () => {
  it('yaw 0 (looking north): north is ahead, east is right, west is left, south is behind', () => {
    expect(relBearing(0, -10, 0)).toBeCloseTo(0, 9)
    expect(relBearing(10, 0, 0)).toBeCloseTo(H, 9)
    expect(relBearing(-10, 0, 0)).toBeCloseTo(-H, 9)
    expect(Math.abs(relBearing(0, 10, 0))).toBeCloseTo(Math.PI, 9)
  })
  it('looking east (forward(yaw) = (-sin, -cos) = +x at yaw -pi/2): east is ahead, north is to the left', () => {
    expect(relBearing(10, 0, -H)).toBeCloseTo(0, 9)
    expect(relBearing(0, -10, -H)).toBeCloseTo(-H, 9)
    expect(relBearing(0, 10, -H)).toBeCloseTo(H, 9)
  })
  it('agrees in sign with the race arrow (screen x of raceArrowDir) for any yaw and offset', () => {
    let seed = 7
    const rnd = (): number => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
    for (let i = 0; i < 300; i++) {
      const yaw = (rnd() - 0.5) * 12, dx = (rnd() - 0.5) * 400, dz = (rnd() - 0.5) * 400
      const a = raceArrowDir(0, 0, dx, dz, yaw)!, rel = relBearing(dx, dz, yaw)
      if (Math.abs(a.x) < 1e-6) continue
      expect(Math.sign(rel), `${yaw} ${dx} ${dz}`).toBe(Math.sign(a.x))
      expect(Math.abs(rel)).toBeCloseTo(Math.atan2(Math.abs(a.x), -a.y), 6) // (the same angle from straight ahead)
    }
  })
})
describe('stripX and edgeAlpha', () => {
  const r = { x: 100, y: 0, w: 400, h: 30 }
  it('the middle of the strip is bearing 0, the ends are +-halfSpan, outside is undefined', () => {
    expect(stripX(0, H, r)).toBe(300); expect(stripX(-H, H, r)).toBeCloseTo(100, 9); expect(stripX(H, H, r)).toBeCloseTo(500, 9); expect(stripX(H / 2, H, r)).toBeCloseTo(400, 9)
    expect(stripX(H + 0.01, H, r)).toBeUndefined(); expect(stripX(-3, H, r)).toBeUndefined()
  })
  it('1 in the inner part, falling to 0 over the outer share, 0 outside', () => {
    expect(edgeAlpha(0, H, 0.15)).toBe(1); expect(edgeAlpha(H * 0.85, H, 0.15)).toBe(1)
    expect(edgeAlpha(H * 0.925, H, 0.15)).toBeCloseTo(0.5, 9); expect(edgeAlpha(-H * 0.925, H, 0.15)).toBeCloseTo(0.5, 9)
    expect(edgeAlpha(H, H, 0.15)).toBe(0); expect(edgeAlpha(2, H, 0.15)).toBe(0)
  })
})
describe('compassTicks', () => {
  it('yaw 0: N in the middle, E at +90 deg (the right end), W at -90 deg; S and the back half are out of the span', () => {
    const t = compassTicks(0, H, TUNING.compass.minorStep), key = (k: string) => t.find((x) => x.key === k)
    expect(key('n')!.rel).toBeCloseTo(0, 9); expect(key('e')!.rel).toBeCloseTo(H, 9); expect(key('w')!.rel).toBeCloseTo(-H, 9)
    expect(key('s')).toBeUndefined(); expect(key('se')).toBeUndefined()
    expect(key('ne')!.rel).toBeCloseTo(Math.PI / 4, 9); expect(key('nw')!.rel).toBeCloseTo(-Math.PI / 4, 9)
    expect(key('n')!.major).toBe(true); expect(key('ne')!.major).toBe(false)
  })
  it('a tick every 15 deg inside the span (13 across 180 deg: the four-point letters and the diagonals are among them, none twice)', () => {
    const t = compassTicks(0, H, Math.PI / 12)
    expect(t).toHaveLength(13)
    const rels = t.map((x) => x.rel)
    expect(rels).toEqual([...rels].sort((a, b) => a - b))
    for (let i = 1; i < rels.length; i++) expect(rels[i]! - rels[i - 1]!).toBeCloseTo(Math.PI / 12, 6)
  })
  it('turns with the camera: looking east puts E in the middle and N on the left', () => {
    const t = compassTicks(-H, H, Math.PI / 12), key = (k: string) => t.find((x) => x.key === k)
    expect(key('e')!.rel).toBeCloseTo(0, 9); expect(key('n')!.rel).toBeCloseTo(-H, 9); expect(key('s')!.rel).toBeCloseTo(H, 9)
  })
  it('every compass point shows exactly once on a full circle', () => {
    for (let yaw = 0; yaw < 2 * Math.PI; yaw += H) {
      const keys = compassTicks(yaw, Math.PI, Math.PI / 12).filter((x) => x.key).map((x) => x.key!) // (a list, not a Set: a duplicate would show)
      expect([...keys].sort()).toEqual([...COMPASS_KEYS].sort())
    }
  })
})
describe('distance rules', () => {
  it('distanceAlpha: full up to 60 % of the range, falling to 0 at the range, 1 without a range', () => {
    expect(distanceAlpha(10, 500, 0.4)).toBe(1); expect(distanceAlpha(300, 500, 0.4)).toBe(1)
    expect(distanceAlpha(400, 500, 0.4)).toBeCloseTo(0.5, 9); expect(distanceAlpha(500, 500, 0.4)).toBe(0); expect(distanceAlpha(900, 500, 0.4)).toBe(0)
    expect(distanceAlpha(99999, undefined, 0.4)).toBe(1)
  })
  it('markScale: 1 close, farScale at the range, 1 without a range', () => {
    expect(markScale(0, 500, 0.7)).toBe(1); expect(markScale(250, 500, 0.7)).toBeCloseTo(0.85, 9); expect(markScale(500, 500, 0.7)).toBeCloseTo(0.7, 9); expect(markScale(900, 500, 0.7)).toBeCloseTo(0.7, 9)
    expect(markScale(5000, undefined, 0.7)).toBe(1)
  })
  it('ranges: both train kinds share one, pirates / ghosts / storms / goals have none', () => {
    expect(compassRange('trainPassenger')).toBe(compassRange('trainCargo')); expect(compassRange('trainCargo')).toBe(600)
    expect(compassRange('village')).toBe(900); expect(compassRange('find')).toBe(250)
    for (const k of ['pirate', 'ghost', 'storm', 'waypoint', 'raceGate'] as const) expect(compassRange(k), k).toBeUndefined()
  })
})
describe('stripMarks', () => {
  const o = stripOptions()
  const at = (kind: CompassPoint['kind'], dx: number, dz: number, extra: Partial<CompassPoint> = {}): CompassPoint => ({ kind, x: 1000 + dx, z: 1000 + dz, ...extra })
  const run = (pts: CompassPoint[], yaw = 0) => stripMarks(pts, 1000, 1000, yaw, o)
  it('a mark ahead shows in the middle at full strength; one beyond its range or under the ship is dropped', () => {
    const m = run([at('village', 0, -100)])
    expect(m).toHaveLength(1); expect(m[0]!.rel).toBeCloseTo(0, 9); expect(m[0]!.alpha).toBe(1); expect(m[0]!.scale).toBeCloseTo(1 - 0.3 * (100 / 900), 9); expect(m[0]!.pinned).toBe(false); expect(m[0]!.dist).toBeCloseTo(100, 9)
    expect(run([at('village', 0, -950)])).toHaveLength(0)
    expect(run([at('village', 0, -14)])).toHaveLength(0)
    expect(run([at('village', 0, -16)])).toHaveLength(1)
  })
  it('a mark behind or beside (outside +-90 deg) is dropped, never pinned (only goals pin)', () => {
    expect(run([at('lighthouse', 0, 100), at('lighthouse', 100, 1)])).toHaveLength(0)
    expect(run([at('pirate', 0, 100)])).toHaveLength(0)
  })
  it('the waypoint and the race gate are pinned to the nearer edge at 0.6 when outside, at any distance', () => {
    const m = run([at('waypoint', -5000, 3000), at('raceGate', 400, 50)])
    const w = m.find((x) => x.kind === 'waypoint')!, g = m.find((x) => x.kind === 'raceGate')!
    expect(w.pinned).toBe(true); expect(w.rel).toBeCloseTo(-H, 9); expect(w.alpha).toBeCloseTo(0.6, 9)
    expect(g.pinned).toBe(true); expect(g.rel).toBeCloseTo(H, 9); expect(g.alpha).toBeCloseTo(0.6, 9)
  })
  it('a goal inside the span is not pinned, full strength in the middle and never below the pinned alpha near the edge', () => {
    const mid = { ...run([at('waypoint', 0, -3000)])[0]! }, edge = { ...run([at('waypoint', 1000, -1)])[0]! } // (almost exactly east: rel just under 90 deg)
    expect(mid.pinned).toBe(false); expect(mid.alpha).toBe(1)
    expect(edge.alpha).toBeGreaterThanOrEqual(0.6 - 1e-9)
  })
  it('alpha = source x distance x edge: a fading pirate and a far mark near the strip edge', () => {
    const m = run([at('pirate', 0, -200, { alpha: 0.5 })])[0]!
    expect(m.alpha).toBeCloseTo(0.5, 9); expect(m.scale).toBe(1)
    const far = run([at('trader', 0, -320)])[0]! // 320 of 400: 20 % into the last 40 %... (0.8 of the range: alpha = (400-320)/(400-240))
    expect(far.alpha).toBeCloseTo(0.5, 9)
    const edge = run([at('village', 100 * Math.sin(H * 0.925), -100 * Math.cos(H * 0.925))])[0]!
    expect(edge.alpha).toBeCloseTo(0.5, 6)
  })
  it('follows the camera: the same village ahead at yaw 0 is to the right when the camera looks north-west', () => {
    expect(run([at('village', 0, -100)], 0)[0]!.rel).toBeCloseTo(0, 9)
    const looking = Math.PI / 4 // forward(yaw) = (-sin, -cos): north-west
    expect(run([at('village', 0, -100)], looking)[0]!.rel).toBeCloseTo(Math.PI / 4, 9)
  })
  it('sorted far to near (the near ones are drawn last, on top); the heading rides along', () => {
    const m = run([at('village', 0, -100), at('trader', 20, -300, { heading: 1.5 }), at('find', 0, -30)])
    expect(m.map((x) => x.kind)).toEqual(['trader', 'village', 'find']); expect(m[0]!.heading).toBe(1.5); expect(m[1]!.heading).toBeUndefined()
  })
})
