// Q497: the fight's geometry (src/sim/fightGeometry.ts): bearings, arcs, aspect, the side that faces the shooter, the range factor and the named position.
import { describe, expect, it } from 'vitest'
import { forward, right } from '../src/sim/axes.ts'
import { aspectOf, broadside, cannonZone, inCannonZone, zoneCheck, facingSide, geoOf, positionId, rangeFactor, relBearing, sideToward, wrapAngle } from '../src/sim/fightGeometry.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { weaponDef } from '../src/sim/weapons.ts'

/** The point `a` m ahead and `s` m to the starboard of a pose. */
const at = (p: { x: number; z: number; heading: number }, a: number, s: number) => { const [fx, fz] = forward(p.heading), [rx, rz] = right(p.heading); return { x: p.x + fx * a + rx * s, z: p.z + fz * a + rz * s } }

describe.each([0, Math.PI / 3, -2])('bearings at heading %f', (h) => {
  const me = { x: 10, z: -5, heading: h }
  it('0 ahead, +PI/2 starboard, -PI/2 port, PI astern', () => {
    expect(relBearing(me, at(me, 20, 0))).toBeCloseTo(0, 6)
    expect(relBearing(me, at(me, 0, 20))).toBeCloseTo(Math.PI / 2, 6)
    expect(relBearing(me, at(me, 0, -20))).toBeCloseTo(-Math.PI / 2, 6)
    expect(Math.abs(relBearing(me, at(me, -20, 0)))).toBeCloseTo(Math.PI, 6)
  })
  it('the side that faces the target (only the look of the shot): starboard for a target to starboard, port to port; broadside is 1 abeam and 0 dead ahead or astern, smooth between', () => {
    expect(sideToward(me, at(me, 0, 30))).toBe('starboard'); expect(sideToward(me, at(me, 0, -30))).toBe('port'); expect(sideToward(me, at(me, 30, 5))).toBe('starboard')
    expect(broadside(relBearing(me, at(me, 0, 30)))).toBeCloseTo(1, 9); expect(broadside(relBearing(me, at(me, 30, 0)))).toBeCloseTo(0, 9); expect(broadside(relBearing(me, at(me, -30, 0)))).toBeCloseTo(0, 6)
    let prev = 0
    for (let a = 0; a <= Math.PI / 2; a += 0.05) { const v = broadside(a); expect(v).toBeGreaterThanOrEqual(prev - 1e-12); prev = v } // (smooth and monotonic from dead ahead to abeam: no hard arc)
  })
})

describe('the cannon zone (one place for the limits)', () => {
  it('cannonZone gives the numbers (TUNING.battle.cannon): range 90 m, 30 deg off the bow and off the stern', () => {
    const z = cannonZone(); expect(z.range).toBe(90); expect(z.minOffBow).toBeCloseTo(0.52, 9); expect(z.minOffStern).toBeCloseTo(0.52, 9); expect(cannonZone('ship')).toEqual(z)
    const was = TUNING.battle.cannon.max; TUNING.battle.cannon.max = 120; try { expect(cannonZone().range).toBe(120) } finally { TUNING.battle.cannon.max = was }
  })
  it('zoneCheck: range first, then the bow limit, then the stern limit; abeam at 90 m is in, at 91 out; either side', () => {
    expect(zoneCheck(50, Math.PI / 2)).toEqual({ ok: true }); expect(zoneCheck(90, -Math.PI / 2).ok).toBe(true); expect(zoneCheck(91, Math.PI / 2)).toEqual({ ok: false, reason: 'outOfRange' })
    expect(zoneCheck(50, 0.51)).toEqual({ ok: false, reason: 'tooAhead' }); expect(zoneCheck(50, -0.53).ok).toBe(true); expect(zoneCheck(50, Math.PI - 0.51)).toEqual({ ok: false, reason: 'tooAstern' }); expect(zoneCheck(50, -(Math.PI - 0.53)).ok).toBe(true)
    expect(zoneCheck(500, 0)).toEqual({ ok: false, reason: 'outOfRange' })
  })
  it('inCannonZone for two poses (heading 0: bow toward -z, starboard +x)', () => {
    const me = { x: 0, z: 0, heading: 0 }
    expect(inCannonZone(me, { x: 30, z: 0 }).ok).toBe(true); expect(inCannonZone(me, { x: 0, z: -30 })).toEqual({ ok: false, reason: 'tooAhead' }); expect(inCannonZone(me, { x: 0, z: 30 })).toEqual({ ok: false, reason: 'tooAstern' }); expect(inCannonZone(me, { x: 100, z: 0 })).toEqual({ ok: false, reason: 'outOfRange' })
  })
})

describe('aspect and facing', () => {
  const target = { x: 0, z: 0, heading: 0 }
  it('the shooter astern of the target = a stern rake; ahead = a bow rake; abeam = a broadside', () => {
    expect(aspectOf(target, at(target, -40, 0))).toBe('stern')
    expect(aspectOf(target, at(target, 40, 0))).toBe('bow')
    expect(aspectOf(target, at(target, 0, 40))).toBe('beam')
    expect(aspectOf(target, at(target, 0, -40))).toBe('beam')
  })
  it('the zones are rake wide: just inside stern, just outside beam', () => {
    const r = TUNING.battle.aspect.rake, p = (off: number) => at(target, -40 * Math.cos(off), 40 * Math.sin(off))
    expect(aspectOf(target, p(r - 0.01))).toBe('stern'); expect(aspectOf(target, p(r + 0.01))).toBe('beam')
  })
  it('the side facing the shooter', () => {
    expect(facingSide(target, at(target, 0, 40))).toBe('starboard'); expect(facingSide(target, at(target, 0, -40))).toBe('port')
  })
  it('the named position', () => {
    expect(positionId({ aspect: 'stern' })).toBe('positionStern'); expect(positionId({ aspect: 'bow' })).toBe('positionBow'); expect(positionId({ aspect: 'beam' })).toBe('positionBeam')
  })
  it('geoOf puts it together', () => {
    const g = geoOf({ x: 0, z: 0, heading: 0 }, { x: 30, z: 0, heading: 0 })
    expect(g.dist).toBeCloseTo(30); expect(g.bearing).toBeCloseTo(Math.PI / 2); expect(g.aspect).toBe('beam'); expect(g.facing).toBe('port')
  })
  it('wrapAngle', () => { expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 6); expect(wrapAngle(0.5)).toBeCloseTo(0.5, 9) })
})

describe('the range factor', () => {
  const w = weaponDef('cannons')
  it('1 up to near, linear to farMul at max, 0 outside', () => {
    expect(rangeFactor(0, w)).toBe(1); expect(rangeFactor(w.near, w)).toBe(1)
    expect(rangeFactor((w.near + w.max) / 2, w)).toBeCloseTo((1 + w.farMul) / 2, 9)
    expect(rangeFactor(w.max, w)).toBeCloseTo(w.farMul, 9)
    expect(rangeFactor(w.max + 1, w)).toBe(0)
  })
  it('a battery with a minimum range cannot fire inside it', () => { expect(rangeFactor(5, { min: 10, near: 20, max: 50, farMul: 0.5 })).toBe(0) })
})
