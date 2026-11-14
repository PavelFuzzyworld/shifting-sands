import { describe, expect, it } from 'vitest'
import { HULLS } from '../src/sim/hulls.ts'
import { ENGINE_LIGHT_SLOTS, LIGHT_SLOTS_NPC, LIGHT_SLOTS_SHIP, LIGHT_SLOTS_VILLAGE } from '../src/sim/lanternLights.ts'
import { lampPoints, nearestLitVessels, vesselLightLevel, type Vessel } from '../src/sim/vesselLights.ts'
import { TUNING } from '../src/sim/tuning.ts'

const pose = (x: number, z: number, heading = 0) => ({ x, z, heading, pitch: 0, roll: 0, y: 0 })
const vessel = (id: number, x: number, z: number, hull: Vessel['hull'] = 'cargoA'): Vessel => ({ id, pose: pose(x, z), hull })

describe('vessel lights', () => {
  it('slot budget fits the engine', () => {
    expect(LIGHT_SLOTS_NPC).toBe(1)
    expect(LIGHT_SLOTS_VILLAGE + LIGHT_SLOTS_SHIP + LIGHT_SLOTS_NPC).toBeLessThanOrEqual(ENGINE_LIGHT_SLOTS)
  })
  it('lamp count: pairs mirror, ghost has none', () => {
    expect(lampPoints(pose(0, 0), 'cargoA').length).toBe(HULLS.cargoA.lamps.length)
    expect(lampPoints(pose(0, 0), 'liner').length).toBe(4) // 3 lamps, one with side 2 -> pair
    expect(lampPoints(pose(0, 0), 'ghost')).toEqual([])
  })
  it('mirrored pair is symmetric about the centre line and follows the heading', () => {
    const hull = { ...HULLS.liner, lamps: [{ bow: 3, side: 2, up: 5 }] }
    for (const heading of [0, 0.7, 2.1]) {
      const [a, b] = lampPoints(pose(10, 20, heading), hull)
      expect((a!.x + b!.x) / 2).toBeCloseTo(10 + (3 * -Math.sin(heading)) , 5)
      expect((a!.z + b!.z) / 2).toBeCloseTo(20 + (3 * -Math.cos(heading)), 5)
      expect(Math.hypot(a!.x - b!.x, a!.z - b!.z)).toBeCloseTo(4, 5)
      expect(a!.y).toBe(5)
    }
  })
  it('a bow lamp moves with the heading (bow is -sin, -cos)', () => {
    const hull = { ...HULLS.cargoA, lamps: [{ bow: 6, side: 0, up: 5 }] }
    const p0 = lampPoints(pose(0, 0, 0), hull)[0]!, p1 = lampPoints(pose(0, 0, Math.PI / 2), hull)[0]!
    expect(p0.z).toBeCloseTo(-6, 5); expect(p0.x).toBeCloseTo(0, 5)
    expect(p1.x).toBeCloseTo(-6, 5); expect(p1.z).toBeCloseTo(0, 5)
  })
  it('fade: 1 inside lightFull, 0 at lightFar, monotone', () => {
    const L = TUNING.vesselLights
    expect(vesselLightLevel(0)).toBe(1)
    expect(vesselLightLevel(L.lightFull)).toBe(1)
    expect(vesselLightLevel(L.lightFar)).toBe(0)
    expect(vesselLightLevel(L.lightFar + 50)).toBe(0)
    let prev = 1
    for (let d = 0; d <= L.lightFar + 10; d += 2) { const v = vesselLightLevel(d); expect(v).toBeLessThanOrEqual(prev + 1e-12); prev = v }
  })
  it('nearestLitVessels: cap, nearest first, out-of-range and lampless excluded', () => {
    const vs = [vessel(1, 100, 0), vessel(2, 30, 0), vessel(3, 60, 0), vessel(4, 500, 0), vessel(5, 10, 0, 'ghost')]
    expect(nearestLitVessels(vs, 0, 0).map((e) => e.vessel.id)).toEqual([2])
    expect(nearestLitVessels(vs, 0, 0, 3).map((e) => e.vessel.id)).toEqual([2, 3, 1])
    expect(nearestLitVessels(vs, 0, 0, 10).length).toBe(3)
    expect(nearestLitVessels(vs, 0, 0, 3)[0]!.level).toBe(1)
    expect(nearestLitVessels([], 0, 0)).toEqual([])
  })
})
