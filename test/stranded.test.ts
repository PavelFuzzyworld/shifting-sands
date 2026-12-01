import { afterEach, describe, expect, it } from 'vitest'
import { inLane, isOpen, getRoutes, laneSegments } from '../src/sim/routes.ts'
import { JOIN_SPOTS, aboardFor, stepOffAt, boardState, boardingPose, decodeRescue, deliverState, emptyRescue, encodeRescue, joinedCrew, landingPose, lostOf, nearestBoardable, stepBoarding, stepLanding, strandedClip, strandedSites, tradesAt, villageProgress, setHomeLost } from '../src/sim/stranded.ts'
import { berthedAt } from '../src/sim/traffic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { cutOffRegion, inRegion, regionDepth } from '../src/sim/pirateLine.ts'
import { CIVILIANS, PLAYER_CREW } from '../src/sim/crew.ts'
import { HOMECOMING_VILLAGE, runScene, sceneByName, sceneRescue, sceneStart, sceneTraffic } from '../src/sim/testScenes.ts'
import { tier } from './soak.ts'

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
  it('delivered people free their deck spots: the rest re-pack in order', () => {
    const c = joinedCrew(1, [2, 1])
    expect(c.map((m) => m.index)).toEqual([3, 4])
    expect(c[0]).toMatchObject({ bow: JOIN_SPOTS[0]!.bow, side: JOIN_SPOTS[0]!.side })
  })
  it('Q636: the Mates\' working spots are saved with the rescues and read tolerantly (only travellers aboard, each at one spot; none = absent)', () => {
    expect(decodeRescue(encodeRescue({ aboard: [1, 0, 5], home: [], mates: [-1, 5] }), 8)).toEqual({ aboard: [1, 0, 5], home: [], mates: [-1, 5] })
    expect(encodeRescue({ aboard: [1], home: [], mates: [-1] })).not.toContain('mates') // (all empty: not written)
    expect(decodeRescue('{"v":2,"aboard":[1,0],"home":[3],"mates":[3,1,1,"x",0]}', 8).mates).toEqual([-1, 1, -1, -1, 0]) // (3 is home, not aboard; 1 only once; junk empty)
    expect(decodeRescue('{"v":2,"aboard":[1],"home":[],"mates":[2]}', 8).mates).toBeUndefined()
  })
  it('Q403: the village each traveller boarded at is saved with them and read tolerantly; stepOffAt: off at a dock that is neither their home nor where they boarded', () => {
    const sites = [{ id: 0, home: 2 }, { id: 1, home: 3 }, { id: 2, home: 2 }]
    const r = decodeRescue(encodeRescue({ aboard: [1, 0], home: [], at: [4, -1] }), 8)
    expect(r).toEqual({ aboard: [1, 0], home: [], at: [4, -1] })
    expect(decodeRescue('{"v":2,"aboard":[1,0],"home":[],"at":[7]}', 8).at).toEqual([7, -1]) // (a short list: the rest boarded at a camp)
    expect(decodeRescue('{"v":2,"aboard":[1,0],"home":[],"at":["x",-5]}', 8).at).toBeUndefined() // (junk: all camp)
    expect(stepOffAt(sites, [0, 1, 2], [-1, -1, -1], 1)).toEqual([0, 1, 2]) // a village that is nobody's home: everybody steps off
    expect(stepOffAt(sites, [0, 1, 2], [-1, -1, -1], 2)).toEqual([1]) // village 2 is home to 0 and 2: they stay for Bring home
    expect(stepOffAt(sites, [0, 1, 2], [1, -1, 1], 1)).toEqual([1]) // 0 and 2 boarded at village 1: they do not step off there again
    expect(stepOffAt(sites, [], [], 1)).toEqual([])
    expect(stepOffAt(sites, [9], [-1], 1)).toEqual([]) // an unknown site
  })
  it('Q403: the boarding offer and the deck spots follow the vessel (room, spots)', () => {
    const near = [{ id: 0, x: 0, z: 0 }]
    const ship = { x: 0, z: 0, vx: 0, vz: 0 }
    expect(stepBoarding(undefined, true, ship, 1 / 60, [1, 2, 3, 4], near, 4).state).toBeUndefined() // a full sailboat takes nobody
    expect(stepBoarding(undefined, true, ship, 1 / 60, [1, 2, 3], near, 4).state).toBeDefined()
    expect(stepBoarding(undefined, true, ship, 1 / 60, [1, 2, 3, 4], near).state).toBeDefined() // (the sand ship still has room: default JOIN_SPOTS)
    const spots = [{ bow: 1, side: 2, up: 3, yaw: 0, pose: 'sit' as const }]
    const crew = joinedCrew(1, [0, 1], spots)
    expect(crew).toHaveLength(1)
    expect(crew[0]).toMatchObject({ bow: 1, side: 2, up: 3, pose: 'sit' })
  })
  it('decodeRescue round trips v2, migrates v1 (all aboard) and survives junk', () => {
    expect(decodeRescue(encodeRescue({ aboard: [3, 0], home: [5] }), 8)).toEqual({ aboard: [3, 0], home: [5] })
    expect(decodeRescue('{"v":1,"rescued":[1,2,4]}', 8)).toEqual({ aboard: [1, 2, 4], home: [] })
    for (const bad of [null, '', 'x', '{', '[]', '{"v":3,"rescued":[1]}', '{"v":1}', '{"v":1,"rescued":"a"}', '{"v":2,"aboard":[1]}']) expect(decodeRescue(bad, 8), String(bad)).toEqual(emptyRescue())
    expect(decodeRescue('{"v":1,"rescued":[1,1,2,-1,8,1.5,"3",null,4]}', 8).aboard).toEqual([1, 2, 4])
    expect(decodeRescue('{"v":2,"aboard":[1,2],"home":[2,3,3]}', 8)).toEqual({ aboard: [1, 2], home: [3] }) // disjoint
    expect(decodeRescue(encodeRescue({ aboard: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], home: [] }), 20).aboard).toHaveLength(10) // (Q608: every unique valid id is kept; seats and the hold limit new boardings, not the save)
  })
})

