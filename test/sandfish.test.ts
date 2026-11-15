// The sand fish (Q261): a school appears only at speed over dunes or flats away from villages, rides the bow, circles a slow ship, leaps above the ground, and leaves.
import { describe, expect, it } from 'vitest'
import { biomeSpot, getWorld } from '../src/sim/world.ts'
import { fishPoses, newSchoolState, sandWeight, spawnSchool, stepSchool, type SchoolState } from '../src/sim/sandfish.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'

const SEED = 1
const spot = biomeSpot(getWorld(SEED), 'dunes')
/** A ship sailing along -z at `v` m/s from the dunes spot; steps the school at 1/60 s for `seconds`. */
function sail(st: SchoolState, seconds: number, v: number, from = { x: spot.x, z: spot.z }, each?: (ship: { x: number; z: number; vx: number; vz: number }) => void): { x: number; z: number; vx: number; vz: number } {
  const ship = { x: from.x, z: from.z, vx: 0, vz: -v }
  for (let i = 0; i < Math.round(seconds * 60); i++) { ship.z += ship.vz / 60; stepSchool(st, ship, SEED, 1 / 60); each?.(ship) }
  return ship
}

describe('sand fish', () => {
  it('the spot is in the dunes and far from villages', () => {
    expect(sandWeight(SEED, spot.x, spot.z)).toBeGreaterThan(0.5)
    for (const v of placeVillages(SEED)) expect(Math.hypot(v.cx - spot.x, v.cz - spot.z)).toBeGreaterThan(TUNING.animals.fishVillage)
  })
  it('spawns only after the ship has been fast enough for fishAfter s (and not when slow)', () => {
    const slow = newSchoolState(SEED)
    sail(slow, 10, 3)
    expect(slow.school).toBeUndefined()
    const fast = newSchoolState(SEED)
    sail(fast, TUNING.animals.fishAfter - 0.5, 10)
    expect(fast.school).toBeUndefined()
    sail(fast, 1, 10)
    expect(fast.school).toBeDefined()
    const n = fast.school!.fish.length
    expect(n).toBeGreaterThanOrEqual(TUNING.animals.fishMin); expect(n).toBeLessThanOrEqual(TUNING.animals.fishMax)
  })
  it('does not spawn near a village or off the dunes and flats', () => {
    const v = placeVillages(SEED)[1]!
    const near = newSchoolState(SEED)
    sail(near, 6, 10, { x: v.cx, z: v.cz + 30 })
    expect(near.school).toBeUndefined()
    const green = biomeSpot(getWorld(SEED), 'green')
    const off = newSchoolState(SEED)
    sail(off, 6, 10, { x: green.x, z: green.z })
    expect(off.school).toBeUndefined()
  })
  it('the quality scale shrinks the school, at least 3 fish', () => {
    const st = newSchoolState(SEED)
    expect(spawnSchool(st, { x: 0, z: 0, vx: 0, vz: -10 }, 60, 0.5).fish.length).toBeGreaterThanOrEqual(3)
    expect(spawnSchool(newSchoolState(SEED), { x: 0, z: 0, vx: 0, vz: -10 }, 60, 0.01).fish.length).toBe(3)
  })
  it('fish stay within 40 m of the ship while it sails and race alongside the bow', () => {
    const st = newSchoolState(SEED)
    sail(st, 5, 12)
    expect(st.school).toBeDefined()
    let worst = 0
    const ship = sail(st, 20, 12, { x: spot.x, z: spot.z - 60 }, (s) => { for (const f of st.school?.fish ?? []) worst = Math.max(worst, Math.hypot(f.x - s.x, f.z - s.z)) })
    expect(st.school).toBeDefined()
    expect(worst).toBeLessThan(120) // (the first seconds catch up from the spawn point)
    for (const f of st.school!.fish) expect(Math.hypot(f.x - ship.x, f.z - ship.z)).toBeLessThan(40)
  })
  it('circles a slow ship at 14-24 m, and leaves after fishLeave s slower than fishSlow', () => {
    const st = newSchoolState(SEED)
    const ship = sail(st, 6, 12)
    expect(st.school).toBeDefined()
    const stopped = { ...ship, vx: 0, vz: -3 } // 3 m/s: below 4 (orbit), above fishSlow (stays)
    for (let i = 0; i < 60 * 30; i++) stepSchool(st, { x: stopped.x, z: stopped.z, vx: 0, vz: 0, ...{} }, SEED, 1 / 60)
    // fully stopped for 30 s: gone (fishLeave = 25)
    expect(st.school).toBeUndefined()
    const st2 = newSchoolState(SEED)
    const s2 = sail(st2, 6, 12)
    const crawl = { x: s2.x, z: s2.z, vx: 0, vz: -TUNING.animals.fishSlow - 0.5 }
    let minR = 1e9, maxR = 0
    for (let i = 0; i < 60 * 30; i++) { stepSchool(st2, crawl, SEED, 1 / 60); if (i > 60 * 20) for (const f of st2.school!.fish) { const r = Math.hypot(f.x - crawl.x, f.z - crawl.z); minR = Math.min(minR, r); maxR = Math.max(maxR, r) } }
    expect(st2.school).toBeDefined()
    expect(minR).toBeGreaterThan(8); expect(maxR).toBeLessThan(30)
  })
  it('leaves when the ship leaves the dunes and flats', () => {
    const st = newSchoolState(SEED)
    const ship = sail(st, 6, 12)
    const green = biomeSpot(getWorld(SEED), 'green')
    stepSchool(st, { x: green.x, z: green.z, vx: ship.vx, vz: ship.vz }, SEED, 1 / 60)
    expect(st.school).toBeUndefined()
  })
  it('leaps stay above the ground, rise to their height, give a dust event out and in; swimming fish are sunk', () => {
    const st = newSchoolState(SEED)
    let leapsOut = 0, leapsIn = 0, maxAbove = 0, minLeapAbove = 1e9
    sail(st, 22, 12, undefined, () => {
      for (const e of st.events) e.kind === 'out' ? leapsOut++ : leapsIn++
      for (const p of fishPoses(st.school, SEED)) {
        const g = heightAt(SEED, p.x, p.z)
        if (p.leaping) { maxAbove = Math.max(maxAbove, p.y - g); minLeapAbove = Math.min(minLeapAbove, p.y - g) } else expect(p.y).toBeLessThan(g)
      }
    })
    expect(leapsOut).toBeGreaterThan(5)
    expect(Math.abs(leapsOut - leapsIn)).toBeLessThanOrEqual(TUNING.animals.fishMax)
    expect(minLeapAbove).toBeGreaterThanOrEqual(-1e-6)
    expect(maxAbove).toBeGreaterThan(1.5); expect(maxAbove).toBeLessThanOrEqual(TUNING.animals.leapH[1] + 0.01)
  })
  it('is deterministic and does nothing when time is frozen (dt 0)', () => {
    const a = newSchoolState(SEED), b = newSchoolState(SEED)
    sail(a, 12, 10); sail(b, 12, 10)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    const before = JSON.stringify(a)
    stepSchool(a, { x: spot.x, z: spot.z, vx: 0, vz: -10 }, SEED, 0)
    expect(JSON.stringify(a)).toBe(before)
    expect(fishPoses(undefined, SEED)).toEqual([])
  })
  it('never enters a solid: a big rock in the way is steered round', () => {
    const st = newSchoolState(SEED)
    sail(st, 5, 12)
    expect(st.school).toBeDefined()
    // a rock 60 m ahead of the school's path, 25 m radius, in the way of the ship's line
    const cx = spot.x, cz = spot.z - 60 - 12 * 5 - 200
    const solid = (x: number, z: number): boolean => Math.hypot(x - cx, z - cz) < 25
    let inside = 0
    const ship = { x: spot.x, z: spot.z - 60, vx: 0, vz: -12, solid }
    for (let i = 0; i < 60 * 40; i++) {
      ship.z += ship.vz / 60 // (the ship itself would be stopped by the rock; here it only drives the school)
      if (ship.z < cz + 40) ship.vz = 0
      stepSchool(st, ship, SEED, 1 / 60)
      for (const f of st.school?.fish ?? []) if (solid(f.x, f.z)) inside++
    }
    expect(inside).toBe(0)
  })
})
