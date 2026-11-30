// The fleet scenes (Q237/Q214/Q240/Q267): fleet-harbor, liner-anchorage, skiffs, ghost-ship, night-fleet each boot, and show what they are named for.
import { describe, expect, it } from 'vitest'
import { daylightAt, lanternLevel } from '../src/sim/daylight.ts'
import { ghostPlan, ghostView, newGhostState, stepGhost } from '../src/sim/ghost.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { fillSkiffs, type BigShip, type SkiffCtx } from '../src/sim/skiffs.ts'
import { setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { SCENES, runScene, sceneByName, sceneStart, sceneTime, sceneTraffic, sceneWorld } from '../src/sim/testScenes.ts'
import { deckLoaded, stepTraffic } from '../src/sim/traffic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { nearestLitVessels } from '../src/sim/vesselLights.ts'
import { placementAt } from '../src/sim/traffic.ts'
import { getWorld } from '../src/sim/world.ts'

const NAMES = ['fleet-harbor', 'liner-anchorage', 'skiffs', 'ghost-ship', 'night-fleet']
const scene = (n: string) => sceneByName(n)!

describe('the fleet scenes', () => {
  it('exist (the pause menu\'s scene row steps through SCENES, so they are reachable from the pad) and run their script without throwing', () => {
    for (const n of NAMES) {
      expect(SCENES.map((s) => s.name), n).toContain(n)
      const sc = scene(n), trace = runScene(sc, 2)
      expect(Number.isFinite(trace.final.x) && Number.isFinite(trace.final.z), n).toBe(true)
    }
  })
  it('fleet-harbor: a tow boat with a deck load sails out, another tow comes in empty, plus a tug and a cargo-b ship', () => {
    const sc = scene('fleet-harbor'), w = getWorld(sc.seed), tr = sceneTraffic(w.routes, sc)
    expect(tr.ships.map((t) => t.hull)).toEqual(['tow', 'tow', 'tug', 'cargoB'])
    expect(new Set(tr.ships.map((t) => t.id)).size).toBe(4)
    expect(deckLoaded(tr.ships[0]!)).toBe(true) // out leg: loaded
    expect(deckLoaded(tr.ships[1]!)).toBe(false) // back leg: empty
  })
  it('liner-anchorage: one liner on the liner route, the player parked on its lane close ahead of it', () => {
    const sc = scene('liner-anchorage'), w = getWorld(sc.seed), tr = sceneTraffic(w.routes, sc), s = sceneStart(sc)
    expect(tr.ships).toHaveLength(1)
    const t = tr.ships[0]!, r = w.routes[t.route]!
    expect(r.kind).toBe('liner'); expect(HULLS[t.hull].role).toBe('liner')
    expect(Math.hypot(s.x - t.x, s.z - t.z)).toBeGreaterThan(100); expect(Math.hypot(s.x - t.x, s.z - t.z)).toBeLessThan(250)
  })
  it('skiffs: the bubble filled from the seed has at least one skiff within the bubble', () => {
    const sc = scene('skiffs')
    expect(sc.traffic?.skiffs).toBe(true)
    const w = getWorld(sc.seed), s = sceneStart(sc), tr = sceneTraffic(w.routes, sc)
    setTerrainOverride(sc.terrain); setPads(w.pads)
    try {
      const big: BigShip[] = tr.ships.map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz }))
      const ctx: SkiffCtx = { seed: sc.seed, villages: w.villages.map((v) => v.village), islands: w.islands, bigShips: big, player: { x: s.x, z: s.z, vx: 0, vz: 0 }, hash: w.hash, tick: 0 }
      const st = fillSkiffs(sc.seed, ctx)
      expect(st.skiffs.filter((k) => Math.hypot(k.x - s.x, k.z - s.z) <= TUNING.skiffs.bubble).length).toBeGreaterThanOrEqual(1)
    } finally { setTerrainOverride(undefined); setPads([]) }
  })
  it('ghost-ship: it is night, the player starts 300 m from a visible ghost, facing it, and the ghost closes in', () => {
    const sc = scene('ghost-ship'), t = sceneTime(sc), s = sceneStart(sc), night = (x: number): number => daylightAt(x).night
    expect(night(t)).toBeGreaterThanOrEqual(TUNING.ghost.nightMin)
    expect(ghostPlan(sc.seed, 0), 'the scene\'s first haunt has a drift').toBeDefined()
    const st = newGhostState()
    stepGhost(st, sc.seed, t, 0, s, { noSpawnClear: true }) // (a ghost scene, as main.ts passes it) the first tick of the scene starts haunt 0
    const g = ghostView(st, sc.seed, night(t), s)!
    expect(g).toBeDefined()
    expect(Math.hypot(g.x - s.x, g.z - s.z)).toBeCloseTo(300, 0)
    expect(g.alpha).toBeGreaterThan(0.3)
    stepGhost(st, sc.seed, t + 20, 20, s)
    const later = ghostView(st, sc.seed, night(t + 20), s)!
    expect(Math.hypot(later.x - s.x, later.z - s.z)).toBeLessThan(300 - 30)
    expect(sc.ghost?.ahead).toBe(300)
  })
  it('only the ghost scene (and free sailing) have a ghost; only scenes that ask have skiffs', () => {
    expect(SCENES.filter((x) => x.ghost).map((x) => x.name)).toEqual(['ghost-ship'])
    expect(SCENES.filter((x) => x.traffic?.skiffs).map((x) => x.name).sort()).toEqual(['marina-skiff', 'night-fleet', 'nightwatch-keeper', 'skiffs'])
  })
  it('night-fleet: night with the lanterns fully lit, and a liner / trader within the vessel-light range of the player (the nearest gets the real light)', () => {
    const sc = scene('night-fleet'), w = sceneWorld(sc)!, tr = sceneTraffic(w.routes, sc), s = sceneStart(sc)
    expect(lanternLevel(daylightAt(sceneTime(sc)).night)).toBe(1)
    expect(sc.traffic?.skiffs).toBe(true)
    expect(tr.ships.some((t) => HULLS[t.hull].role === 'liner')).toBe(true)
    for (let i = 0; i < 20 * 60; i++) stepTraffic(tr, { seed: sc.seed, routes: w.routes, hash: w.hash }, 1 / 60)
    const vessels = tr.ships.map((t) => ({ id: t.id, hull: t.hull, pose: placementAt(sc.seed, t, t.hull) }))
    const lit = nearestLitVessels(vessels, s.x, s.z)
    expect(lit.length).toBeGreaterThanOrEqual(1)
    expect(lit[0]!.level).toBeGreaterThan(0.5)
  })
})
