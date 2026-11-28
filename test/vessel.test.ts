// Q374 / Q403 / Q475: the vessel save, which vessel a world starts with (always the sailboat), the dinghy's and the sailboat's numbers and physics.
import { describe, expect, it } from 'vitest'
import { hullOf, nearby, buildHash, resolveShip } from '../src/sim/collision.ts'
import { crewPlacement, DINGHY_CREW } from '../src/sim/crew.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { decodeVessel, hasHull, migratedFrom, vesselClass, encodeVessel, parseVessel, startVessel, vesselKey } from '../src/sim/vessel.ts'

describe('the saved vessel', () => {
  const v1 = (v: string): string => JSON.stringify([1, v])
  it('round-trips (Q505: format 2 = picked at a dock) and rejects nothing, garbage, another version and an unknown name', () => {
    expect(decodeVessel(encodeVessel('dinghy'))).toEqual({ v: 'dinghy', picked: true })
    expect(decodeVessel(encodeVessel('ship'))).toEqual({ v: 'ship', picked: true })
    expect(decodeVessel(encodeVessel('shipLarge'))).toEqual({ v: 'shipLarge', picked: true })
    expect(decodeVessel(v1('sailboat'))).toEqual({ v: 'sailboat', picked: false })
    expect(decodeVessel(null)).toBeUndefined()
    expect(decodeVessel('')).toBeUndefined()
    expect(decodeVessel('not json')).toBeUndefined()
    expect(decodeVessel(JSON.stringify([3, 'ship']))).toBeUndefined()
    expect(decodeVessel(JSON.stringify([1, 'raft']))).toBeUndefined()
  })
  it('is kept per world seed', () => {
    expect(vesselKey(1)).not.toBe(vesselKey(2))
  })
  it('Q475: a format-1 save, a brand-new world and a world without the field sail the sailboat; only the old sand ship (or no field) is migrated', () => {
    const d = (t: string) => decodeVessel(t)
    expect(startVessel(undefined, true)).toBe('sailboat')
    expect(startVessel(undefined, false)).toBe('sailboat')
    expect(startVessel(d(v1('dinghy')), true)).toBe('sailboat')
    expect(startVessel(d(v1('ship')), false)).toBe('sailboat')
    expect(startVessel(d(v1('sailboat')), true)).toBe('sailboat')
    expect(migratedFrom(d(v1('ship')), true)).toBe(true)
    expect(migratedFrom(undefined, true)).toBe(true)
    expect(migratedFrom(undefined, false)).toBe(false)
    expect(migratedFrom(d(v1('dinghy')), true)).toBe(false)
    expect(migratedFrom(d(v1('sailboat')), true)).toBe(false)
  })
  it('Q505: a ship picked at a dock (format 2) is sailed again and never migrated; a picked dinghy sails the sailboat', () => {
    for (const v of ['sailboat', 'shipSmall', 'ship', 'shipLarge'] as const) {
      expect(startVessel(decodeVessel(encodeVessel(v)), true)).toBe(v)
      expect(migratedFrom(decodeVessel(encodeVessel(v)), true)).toBe(false)
    }
    expect(startVessel(decodeVessel(encodeVessel('dinghy')), true)).toBe('sailboat')
  })
  it('?vessel= is dinghy, sailboat or ship, nothing else', () => {
    expect(parseVessel('sailboat')).toBe('sailboat')
    expect(parseVessel('dinghy')).toBe('dinghy')
    expect(parseVessel('ship')).toBe('ship')
    expect(parseVessel('raft')).toBeUndefined()
    expect(parseVessel(null)).toBeUndefined()
  })
})