describe('homes (Q280)', () => {
  it('every site belongs to a village, balanced, deterministic; the home village lost TUNING.rescue.homeLost of them (Q821: the nearest ones outside the pirates\' south-west), the others share the rest', () => {
    for (const seed of SEEDS) {
      const sites = strandedSites(seed), world = getWorld(seed), others = world.villages.length - 1
      expect(JSON.stringify(strandedSites(seed).map((s) => s.home))).toBe(JSON.stringify(sites.map((s) => s.home)))
      const counts = new Array<number>(world.villages.length).fill(0)
      for (const s of sites) { expect(s.home).toBeGreaterThanOrEqual(0); expect(s.home).toBeLessThan(world.villages.length); counts[s.home]!++ }
      expect(counts[0], `seed ${seed}: the home's lost`).toBe(Math.min(TUNING.rescue.homeLost, sites.length))
      expect(Math.max(...counts.slice(1))).toBeLessThanOrEqual(Math.ceil((sites.length - counts[0]!) / others))
      expect(lostOf(seed, 0)).toHaveLength(counts[0]!)
      expect(world.villages.reduce((n, _v, k) => n + lostOf(seed, k).length, 0)).toBe(sites.length)
    }
  })
  it('assigning homes does not move the sites', () => {
    const a = strandedSites(3).map((s) => [s.x, s.z]), key = JSON.stringify(a)
    TUNING.stranded.count = 8
    expect(JSON.stringify(strandedSites(3).map((s) => [s.x, s.z]))).toBe(key)
  })
  it('a world or scene without camps never gates trading (loading berthed traders); with camps only a whole village trades', () => {
    const lost = lostOf(1, 1)
    expect(lost.length).toBeGreaterThan(0)
    expect(tradesAt([], 1, 1, { home: [] })).toBe(true)
    const camps = strandedSites(1)
    expect(tradesAt(camps, 1, 1, { home: [] })).toBe(false)
    expect(tradesAt(camps, 1, 1, { home: lost.map((s) => s.id) })).toBe(true)
  })
  it('no village lost more people than it has reserved floor mats (seeds 1-30; SOAK; else 1-10): returned people never share a bed', () => {
    for (let seed = 1; seed <= tier(10, 30); seed++) {
      const per = new Map<number, number>()
      for (const s of strandedSites(seed)) per.set(s.home, (per.get(s.home) ?? 0) + 1)
      for (const [vi, n] of per) expect(n, `seed ${seed} village ${vi}`).toBeLessThanOrEqual(TUNING.rescue.matsReserve)
    }
  })
  it('villageProgress counts the people home; a village that lost nobody is restored', () => {
    const v = strandedSites(1).find((s) => s.home > 0)!.home, lost = lostOf(1, v)
    expect(lost.length).toBeGreaterThan(0)
    expect(villageProgress(1, v, { home: [] })).toMatchObject({ home: 0, lost: lost.length, rescue: 0, restored: false })
    expect(villageProgress(1, v, { home: lost.map((s) => s.id) })).toMatchObject({ rescue: 1, restored: true })
    expect(villageProgress(1, 0, { home: [] })).toMatchObject({ lost: TUNING.rescue.homeLost, rescue: 0, restored: false }) // (Q821: the home village lost villagers to the storm)
    expect(villageProgress(1, 0, { home: lostOf(1, 0).map((s) => s.id) })).toMatchObject({ rescue: 1, restored: true })
  })
  it('aboardFor lists those aboard that belong to the village, in order', () => {
    const sites = [{ id: 0, home: 2 }, { id: 1, home: 1 }, { id: 2, home: 2 }]
    expect(aboardFor(sites, [2, 1, 0], 2).map((s) => s.id)).toEqual([2, 0])
    expect(aboardFor(sites, [1], 2)).toEqual([])
  })
})

