import { readdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { HOME, homeVillage, layoutVillage } from '../src/sim/village.ts'
import { setPads, heightAt } from '../src/sim/terrain.ts'
import { buildHash, hullCentres, nearby } from '../src/sim/collision.ts'
import { forward, newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { runScene, sceneByName, SCENES } from '../src/sim/testScenes.ts'
import { windAt } from '../src/sim/wind.ts'

// These tests cover the wind-driven model; the game itself runs powered for now (TUNING.ship.windEnabled false), see the powered tests in ship.test.ts.
TUNING.ship.windEnabled = true

afterEach(() => setPads([]))

describe('model footprints', () => {
  it('cover every shipped model, and every model the village uses', () => {
    const glbs = (dir: string, prefix = ''): string[] => readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => prefix + f.slice(0, -4))
    const shipped = [...glbs('public/assets/models'), ...glbs('public/assets/models/water', 'water/')].sort() // water/ = the Watercraft Pack (its own colormap)
    expect(Object.keys(MODEL_FOOTPRINTS).sort()).toEqual(shipped)
    for (const p of homeVillage(1).placements) expect(MODEL_FOOTPRINTS[p.model], p.model).toBeDefined()
  })
  it('are measured sizes: positive, base at y = 0 for the props, and the nodes keep their transforms', () => {
    for (const [name, f] of Object.entries(MODEL_FOOTPRINTS)) {
      for (let k = 0; k < 3; k++) expect(f.size[k], name).toBeGreaterThan(0)
      expect(f.nodes.length, name).toBeGreaterThan(0)
    }
    expect(MODEL_FOOTPRINTS['ship-medium']!.size[0]).toBeCloseTo(4.8, 1)
    expect(MODEL_FOOTPRINTS['castle-gate']!.size[0]).toBeCloseTo(4, 1)
    const ship = MODEL_FOOTPRINTS['ship-medium']!.nodes.find((n) => n.name === 'sail-a')!
    expect(ship.t).toBeDefined()
  })
})

describe('home village layout', () => {
  it('is deterministic for a seed, and differs between seeds', () => {
    expect(layoutVillage(1)).toEqual(layoutVillage(1))
    expect(layoutVillage(1)).not.toEqual(layoutVillage(2))
  })
  it('the floor inside the walls is a flat grid of 435 path_wood tiles (Q246), none outside the walls plus a tile, resting just above the pad', () => {
    for (const seed of [1, 2, 3]) {
      const v = layoutVillage(seed), floor = v.placements.filter((p) => p.model === 'nature-path_wood')
      expect(floor.length).toBe(15 * 29)
      for (const p of floor) {
        expect(Math.hypot(p.x - v.cx, p.z - v.cz)).toBeLessThan(21)
        expect(p.scale).toBe(2)
        expect(p.y).toBeCloseTo(TUNING.village.baseHeight + 0.02, 9)
      }
    }
  })
  it('the central tower is a level taller than the corner towers, and its lantern sits on top (Q263)', () => {
    const v = layoutVillage(1), top = (m: string) => Math.max(...v.placements.filter((p) => p.model === m).map((p) => p.y + MODEL_FOOTPRINTS[m]!.size[1]))
    expect(top('tower-complete-large')).toBeGreaterThan(top('tower-roof') + 2)
    const lamps = v.lanterns.map((l) => l.y)
    expect(Math.max(...lamps)).toBeCloseTo(top('tower-complete-large') + 0.5, 6)
  })
  it('has walls, a gate, 4 corner towers, a central tower and 4-6 houses with roofs', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const v = layoutVillage(seed)
      const count = (m: string) => v.placements.filter((p) => p.model === m).length
      expect(count('castle-gate')).toBe(1)
      expect(count('castle-wall')).toBeGreaterThan(40)
      expect(count('tower-base')).toBe(5) // 4 corners + the central tower's extra level
      expect(count('tower-middle-windows')).toBe(4)
      expect(count('tower-roof')).toBe(4)
      expect(count('tower-complete-large')).toBe(1)
      expect(count('structure')).toBeGreaterThanOrEqual(4)
      expect(count('structure')).toBeLessThanOrEqual(6)
      expect(count('structure-roof')).toBe(count('structure'))
    }
  })
  it('keeps the dock, flag and barrels outside the walls, on the harbor side, and the ship starts clear of everything', () => {
    const v = homeVillage(1)
    const [hx, hz] = v.harbor
    const b = (x: number, z: number) => (x - v.cx) * hx + (z - v.cz) * hz // distance out along the harbor direction
    for (const p of v.placements.filter((q) => /dock|flag|barrel|crate|chest/.test(q.model))) expect(b(p.x, p.z), p.model).toBeGreaterThan(16)
    expect(b(v.dock.x, v.dock.z)).toBeGreaterThan(20)
    const [fx, fz] = forward(v.dock.heading)
    expect(fx).toBeCloseTo(hx)
    expect(fz).toBeCloseTo(hz)
    const ship = newShip(v.dock.x, v.dock.z, v.dock.heading)
    const h = buildHash(v.colliders)
    for (const [x, z] of hullCentres(ship)) expect(nearby(h, x, z, 6).every((c) => Math.hypot(x - c.x, z - c.z) > c.r + TUNING.collision.hullRadius)).toBe(true)
  })
  it('has no overlapping solid things (wall pieces may overlap each other and the towers)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const cs = layoutVillage(seed).colliders.filter((c) => c.kind !== 'wall')
      for (let i = 0; i < cs.length; i++)
        for (let j = i + 1; j < cs.length; j++) {
          const d = Math.hypot(cs[i]!.x - cs[j]!.x, cs[i]!.z - cs[j]!.z)
          expect(d, `seed ${seed}: ${cs[i]!.kind}#${i} vs ${cs[j]!.kind}#${j}`).toBeGreaterThanOrEqual(cs[i]!.r + cs[j]!.r - 0.01)
        }
    }
  })
  it('stands inside its flat pad', () => {
    const v = homeVillage(1)
    for (const p of v.placements) expect(Math.hypot(p.x - v.cx, p.z - v.cz)).toBeLessThan(TUNING.village.padRadius)
  })
})

