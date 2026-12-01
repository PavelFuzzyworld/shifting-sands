// Q558 S5 / Q452 (Pavel, 2026-11-27): the Fury's pick-up: the chance, the path (150-300 m downwind, ~6 s), the drop on open sand (also when the straight line is blocked), the pose in the air, and main.ts's wiring (exclusions, hull, cargo, reload mid-carry).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { carryPose, dropCheck, dropSpot, pickChance, startCarry, stepCarry } from '../src/sim/furyCarry.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { stormHull } from '../src/sim/lightning.ts'

const K = TUNING.fury, open = (): boolean => true
const main = readFileSync('src/main.ts', 'utf8')

describe('Q558 S5: the pick-up chance', () => {
  it('is 1 - exp(-pickRate dt): about 0 for a tick, most of a crossing of the core', () => {
    expect(pickChance(0)).toBe(0)
    expect(pickChance(1 / 60)).toBeCloseTo(K.pickRate / 60, 3)
    expect(1 - (1 - pickChance(1 / 60)) ** (60 * 15)).toBeGreaterThan(0.8) // (15 s in the core)
    expect(1 - (1 - pickChance(1 / 60)) ** (60 * 25)).toBeGreaterThan(0.93)
  })
})

describe('Q558 S5: the path', () => {
  it('carries 150-300 m along the storm\'s heading over ~6 s', () => {
    for (const u of [0, 0.3, 0.5, 1]) {
      const c = startCarry(100, -50, 0, 1, u, open)
      const len = Math.hypot(c.x1 - c.x0, c.z1 - c.z0)
      expect(len).toBeGreaterThanOrEqual(150 - 1e-6); expect(len).toBeLessThanOrEqual(300 + 1e-6)
      expect(len).toBeCloseTo(K.carryMin + (K.carryMax - K.carryMin) * u, 6)
      expect(c.x1).toBeCloseTo(100, 6); expect(c.z1).toBeGreaterThan(-50) // (downwind = the heading (0, 1))
      expect(c.dur).toBe(6)
    }
  })
  it('the pose: starts and ends on the ground with no wobble, is high in the middle, keeps moving along the line, and never stalls early', () => {
    const c = startCarry(0, 0, 1, 0, 0.5, open)
    const at = (t: number) => { c.t = t; return { ...carryPose(c) } }
    const a = at(0), m = at(3), z = at(6)
    expect(a).toMatchObject({ x: 0, z: 0, lift: 0, yaw: 0, roll: 0, pitch: 0 })
    expect(z.x).toBeCloseTo(c.x1, 9); expect(z.lift).toBeCloseTo(0, 9); expect(z.roll).toBeCloseTo(0, 9)
    expect(m.lift).toBeCloseTo(K.liftMax, 6)
    expect(Math.hypot(m.vx, m.vz)).toBeGreaterThan(30)
    let prev = -1
    for (let t = 0; t <= 6; t += 0.25) { const p = at(t); expect(p.x).toBeGreaterThanOrEqual(prev); prev = p.x; expect(p.lift).toBeLessThanOrEqual(K.liftMax + 1e-9); expect(Math.abs(p.yaw)).toBeLessThanOrEqual(K.yaw + 1e-9) }
  })
  it('stepCarry runs to the end in carryTime seconds', () => {
    const c = startCarry(0, 0, 1, 0, 0.5, open)
    let n = 0
    while (!stepCarry(c, 1 / 60)) n++
    expect(n / 60).toBeCloseTo(6, 1)
  })
})