describe('the home village\'s lost villagers (Q821, Pavel 2026-11-30: "stranding a villager or two")', () => {
  it('the two nearest camps outside the pirates\' south-west belong to village 0: a short sail from its dock, never in the region', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const w = getWorld(seed), d = w.villages[0]!.village.dock, mine = lostOf(seed, 0), region = cutOffRegion(seed)
      expect(mine, `seed ${seed}`).toHaveLength(TUNING.rescue.homeLost)
      for (const s of mine) {
        expect(Math.hypot(s.x - d.x, s.z - d.z), `seed ${seed} camp ${s.id}`).toBeLessThan(900)
        if (region) expect(inRegion(region, s.x, s.z), `seed ${seed} camp ${s.id} in the region`).toBe(false)
      }
      const cx = w.villages[0]!.village.cx, cz = w.villages[0]!.village.cz, far = Math.max(...mine.map((m) => Math.hypot(m.x - cx, m.z - cz)))
      if (seed === 1) continue // (Q830 moved camps after homes were chosen, so 'nearest' holds on the original places only: seed 1's homes are pinned below)
      for (const s2 of strandedSites(seed)) if (s2.home !== 0 && !(region && inRegion(region, s2.x, s2.z))) expect(Math.hypot(s2.x - cx, s2.z - cz), `seed ${seed} camp ${s2.id} is nearer than a home one`).toBeGreaterThanOrEqual(far - 1e-6)
    }
  })
  it('the home village has a working dock from the start, so bringing them home works: its first dock is built at the real start', () => {
    expect(getWorld(1).villages[0]!.village.docks.length).toBeGreaterThanOrEqual(1)
  })
})

