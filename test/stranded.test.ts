import { afterEach, describe, expect, it } from 'vitest'
import { inLane, isOpen, getRoutes, laneSegments } from '../src/sim/routes.ts'
import { JOIN_SPOTS, boardState, boardingPose, decodeRescued, encodeRescued, joinedCrew, nearestBoardable, stepBoarding, strandedClip, strandedSites } from '../src/sim/stranded.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { CIVILIANS, PLAYER_CREW } from '../src/sim/crew.ts'
import { runScene, sceneByName, sceneStart } from '../src/sim/testScenes.ts'

const T = TUNING.stranded
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
afterEach(() => { TUNING.stranded.count = 8 })

describe('stranded sites', () => {
  it('are deterministic and at most the deck spots', () => {
    for (const s of SEEDS) {
      const a = strandedSites(s)
      expect(JSON.stringify(strandedSites(s))).toBe(JSON.stringify(a))
      expect(a.length).toBeLessThanOrEqual(JOIN_SPOTS.length)
      expect(a.length).toBeGreaterThan(0)
      a.forEach((site, i) => { expect(site.id).toBe(i); expect(CIVILIANS).toContain(site.model); expect(site.camp.length).toBe(3) })
    }
    expect(JOIN_SPOTS.length).toBe(8)
    expect(PLAYER_CREW.length + JOIN_SPOTS.length).toBe(11)
  })
  it('keep every clearance over several seeds', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      const sites = strandedSites(seed), world = getWorld(seed), half = TUNING.world.size / 2
      const segs = laneSegments(getRoutes(seed), -half, -half, half, half, 0)
      const home = world.villages[0]!.village.dock
      sites.forEach((s, i) => {
        expect(isOpen(seed, s.x, s.z)).toBe(true)
        for (const v of world.villages) expect(Math.hypot(v.village.cx - s.x, v.village.cz - s.z)).toBeGreaterThanOrEqual(T.villageClear)
        expect(Math.hypot(home.x - s.x, home.z - s.z)).toBeGreaterThanOrEqual(T.homeClear)
        expect(inLane(segs, s.x, s.z, T.laneClear)).toBe(false)
        for (const o of sites.slice(i + 1)) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThanOrEqual(T.spacing)
      })
    }
  })
  it('lowering the count keeps the first sites', () => {
    const all = strandedSites(3).map((s) => ({ x: s.x, z: s.z }))
    TUNING.stranded.count = 4
    expect(strandedSites(3).map((s) => ({ x: s.x, z: s.z }))).toEqual(all.slice(0, 4))
  })
})

describe('boarding', () => {
  const site = { id: 0, x: 100, y: 2, z: 50, face: 1 }
  const ship = (dx: number, vx = 0) => ({ x: 100 + dx, z: 50, vx, vz: 0 })
  it('boardState limits', () => {
    expect(boardState(site, ship(T.pickupRange - 0.1))).toBe('ok')
    expect(boardState(site, ship(T.pickupRange + 0.1))).toBe('far')
    expect(boardState(site, ship(5, T.pickupSpeed + 0.1))).toBe('tooFast')
    expect(boardState(site, ship(5, T.pickupSpeed))).toBe('ok')
  })
  it('nearestBoardable skips rescued and far ones', () => {
    const b = { id: 1, x: 100, z: 52 }
    expect(nearestBoardable([site, b], new Set(), ship(0))?.site.id).toBe(0)
    expect(nearestBoardable([site, b], new Set([0]), ship(0))?.site.id).toBe(1)
    expect(nearestBoardable([site, b], new Set([0, 1]), ship(0))).toBeUndefined()
    expect(nearestBoardable([site], new Set(), ship(500))).toBeUndefined()
    expect(nearestBoardable([site], new Set(), ship(3, 9))?.state).toBe('tooFast')
  })
  it('strandedClip sits at night, greets a near ship, idles otherwise', () => {
    expect(strandedClip(site, ship(10), 3, 0.9).clip.name).toBe('sit')
    const g = strandedClip(site, ship(30), 3, 0)
    expect(['jump', 'emote-yes']).toContain(g.clip.name)
    expect(g.rotY).toBeCloseTo(Math.PI / 2)
    expect(strandedClip(site, ship(T.greetRange + 10), 3, 0).clip.name).toBe('idle')
  })
  it('boardingPose walks from the site to beside the hull', () => {
    const p = { x: 110, z: 50, heading: 0, vx: 0, vz: 0 }
    const a = boardingPose(site, p, 0), b = boardingPose(site, p, T.boardSeconds)
    expect([a.x, a.z]).toEqual([site.x, site.z])
    expect(a.clip.name).toBe('walk')
    const d = Math.hypot(b.x - p.x, b.z - p.z)
    expect(d).toBeGreaterThan(1.5)
    expect(d).toBeLessThan(4)
    expect(b.x).toBeLessThan(p.x) // the near side
  })
})