describe('Q558 S5: the drop spot', () => {
  it('is the straight-line spot when it is open', () => {
    expect(dropSpot(0, 0, 1, 0, 200, open)).toEqual({ x: 200, z: 0 })
  })
  it('when the straight-line drop is blocked, finds open sand nearby (another distance first, then fanned out)', () => {
    const block = (x: number, z: number): boolean => Math.hypot(x - 200, z) > 25 // a 25 m rock at 200 m
    const s = dropSpot(0, 0, 1, 0, 200, block)
    expect(block(s.x, s.z)).toBe(true)
    const d = Math.hypot(s.x, s.z)
    expect(d).toBeGreaterThanOrEqual(150 - 1e-6); expect(d).toBeLessThanOrEqual(300 + 1e-6)
    expect(Math.abs(Math.atan2(s.z, s.x))).toBeLessThanOrEqual(K.dropFan + 1e-9)
    // a wall across the whole fan at 150-300 m: it drops short of it, still valid
    const wall = (x: number): boolean => x < 140
    const w = dropSpot(0, 0, 1, 0, 200, (x) => wall(x))
    expect(w.x).toBeLessThan(140); expect(w.x).toBeGreaterThanOrEqual(40)
    expect(startCarry(0, 0, 1, 0, 0.5, (x) => wall(x)).x1).toBeLessThan(140)
  })
  it('lands only on a valid spot even over a field of obstacles (a ring of solids round the ship)', () => {
    const solids = Array.from({ length: 60 }, (_, i) => ({ x: 120 + (i % 10) * 20, z: -90 + Math.floor(i / 10) * 36, r: 18 }))
    const ok = (x: number, z: number): boolean => solids.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + K.dropClear)
    for (let u = 0; u <= 1; u += 0.1) { const c = startCarry(0, 0, 1, 0, u, ok); expect(ok(c.x1, c.z1), `u=${u}`).toBe(true) }
  })
  it('with nowhere valid at all it drops the ship where it was lifted', () => {
    expect(dropSpot(5, 7, 1, 0, 200, (x, z) => x === 5 && z === 7)).toEqual({ x: 5, z: 7 })
  })
})

describe('Q558 S5: the drop check (region, solids)', () => {
  const line = (x: number): boolean => x > 100 // the pirate line: the region is x > 100
  const world = (from: { x: number; z: number }, extra: { solid?: (x: number, z: number) => boolean } = {}) => dropCheck({ from, clear: () => true, solid: (x, z) => extra.solid?.(x, z) ?? false, region: (x) => line(x) })
  it('a carry never hops the pirate line: the drop is on the lifting side', () => {
    const ok = world({ x: 0, z: 0 })
    expect(ok(50, 0)).toBe(true); expect(ok(150, 0)).toBe(false)
    const c = startCarry(0, 0, 1, 0, 0.5, ok) // straight ahead is over the line (x 225): the search finds a spot on this side or drops short
    expect(line(c.x1)).toBe(false)
    const inside = world({ x: 500, z: 0 })
    expect(inside(450, 0)).toBe(true); expect(inside(50, 0)).toBe(false)
    expect(line(startCarry(500, 0, -1, 0, 0.5, inside).x1)).toBe(true)
  })
  it('refuses a spot on a solid (a collider, an NPC ship, a train car) or without clear ground', () => {
    const ok = world({ x: 0, z: 0 }, { solid: (x, z) => Math.hypot(x - 40, z) < 20 })
    expect(ok(40, 0)).toBe(false); expect(ok(80, 0)).toBe(true)
    expect(dropCheck({ from: { x: 0, z: 0 }, clear: () => false, solid: () => false })(1, 1)).toBe(false)
  })
  it('no region in the world = no region rule', () => {
    expect(dropCheck({ from: { x: 0, z: 0 }, clear: () => true, solid: () => false })(500, 500)).toBe(true)
  })
  it('main.ts builds it once per carry, looks at unloaded prop tiles too, and uses the region and npcHash', () => {
    const body = /function carryDropCheck\([\s\S]*?\n}\n/.exec(main)![0]
    expect(body).toMatch(/layoutTile\(w\.seed, tx, tz, propStream\.centres\)/); expect(body).toMatch(/inRegion\(reg, x, z\)/); expect(body).toMatch(/nearby\(npcHash/); expect(body).toMatch(/const pads = |pads = w\.pads\.map/)
    expect(main).toMatch(/carryDropCheck\(sim\.x, sim\.z\)\)/)
    expect(main).not.toMatch(/function carryDropOk/)
  })
})

