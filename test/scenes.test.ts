import { beforeEach, describe, expect, it } from 'vitest'
import { MENU_SCENES, MENU_SCENE_NAMES, SCENES, findSlope, pirateSpot, runScene, sceneByName, scenePirates, sceneStart, sceneWind } from '../src/sim/testScenes.ts'
import { canSee, inSight, lineOfSight, sightRange } from '../src/sim/pirates.ts'
import { getWorld } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { forward, gradientAt, speedOf } from '../src/sim/shipPhysics.ts'
import { heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'

// These tests cover the wind-driven model; the game itself runs powered for now (TUNING.ship.windEnabled false), see the powered tests in ship.test.ts.
TUNING.ship.windEnabled = true

const scene = (name: string) => sceneByName(name)!

describe('test scenes', () => {
  it('have unique names and descriptions', () => {
    expect(new Set(SCENES.map((s) => s.name)).size).toBe(SCENES.length)
    for (const s of SCENES) expect(s.description.length, s.name).toBeGreaterThan(20)
  })
  it('are deterministic, and never touch TUNING.terrain (even tweaked values) or leave an override behind', () => {
    TUNING.terrain.duneHeight = 3 // as if tuned in the panel
    try {
      const before = { ...TUNING.terrain }
      const a = runScene(scene('drive-flat')), b = runScene(scene('drive-flat'))
      expect(a).toEqual(b)
      expect(TUNING.terrain).toEqual(before)
      expect(heightAt(1, 40, 40)).not.toBe(0) // the override was cleared after the run
    } finally {
      TUNING.terrain.duneHeight = 7.5
    }
  })
  it('the existing scenes are unchanged by the village work (same ground, same runs, no village pad leaks out)', () => {
    // Pinned before M2 slice 1: [final x, final z, final heading, max speed, progress].
    const pinned: Record<string, number[]> = {
      'drive-flat': [0, -201.7713, 0, 7.5345, 201.7713],
      'drive-dunes': [-0.4179, -369.7289, 0, 10.056, 369.7289], // (re-pinned 2026-11-25: the rounded dune corners, Q681 TUNING.terrain.duneRound, lower the crests: the run gets 1.5 m further)
      'gear-hill-low': [29.8391, -17.9131, -0.4782, 3.7858, 65.1481], // (re-pinned 2026-11-25 with drive-dunes: the rounded dune corners)
      'gear-hill-high': [24.4492, -7.6804, -0.4782, 8.5988, 53.5829], // (likewise)
      'drift': [13.2736, -31.2899, -5.037, 10.8194, 31.2899],
    }
    for (const [name, want] of Object.entries(pinned)) {
      const r = runScene(scene(name))
      const got = [r.final.x, r.final.z, r.final.heading, r.maxSpeed, r.progress].map((v) => Number(v.toFixed(4)))
      expect(got, name).toEqual(want)
    }
    // The plain dunes (`biome: 'dunes'`, what the scenes run on) are the pre-biome ground bit for bit (with the dune corners rounded since 2026-11-25).
    setTerrainOverride({ biome: 'dunes' })
    try {
      const h = [[1, 0, 0], [1, 40, 40], [1, 123, -77], [1, 300, 300], [2, 10, 500]].map(([a, b, c]) => Number(heightAt(a!, b!, c!).toFixed(4)))
      expect(h).toEqual([1.9977, 6.8539, 2.1871, 4.0664, 1.9437]) // (re-pinned 2026-11-25: the pre-biome ground with the dunes' corners rounded, Q681 TUNING.terrain.duneRound; with duneRound 0 the old values hold)
    } finally {
      setTerrainOverride(undefined)
    }
  })
  it('drive-flat: builds speed without sliding', () => {
    const r = runScene(scene('drive-flat'))
    expect(speedOf(r.final)).toBeGreaterThan(5)
    expect(r.maxSlip).toBeLessThan(0.5)
  })
  it('drive-dunes: crosses the dunes and keeps moving', () => {
    const r = runScene(scene('drive-dunes'))
    expect(r.progress).toBeGreaterThan(100)
    expect(Number.isFinite(r.final.x)).toBe(true)
  })
  it('gear-hill: the hill is steep, the wind is astern, low gear climbs steadily and gear 4 stalls at the foot then ends faster', () => {
    const p = findSlope(1)
    const [gx, gz] = gradientAt(1, p.x, p.z)
    expect(Math.hypot(gx, gz)).toBeGreaterThanOrEqual(0.3)
    const w = sceneWind(scene('gear-hill-low'))
    const [fx, fz] = forward(p.heading)
    expect(w.dx * fx + w.dz * fz).toBeCloseTo(1) // dead astern, relative to the start heading
    const low10 = runScene(scene('gear-hill-low'), 10), high10 = runScene(scene('gear-hill-high'), 10)
    expect(low10.progress).toBeGreaterThan(20)
    expect(high10.progress).toBeLessThan(low10.progress / 2) // gear 4 barely moves on the face
    expect(speedOf(runScene(scene('gear-hill-high')).final)).toBeGreaterThan(speedOf(runScene(scene('gear-hill-low')).final))
  })
  it('drift: a hard turn in gear 4 slides sideways more than in gear 1', () => {
    const high = runScene(scene('drift'))
    const low = runScene({ ...scene('drift'), gear: 1 })
    expect(high.maxSlip).toBeGreaterThan(2)
    expect(high.maxSlip).toBeGreaterThan(low.maxSlip)
  })
})

describe('the pirate scenes (Q376 slice 2)', () => {
  const ground = (seed: number) => (x: number, z: number): number => heightAt(seed, x, z)
  beforeEach(() => { setTerrainOverride(undefined); setPads(getWorld(1).pads) }) // (the game sets both for a scene before it asks for its start)
  it('battle-approach: you stand on a trade lane with a stalking pirate about 150 m ahead, in sight of each other', () => {
    const sc = scene('battle-approach'), p = scenePirates(sc, getWorld(sc.seed).routes).ships[0]!, me = sceneStart(sc)
    expect(p.state).toBe('stalk'); expect(p.hull).toBe('pirateMedium')
    expect(Math.hypot(p.x - me.x, p.z - me.z)).toBeLessThanOrEqual(150.5) // (150 m along the leg)
    expect(Math.hypot(p.x - me.x, p.z - me.z)).toBeGreaterThan(100)
    expect(canSee(ground(sc.seed), me, p, 0)).toBe(true)
    expect(pirateSpot(sc).along).toBeGreaterThan(0)
    expect(inSight(p)).toBe(false) // (not seen until the sight check runs)
  })
  it('pirate-sight: the pirate over 100 m ahead is hidden by the ground (not seen), and some way nearer along the lane it is', () => {
    const sc = scene('pirate-sight'), routes = getWorld(sc.seed).routes, p = scenePirates(sc, routes).ships[0]!, me = sceneStart(sc)
    expect(Math.hypot(p.x - me.x, p.z - me.z)).toBeGreaterThan(100)
    expect(canSee(ground(sc.seed), me, p, 0)).toBe(false)
    expect(lineOfSight(ground(sc.seed), me.x, me.z, ground(sc.seed)(me.x, me.z) + TUNING.pirates.eye, p.x, p.z, ground(sc.seed)(p.x, p.z) + TUNING.pirates.mast)).toBe(false) // (hidden by the GROUND, not by distance: the reviewer caught a spot past the sight range, 2026-11-25)
    expect(sc.dust).toBe(1) // (dust too: even a ship that settles a few metres cannot see it from the start)
    expect(sightRange(1)).toBeLessThan(Math.hypot(p.x - me.x, p.z - me.z))
    const d0 = Math.hypot(p.x - me.x, p.z - me.z), clear = [10, 20, 30, 40, 50, 60, 70, 80, 90, 110].some((d) => { const q = { x: me.x + (p.x - me.x) * (d / d0), z: me.z + (p.z - me.z) * (d / d0) }; return canSee(ground(sc.seed), q, p, 0) })
    expect(clear).toBe(true) // (some way along the lane it is in sight)
  })
  it('the storm and find scenes (Q439, Q440) are declared: storm-coming, storm-inside, storm-after, find-chest, find-wreck', () => {
    expect(SCENES.filter((s) => s.storm).map((s) => [s.name, s.storm!.at])).toEqual([['pirate-line', 'region'], ['storm-light', 'region-light'], ['base-fall', 'region-light'], ['storm-coming', 'coming'], ['storm-inside', 'inside'], ['storm-fury', 'wall'], ['storm-wall', 'wall'], ['storm-wall-trees', 'wall']])
    expect(SCENES.filter((s) => s.finds).map((s) => [s.name, s.finds])).toEqual([['storm-after', 'after'], ['find-chest', 'chest'], ['find-wreck', 'wreck']])
    expect(scene('storm-wall')).toMatchObject({ seed: 1, world: true, props: true, dust: 0.3, time: { at: 'noon' } }) // (Q558 S1 / Q580: thin everyday dust under the wall; the Almanac's picture is taken here)
    expect(scene('storm-fury').storm).toEqual({ at: 'wall', tier: 'fury' }) // (Q558 S5)
    for (const n of ['storm-coming', 'storm-inside', 'storm-after', 'find-chest', 'find-wreck']) expect(scene(n)).toMatchObject({ seed: 1, world: true, props: true, dust: 0 })
  })
  it('only these scenes have pirates; free sailing has its own', () => {
    expect(SCENES.filter((s) => s.pirates).map((s) => s.name)).toEqual(['battle', 'battle-near-win', 'battle-near-loss', 'battle-small', 'battle-large', 'sail-sailboat', 'sail-small', 'sail-medium', 'sail-large', 'battle-approach', 'pirate-sight'])
  })
  it('the pause menu steps through a short list (Pavel, 2026-11-20): the three ship tiers (Pavel took the battle scenes out of the menu) and the replies test talk (Q591 slice 8), each a real scene', () => {
    expect(MENU_SCENE_NAMES).toEqual(['sail-sailboat', 'sail-small', 'sail-medium', 'sail-large', 'talk-choices'])
    for (const [i, n] of MENU_SCENE_NAMES.entries()) expect(MENU_SCENES[i]).toBe(sceneByName(n))
    expect(['sail-sailboat', 'sail-small', 'sail-medium', 'sail-large'].map((n) => scene(n).vessel)).toEqual(['sailboat', 'shipSmall', 'ship', 'shipLarge'])
    for (const n of ['sail-small', 'sail-medium', 'sail-large']) expect(scene(n)).toMatchObject({ world: true, props: true, pirates: { state: 'stalk' } })
  })
})

