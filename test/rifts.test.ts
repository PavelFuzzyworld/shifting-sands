import { afterEach, describe, expect, it } from 'vitest'
import { layoutTile } from '../src/sim/props.ts'
import { getRoutes } from '../src/sim/routes.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { getWorld } from '../src/sim/world.ts'
import { biomeWeightsAt } from '../src/sim/biomes.ts'
import { addColliders, buildHash, freeFraction } from '../src/sim/collision.ts'
import { getIslands, islandKeepOut } from '../src/sim/islands.ts'
import { applyRifts, COLLIDE_HW, crackDepth, getRifts, placeRifts, riftCarve, riftColliders, riftNear, riftTint } from '../src/sim/rifts.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { tier, ciTime } from './soak.ts'

const BASE_SEED = 1 // the game's default seed (main.ts)
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const K = TUNING.rifts
afterEach(() => { K.count = 2 })

describe('rifts: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeRifts(1)).toEqual(placeRifts(1))
    expect(placeRifts(1)).not.toEqual(placeRifts(2))
  })
  it('the default seed has at least one rift; seeds 1-8 have up to `count`', () => {
    expect(getRifts(BASE_SEED).length).toBeGreaterThanOrEqual(1)
    for (const s of SEEDS) expect(getRifts(s).length, `seed ${s}`).toBeLessThanOrEqual(K.count)
  })
  it('keeps every clearance and the biome rule', () => {
    const w = [0, 0, 0, 0]
    for (const seed of SEEDS) {
      const villages = placeVillages(seed), islands = getIslands(seed), rifts = getRifts(seed)
      for (const r of rifts) {
        let bio = 0
        r.x.forEach((x, i) => {
          const z = r.z[i]!
          for (const v of villages) expect(Math.hypot(v.cx - x, v.cz - z), `seed ${seed} village`).toBeGreaterThan(TUNING.village.padRadius + TUNING.village.padBlend + K.villageClear)
          expect(Math.hypot(TUNING.world.homeX - x, TUNING.world.homeZ - z), `seed ${seed} home`).toBeGreaterThan(K.homeClear)
          for (const isl of islands) expect(Math.hypot(isl.x - x, isl.z - z), `seed ${seed} island`).toBeGreaterThan(islandKeepOut(isl) + K.islandClear)
          expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(TUNING.world.size / 2 - TUNING.world.rimWidth - 40)
          biomeWeightsAt(seed, x, z, w)
          bio += w[1]! + w[2]!
          for (const o of rifts) if (o !== r) for (let j = 0; j < o.x.length; j += 4) expect(Math.hypot(o.x[j]! - x, o.z[j]! - z)).toBeGreaterThan(K.spacing)
        })
        expect(bio / r.x.length, `seed ${seed} biome`).toBeGreaterThanOrEqual(K.biomeShare)
      }
    }
  })
  it('count 0 gives no rifts and no colliders', () => {
    K.count = 0
    expect(placeRifts(1)).toEqual([])
  })
})

