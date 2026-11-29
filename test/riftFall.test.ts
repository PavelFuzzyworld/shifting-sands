// Q758: a ship swallowed by a rift (src/sim/riftFall.ts): the fall's pose, the hull, the village to wake at, the lip fallback.
import { describe, expect, it } from 'vitest'
import { fallPose, lipPose, startFall, stepFall, swallowAllowed, swallowHull, wakeCandidates, type SwallowGate } from '../src/sim/riftFall.ts'
import { forward } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'

const K = TUNING.rifts
const from = { x: 100, z: -50 }, hit = { nx: 0, nz: 1 }

describe('the fall', () => {
  it('starts exactly where the ship centre is (no pop), ends fallIn m inside and fallDepth m down, nose down', () => {
    const f = startFall(from, hit, 3)
    const p0 = fallPose(f), a = { ...p0 }
    expect(a.x).toBe(100); expect(a.z).toBe(-50); expect(a.drop).toBe(0); expect(Math.abs(a.pitch)).toBe(0); expect(a.roll).toBe(0)
    while (!stepFall(f, 1 / 60)) { /* run */ }
    const p = fallPose(f)
    expect(f.t).toBeCloseTo(K.fallTime, 6)
    expect(p.x).toBeCloseTo(100, 6)
    expect(p.z).toBeCloseTo(-50 - K.fallIn, 6) // inward = against the outward normal
    expect(p.drop).toBeCloseTo(K.fallDepth, 6)
    expect(p.pitch).toBeCloseTo(-K.fallPitch, 6)
    expect(p.roll).toBeCloseTo(K.fallRoll, 6)
  })
  it('the pitch only ever goes down, the drop only ever grows, and nothing goes past the end', () => {
    const f = startFall(from, hit, 0)
    let pitch = 0, drop = 0
    for (let i = 0; i < 60 * 3; i++) {
      stepFall(f, 1 / 60)
      const p = fallPose(f)
      expect(p.pitch).toBeLessThanOrEqual(pitch + 1e-12)
      expect(p.drop).toBeGreaterThanOrEqual(drop - 1e-12)
      expect(p.drop).toBeLessThanOrEqual(K.fallDepth + 1e-9)
      pitch = p.pitch; drop = p.drop
    }
  })
  it('a normal that is not a unit vector is normalised', () => {
    const f = startFall({ x: 0, z: 0 }, { nx: 3, nz: 4 }, 0)
    f.t = f.dur
    const p = fallPose(f)
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(K.fallIn, 6)
  })
})

describe('the hull', () => {
  it('loses swallowHit points: 5 -> 4', () => expect(swallowHull(5, true)).toEqual({ hull: 5 - K.swallowHit, hurt: true }))
  it('stays at 1 (and says nothing was lost)', () => expect(swallowHull(1, true)).toEqual({ hull: 1, hurt: false }))
  it('the dinghy has no hull: untouched', () => expect(swallowHull(0, false)).toEqual({ hull: 0, hurt: false }))
})

describe('the village to wake at', () => {
  const vs = [
    { vi: 0, x: 0, z: 0, docks: 1, found: false },
    { vi: 1, x: 500, z: 0, docks: 2, found: true },
    { vi: 2, x: 200, z: 0, docks: 1, found: false },
    { vi: 3, x: 300, z: 0, docks: 0, found: true },
  ]
  it('the nearest found village with a dock; village 0 always counts; unfound ones and ones without a dock do not', () => {
    expect(wakeCandidates(480, 0, vs)).toEqual([1, 0])
    expect(wakeCandidates(190, 0, vs)).toEqual([0, 1]) // 2 is not found, 3 has no dock
    expect(wakeCandidates(300, 0, vs)[0]).toBe(1)
  })
  it('none qualifies: empty (the caller wakes on the lip)', () => {
    expect(wakeCandidates(0, 0, [{ vi: 0, x: 0, z: 0, docks: 0, found: true }, { vi: 1, x: 5, z: 0, docks: 1, found: false }])).toEqual([])
  })
})

describe('the lip', () => {
  it('puts the ship radius + 6 m out from the contact, facing away from the rift', () => {
    const p = lipPose({ x: 10, z: 20, nx: 0.6, nz: 0.8 }, 2.2)
    expect(Math.hypot(p.x - 10, p.z - 20)).toBeCloseTo(8.2, 6)
    const [fx, fz] = forward(p.heading)
    expect(fx).toBeCloseTo(0.6, 6); expect(fz).toBeCloseTo(0.8, 6)
  })
})

describe('swallowAllowed (the gate)', () => {
  const free: SwallowGate = { world: true, blackout: false, outScene: false, title: false, paused: false, map: false, quests: false, kin: false, vig: false, tour: false, dockBuild: false, boarding: false, landing: false, cine: false, menu: false, frozen: false, glass: false, glassFly: false, dockPhase: 'idle', trainPhase: 'idle', fightOver: false, fightResolving: false }
  it('free sailing is allowed, also while a dock or train offer is up or held', () => {
    expect(swallowAllowed(free)).toBe(true)
    for (const p of ['prompt', 'holding']) { expect(swallowAllowed({ ...free, dockPhase: p })).toBe(true); expect(swallowAllowed({ ...free, trainPhase: p })).toBe(true) }
  })
  it('a live fight (and a race, which the gate does not know) does not block it; a fight already over or being settled does', () => {
    expect(swallowAllowed({ ...free, fightOver: false, fightResolving: false })).toBe(true)
    expect(swallowAllowed({ ...free, fightOver: true })).toBe(false)
    expect(swallowAllowed({ ...free, fightResolving: true })).toBe(false)
  })
  it('everything else blocks it: docked, a train, the pause, the map, menus, the glass, the title, a scene', () => {
    const blocked: Partial<SwallowGate>[] = [{ world: false }, { blackout: true }, { outScene: true }, { title: true }, { paused: true }, { map: true }, { quests: true }, { kin: true }, { vig: true }, { tour: true }, { dockBuild: true }, { boarding: true }, { landing: true }, { cine: true }, { menu: true }, { frozen: true }, { glass: true }, { glassFly: true },
      { dockPhase: 'docked' }, { dockPhase: 'docking' }, { dockPhase: 'waiting' }, { trainPhase: 'riding' }, { trainPhase: 'coupling' }]
    for (const b of blocked) expect(swallowAllowed({ ...free, ...b }), JSON.stringify(b)).toBe(false)
  })
})