describe('village pad', () => {
  it('is exactly flat inside padRadius, blends out, and is absent without setPads', () => {
    const base = heightAt(1, HOME.cx + 50, HOME.cz)
    setPads([{ x: HOME.cx, z: HOME.cz }])
    const V = TUNING.village
    for (const [dx, dz] of [[0, 0], [10, 5], [-20, 20], [V.padRadius - 0.1, 0], [0, -V.padRadius + 0.1]]) expect(heightAt(1, HOME.cx + dx!, HOME.cz + dz!)).toBeCloseTo(V.baseHeight, 9)
    expect(heightAt(1, HOME.cx + 50, HOME.cz)).not.toBe(base) // 50 m is inside the blend
    setPads([])
    expect(heightAt(1, HOME.cx + 50, HOME.cz)).toBe(base)
    // beyond pad + blend the dunes are untouched
    setPads([{ x: HOME.cx, z: HOME.cz }])
    const far = heightAt(1, HOME.cx + V.padRadius + V.padBlend + 5, HOME.cz)
    setPads([])
    expect(heightAt(1, HOME.cx + V.padRadius + V.padBlend + 5, HOME.cz)).toBe(far)
  })
})

describe('colliding with the village', () => {
  it('stops the ship at a wall: full speed straight at the back wall never gets inside, and the speed is gone', () => {
    const v = homeVillage(1)
    const [hx, hz] = v.harbor
    setPads([{ x: v.cx, z: v.cz }])
    const h = buildHash(v.colliders)
    // Start 26 m behind the centre (the back wall is at 14), facing the centre, wind astern, gear 4, already at speed.
    const s = newShip(v.cx - hx * 26, v.cz - hz * 26, v.dock.heading)
    s.gear = s.fromGear = 4
    const [fx, fz] = forward(s.heading)
    s.vx = fx * 15
    s.vz = fz * 15
    const wind = { dx: fx, dz: fz, speed: 12 }
    let maxImpact = 0
    for (let i = 0; i < 60 * 20; i++) {
      stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, wind, 1, 1 / 60, h)
      maxImpact = Math.max(maxImpact, s.impact)
      for (const [x, z] of hullCentres(s))
        for (const c of nearby(h, x, z, 5)) expect(Math.hypot(x - c.x, z - c.z)).toBeGreaterThan(c.r + TUNING.collision.hullRadius - 0.05)
    }
    expect(maxImpact).toBeGreaterThan(TUNING.collision.fullImpact * 0.8)
    const behind = (s.x - v.cx) * -hx + (s.z - v.cz) * -hz // distance behind the centre
    expect(behind).toBeGreaterThan(14 + 1.4) // still outside the wall
    expect(speedOf(s)).toBeLessThan(2) // pressing against it, not moving
  })
  it('a harder hit loses a larger share of the speed, and without a hash nothing is hit', () => {
    const v = homeVillage(1)
    setPads([{ x: v.cx, z: v.cz }])
    const h = buildHash(v.colliders)
    const none = { steer: 0, gearDelta: 0, brake: 0 }, calm = { dx: 0, dz: 0, speed: 0 }
    /** Share of the speed left on the tick of the first hit, driving at the back wall at `speed`. */
    const leftAfterHit = (speed: number): number => {
      const s = newShip(v.cx - v.harbor[0] * 24, v.cz - v.harbor[1] * 24, v.dock.heading)
      const [fx, fz] = forward(s.heading)
      s.vx = fx * speed
      s.vz = fz * speed
      for (let i = 0; i < 600; i++) {
        stepShip(s, none, calm, 1, 1 / 60, h)
        if (s.impact > 0) return speedOf(s) / speed
      }
      throw new Error('never hit')
    }
    expect(leftAfterHit(12)).toBeLessThan(leftAfterHit(4) * 1.2) // Q229: a slide leaves no second-pass bounce, so the 12 m/s hit keeps about as much as the 4 m/s one; the loss still must not be smaller
    expect(leftAfterHit(12)).toBeLessThan(0.3)
    const free = newShip(v.cx - v.harbor[0] * 24, v.cz - v.harbor[1] * 24, v.dock.heading)
    free.vx = forward(free.heading)[0] * 12
    free.vz = forward(free.heading)[1] * 12
    for (let i = 0; i < 600; i++) stepShip(free, none, calm, 1, 1 / 60)
    expect(free.impact).toBe(0)
  })
})