describe('the dinghy', () => {
  it('is about a third of the ship\'s speed, with the row boat\'s hull and one small circle', () => {
    expect(TUNING.dinghy.speed).toBeLessThan(TUNING.tiers.ship.speed)
    expect(TUNING.dinghy.radius).toBeLessThan(TUNING.collision.hullRadius)
    expect(HULLS.row.model).toBe('water/boat-row-small')
    expect(hullOf({ dinghy: true })).toEqual({ radius: TUNING.dinghy.radius, offs: [0] })
    expect(hullOf({}).offs).toHaveLength(3)
  })
  it('reaches its own top speed and no more (the ship goes much faster), and it turns', () => {
    const d = newShip(0, 0, 0); d.dinghy = true
    const s = newShip(0, 0, 0)
    // (12 s: the ship does not yet reach the world's rim)
    const wind = { dx: 0, dz: 0, speed: 0 }
    for (let i = 0; i < 60 * 12; i++) { stepShip(d, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, wind, 1, 1 / 60); stepShip(s, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, wind, 1, 1 / 60) }
    expect(speedOf(d)).toBeGreaterThan(TUNING.dinghy.speed * 0.8)
    expect(speedOf(d)).toBeLessThanOrEqual(TUNING.dinghy.speed * 1.1 + 0.01)
    expect(speedOf(s)).toBeGreaterThan(speedOf(d) * 1.5) // (Q497: the ship's top speed is 15 m/s now, it was 28)
    const h0 = d.heading
    for (let i = 0; i < 60; i++) stepShip(d, { steer: 1, gearDelta: 0, brake: 0, throttle: 0.5 }, wind, 1, 1 / 60)
    expect(Math.abs(d.heading - h0)).toBeGreaterThan(0.5)
  })
  it('collides as one small circle: it fits where the ship\'s three circles would not', () => {
    const rock = { x: 0, z: 0, r: 4, kind: 'rock' as const }
    const hash = buildHash([rock])
    const d = newShip(0, -(4 + TUNING.dinghy.radius - 0.5), 0); d.dinghy = true // overlaps by 0.5 m
    resolveShip(hash, d)
    expect(Math.hypot(d.x, d.z)).toBeGreaterThanOrEqual(4 + TUNING.dinghy.radius - 1e-6)
    expect(nearby(hash, 0, 0, 1)).toHaveLength(1)
  })
  it('has one rower sitting in the boat', () => {
    expect(DINGHY_CREW).toHaveLength(1)
    expect(DINGHY_CREW[0]!.pose).toBe('sit')
    const p = crewPlacement({ x: 5, z: 6, heading: 0, pitch: 0, roll: 0, y: 0 }, DINGHY_CREW[0]!)
    expect(Math.hypot(p.x - 5, p.z - 6)).toBeLessThan(1)
  })
})

describe('the sailboat (Q403)', () => {
  it('sits between the dinghy and the ship: speed, room, spots, no cannons', () => {
    const d = vesselClass('dinghy'), b = vesselClass('sailboat'), s = vesselClass('ship')
    expect([d.speed, b.speed, s.speed]).toEqual([9, 15, 15])
    expect([d.work, b.work, s.work]).toEqual([1, 2, 3])
    expect([d.seats, b.seats, s.seats]).toEqual([0, 4, 8])
    expect([d.guns, b.guns, s.guns]).toEqual([false, false, true])
    expect([d.logo, b.logo, s.logo]).toEqual([false, true, true])
    expect(b.joinSpots).toHaveLength(b.seats)
    expect(b.crew).toHaveLength(1)
    expect(b.crew.length + b.hireSpots.length).toBe(b.work)
    expect(HULLS.sailboat.role).toBe('player')
    expect(HULLS.sailboat.scale).toBe(2)
    expect(b.hull).toBe('sailboat')
  })
  it('has its own two circles and physics', () => {
    expect(hullOf({ sailboat: true })).toEqual({ radius: TUNING.sailboat.radius, offs: TUNING.sailboat.circles })
    const w = { dx: 0, dz: 0, speed: 0 }, b = newShip(0, 0, 0); b.sailboat = true
    for (let i = 0; i < 60 * 14; i++) stepShip(b, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, w, 1, 1 / 60)
    expect(speedOf(b)).toBeGreaterThan(TUNING.sailboat.speed * 0.8)
    expect(speedOf(b)).toBeLessThanOrEqual(TUNING.sailboat.speed * 1.1 + 0.01)
    const fast = newShip(0, 0, 0); fast.sailboat = true; fast.speedMul = 1.1
    for (let i = 0; i < 60 * 14; i++) stepShip(fast, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, w, 1, 1 / 60)
    expect(speedOf(fast)).toBeGreaterThan(speedOf(b))
  })
})

describe('hasHull (Q750)', () => {
  it('every tier has a hull (the sailboat 5), the dinghy has none', () => {
    expect((['sailboat', 'shipSmall', 'ship', 'shipLarge'] as const).map((v) => hasHull(v))).toEqual([true, true, true, true])
    expect(hasHull('dinghy')).toBe(false)
    expect(TUNING.tiers.sailboat.hull).toBe(5)
  })
})
