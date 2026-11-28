// Q750 (Pavel 2026-11-28: "Zone storm slows small boats"): inside the pirate line's cut-off zone the perpetual region storm slows the SAILBOAT (only it), so it cannot outrun the line ships
// (src/sim/storms.ts zoneGale, src/main.ts shipGaleNow; the line ships' speed is HULLS.pirateLarge.speed).
import { describe, expect, it } from 'vitest'
import { HULLS } from '../src/sim/hulls.ts'
import { STORM_EDGE, cutOffRegion, inRegion, lineShips, regionDepth, regionStormStrength } from '../src/sim/pirateLine.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { newStorms, stormGale, withRegion, zoneGale, type Gale } from '../src/sim/storms.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { Vessel } from '../src/sim/vessel.ts'

const R = cutOffRegion(1)!
const half = TUNING.world.size / 2
/** A point deep inside the zone (the storm at full strength) and one just outside it. */
const core = ((): { x: number; z: number } => { for (let x = -half; x <= half; x += 25) for (let z = -half; z <= half; z += 25) if (regionStormStrength(R, x, z) >= 0.999 && regionDepth(R, x, z) > STORM_EDGE) return { x, z }; throw new Error('no core') })()
const outside = ((): { x: number; z: number } => { for (let x = -half; x <= half; x += 25) for (let z = -half; z <= half; z += 25) if (!inRegion(R, x, z)) return { x, z }; throw new Error('no outside') })()
const slowest = HULLS.pirateLarge.speed // (every ship of the line is a large pirate)

/** The top speed a vessel reaches at full throttle for 40 s under `gale` (the sailboat's physics flag as in main.ts; the ships by tier). */
function topSpeed(vessel: Vessel, gale: Gale | undefined): number {
  const s = newShip(0, 0, 0)
  if (vessel === 'sailboat') s.sailboat = true; else if (vessel !== 'ship') s.tier = vessel as 'shipSmall'
  for (let i = 0; i < 60 * 40; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, { dx: 0, dz: 0, speed: 0 }, 1, 1 / 60, undefined, gale)
  return speedOf(s)
}

describe('Q750: the zone storm slows the sailboat (the line stays unpassable)', () => {
  const st = withRegion(newStorms(1), 1)
  const out: Gale = { s: 0, dx: 0, dz: 0 }
  it('the zone core has the full strength and the line ships are 11 m/s', () => {
    expect(lineShips(1).length).toBeGreaterThan(0)
    expect(regionStormStrength(R, core.x, core.z)).toBeGreaterThanOrEqual(0.999)
    expect(slowest).toBe(11)
  })
  it('the sailboat in the zone core tops out BELOW the slowest line ship; outside the zone and in open water it still out-sails it', () => {
    const inZone = zoneGale(st, core.x, core.z, 'sailboat', stormGale(st, core.x, core.z, { s: 0, dx: 0, dz: 0 }), out)
    expect(inZone).toBeDefined(); expect(inZone!.s).toBeGreaterThanOrEqual(0.999)
    const slow = topSpeed('sailboat', inZone)
    expect(slow).toBeLessThan(slowest); expect(slow).toBeLessThan(TUNING.sailboat.speed * (1 - TUNING.storms.galeTopLoss) * 1.02)
    const free = zoneGale(st, outside.x, outside.z, 'sailboat', undefined, { s: 0, dx: 0, dz: 0 })
    expect(free).toBeUndefined()
    expect(topSpeed('sailboat', free)).toBeGreaterThan(slowest)
  })
  it('a zone storm adds no drift (the region has no travel direction)', () => {
    const g = zoneGale(st, core.x, core.z, 'sailboat', undefined, { s: 0, dx: 0, dz: 0 })!
    expect([g.dx, g.dz]).toEqual([0, 0])
  })
  it('the T2, T3 and T4 ships and the dinghy in the zone are untouched (no gale from the zone at all)', () => {
    for (const v of ['dinghy', 'shipSmall', 'ship', 'shipLarge'] as const) expect(zoneGale(st, core.x, core.z, v, undefined, { s: 0, dx: 0, dz: 0 }), v).toBeUndefined()
    const t3 = topSpeed('ship', zoneGale(st, core.x, core.z, 'ship', undefined, { s: 0, dx: 0, dz: 0 }))
    expect(t3).toBeGreaterThan(TUNING.tiers.ship.speed * 0.9)
  })
  it('a moving storm on top of the sailboat keeps its drift, scaled to its share', () => {
    const o: Gale = { s: 0, dx: 0, dz: 0 }
    const weak = zoneGale(st, core.x, core.z, 'sailboat', { s: 0.5, dx: 1, dz: 0 }, o)!
    expect(weak.s).toBeGreaterThanOrEqual(0.999); expect(weak.dx).toBeCloseTo(0.5, 1)
    const strong = zoneGale(st, outside.x, outside.z, 'sailboat', { s: 0.8, dx: 0, dz: 1 }, { s: 0, dx: 0, dz: 0 })!
    expect(strong).toEqual({ s: 0.8, dx: 0, dz: 1 }) // (outside the zone the moving storm's gale is returned as it is)
  })
})
