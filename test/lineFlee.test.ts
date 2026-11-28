// Q750: can the sailboat run from a ship of the pirate line? Outside the zone it out-sails it (15 against 11 m/s) and gets past TUNING.battle.escape; inside the zone core the zone storm
// cuts it to ~9.75 m/s and the line ship closes: the line stays unpassable. A straight chase from the fight's start distance (the line ship at its full speed, no steering needed).
import { describe, expect, it } from 'vitest'
import { HULLS } from '../src/sim/hulls.ts'
import { STORM_EDGE, cutOffRegion, regionDepth, regionStormStrength } from '../src/sim/pirateLine.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { newStorms, withRegion, zoneGale, type Gale } from '../src/sim/storms.ts'
import { TUNING } from '../src/sim/tuning.ts'

const R = cutOffRegion(1)!, st = withRegion(newStorms(1), 1), half = TUNING.world.size / 2
const core = ((): { x: number; z: number } => { for (let x = -half; x <= half; x += 25) for (let z = -half; z <= half; z += 25) if (regionStormStrength(R, x, z) >= 0.999 && regionDepth(R, x, z) > STORM_EDGE) return { x, z }; throw new Error('no core') })()

/** The gap (m) after `secs` s of the sailboat running dead ahead at full throttle from 70 m in front of a line ship doing its full speed; the zone gale is read at `at` (the sailboat's place). */
function gapAfter(secs: number, at: { x: number; z: number } | undefined): number {
  const boat = newShip(0, half * 0.8, 0); boat.sailboat = true // (heading 0 sails to -z: room for 1.5 km before the rim)
  const g: Gale = { s: 0, dx: 0, dz: 0 }
  let gap = 70
  for (let i = 0; i < 60 * secs; i++) {
    stepShip(boat, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, { dx: 0, dz: 0, speed: 0 }, 1, 1 / 60, undefined, at ? zoneGale(st, at.x, at.z, 'sailboat', undefined, g) : undefined)
    gap += (Math.hypot(boat.vx, boat.vz) - HULLS.pirateLarge.speed) / 60
  }
  return gap
}

describe('Q750: fleeing the line in the sailboat', () => {
  it('outside the zone the sailboat gets past the escape distance within a minute and a half', () => {
    expect(gapAfter(90, undefined)).toBeGreaterThan(TUNING.battle.escape)
  })
  it('in the zone core it never does: the line ship closes (the hits sink it)', () => {
    expect(gapAfter(60, core)).toBeLessThan(70)
    expect(gapAfter(60, core)).toBeLessThan(TUNING.battle.escape)
  })
})