describe('rifts: ground, colliders, nearness', () => {
  const seed = BASE_SEED
  const r = (): ReturnType<typeof getRifts>[number] => getRifts(seed)[0]!
  const widest = (): number => r().hw.indexOf(Math.max(...r().hw))
  it('is full depth on the centre line, nothing beyond the lip, raised on the lip', () => {
    const i = widest(), x = r().x[i]!, z = r().z[i]!, hw = r().hw[i]!
    expect(riftCarve(seed, x, z).drop).toBeCloseTo(K.depth, 6)
    expect(applyRifts(seed, x, z, 3)).toBeCloseTo(3 - K.depth, 6)
    // a point well beyond the lip, perpendicular to the segment: find a direction that is far from every segment
    let found = false
    for (let a = 0; a < 8 && !found; a++) {
      const px = x + Math.cos(a) * hw * (1 + K.lipShare + 0.5), pz = z + Math.sin(a) * hw * (1 + K.lipShare + 0.5)
      if (riftNear(seed, px, pz, 0)) continue
      found = true
      expect(riftCarve(seed, px, pz).drop).toBeLessThanOrEqual(0)
    }
    // the lip: sample outward along a ray until the drop goes negative
    let neg = false
    for (let a = 0; a < 8; a++) for (let d = hw; d < hw * (1 + K.lipShare) + 1; d += 0.25) if (riftCarve(seed, x + Math.cos(a) * d, z + Math.sin(a) * d).drop < 0) neg = true
    expect(neg).toBe(true)
  })
  it('puts circles r = half-width on the points, at most 4 m apart', () => {
    const cs = riftColliders(seed).filter((c) => c.kind === 'rift')
    expect(cs.length).toBeGreaterThan(20)
    for (const c of cs) expect(c.r).toBeGreaterThanOrEqual(2.5)
    const i = widest()
    expect(cs.some((c) => c.x === r().x[i] && c.z === r().z[i] && c.r === r().hw[i])).toBe(true)
    for (const rift of getRifts(seed)) {
      const mine = cs.filter((c) => c.group === cs.find((q) => q.x === rift.x[Math.ceil(rift.x.length / 2)] && q.z === rift.z[Math.ceil(rift.x.length / 2)])?.group)
      expect(mine.length).toBeGreaterThan(5)
    }
  })
  it('riftNear: true at the centre, false 1 m beyond hw + margin', () => {
    const i = widest(), x = r().x[i]!, z = r().z[i]!, hw = r().hw[i]!
    expect(riftNear(seed, x, z, 0)).toBe(true)
    // only a point directly outside, away from the rest of the line, is safe to test: scan directions
    let tested = false
    for (let a = 0; a < 16 && !tested; a++) {
      const d = hw + 11, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d
      if (r().x.some((cx, j) => Math.hypot(cx - px, r().z[j]! - pz) < r().hw[j]! + 10.5)) continue
      expect(riftNear(seed, px, pz, 10)).toBe(false)
      expect(riftNear(seed, x + Math.cos(a) * (hw + 9), z + Math.sin(a) * (hw + 9), 10)).toBe(true)
      tested = true
    }
    expect(tested).toBe(true)
    expect(riftNear(seed, x, z, 200)).toBe(true) // a large margin scans more cells
  })
  it('a rift circle never pulls the camera in', () => {
    const i = widest(), x = r().x[i]!, z = r().z[i]!
    const h = buildHash([])
    addColliders(h, riftColliders(seed))
    expect(freeFraction(h, x - 100, 2, z, x + 100, 2, z, 0, 0)).toBe(1)
  })
  it('the tint darkens the floor and brightens the lip', () => {
    const i = widest(), c = { r: 0.8, g: 0.6, b: 0.4 }
    riftTint(seed, r().x[i]!, r().z[i]!, c)
    expect(c.r).toBeLessThan(0.3)
    const far = { r: 0.8, g: 0.6, b: 0.4 }
    riftTint(seed, 0, 300, far)
    expect(far).toEqual({ r: 0.8, g: 0.6, b: 0.4 })
  })
})

