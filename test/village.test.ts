import { readdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { BERTH_LEAD, DOCK_SLOTS, HOME, QUAY_W, berthOf, floorOf, homeVillage, layoutSeed, layoutVillage, nearestDock, PIER_IN } from '../src/sim/village.ts'
import { CLASS_TABLE, DOCKS_BY_SIZE, DOCK_LANE, SIZE_CLASSES, makeSpec, type SizeClass } from '../src/sim/villageSpec.ts'
import { setPads, heightAt } from '../src/sim/terrain.ts'
import { buildHash, hullCentres, nearby } from '../src/sim/collision.ts'
import { forward, newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { runScene, sceneByName, SCENES } from '../src/sim/testScenes.ts'
import { windAt } from '../src/sim/wind.ts'
import { sizesWorld } from '../src/sim/world.ts'

// These tests cover the wind-driven model; the game itself runs powered for now (TUNING.ship.windEnabled false), see the powered tests in ship.test.ts.
TUNING.ship.windEnabled = true

afterEach(() => setPads([]))

describe('model footprints', () => {
  it('cover every shipped model, and every model the village uses', () => {
    const glbs = (dir: string, prefix = ''): string[] => readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => prefix + f.slice(0, -4))
    const shipped = [...glbs('public/assets/models'), ...glbs('public/assets/models/water', 'water/'), ...glbs('public/assets/models/shop', 'shop/'), ...glbs('public/assets/models/arena', 'arena/'), ...glbs('public/assets/models/forest', 'forest/'), ...glbs('public/assets/models/animals', 'animals/'), 'chars/weapon-spear'].sort() // water/ = the Watercraft Pack, shop/ = the Mini Shop kit (own colormaps)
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
        expect(Math.hypot(p.x - v.cx, p.z - v.cz)).toBeLessThan(30) // (Q338: the home village has one dock, out of the gate at a = 0; its pier branch reaches about 15 m out of the wall)
        expect(p.scale).toBeCloseTo(2, 1)
        expect(p.y - TUNING.village.baseHeight).toBeGreaterThan(0.01) // dusty tiles sit a little lower, all stay above the pad
        expect(p.y - TUNING.village.baseHeight).toBeLessThan(0.03)
      }
    }
  })
  it('the central tower is a level taller than the corner towers, and its lantern sits on top (Q263, Q290: built from stacked pieces, one base at the bottom)', () => {
    const v = layoutVillage(1), top = (m: string) => Math.max(...v.placements.filter((p) => p.model === m).map((p) => p.y + MODEL_FOOTPRINTS[m]!.size[1]))
    expect(top('tower-watch')).toBeGreaterThan(top('tower-top') + 1) // (Q483: the corner towers are base + 3 middles + top, 10.8 m; the watch stands on base + 4 middles: 12.8 m)
    expect(top('tower-watch')).toBeLessThan(top('tower-top') + 5)
    const lamps = v.lanterns.map((l) => l.y)
    expect(Math.max(...lamps)).toBeCloseTo(top('tower-watch') - 2.785 + 1.4 + 0.15 - 0.4, 6) // (Q483: the watch's fire burns in the room: on its floor 1.4 m up the piece, the flame 0.15 above the pit, the point 0.4 under the flame)
    const centre = v.placements.filter((p) => p.model.startsWith('tower-') && Math.abs(p.x - v.cx) < 0.01 && Math.abs(p.z - v.cz) < 0.01)
    expect(centre.filter((p) => p.model === 'tower-base')).toHaveLength(1) // the base is at the bottom only (Q290)
    expect(centre.map((p) => p.model)).toEqual(['tower-base', 'tower-middle', 'tower-middle-windows', 'tower-middle', 'tower-middle-windows', 'tower-watch'])
  })
  it('Q483: a corner tower is a base, three middles (plain or windowed) and a top with a firepit on its floor and a fire over it; the guard post is beside it', () => {
    const v = layoutVillage(1), corner = (a: number, b: number): [number, number] => { const [hx, hz] = v.harbor; return [v.cx + a * -hz + b * hx, v.cz + a * hx + b * hz] }
    for (const [a, b] of v.spec.corners) {
      const [x, z] = corner(a, b), stack = v.placements.filter((p) => Math.hypot(p.x - x, p.z - z) < 0.01).sort((p, q) => p.y - q.y)
      const models = stack.map((p) => p.model)
      expect(models[0]).toBe('tower-base'); expect(models[4]).toBe('tower-top'); expect(models[5]).toBe('nature-campfire_stones')
      for (const m of models.slice(1, 4)) expect(['tower-middle', 'tower-middle-windows']).toContain(m)
      const top = stack[4]!, pit = stack[5]!, fire = v.lanterns.find((l) => Math.hypot(l.x - x, l.z - z) < 0.01)!
      expect(pit.y).toBeGreaterThan(top.y + 2.0); expect(pit.y).toBeLessThan(top.y + 2.2) // on the floor, 2.015 m up the top
      expect(fire.y + 0.4).toBeGreaterThan(pit.y); expect(fire.y + 0.4).toBeLessThan(pit.y + 0.5) // the flame starts just over the stones
    }
    expect(v.guards).toHaveLength(4)
    for (const g of v.guards) expect(Math.min(...v.spec.corners.map(([a, b]) => Math.hypot(g.x - corner(a, b)[0], g.z - corner(a, b)[1])))).toBeCloseTo(0.85, 6)
  })
  it('Q484 / Q486: every entrance has a wall torch on each side (outside face, a stick from the wall), the quay torches stand on spears, nothing hovers', () => {
    const sized = sizesWorld(1).villages.map((w) => w.village) // (every size class and wall shape: side-dock gates, stalls, gardens)
    for (const [seed, v] of [...[1, 2, 3].map((s) => [s, layoutVillage(s)] as const), ...sized.map((w, i) => [100 + i, w] as const)]) {
      const sticks = v.lanterns.filter((l) => l.stick)
      expect(sticks).toHaveLength(2 * v.placements.filter((p) => p.model === 'castle-gate').length) // a pair at the gate and at every side dock's gate
      for (const l of sticks) { expect(l.stick!.y).toBeLessThan(l.y); expect(Math.hypot(l.stick!.x - l.x, l.stick!.z - l.z)).toBeGreaterThan(0.3) }
      const spears = v.placements.filter((p) => p.model === 'chars/weapon-spear' && p.dock !== undefined) // (the quay's; the stalls' and the garden's have no dock tag)
      expect(spears.length).toBe(2 * v.docks.length)
      for (const s of spears) expect(v.lanterns.some((l) => Math.hypot(l.x - s.x, l.z - s.z) < 0.01 && l.y > s.y + 1)).toBe(true)
      for (const l of v.lanterns.filter((q) => !q.stick)) { // every other fire burns on a holder: its flame (0.4 m over the point) starts between the holder's top and 0.45 m above it (a firepit's stones, a spear's tip)
        const flame = l.y + 0.4
        const holders = v.placements.filter((p) => (p.model === 'nature-campfire_stones' || p.model === 'chars/weapon-spear') && Math.hypot(p.x - l.x, p.z - l.z) < 0.5)
        const tops = holders.map((p) => p.y + MODEL_FOOTPRINTS[p.model]!.max[1] * (p.scale ?? 1))
        expect(tops.some((t) => flame >= t - 0.05 && flame <= t + 0.45), `seed ${seed} fire at ${l.x.toFixed(1)},${l.z.toFixed(1)} flame ${flame.toFixed(2)} holder tops ${tops.map((t) => t.toFixed(2))}`).toBe(true)
      }
    }
  })
  it('has walls, a gate, 4 corner towers, a central tower and 4-6 houses with roofs', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const v = layoutVillage(seed)
      const count = (m: string) => v.placements.filter((p) => p.model === m).length
      expect(count('castle-gate')).toBe(1)
      expect(count('castle-wall')).toBeGreaterThan(40)
      expect(count('tower-base')).toBe(5) // 4 corners + the central tower's extra level
      expect(count('tower-middle') + count('tower-middle-windows')).toBe(4 * 3 + 4) // 4 corner towers' three random middles each + the central tower's four (Q290, Q483)
      expect(count('tower-top')).toBe(4)
      expect(count('tower-roof')).toBe(0)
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
    for (const p of v.placements.filter((q) => /dock|flag(?!-pennant)|barrel|crate|chest/.test(q.model))) expect(b(p.x, p.z), p.model).toBeGreaterThan(p.model === 'structure-platform-dock' ? 14 + PIER_IN[0] - 0.01 : 16) // (2026-11-20: the pier's first tile starts in the gate)
    expect(b(v.dock.x, v.dock.z)).toBeGreaterThan(20)
    // Q338: the moor lies along the wall (heading +a, across the harbor direction), the ship beside the quay on the lane.
    const [fx, fz] = forward(v.dock.heading)
    expect(fx * hx + fz * hz).toBeCloseTo(0)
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
    // snapshot for seed 1 (taken from the layout before the floor change; Q483 swapped the roof for the top, same yaws: proof that the towers' own stream left the layout's draws alone: towers' yaws and the houses' places)
    const snap = layoutVillage(1).placements.filter((p) => p.model === 'structure' || p.model === 'tower-top').map((p) => [p.model, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2)])
    expect(snap).toEqual([['tower-top', -19, 305.57, 4.71], ['tower-top', 5.57, 319, 1.57], ['tower-top', -5.57, 281, 3.14], ['tower-top', 19, 294.43, 0], ['structure', 10.46, 295.86, 1.57], ['structure', -2.47, 289.09, 3.14], ['structure', 6.92, 303.66, 0], ['structure', -10.83, 302.89, 3.14], ['structure', 3.67, 311.56, 1.57], ['structure', -3.6, 307.39, 4.71]])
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
    const s = newShip(v.cx - hx * 26, v.cz - hz * 26, Math.atan2(-hx, -hz)) // (v.dock.heading now runs along the wall; this faces the harbor direction, toward the village from behind it: forward = (hx, hz))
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
      const s = newShip(v.cx - v.harbor[0] * 24, v.cz - v.harbor[1] * 24, Math.atan2(-v.harbor[0], -v.harbor[1]))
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
    const free = newShip(v.cx - v.harbor[0] * 24, v.cz - v.harbor[1] * 24, Math.atan2(-v.harbor[0], -v.harbor[1]))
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
    const h = buildHash(v.colliders.filter((c) => c.kind !== 'dock')) // (Q338: the gate dock's pier runs out along the gate's axis and would stop the ship first; leave it out to test the gate alone)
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
  it('free sailing starts on the lane beside the quay, facing along the wall (Q338; it faced out to sea before), with the opening wind on the beam: healthy speed after 15 s, for several seeds, without touching anything', () => {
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
      const [fx, fz] = forward(v.dock.heading) // Q338: the start lies beside the quay facing along the wall, across the harbor direction
      expect(fx * v.harbor[0] + fz * v.harbor[1]).toBeCloseTo(0)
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

describe('dock slots (Q338: one dock per wall side, 1-3 by size class, upgradable)', () => {
  const SEEDS30 = Array.from({ length: 30 }, (_, i) => i + 1)
  const loc = (v: ReturnType<typeof layoutVillage>, x: number, z: number): [number, number] => { const [hx, hz] = v.harbor; return [(x - v.cx) * -hz + (z - v.cz) * hx, (x - v.cx) * hx + (z - v.cz) * hz] }
  const HARBOR: readonly [number, number] = [0, 1]
  /** A village of the given class and shape at the origin (harbor [0, 1]: a = -x, b = z), `level` docks built (default all). */
  const big = (size: SizeClass, shape: Parameters<typeof makeSpec>[1], seed = 1, level = DOCK_SLOTS): ReturnType<typeof layoutVillage> =>
    layoutVillage(layoutSeed(seed, 1), 0, 0, HARBOR, level, makeSpec(size, shape, { along: false, mirror: false, houseRoll: 0.5 }))
  const everyClass = SIZE_CLASSES.flatMap((size) => CLASS_TABLE[size].shapes.map((shape) => ({ size, shape })))
  it('the docks per village follow the size class (XS 1, S 1, M 2, L 2, XL 3); the home village (a hamlet) has one, slot 0 exactly the home dock and berth, seeds 1-30', () => {
    expect(DOCKS_BY_SIZE).toEqual({ XS: 1, S: 1, M: 2, L: 2, XL: 3 })
    expect(Math.max(...Object.values(DOCKS_BY_SIZE))).toBe(DOCK_SLOTS)
    for (const s of SEEDS30) {
      const v = layoutVillage(s)
      expect(v.size).toBe('S'); expect(v.dockMax).toBe(1)
      expect(v.dockLevel).toBe(1) // DOCK_SLOTS = 'all of them', clamped to the village's maximum
      expect(v.docks.map((d) => d.slot)).toEqual([0])
      expect(v.sites.map((q) => [q.slot, q.built])).toEqual([[0, true]])
      expect(v.docks[0]).toMatchObject({ x: v.dock.x, z: v.dock.z, heading: v.dock.heading })
      expect(v.docks[0]!.berth).toEqual(v.berth)
      expect(v.berth).toEqual(berthOf(v.cx, v.cz, v.harbor)) // the routes' berth, unchanged
    }
    for (const { size, shape } of everyClass) {
      const v = big(size, shape)
      expect(v.dockMax, `${size} ${shape}`).toBe(DOCKS_BY_SIZE[size])
      expect(v.docks.map((d) => d.slot), `${size} ${shape}`).toEqual(Array.from({ length: DOCKS_BY_SIZE[size] }, (_, i) => i))
      expect(v.docks[0]!.berth, `${size} ${shape}`).toEqual(berthOf(v.cx, v.cz, v.harbor, v.front)) // slot 0 is always the gate dock on the old berth line
    }
  })
  it('each dock has its own pier and quay inside the pad, clear of houses, stalls, walls and the other docks; the moors are beside the quays, one lane per wall side', () => {
    for (const s of SEEDS30) for (const { size, shape } of everyClass) {
      const v = big(size, shape, s), tag = `seed ${s} ${size} ${shape}`, solids = v.colliders.filter((c) => c.kind !== 'dock'), piers = v.colliders.filter((c) => c.kind === 'dock')
      expect(piers, tag).toHaveLength(11 * v.docks.length) // 5 pier tiles + 5 quay tiles each, and the tile between the gate and the pier (the one IN the gate has no circle)
      for (const p of v.placements.filter((q) => /platform-dock|flag-high/.test(q.model))) expect(Math.hypot(p.x - v.cx, p.z - v.cz), `${tag} ${p.model}`).toBeLessThan(TUNING.village.padRadius + v.padExtra)
      for (const c of piers) for (const o of solids) expect(Math.hypot(c.x - o.x, c.z - o.z), `${tag} pier vs ${o.kind}`).toBeGreaterThanOrEqual(c.r + o.r)
      for (const d of v.docks) {
        for (const o of solids) expect(Math.hypot(d.x - o.x, d.z - o.z), `${tag} dock ${d.slot} moor vs ${o.kind}`).toBeGreaterThanOrEqual(o.r + TUNING.collision.hullRadius)
        // the ship lies beside the quay's middle on the lane: DOCK_LANE - QUAY_W - 0.6 = 4.4 m from the quay's ship side, heading along the wall
        expect(Math.hypot(d.pier.x - d.x, d.pier.z - d.z), tag).toBeCloseTo(DOCK_LANE - QUAY_W - 0.6, 6)
        expect(d.berth.x).toBe(d.x); expect(d.berth.z).toBe(d.z); expect(d.berth.heading).toBe(d.heading)
        expect(Math.hypot(d.berth.entry.x - d.x, d.berth.entry.z - d.z), tag).toBeCloseTo(BERTH_LEAD)
        const [fx, fz] = forward(d.heading), site = v.sites[d.slot]!
        expect(Math.abs(fx * site.out[0] + fz * site.out[1]), `${tag} the moor heading is along the wall`).toBeLessThan(1e-6)
      }
      for (let i = 0; i < v.docks.length; i++) for (let j = i + 1; j < v.docks.length; j++)
        expect(Math.hypot(v.docks[i]!.x - v.docks[j]!.x, v.docks[i]!.z - v.docks[j]!.z), `${tag} moor ${i},${j}`).toBeGreaterThan(20) // (each wall has its own lane: no two moors share a berth line)
    }
  })
  it('the side docks stand on the side walls: slot 0 out of the gate wall (pier along a = 0), slot 1 on the wall facing +a, slot 2 on the wall facing -a; the lanes run along their walls', () => {
    for (const { size, shape } of everyClass.filter((c) => DOCKS_BY_SIZE[c.size] === 3)) {
      const v = big(size, shape), tag = `${size} ${shape}`, [hx, hz] = v.harbor
      expect(v.sites).toHaveLength(3)
      // the world vectors in the village frame: a = (-hz, hx) . d, b = (hx, hz) . d
      const frame = (d: [number, number]): [number, number] => [d[0] * -hz + d[1] * hx, d[0] * hx + d[1] * hz]
      const [o0, o1, o2] = v.sites.map((q) => frame(q.out)) as [number, number][]
      expect(o0![0], tag).toBeCloseTo(0); expect(o0![1], tag).toBeCloseTo(1) // out of the gate wall, toward the harbor
      expect(o1![0], `${tag} slot 1 faces +a`).toBeGreaterThan(0.5)
      expect(o2![0], `${tag} slot 2 faces -a`).toBeLessThan(-0.5)
      for (const q of v.sites) { // the quay lies DOCK_LANE - QUAY_W... out from its root, along the site's out vector
        expect((q.quay.x - q.root.x) * q.out[0] + (q.quay.z - q.root.z) * q.out[1], `${tag} slot ${q.slot}`).toBeCloseTo(QUAY_W, 6)
      }
      for (const d of v.docks) { // the lane (moor) is DOCK_LANE out from the wall point of its site, parallel to the wall
        const q = v.sites[d.slot]!
        expect((d.x - q.root.x) * q.out[0] + (d.z - q.root.z) * q.out[1], `${tag} slot ${d.slot}`).toBeCloseTo(DOCK_LANE, 6)
      }
    }
  })
  it('no loose decoration outside the walls is solid, except the docks (kind dock) of the gate wall and the side walls and the like', () => {
    for (const s of SEEDS30) {
      const v = layoutVillage(s)
      for (const c of v.colliders) if (loc(v, c.x, c.z)[1] > 16.5) expect(c.kind, `seed ${s}`).toBe('dock')
      expect(v.placements.filter((p) => /^(barrel|crate|chest|crate-bottles|boat-row-small|nature-canoe|shop\/hand-truck)$/.test(p.model))).toHaveLength(0)
    }
  })
  it('dock levels 0..dockMax: only the built slots have a dock; every unbuilt site is a broken dock (the 2 tiles from its gate, 2 weathered pier tiles + 3 loose, askew ones lying in the sand; no lumber or crate lying there); the default is the perfect world', () => {
    const logs = (v: ReturnType<typeof layoutVillage>): number => v.placements.filter((p) => /^nature-log/.test(p.model)).length
    const pierCount = (v: ReturnType<typeof layoutVillage>): number => v.colliders.filter((c) => c.kind === 'dock').length
    for (const { size, shape } of everyClass) {
      const max = DOCKS_BY_SIZE[size]
      for (let lv = 0; lv <= max; lv++) {
        const v = big(size, shape, 1, lv), tag = `${size} ${shape} level ${lv}`
        expect(v.dockLevel, tag).toBe(lv); expect(v.docks, tag).toHaveLength(lv)
        expect(v.sites.map((q) => q.built), tag).toEqual(Array.from({ length: max }, (_, i) => i < lv))
        expect(pierCount(v), tag).toBe(lv * 11 + (max - lv) * 3) // a dock: 11 circles; a site: 1 (to the wall) + 2 standing tiles (the tile in the gate and the 3 loose ones lying in the sand have none)
        for (const p of v.placements.filter((q) => q.model === 'structure-platform-dock')) expect(p.y + 0.83, `${tag}: every dock plank top above the sand`).toBeGreaterThan(TUNING.village.baseHeight) // (review 2026-11-20: the sunk ones were buried)
        expect(logs(v) - logs(big(size, shape)), `${tag} (the dressing has logs of its own: compare with the perfect world)`).toBe(0) // (2026-11-20: no building materials at a site: the village asks for timber)
        expect(v.placements.filter((p) => p.model === 'crate').length - big(size, shape).placements.filter((p) => p.model === 'crate').length, tag).toBe(0)
        expect(v.placements.filter((p) => p.model === 'structure-platform-dock' && p.tint).length, `${tag} weathered site planks`).toBe((max - lv) * 7)
        expect(v.dock, tag).toEqual(big(size, shape).dock) // the free-sailing start is geometry, always defined
      }
      expect(big(size, shape, 1, 99).dockLevel).toBe(max) // clamped to the maximum
      expect(big(size, shape, 1, -3).dockLevel).toBe(0) // and to zero
      expect(big(size, shape, 1, 1).docks[0]).toEqual(big(size, shape).docks[0]) // a dock is the same built at any level
    }
    expect(layoutVillage(1, HOME.cx, HOME.cz, HOME.harbor, 0).docks).toHaveLength(0)
    expect(layoutVillage(1, HOME.cx, HOME.cz, HOME.harbor, 0).sites.map((q) => q.built)).toEqual([false])
  })
  it('nearestDock picks the built dock nearest the ship', () => {
    const v = layoutVillage(1)
    for (const d of v.docks) expect(nearestDock(v, d.x + 1, d.z - 1)).toBe(d)
    expect(nearestDock({ dock: v.dock, docks: [] }, 5, 5)).toBe(v.dock)
  })
})
