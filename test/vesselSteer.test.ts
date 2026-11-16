import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { runnerDock } from '../src/sim/trains.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { chooseArc, keepOut, laneEntry, maxPenetration, onLane, pathLength, pushOut, routeVia, segmentCuts, villageKeepOuts } from '../src/sim/vesselSteer.ts'

describe('vesselSteer: routes round discs', () => {
  it('routeVia goes round a disc on the line, stays out of it and is only a little longer; a disc that holds an end is not routed round', () => {
    const d = { x: 0, z: 0, r: 40 }
    const via = routeVia(-100, 3, 100, 3, [d])
    expect(via.length).toBeGreaterThanOrEqual(2)
    expect(segmentCuts(-100, 3, via[0]![0], via[0]![1], [d])).toBe(false)
    let x = -100, z = 3
    for (const [px, pz] of via) { expect(segmentCuts(x, z, px, pz, [d]), `${x},${z} -> ${px},${pz}`).toBe(false); x = px; z = pz }
    expect(via[via.length - 1]).toEqual([100, 3])
    expect(pathLength(-100, 3, via)).toBeLessThan(200 * 1.5)
    expect(routeVia(0, 0, 100, 3, [d])).toEqual([[100, 3]]) // (starts inside)
    expect(routeVia(-100, 3, 100, 100, [d])).toEqual([[100, 100]]) // (line clear)
  })
})

describe('vesselSteer: the arc chooser and the push-out', () => {
  const hull = HULLS.speed
  const query = (solids: { x: number; z: number; r: number; vx?: number; vz?: number }[], aimX = 0, aimZ = -200) => ({ x: 0, z: 0, heading: 0, speed: 20, maxYaw: 1.6, aimX, aimZ, circles: hull.circles, solids, margin: 0.5, looks: TUNING.trains.runnerLook })
  it('goes straight when clear, and turns off a row of wall circles across its path (the wall is 30 m ahead: the arc must not hit it)', () => {
    const a = chooseArc(query([]))
    expect(a.omega).toBeCloseTo(0, 9)
    expect(a.hitT).toBe(Infinity)
    const wall = Array.from({ length: 11 }, (_, i) => ({ x: -25 + i * 5, z: -30, r: 3 }))
    const b = chooseArc(query(wall))
    expect(Math.abs(b.omega)).toBeGreaterThan(0.3)
    // a lone rock dead ahead: it also turns
    expect(Math.abs(chooseArc(query([{ x: 0, z: -25, r: 4 }])).omega)).toBeGreaterThan(0.3)
  })
  it('a moving threat is steered round at the place it will be', () => {
    expect(chooseArc(query([{ x: 32, z: -32, r: 3 }])).omega).toBeCloseTo(0, 9) // (the same thing standing still is off the path)
    expect(Math.abs(chooseArc(query([{ x: 32, z: -32, r: 3, vx: -20, vz: 0 }])).omega)).toBeGreaterThan(0.1) // (crossing the path at 1.6 s, just where the boat will be)
  })
  it('pushOut resolves a 1 m overlap, even wedged between two circles, and halves the speed into it', () => {
    const c = [{ x: 0, z: 0, r: 3 }, { x: 4.9, z: 0, r: 3 }]
    const p = { x: 2.4, z: 0.2, heading: 0, v: 10 }
    expect(maxPenetration(p.x, p.z, p.heading, hull.circles, c)).toBeGreaterThan(0)
    pushOut(p, hull.circles, c, 4)
    expect(maxPenetration(p.x, p.z, p.heading, hull.circles, c)).toBeLessThan(0.3) // (7.9 m of solid in a 9.8 m wide neck... the hull is 3.4 m wide: at most grazing)
    const q = { x: 1, z: 0, heading: Math.PI / 2, v: 10 } // facing -x... forward = (-1, 0): into the circle at 0
    pushOut(q, hull.circles, [{ x: 0, z: 0, r: 1 }])
    expect(maxPenetration(q.x, q.z, q.heading, hull.circles, [{ x: 0, z: 0, r: 1 }])).toBeLessThan(1e-6)
    expect(q.v).toBe(5)
  })
})

describe('vesselSteer: the runners\' lane', () => {
  it('on seeds 1-10 the keep-out disc covers every collider of every village, and the lane entry is at least 15 m outside the disc (clear of every collider)', () => {
    let min = Infinity
    for (let seed = 1; seed <= 10; seed++) {
      const w = getWorld(seed), discs = villageKeepOuts(w)
      w.villages.forEach((wv, vi) => {
        const v = wv.village, d = discs[vi]!
        for (const c of v.colliders) expect(Math.hypot(c.x - d.x, c.z - d.z) + c.r, `seed ${seed} village ${vi}`).toBeLessThanOrEqual(d.r + 1e-9)
        expect(keepOut(v, 4).r).toBeCloseTo(d.r + 4, 9)
        const E = laneEntry(runnerDock(seed, vi), v.harbor, TUNING.trains.runnerLane), out = Math.hypot(E.x - d.x, E.z - d.z) - d.r
        min = Math.min(min, out)
        expect(out, `seed ${seed} village ${vi}: the lane entry's distance outside the keep-out disc`).toBeGreaterThanOrEqual(15)
        const l = onLane(E.x, E.z, runnerDock(seed, vi), v.harbor)
        expect(l.out).toBeCloseTo(TUNING.trains.runnerLane, 6)
        expect(Math.abs(l.across)).toBeLessThan(1e-6)
      })
    }
    expect(min).toBeGreaterThan(15)
  })
})