describe('no lost villager in the pirate zone (Q830, Pavel 2026-11-30)', () => {
  afterEach(() => { setHomeLost(TUNING.rescue.homeLost) })
  it('seed 1: no camp (nor any of its props) lies in the region or within lineClear m of the line, with and without the home pair', () => {
    const region = cutOffRegion(1)!
    for (const hl of [0, 2]) {
      setHomeLost(hl)
      for (const s of strandedSites(1)) {
        expect(regionDepth(region, s.x, s.z), `homeLost ${hl} camp ${s.id}`).toBeLessThanOrEqual(-TUNING.stranded.lineClear)
        for (const p of s.camp) expect(regionDepth(region, p.x, p.z), `camp ${s.id} prop ${p.model}`).toBeLessThan(0)
      }
    }
    expect(strandedSites(1)).toHaveLength(TUNING.stranded.count)
  })
  it('the home pair is never in the zone, and camps that were already clear keep their place and id; the three that were not (ids 0, 1, 6, in or within 100 m of the line) moved to the nearest clear spot (pinned)', () => {
    const at = (id: number): [number, number] => { const s = strandedSites(1)[id]!; return [Math.round(s.x * 10) / 10, Math.round(s.z * 10) / 10] }
    expect(at(2)).toEqual([-392.2, -427.4]); expect(at(3)).toEqual([538.8, -435]); expect(at(4)).toEqual([-104.1, -586.8]); expect(at(5)).toEqual([-620.9, -391]); expect(at(7)).toEqual([-550.8, 94.2])
    expect(at(0)).toEqual([41.3, 649.5]); expect(at(1)).toEqual([-275.8, -61.9]); expect(at(6)).toEqual([283.5, 507.6])
    expect(at(0)).not.toEqual([-6.7, 601.5]); expect(at(1)).not.toEqual([-635.8, 310.1]); expect(at(6)).not.toEqual([-244.5, 519.6]) // (the old places: 59 m outside, 16 m inside, 112 m inside)
    setHomeLost(2)
    for (const s of lostOf(1, 0)) expect(inRegion(cutOffRegion(1)!, s.x, s.z)).toBe(false)
  })
  it('placement is deterministic and every other seed (no line) is unchanged by the rule', () => {
    expect(strandedSites(1).map((s) => [s.x, s.z])).toEqual(strandedSites(1).map((s) => [s.x, s.z]))
    expect(strandedSites(2).map((s) => [Math.round(s.x * 10) / 10, Math.round(s.z * 10) / 10])).toEqual([[-418.7, 324.5], [606.1, 620.8], [307.8, 618.8], [604.2, -62.5], [-639.8, 349.2], [-554.2, -231.7], [-282, -3.8], [-246.9, 462.9]])
  })
})

describe('homes are pinned on seed 1 (Q830 moves camps but never changes the village of a camp)', () => {
  afterEach(() => { setHomeLost(TUNING.rescue.homeLost) })
  it('homeLost 0 and 2 give exactly the recorded homes', () => {
    setHomeLost(0); expect(strandedSites(1).map((c) => c.home)).toEqual([3, 2, 2, 4, 1, 1, 3, 4])
    setHomeLost(2); expect(strandedSites(1).map((c) => c.home)).toEqual([0, 2, 2, 4, 1, 1, 3, 0])
  })
})