describe('rifts: wired into the world', () => {
  it('the world carries the rift circles (the home-only world does not)', () => {
    const w = getWorld(1)
    expect(w.colliders.filter((c) => c.kind === 'rift').length).toBe(riftColliders(1).length)
  })
  it('every route leg point stays islandMargin from every rift, and every seed 1-8 still has routes', () => {
    for (const seed of SEEDS) {
      const routes = getRoutes(seed)
      expect(routes.length, `seed ${seed}`).toBeGreaterThanOrEqual(5) // before the rifts: 5-8 on seeds 1-8
      for (const r of routes)
        for (const leg of [r.out, r.back])
          leg.x.forEach((x, i) => {
            // a leg's first / last 50 m is the berth in the village (far from any rift anyway)
            expect(riftNear(seed, x, leg.z[i]!, TUNING.traffic.islandMargin), `seed ${seed} route ${r.index} point ${i}`).toBe(false)
          })
    }
  })
  it('stranded travellers stand outside the rifts', () => {
    for (const seed of SEEDS) for (const site of strandedSites(seed)) expect(riftNear(seed, site.x, site.z, 20), `seed ${seed} site ${site.id}`).toBe(false)
  })
  it('no prop lies in a rift or on its lip', () => {
    const centres = placeVillages(BASE_SEED)
    const r = getRifts(BASE_SEED)[0]!
    const tx0 = Math.floor(Math.min(...r.x) / TUNING.props.tile), tx1 = Math.floor(Math.max(...r.x) / TUNING.props.tile)
    const tz0 = Math.floor(Math.min(...r.z) / TUNING.props.tile), tz1 = Math.floor(Math.max(...r.z) / TUNING.props.tile)
    let n = 0
    for (let tx = tx0; tx <= tx1; tx++)
      for (let tz = tz0; tz <= tz1; tz++)
        for (const p of layoutTile(BASE_SEED, tx, tz, centres).props) { n++; expect(riftNear(BASE_SEED, p.x, p.z, 0), `${p.model} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBe(false) }
    expect(n).toBeGreaterThan(50)
  })
  it('a ship at 20 m/s into the lip bounces: it stays outside the half-width and feels an impact', () => {
    const seed = BASE_SEED, w = getWorld(seed), rift = getRifts(seed)[0]!
    const i = rift.hw.indexOf(Math.max(...rift.hw)), cx = rift.x[i]!, cz = rift.z[i]!, hw = rift.hw[i]!
    // approach the widest point from 40 m outside along the direction that is clear of the rest of the line
    for (let a = 0; a < 16; a++) {
      const dx = Math.cos(a), dz = Math.sin(a), sx = cx + dx * (hw + 40), sz = cz + dz * (hw + 40)
      if (riftNear(seed, sx, sz, 5)) continue
      const ship = newShip(sx, sz, Math.atan2(dx, dz))
      ship.vx = -dx * 20; ship.vz = -dz * 20
      let hit = 0, minD = Infinity
      for (let k = 0; k < 60 * 6; k++) {
        stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, w.hash)
        hit = Math.max(hit, ship.impact)
        minD = Math.min(minD, Math.hypot(ship.x - cx, ship.z - cz))
      }
      expect(hit).toBeGreaterThan(0)
      expect(minD).toBeGreaterThan(hw * 0.9)
      return
    }
    throw new Error('no clear approach')
  })
})

describe('rifts: narrow ends are shallow cracks (reviewer 2026-11-13)', () => {
  const seed = BASE_SEED
  it('crackDepth is shallow below the collider threshold and the full depth beyond it', () => {
    for (const hw of [0.5, 1, 2, COLLIDE_HW]) expect(crackDepth(hw), `hw ${hw}`).toBeLessThanOrEqual(1)
    expect(crackDepth(COLLIDE_HW)).toBeLessThanOrEqual(0.5)
    expect(crackDepth(COLLIDE_HW + 0.5)).toBeCloseTo(K.depth, 6)
    expect(crackDepth(30)).toBeCloseTo(K.depth, 6)
  })
  it('every narrow centre-line point of seeds 1-8 is shallow (no cut deeper than the crack depth)', () => {
    for (const s of SEEDS) for (const r of getRifts(s)) r.hw.forEach((hw, i) => {
      if (hw < COLLIDE_HW) expect(riftCarve(s, r.x[i]!, r.z[i]!).drop, `seed ${s} rift ${r.index} point ${i} hw ${hw.toFixed(2)}`).toBeLessThanOrEqual(0.5 + 1e-9)
    })
  })
  it('a ship crossing a narrow end never drops more than 1 m', () => {
    const w = getWorld(seed)
    let crossed = false
    for (const rift of getRifts(seed)) {
      for (let j = 1; j + 1 < rift.x.length && !crossed; j++) {
        const hw = rift.hw[j]!
        // a narrow point with no circle beside it (the neighbours one step either way are under the collider threshold; the next circle is 8 m off)
        if (hw < 0.5 || hw >= COLLIDE_HW || rift.hw.slice(Math.max(0, j - 1), j + 2).some((h) => h >= COLLIDE_HW)) continue
        const cx = rift.x[j]!, cz = rift.z[j]!
        const tx = rift.x[j + 1]! - rift.x[j - 1]!, tz = rift.z[j + 1]! - rift.z[j - 1]!, tl = Math.hypot(tx, tz)
        const nx = -tz / tl, nz = tx / tl // across the crack
        // from 25 m on one side, straight across the centre point at 6 m/s
        const ship = newShip(cx + nx * 25, cz + nz * 25, Math.atan2(nx, nz)) // forward = (-sin, -cos) = -n
        ship.vx = -nx * 6; ship.vz = -nz * 6
        let maxDrop = 0, closest = Infinity
        for (let k = 0; k < 60 * 8; k++) {
          stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, w.hash)
          maxDrop = Math.max(maxDrop, riftCarve(seed, ship.x, ship.z).drop)
          closest = Math.min(closest, Math.hypot(ship.x - cx, ship.z - cz))
        }
        expect(closest, `reached the crack at rift ${rift.index} point ${j} hw ${hw.toFixed(2)}`).toBeLessThan(hw + 1)
        expect(maxDrop, `drop at rift ${rift.index} point ${j} hw ${hw.toFixed(2)}`).toBeLessThanOrEqual(1)
        crossed = true
      }
    }
    expect(crossed).toBe(true)
  })
})

describe('rifts: seeds 1-30 (SOAK; else 1-8) (reviewer 2026-11-13)', () => {
  const many = Array.from({ length: tier(8, 30) }, (_, i) => i + 1)
  it('keep every clearance', () => {
    const w = [0, 0, 0, 0]
    for (const seed of many) {
      const villages = placeVillages(seed), islands = getIslands(seed)
      for (const r of getRifts(seed)) {
        let bio = 0
        r.x.forEach((x, i) => {
          const z = r.z[i]!
          for (const v of villages) expect(Math.hypot(v.cx - x, v.cz - z), `seed ${seed} village`).toBeGreaterThan(TUNING.village.padRadius + TUNING.village.padBlend + K.villageClear)
          expect(Math.hypot(TUNING.world.homeX - x, TUNING.world.homeZ - z), `seed ${seed} home`).toBeGreaterThan(K.homeClear)
          for (const isl of islands) expect(Math.hypot(isl.x - x, isl.z - z), `seed ${seed} island`).toBeGreaterThan(islandKeepOut(isl) + K.islandClear)
          biomeWeightsAt(seed, x, z, w)
          bio += w[1]! + w[2]!
        })
        expect(bio / r.x.length, `seed ${seed} biome`).toBeGreaterThanOrEqual(K.biomeShare)
      }
    }
  }, ciTime(120_000))
  it('keep at least two routes a seed (the route count itself is 2-8 by seed, with or without rifts), the legs clear of rifts, and the stranded camps outside them', () => {
    for (const seed of many) {
      const routes = getRoutes(seed)
      expect(routes.length, `seed ${seed} routes`).toBeGreaterThanOrEqual(2)
      for (const r of routes) for (const leg of [r.out, r.back]) leg.x.forEach((x, i) => expect(riftNear(seed, x, leg.z[i]!, TUNING.traffic.islandMargin), `seed ${seed} route ${r.index}`).toBe(false))
      for (const site of strandedSites(seed)) expect(riftNear(seed, site.x, site.z, TUNING.traffic.islandMargin), `seed ${seed} site ${site.id}`).toBe(false) // (isOpen keeps them islandMargin off a rift, as the routes are)
    }
  }, ciTime(180_000))
})

describe('rifts: a fast player ship into the lip is flagged for the swallow (Q758)', () => {
  const seed = BASE_SEED
  /** Drives a ship from 40 m outside the first rift's widest point: straight at it ('into'), away from it after starting right at the lip ('away'), or along the lip's tangent starting at the lip ('along'), at `speed` m/s (coasting under swallowSpeed so it does not speed up). Returns whether `s.rift` was ever set, whether the hull touched the lip, and the flag. */
  function drive(speed: number, mode: 'into' | 'away' | 'along' = 'into', gap = 40): { flagged: boolean; touched: boolean; rift?: { x: number; z: number; nx: number; nz: number; vn: number }; minD: number; hw: number; cx: number; cz: number } {
    const w = getWorld(seed), rift = getRifts(seed)[0]!
    const i = rift.hw.indexOf(Math.max(...rift.hw)), cx = rift.x[i]!, cz = rift.z[i]!, hw = rift.hw[i]!
    const start = hw + (mode === 'into' ? gap : 3.5) // (away / along: right at the lip, touching or nearly)
    const tx = rift.x[i + 1]! - rift.x[i - 1]!, tz = rift.z[i + 1]! - rift.z[i - 1]!, tl = Math.hypot(tx, tz)
    const dirs = mode === 'into' ? Array.from({ length: 16 }, (_, a) => [Math.cos(a), Math.sin(a)]) : [[-tz / tl, tx / tl], [tz / tl, -tx / tl]] // (the sides of the line, across it)
    for (const [dx, dz] of dirs as [number, number][]) {
      const sx = cx + dx * start, sz = cz + dz * start
      if (mode === 'into' && riftNear(seed, sx, sz, 5)) continue
      const ship = newShip(sx, sz, Math.atan2(dx, dz))
      const v = mode === 'into' ? [-dx, -dz] : mode === 'away' ? [dx, dz] : [-dz, dx]
      ship.vx = v[0]! * speed; ship.vz = v[1]! * speed
      let flagged = false, touched = false, flag: typeof ship.rift, minD = Infinity
      for (let k = 0; k < 60 * 6 && !flagged; k++) {
        stepShip(ship, speed < K.swallowSpeed ? { steer: 0, gearDelta: 0, brake: 0, throttle: 0 } : { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, w.hash)
        if (ship.rift) { flagged = true; flag = { ...ship.rift } }
        const d = Math.hypot(ship.x - cx, ship.z - cz)
        minD = Math.min(minD, d)
        touched ||= d < hw + 6 // (the bow circle reaches ahead of the centre)
      }
      return { flagged, touched, rift: flag, minD, hw, cx, cz }
    }
    throw new Error('no clear approach')
  }
  it('driving fast into the lip sets s.rift: the contact point on the lip, an outward unit normal and the speed into it', () => {
    const r = drive(20)
    expect(r.flagged).toBe(true)
    expect(Math.hypot(r.rift!.nx, r.rift!.nz)).toBeCloseTo(1, 5)
    expect(r.rift!.vn).toBeGreaterThan(K.swallowMin)
    expect((r.rift!.x - r.cx) * r.rift!.nx + (r.rift!.z - r.cz) * r.rift!.nz).toBeGreaterThan(0) // outward = away from the rift's centre line
  })
  it('the speed boundary: just under swallowSpeed bounces, at it is swallowed', () => {
    const under = drive(K.swallowSpeed - 0.3, 'into', 5), at = drive(K.swallowSpeed + 0.3, 'into', 5) // (5 m out: it touches at once, before drag has eaten the speed)
    expect(under.flagged).toBe(false)
    expect(under.touched).toBe(true) // (it really reached the lip and bounced)
    expect(under.minD).toBeGreaterThan(under.hw * 0.9)
    expect(at.flagged).toBe(true)
  })
  it('moving away from the lip it starts at never sets it', () => {
    const r = drive(20, 'away')
    expect(r.touched || r.minD < r.hw + 6).toBe(true) // (it starts at the lip)
    expect(r.flagged).toBe(false)
  })
  it('a fast glance along the lip (inward speed under swallowMin) does not set it', () => {
    const r = drive(20, 'along')
    expect(r.touched).toBe(true)
    expect(r.flagged).toBe(false)
  })
  it('a house, tower or rock is never a rift: it does not set it', () => {
    const w = getWorld(seed), rock = w.colliders.find((c) => (c.kind === 'house' || c.kind === 'tower' || c.kind === 'rock') && c.r > 1)!
    const ship = newShip(rock.x + rock.r + 12, rock.z, Math.atan2(1, 0))
    ship.vx = -20
    let flagged = false, hit = 0
    for (let k = 0; k < 60 * 3; k++) { stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, w.hash); flagged ||= !!ship.rift; hit = Math.max(hit, ship.impact) }
    expect(hit).toBeGreaterThan(0) // (it really hit the thing)
    expect(flagged).toBe(false)
  })
  it('a narrow crack (no collider) is never flagged', () => {
    const w = getWorld(seed)
    let tested = 0
    for (const rift of getRifts(seed)) for (let j = 1; j + 1 < rift.x.length && !tested; j++) {
      const hw = rift.hw[j]!
      if (hw < 0.5 || hw >= COLLIDE_HW || rift.hw.slice(Math.max(0, j - 1), j + 2).some((h) => h >= COLLIDE_HW)) continue
      const tx = rift.x[j + 1]! - rift.x[j - 1]!, tz = rift.z[j + 1]! - rift.z[j - 1]!, tl = Math.hypot(tx, tz), nx = -tz / tl, nz = tx / tl
      const ship = newShip(rift.x[j]! + nx * 25, rift.z[j]! + nz * 25, Math.atan2(nx, nz))
      ship.vx = -nx * 20; ship.vz = -nz * 20
      let flagged = false
      for (let k = 0; k < 60 * 4; k++) { stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, w.hash); flagged ||= !!ship.rift }
      expect(flagged, `rift ${rift.index} point ${j}`).toBe(false)
      tested++
    }
    expect(tested).toBeGreaterThan(0)
  })
})
