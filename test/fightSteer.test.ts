// Q497: the pirates' fight steering and triggers as pure functions (src/sim/fightSteer.ts): where a fighting pirate aims, the 70 m trigger, the Square target.
import { describe, expect, it } from 'vitest'
import { forward } from '../src/sim/axes.ts'
import { broadside, relBearing, wrapAngle } from '../src/sim/fightGeometry.ts'
import { aimTarget, fightAim, fightTrigger } from '../src/sim/fightSteer.ts'
import { pirateAt, type Pirate, type Pirates } from '../src/sim/pirates.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const w = getWorld(1)
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
const target = { x: 30, z: 10, vx: 0, vz: 0 }

describe('fightAim', () => {
  it('beyond ai.far it closes in on the target\'s predicted point; nearer than ai.near it aims straight away', () => {
    expect(fightAim({ x: 0, z: 0, heading: 0 }, { x: 100, z: 0, vx: 2, vz: 0 }, 11)).toEqual({ ax: 100 + 2 * 1.2, az: 0, cap: 11 })
    const near = fightAim({ x: 0, z: 0, heading: 0 }, { x: 5, z: 0 }, 11)
    expect(near.ax).toBeLessThan(0); expect(near.az).toBeCloseTo(0, 9)
  })
  it('in between: turned to the aim point, the target lies abeam (a broadside, on whichever beam needs the smaller turn), whatever the heading', () => {
    for (const h of [0, 1, -2.5, 3]) {
      const p = { x: 0, z: 0, heading: h }, a = fightAim(p, target, 12), want = headingOf(a.ax - p.x, a.az - p.z)
      expect(broadside(relBearing({ ...p, heading: want }, target))).toBeCloseTo(1, 6)
      const b = relBearing({ ...p, heading: want }, target), other = wrapAngle(headingOf(target.x, target.z) + (b > 0 ? -Math.PI / 2 : Math.PI / 2))
      expect(Math.abs(wrapAngle(want - h))).toBeLessThanOrEqual(Math.abs(wrapAngle(other - h)) + 1e-9) // (the nearer beam)
    }
  })
  it('the speed cap is passed through (sails lost and skills are the caller\'s)', () => { expect(fightAim({ x: 0, z: 0, heading: 0 }, target, 7.5).cap).toBe(7.5) })
  it('steered for 20 s (a simple turning ship, the player still 40 m away) the player lies near the pirate\'s beam most of the time (broadside > 0.7)', () => {
    const player = { x: 40, z: 0, vx: 0, vz: 0 }, p = { x: 0, z: 0, heading: 1 }, dt = 0.1
    let good = 0, steps = 0
    for (let t = 0; t < 20; t += dt) {
      const a = fightAim(p, player, 12), want = headingOf(a.ax - p.x, a.az - p.z)
      p.heading += Math.max(-0.5 * dt, Math.min(0.5 * dt, wrapAngle(want - p.heading)))
      const [fx, fz] = forward(p.heading); p.x += fx * 12 * dt; p.z += fz * 12 * dt
      if (t > 6) { steps++; if (broadside(relBearing(p, player)) > 0.7) good++ }
    }
    expect(good / steps).toBeGreaterThan(0.5)
  })
})

/** A pirate of the world at (x, z), in sight, in `state`. */
const at = (id: number, x: number, z: number, state: Pirate['state'], seen = true): Pirate => { const p = pirateAt(id, w.routes, 0, 300, 'pirateMedium', state); p.x = x; p.z = z; p.seenT = seen ? 0 : Infinity; return p }
const st = (...ships: Pirate[]): Pirates => ({ ships, warned: [], tick: 0 })

describe('the triggers', () => {
  it('a stalker in sight starts a fight at 70 m (the new trigger) and not at 71 m; not on hold, not out of sight, only stalkers', () => {
    expect(TUNING.pirates.fightTrigger).toBe(70); expect(TUNING.pirates.escapedHold).toBe(60); expect(TUNING.battle.aimRange).toBe(120)
    const pl = { x: 0, z: 0 }
    expect(fightTrigger(st(at(0, 69, 0, 'stalk')), pl)).toHaveLength(1)
    expect(fightTrigger(st(at(0, 71, 0, 'stalk')), pl)).toHaveLength(0)
    const held = at(0, 20, 0, 'stalk'); held.hold = 5
    expect(fightTrigger(st(held), pl)).toHaveLength(0)
    expect(fightTrigger(st(at(0, 20, 0, 'stalk', false)), pl)).toHaveLength(0)
    expect(fightTrigger(st(at(0, 20, 0, 'patrol')), pl)).toHaveLength(0)
  })
  it('returns every stalker in range, nearest first (a second pirate may join)', () => {
    const r = fightTrigger(st(at(0, 60, 0, 'stalk'), at(1, 30, 0, 'stalk'), at(2, 50, 0, 'stalk')), { x: 0, z: 0 })
    expect(r.map((p) => p.id)).toEqual([1, 2, 0])
  })
  it('aimTarget: the nearest pirate in sight within 120 m that patrols, stalks or fights; never one that fled or is a wreck; none out of range', () => {
    const pl = { x: 0, z: 0 }
    expect(aimTarget(st(at(0, 100, 0, 'patrol'), at(1, 60, 0, 'engage')), pl)?.id).toBe(1)
    expect(aimTarget(st(at(0, 60, 0, 'fled')), pl)).toBeUndefined(); expect(aimTarget(st(at(0, 60, 0, 'beaten')), pl)).toBeUndefined()
    expect(aimTarget(st(at(0, 121, 0, 'patrol')), pl)).toBeUndefined(); expect(aimTarget(st(at(0, 119, 0, 'stalk')), pl)?.id).toBe(0)
    expect(aimTarget(st(at(0, 60, 0, 'patrol', false)), pl)).toBeUndefined()
    expect(aimTarget(st(at(0, 150, 0, 'patrol')), pl, 200)?.id).toBe(0)
  })
})