describe('a world saved before Q821 keeps its camps\' homes (homeLost 0)', () => {
  afterEach(() => { setHomeLost(TUNING.rescue.homeLost) })
  /** The assignment as it was before Q821 (copied): sites in id order, each the nearest village other than 0 with fewer than the cap. */
  const oldHomes = (seed: number): number[] => {
    const sites = strandedSites(seed), vs = getWorld(seed).villages.map((v) => v.village), others = vs.length - 1
    const cap = Math.min(Math.ceil(sites.length / others), TUNING.rescue.matsReserve), load = new Array<number>(vs.length).fill(0), out: number[] = []
    for (const s of sites) {
      let best = -1, bd = Infinity
      for (let vi = 1; vi < vs.length; vi++) { if (load[vi]! >= cap) continue; const d = Math.hypot(vs[vi]!.cx - s.x, vs[vi]!.cz - s.z); if (d < bd) { bd = d; best = vi } }
      if (best < 0) for (let vi = 1; vi < vs.length; vi++) if (best < 0 || load[vi]! < load[best]!) best = vi
      out.push(best); load[best]!++
    }
    return out
  }
  it('with homeLost 0 every camp\'s home is exactly the old assignment, seeds 1-8; the camps\' places do not depend on it', () => {
    for (const seed of SEEDS) {
      setHomeLost(2)
      const two = strandedSites(seed).map((c) => [c.x, c.z]), homes2 = strandedSites(seed).map((c) => c.home)
      setHomeLost(0)
      const zero = strandedSites(seed)
      // (the copied assignment reads the CURRENT places, which Q830 may have moved: seed 1 is compared with the homes recorded from the original places instead, so re-running assignment on moved places cannot pass)
      expect(zero.map((c) => c.home), `seed ${seed}`).toEqual(seed === 1 ? [3, 2, 2, 4, 1, 1, 3, 4] : oldHomes(seed))
      expect(zero.map((c) => [c.x, c.z]), `seed ${seed} places`).toEqual(two)
      expect(lostOf(seed, 0)).toEqual([])
      expect(homes2.filter((h) => h === 0)).toHaveLength(2)
    }
  })
  it('the cache key holds it: switching back and forth gives each its own answer', () => {
    setHomeLost(0); const a = strandedSites(1).map((c) => c.home)
    setHomeLost(2); const b = strandedSites(1).map((c) => c.home)
    setHomeLost(0)
    expect(strandedSites(1).map((c) => c.home)).toEqual(a)
    expect(a).not.toEqual(b)
  })
})

