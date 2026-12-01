import { describe, expect, it } from 'vitest'
import { dockFrame } from '../src/sim/autodock.ts'
import { layoutVillage } from '../src/sim/village.ts'
import { getWorld } from '../src/sim/world.ts'
import { homeDockOverlap, cameraFromSave, cameraToSave, decodeRun, encodeRun, freeSailingStart, shipFromRun, usableRun, type RunState } from '../src/sim/runState.ts'
import { getRifts, riftNear } from '../src/sim/rifts.ts'
import { getOutcrops } from '../src/sim/outcrops.ts'
import { getForests } from '../src/sim/forests.ts'
import { newShip } from '../src/sim/shipPhysics.ts'

describe('the saved run (position and day clock across a reload)', () => {
  it('round-trips the ship and the clock', () => {
    const s = newShip(123.4567, -250.1, 1.25)
    s.vx = 3.2; s.vz = -4.1; s.gear = 3
    const r = decodeRun(encodeRun(s, 40000.5), 768)!
    const t = shipFromRun(r)
    expect(t.x).toBeCloseTo(123.457, 3); expect(t.z).toBeCloseTo(-250.1, 3); expect(t.heading).toBeCloseTo(1.25, 3)
    expect(t.vx).toBeCloseTo(3.2, 3); expect(t.vz).toBeCloseTo(-4.1, 3); expect(t.gear).toBe(3); expect(t.fromGear).toBe(3)
    expect(r.dayTime).toBeCloseTo(40000.5, 3)
  })
  it('rejects nothing, garbage, another version, non-finite numbers and a position outside the world', () => {
    const good = JSON.parse(encodeRun(newShip(0, 0, 0), 100)) as Record<string, unknown>
    expect(decodeRun(null, 768)).toBeUndefined()
    expect(decodeRun('not json', 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, v: 2 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, x: 'a' }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, x: 5000 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, dayTime: -1 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, gear: 9 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify(good), 768)).toBeDefined()
  })
  it('free sailing resumes the saved run (back from a test scene), else starts at the dock at the start time', () => {
    const dock = { x: 10, z: 20, heading: 0.5 }
    const s = newShip(300, -120, 2); s.vx = 1; s.gear = 2
    const back = freeSailingStart(decodeRun(encodeRun(s, 5000), 768), dock, 100)
    expect(back.ship.x).toBeCloseTo(300, 3); expect(back.ship.z).toBeCloseTo(-120, 3); expect(back.ship.gear).toBe(2); expect(back.dayTime).toBeCloseTo(5000, 3)
    const fresh = freeSailingStart(undefined, dock, 100)
    expect(fresh.ship.x).toBe(10); expect(fresh.ship.z).toBe(20); expect(fresh.ship.heading).toBeCloseTo(0.5, 6); expect(fresh.dayTime).toBe(100)
  })
})

describe('the camera in the saved run (Q313b)', () => {
  const lim = { pitchMin: 0.1, pitchMax: 1.3, distanceMin: 10, distanceMax: 140 }
  it('round-trips relative to the heading', () => {
    const s = newShip(10, 20, 1.5)
    const cam = { yaw: 1.5 + 2.2, pitch: 0.7, distance: 55.5 }
    const r = decodeRun(encodeRun(s, 100, cameraToSave(cam, s.heading)), 768)!
    const c = cameraFromSave(r.camera, 1.5, lim)!
    expect(c.yaw).toBeCloseTo(3.7, 3); expect(c.pitch).toBeCloseTo(0.7, 3); expect(c.distance).toBeCloseTo(55.5, 3)
  })
  it('wraps the relative yaw', () => {
    expect(cameraToSave({ yaw: 7, pitch: 0.4, distance: 30 }, 0).yawRel).toBeCloseTo(7 - 2 * Math.PI, 6)
  })
  it('an old save without a camera loads with none; garbage is dropped but the run loads', () => {
    const good = JSON.parse(encodeRun(newShip(0, 0, 0), 100)) as Record<string, unknown>
    expect(decodeRun(JSON.stringify(good), 768)!.camera).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, cy: 'a', cp: 1, cd: 30 }), 768)!.camera).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, cy: 1, cp: 1 }), 768)!.camera).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, cy: 1, cp: 1, cd: -5 }), 768)!.camera).toBeUndefined()
    expect(encodeRun(newShip(0, 0, 0), 1, { yawRel: NaN, pitch: 1, distance: 30 })).not.toContain('cy')
  })
  it('clamps pitch and distance into the tuning range; nothing stays nothing', () => {
    const c = cameraFromSave({ yawRel: 1, pitch: 9, distance: 1e6 }, 0, lim)!
    expect(c.pitch).toBe(1.3); expect(c.distance).toBe(140)
    const d = cameraFromSave({ yawRel: 1, pitch: -9, distance: 0.1 }, 0, lim)!
    expect(d.pitch).toBe(0.1); expect(d.distance).toBe(10)
    expect(cameraFromSave(undefined, 0, lim)).toBeUndefined()
  })
})