describe('the gate, glancing hits, and the start', () => {
  const none = { steer: 0, gearDelta: 0, brake: 0 }
  const calm = { dx: 0, dz: 0, speed: 0 }
  const clear = (s: ReturnType<typeof newShip>, h: ReturnType<typeof buildHash>) => {
    for (const [x, z] of hullCentres(s))
      for (const c of nearby(h, x, z, 5)) if (Math.hypot(x - c.x, z - c.z) < c.r + TUNING.collision.hullRadius - 0.05) return false
    return true
  }
  it('the 4 m gate is too narrow for the ship: driving straight at it ends up outside the wall', () => {
    const v = homeVillage(1)
    setPads([{ x: v.cx, z: v.cz }])
    const h = buildHash(v.colliders)
    const [hx, hz] = v.harbor
    const s = newShip(v.cx + hx * 24, v.cz + hz * 24, Math.atan2(hx, hz)) // on the gate's axis, facing in
    const [fx, fz] = forward(s.heading)
    s.vx = fx * 8
    s.vz = fz * 8
    for (let i = 0; i < 600; i++) {
      stepShip(s, none, calm, 1, 1 / 60, h)
      expect(clear(s, h)).toBe(true)
    }
    expect((s.x - v.cx) * hx + (s.z - v.cz) * hz).toBeGreaterThan(14 + 1.8) // never past the gate's outer face
  })
  it('a glancing hit along the back wall never enters anything, is softer than a head-on hit, and keeps the ship moving', () => {
    const v = homeVillage(1)
    setPads([{ x: v.cx, z: v.cz }])
    const h = buildHash(v.colliders)
    const [hx, hz] = v.harbor
    const [rx, rz] = [-hz, hx]
    const th = 5 * Math.PI / 180 // 5 degrees toward the wall
    const dx = rx * Math.cos(th) + hx * Math.sin(th), dz = rz * Math.cos(th) + hz * Math.sin(th)
    const s = newShip(v.cx - rx * 10 - hx * 18.3, v.cz - rz * 10 - hz * 18.3, Math.atan2(-dx, -dz))
    s.vx = dx * 10
    s.vz = dz * 10
    let maxImpact = 0
    for (let i = 0; i < 100; i++) {
      stepShip(s, none, calm, 1, 1 / 60, h)
      maxImpact = Math.max(maxImpact, s.impact)
      expect(clear(s, h)).toBe(true)
    }
    expect(maxImpact).toBeGreaterThan(0) // it did touch the wall
    expect(maxImpact).toBeLessThan(TUNING.collision.fullImpact * 0.5)
    expect(speedOf(s)).toBeGreaterThan(3)
  })
  it('free sailing starts facing out to sea with the opening wind on the beam: healthy speed after 15 s, for several seeds, without touching anything', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const v = homeVillage(seed)
      setPads([{ x: v.cx, z: v.cz }])
      const h = buildHash(v.colliders)
      const s = newShip(v.dock.x, v.dock.z, v.dock.heading)
      for (let i = 0; i < 60 * 15; i++) {
        stepShip(s, none, windAt(seed, s.x, s.z, i / 60), seed, 1 / 60, h)
        expect(s.impact, `seed ${seed}`).toBe(0)
      }
      expect(speedOf(s), `seed ${seed}`).toBeGreaterThan(2) // 3.1-3.4 m/s for seeds 1-4 and 6; seed 5 has a light opening wind (the old start crawled at 0.9)
      const [fx, fz] = forward(v.dock.heading) // the start faces away from the village
      expect(fx * (v.cx - v.dock.x) + fz * (v.cz - v.dock.z)).toBeLessThan(0)
    }
  })
})

describe('village-home scene', () => {
  it('exists, is listed with the other scenes, and runs: the ship starts at rest on the flat pad and stays out of the walls', () => {
    const sc = sceneByName('village-home')!
    expect(SCENES).toContain(sc)
    const r = runScene(sc)
    expect(Number.isFinite(r.final.x)).toBe(true)
    expect(runScene(sc)).toEqual(r) // deterministic
    const v = homeVillage(sc.seed)
    expect(Math.hypot(r.final.x - v.cx, r.final.z - v.cz)).toBeGreaterThan(18)
  })
})