describe('stepLanding', () => {
  const dock = { x: 0, z: 0 }, sites = [{ id: 0, home: 2 }, { id: 1, home: 1 }]
  const ship = (d: number, vx = 0) => ({ x: d, z: 0, vx, vz: 0 })
  const R = TUNING.rescue
  it('deliverState limits', () => {
    expect(deliverState(dock, ship(R.deliverRange - 0.1))).toBe('ok')
    expect(deliverState(dock, ship(R.deliverRange + 0.1))).toBe('far')
    expect(deliverState(dock, ship(5, T.pickupSpeed + 0.1))).toBe('tooFast')
  })
  it('offers a hint with the count, starts only on interact when ok, only for people of this village', () => {
    expect(stepLanding(undefined, false, ship(10), 1 / 60, [0, 1], sites, 2, dock)).toMatchObject({ state: undefined, hint: { state: 'ok', count: 1 }, events: [] })
    expect(stepLanding(undefined, true, ship(10, 4), 1 / 60, [0, 1], sites, 2, dock)).toMatchObject({ state: undefined, hint: { state: 'tooFast' }, events: [] })
    expect(stepLanding(undefined, true, ship(100), 1 / 60, [0, 1], sites, 2, dock)).toMatchObject({ hint: undefined, events: [] })
    expect(stepLanding(undefined, true, ship(10), 1 / 60, [1], sites, 2, dock)).toMatchObject({ hint: undefined, events: [] }) // nobody of village 2 aboard
    expect(stepLanding(undefined, true, ship(10), 1 / 60, [0, 1], sites, 2, dock)).toMatchObject({ state: { id: 0, t: 0 }, events: [{ type: 'started', id: 0 }] })
  })
  it('finishes after landSeconds, cancels when the ship leaves, drops a landing whose person is gone', () => {
    let st: { id: number; t: number } | undefined = { id: 0, t: 0 }
    let events: unknown[] = []
    for (let i = 0; i < 200 && st; i++) { const r = stepLanding(st, false, ship(10), 1 / 60, [0], sites, 2, dock); st = r.state; events = r.events }
    expect(st).toBeUndefined()
    expect(events).toEqual([{ type: 'finished', id: 0 }])
    expect(stepLanding({ id: 0, t: 0.5 }, false, ship(10, T.pickupSpeed * 1.6), 1 / 60, [0], sites, 2, dock).events).toEqual([{ type: 'cancelled', id: 0 }])
    expect(stepLanding({ id: 0, t: 0.5 }, false, ship(R.deliverRange * 1.7), 1 / 60, [0], sites, 2, dock).events).toEqual([{ type: 'cancelled', id: 0 }])
    expect(stepLanding({ id: 0, t: 0.5 }, false, ship(10), 1 / 60, [], sites, 2, dock)).toMatchObject({ state: undefined, events: [] })
  })
  it('landingPose walks from the hull to the pier', () => {
    const a = landingPose({ x: 0, y: 1, z: 0 }, { x: 10, y: 2, z: 0 }, 0), b = landingPose({ x: 0, y: 1, z: 0 }, { x: 10, y: 2, z: 0 }, R.landSeconds)
    expect([a.x, a.y]).toEqual([0, 1]); expect([b.x, b.y]).toEqual([10, 2])
    expect(a.clip.name).toBe('walk'); expect(a.rotY).toBeCloseTo(Math.PI / 2)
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

describe('the homecoming scenes (Q280)', () => {
  it('start 20 m off village 1\'s dock; the rescue state is in the scene, village 1\'s own people', () => {
    for (const name of ['homecoming', 'homecoming-whole']) {
      const sc = sceneByName(name)!, s = sceneStart(sc), d = getWorld(sc.seed).villages[HOMECOMING_VILLAGE]!.village.dock
      expect(Math.hypot(s.x - d.x, s.z - d.z)).toBeCloseTo(20, 1)
      expect(s.vx === 0 && s.vz === 0).toBe(true)
    }
    const lost = lostOf(1, HOMECOMING_VILLAGE).map((x) => x.id)
    expect(lost.length).toBeGreaterThan(1)
    expect(sceneRescue(sceneByName('homecoming')!)).toEqual({ aboard: [lost[0]], home: [] })
    expect(sceneRescue(sceneByName('homecoming-whole')!)).toEqual({ aboard: [], home: lost })
    expect(sceneRescue(sceneByName('stranded')!)).toBeUndefined()
  })
  it('homecoming-whole has a trade ship lying at village 1\'s berth', () => {
    const sc = sceneByName('homecoming-whole')!, w = getWorld(sc.seed), t = sceneTraffic(w.routes, sc).ships[0]!
    expect(t.behaviour).toBe('berthed')
    expect(w.routes[t.route]!.to).toBe(HOMECOMING_VILLAGE) // (route 0 is 0-1 again after Q300 moved the route numbers: the scene's route was 4)
    expect(berthedAt(sceneTraffic(w.routes, sc), w.routes, HOMECOMING_VILLAGE)).toBe(true)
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

describe('stepBoarding with no room aboard (Q474, Q608)', () => {
  const ship = { x: 101, z: 50, vx: 0, vz: 0 }
  const traveller = { id: 2, x: 100, z: 50 }
  it('no seat and no hold unit left refuses a traveller (no start, no offer) but says it is full while one stands in reach', () => {
    const r = stepBoarding(undefined, true, ship, 1 / 60, [5, 6], [traveller], 2)
    expect(r).toMatchObject({ state: undefined, hint: undefined, events: [], full: true })
  })
  it('no traveller in reach: nothing is said', () => {
    expect(stepBoarding(undefined, true, { ...ship, x: 400 }, 1 / 60, [5, 6], [traveller], 2).full).toBeUndefined()
  })
  it('with room left the traveller is offered and boards', () => {
    expect(stepBoarding(undefined, true, ship, 1 / 60, [5, 6], [traveller], 3)).toMatchObject({ state: { id: 2, t: 0 }, events: [{ type: 'started', id: 2 }] })
  })
})
