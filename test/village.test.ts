import { readdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { BERTH_GAP, DOCK_SLOTS, HOME, berthOf, dockBerthOf, floorOf, homeVillage, layoutVillage, nearestDock } from '../src/sim/village.ts'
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
    const shipped = [...glbs('public/assets/models'), ...glbs('public/assets/models/water', 'water/'), ...glbs('public/assets/models/shop', 'shop/'), ...glbs('public/assets/models/arena', 'arena/'), ...glbs('public/assets/models/forest', 'forest/'), ...glbs('public/assets/models/animals', 'animals/'), ...glbs('public/assets/models/train', 'train/')].sort() // water/ = the Watercraft Pack, shop/ = the Mini Shop kit (own colormaps)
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
  it('the floor is path_wood tiles only on the walkways (Q246, Q266, Q279, Q290), none outside the walls plus the pier branch, resting just above the pad', () => {
    for (const seed of [1, 2, 3]) {
      const v = layoutVillage(seed), floor = v.placements.filter((p) => p.model === 'nature-path_wood')
      expect(floor.length).toBeGreaterThan(40); expect(floor.length).toBeLessThan(0.5 * 15 * 29) // far fewer than the old full grid of 435 (Q290: only the walkways are planked)
      for (const p of floor) {
        expect(Math.hypot(p.x - v.cx, p.z - v.cz)).toBeLessThan(30) // (the branches to the piers of the dock slots at a = -8 and -22 reach 29 m)
        expect(p.scale).toBeCloseTo(2, 1)
        expect(p.y - TUNING.village.baseHeight).toBeGreaterThan(0.01) // dusty tiles sit a little lower, all stay above the pad
        expect(p.y - TUNING.village.baseHeight).toBeLessThan(0.03)
      }
    }
  })
  it('the central tower is a level taller than the corner towers, and its lantern sits on top (Q263, Q290: built from stacked pieces, one base at the bottom)', () => {
    const v = layoutVillage(1), top = (m: string) => Math.max(...v.placements.filter((p) => p.model === m).map((p) => p.y + MODEL_FOOTPRINTS[m]!.size[1]))
    expect(top('tower-watch')).toBeGreaterThan(top('tower-roof') + 2)
    expect(top('tower-watch')).toBeLessThan(top('tower-roof') + 5)
    const lamps = v.lanterns.map((l) => l.y)
    expect(Math.max(...lamps)).toBeCloseTo(top('tower-watch') + 0.5, 6)
    const centre = v.placements.filter((p) => p.model.startsWith('tower-') && Math.abs(p.x - v.cx) < 0.01 && Math.abs(p.z - v.cz) < 0.01)
    expect(centre.filter((p) => p.model === 'tower-base')).toHaveLength(1) // the base is at the bottom only (Q290)
    expect(centre.map((p) => p.model)).toEqual(['tower-base', 'tower-middle', 'tower-middle-windows', 'tower-middle', 'tower-middle-windows', 'tower-watch'])
  })
  it('has walls, a gate, 4 corner towers, a central tower and 4-6 houses with roofs', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const v = layoutVillage(seed)
      const count = (m: string) => v.placements.filter((p) => p.model === m).length
      expect(count('castle-gate')).toBe(1)
      expect(count('castle-wall')).toBeGreaterThan(40)
      expect(count('tower-base')).toBe(5) // 4 corners + the central tower's extra level
      expect(count('tower-middle-windows')).toBe(6) // 4 corner towers + the central tower's two (Q290)
      expect(count('tower-roof')).toBe(4)
      expect(count('tower-watch')).toBe(1)
      expect(count('structure-platform')).toBe(count('structure') + count('nature-tent_detailedOpen')) // every house and each stall stands on one; the walls, corner towers and central tower stand on the sand (Pavel 2026-11-14)
      expect(count('structure')).toBeGreaterThanOrEqual(4)
      expect(count('structure')).toBeLessThanOrEqual(6)
      expect(count('structure-roof')).toBe(count('structure'))
    }
  })
  it('keeps the dock, flag and barrels outside the walls, on the harbor side, and the ship starts clear of everything', () => {
    const v = homeVillage(1)
    const [hx, hz] = v.harbor
    const b = (x: number, z: number) => (x - v.cx) * hx + (z - v.cz) * hz // distance out along the harbor direction
    for (const p of v.placements.filter((q) => /dock|flag(?!-pennant)|barrel|crate|chest/.test(q.model))) expect(b(p.x, p.z), p.model).toBeGreaterThan(16)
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

describe('village floor (Q266)', () => {
  const isFloor = (p: { model: string }): boolean => p.model.startsWith('nature-path_wood')
  const local = (v: ReturnType<typeof layoutVillage>, p: { x: number; z: number }): [number, number] => {
    const [hx, hz] = v.harbor
    const dx = p.x - v.cx, dz = p.z - v.cz
    return [dx * -hz + dz * hx, dx * hx + dz * hz] // [a, b]
  }
  const base = (v: ReturnType<typeof layoutVillage>) => v.placements.filter((p) => p.model === 'nature-path_wood')

  it('is deterministic, a reasonable size, and does not move anything else in the layout', () => {
    for (const seed of [1, 2, 7]) {
      const v = layoutVillage(seed)
      expect(layoutVillage(seed).placements).toEqual(v.placements)
      expect(v.placements.filter(isFloor).length).toBeLessThanOrEqual(900)
      // the rest of the layout comes from the 'village' stream only: placing the floor drew nothing from it
      const rest = v.placements.filter((p) => !isFloor(p))
      expect(rest.length).toBe(v.placements.length - v.placements.filter(isFloor).length)
      expect(rest.filter((p) => p.model.startsWith('tower') || p.model === 'structure').length).toBeGreaterThanOrEqual(10)
    }
    // snapshot for seed 1 (taken from the layout before the floor change: towers' yaws and the houses' places)
    const snap = layoutVillage(1).placements.filter((p) => p.model === 'structure' || p.model === 'tower-roof').map((p) => [p.model, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2)])
    expect(snap).toEqual([['tower-roof', -19, 305.57, 4.71], ['tower-roof', 5.57, 319, 1.57], ['tower-roof', -5.57, 281, 3.14], ['tower-roof', 19, 294.43, 0], ['structure', 10.46, 295.86, 1.57], ['structure', -2.47, 289.09, 3.14], ['structure', 6.92, 303.66, 0], ['structure', -10.83, 302.89, 3.14], ['structure', 3.67, 311.56, 1.57], ['structure', -3.6, 307.39, 4.71]])
  })
  it('keeps every tile inside the walls (plus a tile) and uses several models, yaws and tints', () => {
    const v = homeVillage(1)
    const fl = v.placements.filter(isFloor)
    for (const p of fl) {
      const [a, b] = local(v, p)
      // Q290: the walkway runs out through the gate, down the column (a = 0) and along b = 18.5 to the pier's root
      expect(Math.abs(a) <= 14 + 1.2 && Math.abs(b) <= 14 + 1.2 || (a >= -23 && a <= 9 && b > 0 && b <= 19.5)).toBe(true)
    }
    expect(new Set(fl.map((p) => p.model)).size).toBeGreaterThan(1)
    expect(new Set(base(v).map((p) => Math.round(((p.yaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * 4))).size).toBeGreaterThan(1)
    expect(new Set(fl.map((p) => p.tint!.join())).size).toBeGreaterThan(20)
    for (const p of fl) expect(p.tint).toBeDefined()
  })
  it('has a walkway of planks from the gate to the tower (every plank is a path now, Q290), and dusty tiles by the corners', () => {
    const v = homeVillage(1)
    const tiles = base(v)
    const lum = (p: { tint?: readonly [number, number, number] }): number => (p.tint![0] + p.tint![1] + p.tint![2]) / 3
    const cell = (p: { x: number; z: number }): [number, number] => { const [a, b] = local(v, p); return [Math.round(a / 2), Math.round(b / 1.028)] }
    const path = new Set(tiles.map((p) => cell(p).join()))
    expect(path.size).toBeGreaterThan(15)
    // connected from the gate cell (0, 14) to the tower cell (0, 0) through path cells only
    const seen = new Set<string>(), todo: [number, number][] = [[0, 14]]
    while (todo.length) {
      const [i, j] = todo.pop()!, k = `${i},${j}`
      if (seen.has(k) || !path.has(k)) continue
      seen.add(k)
      todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
    }
    expect(seen.has('0,14')).toBe(true)
    expect(seen.has('0,0')).toBe(true)
    // dusty = the dust tint's red-to-blue ratio is the lowest; they exist and sit near a wall or corner
    const dusty = tiles.filter((p) => p.tint![0] / p.tint![2] < (TUNING.village.floorDustTint[0] / TUNING.village.floorDustTint[2] + TUNING.village.floorWeatherTint[0] / TUNING.village.floorWeatherTint[2]) / 2 && lum(p) > 0)
    // Q290: the walkway's weathered planks (TUNING.village.floorWeathered) are the variants now; dust needs a walkway near a wall or corner, and the house branches never reach one
    const weathered = tiles.filter((p) => Math.abs(lum(p) - lum({ tint: TUNING.village.floorWeatherTint })) < 0.2)
    expect(weathered.length).toBeGreaterThan(10)
    for (const p of dusty) { const [a, b] = local(v, p); expect(14 - Math.max(Math.abs(a), Math.abs(b)) < 3 || Math.hypot(14 - Math.abs(a), 14 - Math.abs(b)) < 7.5).toBe(true) }
  })
  it('floorOf is its own random stream (same seed, same floor, however the layout went)', () => {
    const at = (a: number, b: number): [number, number] => [a, b]
    expect(floorOf(3, at, 0, 0, [[4, 4]])).toEqual(floorOf(3, at, 0, 0, [[4, 4]]))
    expect(floorOf(3, at, 0, 0, [[4, 4]])).not.toEqual(floorOf(4, at, 0, 0, [[4, 4]]))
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

describe('dock slots (three docks per village, upgradable)', () => {
  const SEEDS30 = Array.from({ length: 30 }, (_, i) => i + 1)
  const loc = (v: ReturnType<typeof layoutVillage>, x: number, z: number): [number, number] => { const [hx, hz] = v.harbor; return [(x - v.cx) * -hz + (z - v.cz) * hx, (x - v.cx) * hx + (z - v.cz) * hz] }
  it('has 3 docks, slot 0 exactly the home dock and berth, seeds 1-30', () => {
    for (const s of SEEDS30) {
      const v = layoutVillage(s)
      expect(v.dockLevel).toBe(DOCK_SLOTS)
      expect(v.docks.map((d) => d.slot)).toEqual([0, 1, 2])
      expect(v.docks[0]).toMatchObject({ x: v.dock.x, z: v.dock.z, heading: v.dock.heading })
      expect(v.docks[0]!.berth).toEqual(v.berth)
      expect(v.berth).toEqual(berthOf(v.cx, v.cz, v.harbor))
    }
  })
  it('each dock has its own pier inside the pad, clear of houses, stalls, walls, the lane and the other docks; moor points and berths do not overlap', () => {
    for (const s of SEEDS30) {
      const v = layoutVillage(s), solids = v.colliders.filter((c) => c.kind !== 'dock'), piers = v.colliders.filter((c) => c.kind === 'dock')
      for (const p of v.placements.filter((q) => /platform-dock|flag-high/.test(q.model))) expect(Math.hypot(p.x - v.cx, p.z - v.cz), `seed ${s} ${p.model}`).toBeLessThan(TUNING.village.padRadius)
      for (const c of piers) {
        for (const o of solids) expect(Math.hypot(c.x - o.x, c.z - o.z), `seed ${s} pier vs ${o.kind}`).toBeGreaterThanOrEqual(c.r + o.r)
        const [a, b] = loc(v, c.x, c.z)
        expect(b, `seed ${s}`).toBeGreaterThan(16) // outside the walls
        expect(a < -3.5 - c.r - 0.5 || a > 4.5 + c.r + 0.5, `seed ${s}: pier clear of the ship lane (a -3.5..4.5)`).toBe(true)
      }
      for (const d of v.docks) {
        for (const o of solids) expect(Math.hypot(d.x - o.x, d.z - o.z), `seed ${s} dock ${d.slot} moor vs ${o.kind}`).toBeGreaterThanOrEqual(o.r + TUNING.collision.hullRadius)
        expect(Math.hypot(d.pier.x - d.x, d.pier.z - d.z)).toBeLessThan(10)
      }
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        expect(Math.hypot(v.docks[i]!.x - v.docks[j]!.x, v.docks[i]!.z - v.docks[j]!.z), `seed ${s} moor ${i},${j}`).toBeGreaterThan(10)
        expect(Math.hypot(v.docks[i]!.berth.x - v.docks[j]!.berth.x, v.docks[i]!.berth.z - v.docks[j]!.berth.z), `seed ${s} berth ${i},${j}`).toBeCloseTo(BERTH_GAP * (j - i), 6)
      }
    }
  })
  it('no loose decoration outside the walls is solid: every collider with b > 16 is a pier (kind dock)', () => {
    for (const s of SEEDS30) {
      const v = layoutVillage(s)
      for (const c of v.colliders) if (loc(v, c.x, c.z)[1] > 16.5) expect(c.kind, `seed ${s}`).toBe('dock')
      expect(v.placements.filter((p) => /^(barrel|crate|chest|crate-bottles|boat-row-small|nature-canoe|shop\/hand-truck)$/.test(p.model))).toHaveLength(0)
    }
  })
  it('the berths of the slots lie on the home berth line, BERTH_GAP apart toward the arriving side, with the same heading and leads', () => {
    const v = layoutVillage(1), [hx, hz] = v.harbor, rx = -hz, rz = hx
    for (let k = 0; k < DOCK_SLOTS; k++) {
      const b = dockBerthOf(v.cx, v.cz, v.harbor, k)
      expect(b.x).toBeCloseTo(v.berth.x - rx * k * BERTH_GAP); expect(b.z).toBeCloseTo(v.berth.z - rz * k * BERTH_GAP)
      expect(b.heading).toBe(v.berth.heading)
      expect(Math.hypot(b.entry.x - b.x, b.entry.z - b.z)).toBeCloseTo(50)
    }
  })
  it('dock levels 0..3: only the built slots have a pier, a dock and a berth (default all built); slot 0 comes first', () => {
    const pierCount = (lv: number): number => layoutVillage(1, HOME.cx, HOME.cz, HOME.harbor, lv).colliders.filter((c) => c.kind === 'dock').length
    expect([0, 1, 2, 3].map(pierCount)).toEqual([0, 5, 10, 14])
    for (let lv = 0; lv <= 3; lv++) {
      const v = layoutVillage(1, HOME.cx, HOME.cz, HOME.harbor, lv)
      expect(v.dockLevel).toBe(lv); expect(v.docks).toHaveLength(lv)
      expect(v.dock).toEqual(layoutVillage(1).dock) // the home moor point is geometry, always defined
    }
    expect(layoutVillage(1, HOME.cx, HOME.cz, HOME.harbor, 1).docks[0]).toEqual(layoutVillage(1).docks[0])
  })
  it('nearestDock picks the built dock nearest the ship', () => {
    const v = layoutVillage(1)
    for (const d of v.docks) expect(nearestDock(v, d.x + 1, d.z - 1)).toBe(d)
    expect(nearestDock({ dock: v.dock, docks: [] }, 5, 5)).toBe(v.dock)
  })
})