describe('joined crew and saving', () => {
  it('joinedCrew keeps order and starts at index 3', () => {
    const n = strandedSites(1).length
    expect(n).toBeGreaterThan(2)
    const c = joinedCrew(1, [2, 0, 1])
    expect(c.map((m) => m.index)).toEqual([3, 4, 5])
    expect(c.map((m) => m.model)).toEqual([2, 0, 1].map((i) => strandedSites(1)[i]!.model))
    expect(c[1]).toMatchObject({ bow: JOIN_SPOTS[1]!.bow, side: JOIN_SPOTS[1]!.side, up: JOIN_SPOTS[1]!.up, pose: JOIN_SPOTS[1]!.pose })
    expect(joinedCrew(1, [])).toEqual([])
  })
  it('decodeRescued round trips and survives junk', () => {
    expect(decodeRescued(encodeRescued([3, 0, 5]), 8)).toEqual([3, 0, 5])
    for (const bad of [null, '', 'x', '{', '[]', '{"v":2,"rescued":[1]}', '{"v":1}', '{"v":1,"rescued":"a"}']) expect(decodeRescued(bad, 8)).toEqual([])
    expect(decodeRescued('{"v":1,"rescued":[1,1,2,-1,8,1.5,"3",null,4]}', 8)).toEqual([1, 2, 4])
    expect(decodeRescued(encodeRescued([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), 20)).toHaveLength(JOIN_SPOTS.length)
  })
})

describe('the stranded scene', () => {
  it('starts 35 m from the first camp facing it, and its script brakes the ship to a stop inside pickup range', () => {
    const sc = sceneByName('stranded')!, site = strandedSites(sc.seed)[0]!, s = sceneStart(sc)
    expect(Math.hypot(s.x - site.x, s.z - site.z)).toBeCloseTo(35, 1)
    const end = runScene(sc).final
    expect(boardState(site, end)).toBe('ok')
    expect(nearestBoardable(strandedSites(sc.seed), new Set(), end)?.site.id).toBe(0)
    expect(nearestBoardable(strandedSites(sc.seed), new Set([0]), end)).toBeUndefined()
  })
})

describe('stepBoarding', () => {
  const site = { id: 2, x: 100, z: 50 }
  const still = { x: 101, z: 50, vx: 0, vz: 0 }
  it('starts only on interact with state ok, not when too fast or far', () => {
    expect(stepBoarding(undefined, false, still, 1 / 60, [], [site])).toMatchObject({ state: undefined, hint: 'ok', events: [] })
    expect(stepBoarding(undefined, true, { ...still, vx: 4 }, 1 / 60, [], [site])).toMatchObject({ state: undefined, hint: 'tooFast', events: [] })
    expect(stepBoarding(undefined, true, { ...still, x: 300 }, 1 / 60, [], [site]).events).toEqual([])
    expect(stepBoarding(undefined, true, still, 1 / 60, [], [site])).toMatchObject({ state: { id: 2, t: 0 }, events: [{ type: 'started', id: 2 }] })
  })
  it('finishes after boardSeconds', () => {
    let st: { id: number; t: number } | undefined = { id: 2, t: 0 }
    let events: unknown[] = []
    for (let i = 0; i < 200 && st; i++) { const r = stepBoarding(st, false, still, 1 / 60, [], [site]); st = r.state; events = r.events }
    expect(st).toBeUndefined()
    expect(events).toEqual([{ type: 'finished', id: 2 }])
  })
  it('cancels when the ship speeds up or leaves, and finishes nothing', () => {
    const st = { id: 2, t: 0.5 }
    expect(stepBoarding(st, false, { ...still, vx: TUNING.stranded.pickupSpeed * 1.6 }, 1 / 60, [], [site])).toMatchObject({ state: undefined, events: [{ type: 'cancelled', id: 2 }] })
    expect(stepBoarding(st, false, { ...still, x: 100 + TUNING.stranded.pickupRange * 1.7 }, 1 / 60, [], [site]).events).toEqual([{ type: 'cancelled', id: 2 }])
    expect(stepBoarding(st, false, { ...still, vx: TUNING.stranded.pickupSpeed * 1.2 }, 1 / 60, [], [site]).state).toEqual({ id: 2, t: 0.5 + 1 / 60 })
  })
  it('ignores a duplicate (already rescued) and a full crew', () => {
    expect(stepBoarding(undefined, true, still, 1 / 60, [2], [site])).toMatchObject({ state: undefined, events: [] })
    expect(stepBoarding({ id: 2, t: 0.1 }, false, still, 1 / 60, [2], [site])).toMatchObject({ state: undefined, events: [] })
    const full = Array.from({ length: JOIN_SPOTS.length }, (_, i) => 100 + i)
    expect(stepBoarding(undefined, true, still, 1 / 60, full, [site])).toMatchObject({ state: undefined, hint: undefined, events: [] })
  })
})