describe('a saved run inside a rift is not resumed (reviewer 2026-11-13)', () => {
  const at = (x: number, z: number): RunState => ({ x, z, heading: 0, vx: 0, vz: 0, gear: 0, dayTime: 100 })
  it('a run in the rift\'s half-width is dropped; a run outside it is kept (the lip is fine)', () => {
    const seed = 1, r = getRifts(seed)[0]!, i = r.hw.indexOf(Math.max(...r.hw))
    const inside = at(r.x[i]!, r.z[i]!)
    expect(usableRun(seed, inside)).toBeUndefined()
    expect(usableRun(seed, undefined)).toBeUndefined()
    // a point just outside the half-width but within the old 6 m margin (the saved run used to be dropped there)
    let lip: RunState | undefined
    for (let d = r.hw[i]! + 0.5; d < r.hw[i]! + 6 && !lip; d += 0.5)
      for (let a = 0; a < 16 && !lip; a++) {
        const x = r.x[i]! + Math.cos(a * Math.PI / 8) * d, z = r.z[i]! + Math.sin(a * Math.PI / 8) * d
        if (!riftNear(seed, x, z, 0) && riftNear(seed, x, z, 6)) lip = at(x, z)
      }
    expect(lip, 'a point just outside the rift').toBeDefined()
    expect(usableRun(seed, lip)).toBe(lip)
  })
  it('a run inside a rock village or a forest is dropped; one in open water is kept', () => {
    let tested = 0
    for (let seed = 1; seed <= 8; seed++) {
      const o = getOutcrops(seed)[0], f = getForests(seed)[0]
      if (o) { expect(usableRun(seed, at(o.x, o.z))).toBeUndefined(); tested++ }
      if (f) { expect(usableRun(seed, at(f.x, f.z))).toBeUndefined(); tested++ }
    }
    expect(tested).toBeGreaterThan(0)
    const m = dockFrame(getWorld(1).villages[0]!.village, 0, 0)!.moor, home = { ...at(m.x, m.z), heading: m.heading } // the home village's dock (its moor): open (Q821: the village's middle is inside its walls now, no longer open)
    expect(usableRun(1, home)).toBe(home)
  })
  it('the same rule on the scene-to-free-sailing path: freeSailingStart gets no run inside a rift and starts at the dock', () => {
    const seed = 1, r = getRifts(seed)[0]!, i = r.hw.indexOf(Math.max(...r.hw))
    const dock = { x: 10, z: 20, heading: 0.5 }
    const back = freeSailingStart(usableRun(seed, at(r.x[i]!, r.z[i]!)), dock, 100)
    expect(back.ship.x).toBe(10); expect(back.dayTime).toBe(100)
  })
})

describe('the hull in the run save (Q376 slice 2)', () => {
  it('round-trips the hull points; an older save without it loads (the hull is then whole: no version bump)', () => {
    const s = newShip(10, 20, 0.5)
    expect(decodeRun(encodeRun(s, 5000, undefined, 7), 768)!.hull).toBe(7)
    expect(decodeRun(encodeRun(s, 5000), 768)!.hull).toBeUndefined()
    expect(JSON.parse(encodeRun(s, 5000)).hull).toBeUndefined()
    expect(JSON.parse(encodeRun(s, 5000, undefined, 7)).v).toBe(1)
  })
  it('junk hull values are dropped, the run still loads', () => {
    const o = JSON.parse(encodeRun(newShip(10, 20, 0.5), 5000, undefined, 7))
    for (const bad of [-1, 1e9, 'x', null]) { o.hull = bad; const r = decodeRun(JSON.stringify(o), 768); expect(r, String(bad)).toBeDefined(); expect(r!.hull, String(bad)).toBeUndefined() }
  })
})

describe('Q597: the ride in the run save', () => {
  it('round-trips the train and side; garbage or none = not riding (the run still loads)', () => {
    const s = newShip(10, 20, 0.5)
    expect(decodeRun(encodeRun(s, 100, undefined, undefined, { train: 1, side: -1 }), 768)!.ride).toEqual({ train: 1, side: -1 })
    expect(decodeRun(encodeRun(s, 100), 768)!.ride).toBeUndefined()
    for (const bad of [[2, 1], [0, 0], 'x', [0], null]) { const o = JSON.parse(encodeRun(s, 100)); o.ride = bad; const r = decodeRun(JSON.stringify(o), 768); expect(r).toBeDefined(); expect(r!.ride).toBeUndefined() }
  })
})

describe('a run parked at the OLD home dock (Q821: the home village became a medium)', () => {
  const oldRun = (seed: number): RunState => { const d = layoutVillage(seed).dock; return { x: d.x, z: d.z, heading: d.heading, vx: 0, vz: 0, gear: 0, dayTime: 30000, camera: undefined } }
  it('is dropped when its hull overlaps the new pier or walls (the ship then starts at the new home dock); a run at the new moor, or far from home, is kept', () => {
    let dropped = 0
    for (let seed = 1; seed <= 8; seed++) {
      const w = getWorld(seed), f = dockFrame(w.villages[0]!.village, 0, 0)!, run = oldRun(seed)
      if (homeDockOverlap(seed, run)) { dropped++; expect(usableRun(seed, run), `seed ${seed}`).toBeUndefined() } else expect(usableRun(seed, run), `seed ${seed}`).toBe(run)
      const atMoor: RunState = { ...run, x: f.moor.x, z: f.moor.z, heading: f.moor.heading }
      expect(homeDockOverlap(seed, atMoor), `seed ${seed}: the new moor is clear`).toBe(false)
      expect(usableRun(seed, atMoor), `seed ${seed}`).toBe(atMoor)
      const far: RunState = { ...run, x: w.villages[0]!.village.cx + 400, z: w.villages[0]!.village.cz }
      expect(homeDockOverlap(seed, far)).toBe(false)
    }
    expect(dropped, 'seeds whose old parked ship overlaps the new village').toBeGreaterThan(0)
  })
  it('the start after a dropped run is the home dock', () => {
    const start = freeSailingStart(undefined, { x: 5, z: 6, heading: 0.5 }, 1234)
    expect([start.ship.x, start.ship.z, start.dayTime]).toEqual([5, 6, 1234])
  })
})
