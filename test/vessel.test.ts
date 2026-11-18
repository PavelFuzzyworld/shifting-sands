// Q374 piece 1: the dinghy start. The vessel save, which vessel a world starts with, the dinghy's numbers and physics, its start pose, the village menu's rows.
import { describe, expect, it } from 'vitest'
import { hullOf, nearby, buildHash, resolveShip } from '../src/sim/collision.ts'
import { forward } from '../src/sim/axes.ts'
import { crewPlacement, DINGHY_CREW } from '../src/sim/crew.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { decodeVessel, dinghyStart, migratedFrom, vesselClass, encodeVessel, parseVessel, startVessel, vesselKey, villageInSight } from '../src/sim/vessel.ts'
import { villageRows, type VillageInfo } from '../src/sim/villageMenu.ts'
import { daylightAt } from '../src/sim/daylight.ts'
import { getWorld } from '../src/sim/world.ts'

describe('the saved vessel', () => {
  it('round-trips and rejects nothing, garbage, another version and an unknown name', () => {
    expect(decodeVessel(encodeVessel('dinghy'))).toBe('dinghy')
    expect(decodeVessel(encodeVessel('ship'))).toBe('ship')
    expect(decodeVessel(encodeVessel('sailboat'))).toBe('sailboat')
    expect(decodeVessel(null)).toBeUndefined()
    expect(decodeVessel('')).toBeUndefined()
    expect(decodeVessel('not json')).toBeUndefined()
    expect(decodeVessel(JSON.stringify([2, 'ship']))).toBeUndefined()
    expect(decodeVessel(JSON.stringify([1, 'raft']))).toBeUndefined()
  })
  it('is kept per world seed', () => {
    expect(vesselKey(1)).not.toBe(vesselKey(2))
  })
  it('Q403: a saved world without the field, or with the sand ship, moves to the sailboat; a brand-new world starts in the dinghy; a saved dinghy or sailboat wins', () => {
    expect(startVessel(undefined, true)).toBe('sailboat')
    expect(startVessel(undefined, false)).toBe('dinghy')
    expect(startVessel('dinghy', true)).toBe('dinghy')
    expect(startVessel('ship', false)).toBe('sailboat')
    expect(startVessel('sailboat', true)).toBe('sailboat')
    expect(migratedFrom('ship', true)).toBe(true)
    expect(migratedFrom(undefined, true)).toBe(true)
    expect(migratedFrom(undefined, false)).toBe(false)
    expect(migratedFrom('dinghy', true)).toBe(false)
    expect(migratedFrom('sailboat', true)).toBe(false)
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
    expect(TUNING.dinghy.speed).toBeLessThanOrEqual(TUNING.ship.motorSpeed[TUNING.ship.motorSpeed.length - 1]! / 3)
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
    expect(speedOf(s)).toBeGreaterThan(speedOf(d) * 2)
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

describe('the new game\'s start', () => {
  it('is just after sunset, so the village\'s lanterns are lit', () => {
    const d = daylightAt(TUNING.dinghy.startTime)
    expect(TUNING.dinghy.startTime).toBeGreaterThan((TUNING.day.duskStart + TUNING.day.nightStart) / 2)
    expect(d.night).toBeGreaterThan(0.3)
  })
  for (const seed of [1, 2, 3, 7, 42]) {
    it(`seed ${seed}: about ${TUNING.dinghy.startDist} m from the home village, clear of every collider, facing it`, () => {
      const w = getWorld(seed), v = w.villages[0]!.village, p = dinghyStart(w)
      const dist = Math.hypot(p.x - v.cx, p.z - v.cz)
      expect(dist).toBeGreaterThan(TUNING.dinghy.startDist - 100)
      expect(dist).toBeLessThan(TUNING.dinghy.startDist + 100)
      const [fx, fz] = forward(p.heading)
      expect(fx * (v.cx - p.x) / dist + fz * (v.cz - p.z) / dist).toBeGreaterThan(0.999)
      for (const c of nearby(w.hash, p.x, p.z, TUNING.dinghy.clear)) expect(Math.hypot(c.x - p.x, c.z - p.z), `collider at ${c.x},${c.z}`).toBeGreaterThan(c.r + TUNING.dinghy.clear - 1)
      expect(villageInSight(seed, p.x, p.z, v.cx, v.cz), 'the village\'s lights show over the dunes').toBe(true)
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(TUNING.world.size / 2 - TUNING.world.rimWidth)
    })
  }
})

describe('the village menu with the dinghy', () => {
  const info = (over: Partial<VillageInfo>): VillageInfo => ({ name: 'Home', slot: 0, slots: 1, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0, landing: false, logo: { icon: 'crown_a', colour: 'gold', editing: false }, ...over })
  it('offers the sand ship at the home village first, no timber loading, no sail logo', () => {
    const rows = villageRows(info({ dinghy: { takeShip: true } }))
    expect(rows[0]!.id).toBe('takeShip')
    expect(rows[0]!.enabled).toBe(true)
    expect(rows.find((r) => r.id === 'timber')!.enabled).toBe(false)
    expect(rows.some((r) => r.id === 'logo')).toBe(false)
  })
  it('offers no ship elsewhere, and nothing changes with the ship', () => {
    expect(villageRows(info({ dinghy: { takeShip: false } })).some((r) => r.id === 'takeShip')).toBe(false)
    const ship = villageRows(info({}))
    expect(ship.some((r) => r.id === 'takeShip')).toBe(false)
    expect(ship.some((r) => r.id === 'logo')).toBe(true)
  })
})

describe('the sailboat (Q403)', () => {
  it('sits between the dinghy and the ship: speed, room, spots, no cannons', () => {
    const d = vesselClass('dinghy'), b = vesselClass('sailboat'), s = vesselClass('ship')
    expect([d.speed, b.speed, s.speed]).toEqual([9, 15, 28])
    expect([d.work, b.work, s.work]).toEqual([1, 2, 3])
    expect([d.cargo, b.cargo, s.cargo]).toEqual([0, 4, 8])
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