describe('Q558 S5: while carried (main.ts)', () => {
  it('the sim keeps speed 0: no wake, trail, sand fish, sound or traders\' circles under the airborne ship', () => {
    expect(main).toMatch(/sim\.x = p\.x; sim\.z = p\.z; sim\.vx = 0; sim\.vz = 0/)
    expect(main).toMatch(/if \(!carry && !fall && paintTrails\(trails, fxVessels\(true\), wdt\)\)/)
    expect(main).toMatch(/updateSandFish\(carry \|\| fall \? 0 : wdt\)/)
    expect(main).toMatch(/circles: carry \|\| fall \? \[\] : ph\.offs/)
  })
  it('one shown pose (the sim\'s plus the carry\'s lift / yaw / pitch / roll) serves the cannons, crew, lanterns, the dinghy / sailboat and its logo', () => {
    expect(main).toMatch(/const shownPose = \(y: number\)[^\n]*poseOff\(\)\?\.yaw[^\n]*poseOff\(\)\?\.pitch[^\n]*poseOff\(\)\?\.roll/)
    expect(main).toMatch(/const poseOff = [^\n]*carry \? carryPoseNow : fall \? fallShown/) // (Q758: a rift's fall shares the offset)
    expect(main).toMatch(/const shipPoseNow = [^\n]*=> shownPose\(ship\.pos3D\.y\)/)
    expect(main).toMatch(/const pose = shipPoseNow\(\)/)
    expect(main).toMatch(/updateShipLanterns\(shipPoseNow\(\),/)
    expect(main).toMatch(/const dinghyItem = \(\): FleetItem => \{\n\s*const pose = shownPose\(heightAt\(SEED, sim\.x, sim\.z\) - sinkNow\(\) \+ \(poseOff\(\)\?\.lift \?\? 0\)\)[\s\S]*?\.\.\.pose, vx: sim\.vx/) // (Q750: the fight's sink is added to it)
    expect(main).toMatch(/add\('player', dinghyItem\(\)\.p/) // (the logo rides the dinghy's pose)
  })
  it('the spyglass flight also blocks a Fury (furyOk has !glassFly)', () => {
    expect(main).toMatch(/!glass\.on && !glassFly\n/)
  })
})

describe('Q558 S5: hull, cargo and the rest (main.ts)', () => {
  it('the hull loses hullHit points (2) but never goes below 1', () => {
    expect(K.hullHit).toBe(2)
    expect([5, 3, 2, 1].map((h) => stormHull(h, K.hullHit))).toEqual([3, 1, 1, 1])
  })
  it('beginCarry touches only the hull (a ship tier\'s): no cargo, coins, travellers or crew', () => {
    const body = /function beginCarry\([\s\S]*?\n}\n/.exec(main)![0]
    expect(body).toMatch(/hasHull\(playerVessel\) && !devNow\(\)\.attack\) playerHull = stormHull\(playerHull, TUNING\.fury\.hullHit\)/)
    expect(body).not.toMatch(/cargo|purse|coins|crew|stranded|travell|timber|hires/i)
    expect(body).toMatch(/f\.carried = true/) // (once per Fury)
  })
  it('only furyOk() ships are lifted, once per Fury, never while already carried', () => {
    expect(main).toMatch(/if \(!carry && wdt > 0 && furyOk\(\)\) \{ const f = furyCoreAt\(storms, sim\.x, sim\.z\); if \(f && !f\.carried && lightningRand\(lightning\) < pickChance\(wdt\)\) beginCarry\(f\) \}/)
    const ok = /const furyOk = \(\): boolean => ([^\n]+\n[^\n]+)/.exec(main)![1]!
    for (const need of ['blackout', 'shipKin()', 'vig', 'buildScene()', 'anyCine()', 'anyMenu()', 'fight', 'race', 'freeze.frozen', "trainDock.phase === 'idle'", "dock.phase === 'idle'", 'pause.paused', 'tour']) expect(ok, need).toContain(need)
  })
  it('input is locked while carried (the ship is kinematic, stepShip is skipped) and the camera follows the ship', () => {
    expect(main).toMatch(/const shipKin = \(\): boolean => [^\n]*\|\| !!carry/)
    expect(main).toMatch(/else if \(carry\) stepCarryNow\(wdt\)[^\n]*\n\s+else if \(fall\) stepFallNow\(\)[^\n]*\n\s+else if \(!trainKinematic\(trainDock\)/)
    expect(main).toMatch(/ship\.pos3D = vec3\(sim\.x, heightAt\(SEED, sim\.x, sim\.z\) - sinkNow\(\) \+ \(poseOff\(\)\?\.lift \?\? 0\), sim\.z\)/)
  })
  it('a save mid-carry keeps the DROP spot (and the Fury\'s carried flag is saved at once): a reload never lifts twice or lands in a rock', () => {
    expect(main).toMatch(/carry \? \{ \.\.\.sim, x: carry\.x1, z: carry\.z1, vx: 0, vz: 0 \} : sim,/)
    expect(/function beginCarry\([\s\S]*?\n}\n/.exec(main)![0]).toMatch(/saveStorms\(world\.seed, storms\); saveRunNow\(\)/)
  })
  it('the drop spot is checked against the world (isClear: rim, rifts, villages, rock / houseboat villages, forests, islands) and the solids', () => {
    const body = /function carryDropCheck\([\s\S]*?\n}\n/.exec(main)![0]
    expect(body).toMatch(/isClear\(x, z, r, pads/); expect(body).toMatch(/w\.hash/)
  })
})
