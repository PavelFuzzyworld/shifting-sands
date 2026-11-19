// Q440: finds (half-buried chests, crates, wrecks): the scatter, reach, taking, what a storm uncovers, the save, the dig / search scenes and the purse's 'find' income.
import { describe, expect, it } from 'vitest'
import { digFindPose, digWalkerPose, newDig, stepDig, type DigRun } from '../src/sim/digScene.ts'
import { PLAYER_CREW } from '../src/sim/crew.ts'
import { allFinds, decodeFinds, emptyFinds, encodeFinds, findAction, findColliders, findNear, findSink, findsKey, scatterFinds, sceneFinds, STORM_FIND_BASE, takeFind, uncoverAfterStorm, markSeen, findSightRange, type Find } from '../src/sim/finds.ts'
import { decodePurse, earn, emptyPurse, encodePurse } from '../src/sim/purse.ts'
import { getRoutes, inLane, isOpen, laneSegments } from '../src/sim/routes.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const SEED = 1
const T = TUNING.finds

describe('the scatter', () => {
  const list = scatterFinds(SEED)
  it('is deterministic, at most `count`, and has more than one kind', () => {
    expect(scatterFinds(SEED).map((f) => f.id)).toEqual(list.map((f) => f.id))
    expect(JSON.stringify(scatterFinds(SEED))).toBe(JSON.stringify(list))
    expect(list.length).toBeGreaterThan(0)
    expect(list.length).toBeLessThanOrEqual(T.count)
    expect(new Set(list.map((f) => f.kind)).size).toBeGreaterThan(1)
    expect(list.every((f, i) => f.id === i && f.source === 'scatter')).toBe(true)
  })
  it('lies on open ground, apart, clear of villages and lanes, with rewards in range', () => {
    const w = getWorld(SEED), half = TUNING.world.size / 2, segs = laneSegments(getRoutes(SEED), -half, -half, half, half, 0)
    for (const f of list) {
      expect(isOpen(SEED, f.x, f.z)).toBe(true)
      expect(inLane(segs, f.x, f.z, T.laneClear)).toBe(false)
      for (const v of w.villages) expect(Math.hypot(v.village.cx - f.x, v.village.cz - f.z)).toBeGreaterThanOrEqual(T.villageClear)
      for (const o of list) if (o !== f) expect(Math.hypot(o.x - f.x, o.z - f.z)).toBeGreaterThanOrEqual(T.spacing)
      const [lo, hi, tm] = f.kind === 'chest' ? [T.chestCoinsMin, T.chestCoinsMax, 0] : f.kind === 'crate' ? [T.crateCoinsMin, T.crateCoinsMax, T.crateTimber] : [T.wreckCoinsMin, T.wreckCoinsMax, T.wreckTimber]
      expect(f.coins).toBeGreaterThanOrEqual(lo!); expect(f.coins).toBeLessThanOrEqual(hi!); expect(f.timber).toBe(tm)
    }
  })
})

describe('reach and taking', () => {
  const mk = (kind: Find['kind'], x: number): Find => ({ id: 1, kind, source: 'scatter', x, z: 0, face: 0, coins: 5, timber: 0 })
  it('findNear respects reach (a wreck has more) and picks the nearest', () => {
    expect(findNear([mk('chest', T.reach + 1)], 0, 0)).toBeUndefined()
    expect(findNear([mk('wreck', T.reach + 1)], 0, 0)?.dist).toBeCloseTo(T.reach + 1)
    expect(findNear([mk('wreck', T.wreckReach + 1)], 0, 0)).toBeUndefined()
    const near = { ...mk('chest', 5), id: 2 }
    expect(findNear([mk('chest', 10), near], 0, 0)?.find.id).toBe(2)
  })
  it('a taken scatter find is gone from allFinds (so findNear ignores it); taking works once', () => {
    const st = emptyFinds(), f = scatterFinds(SEED)[0]!
    expect(allFinds(SEED, st)).toContainEqual(f)
    expect(takeFind(st, f)).toBe(true)
    expect(takeFind(st, f)).toBe(false)
    expect(allFinds(SEED, st)).not.toContainEqual(f)
    expect(findNear(allFinds(SEED, st), f.x, f.z)?.find.id).not.toBe(f.id)
  })
  it('a storm find is removed when taken', () => {
    const st = sceneFinds(SEED, 'after', { x: 0, z: 0, heading: 0 }), f = st.storm[0]!
    expect(takeFind(st, f)).toBe(true); expect(st.storm).toHaveLength(2)
    expect(takeFind(st, f)).toBe(false)
  })
  it('colliders: two circles for a wreck, one for a chest', () => {
    const wreck = { ...mk('wreck', 0), face: 0 }, c = findColliders([wreck, mk('chest', 300)], 0, 0, 50)
    expect(c).toHaveLength(2)
    expect(c.every((k) => k.r === 2.6 && k.kind === 'rock')).toBe(true)
    expect(c[0]!.z).toBeCloseTo(-2.6); expect(c[1]!.z).toBeCloseTo(2.6)
    expect(findColliders([mk('chest', 0)], 0, 0, 50)).toHaveLength(1)
  })
})

describe('uncoverAfterStorm', () => {
  const storm = (id: number) => ({ id, bornX: -400, bornZ: -300, x: 100, z: 200, radius: 180 })
  it('uncovers finds inside the swept band, deterministically, with unique ids', () => {
    const a = emptyFinds(), b = emptyFinds()
    let total = 0
    for (let id = 0; id < 12; id++) { const fa = uncoverAfterStorm(SEED, a, storm(id)), fb = uncoverAfterStorm(SEED, b, storm(id)); expect(fb).toEqual(fa); total += fa.length; expect(fa.length).toBeLessThanOrEqual(T.perStorm) }
    expect(total).toBeGreaterThan(0)
    const s = storm(0), dx = s.x - s.bornX, dz = s.z - s.bornZ, len = Math.hypot(dx, dz)
    for (const f of a.storm) {
      expect(f.id).toBeGreaterThanOrEqual(STORM_FIND_BASE); expect(f.source).toBe('storm')
      // distance to the segment of storm 0..11 is within the radius (all share the same segment here)
      const u = Math.max(0, Math.min(1, ((f.x - s.bornX) * dx + (f.z - s.bornZ) * dz) / (len * len)))
      expect(Math.hypot(f.x - (s.bornX + dx * u), f.z - (s.bornZ + dz * u))).toBeLessThanOrEqual(s.radius + 1e-6)
    }
    expect(new Set(a.storm.map((f) => f.id)).size).toBe(a.storm.length)
  })
  it('never holds more than stormMax', () => {
    const st = emptyFinds()
    for (let id = 0; id < 100; id++) uncoverAfterStorm(SEED, st, storm(id))
    expect(st.storm.length).toBeLessThanOrEqual(T.stormMax)
  })
})

describe('the save', () => {
  it('round trips a state and rejects bad text', () => {
    const st = sceneFinds(SEED, 'after', { x: 10, z: 20, heading: 1 })
    st.taken.push(3, 7)
    const back = decodeFinds(encodeFinds(st))
    expect(back.taken).toEqual([3, 7])
    expect(back.storm.map((f) => [f.id, f.kind, f.coins, f.timber])).toEqual(st.storm.map((f) => [f.id, f.kind, f.coins, f.timber]))
    for (const bad of [undefined, null, '', 'not json', '{"v":2,"taken":[1]}', '[1]']) expect(decodeFinds(bad)).toEqual(emptyFinds())
    expect(findsKey(4)).toContain('seed4')
  })
})

describe('the scenes', () => {
  const ship = { x: 0, z: 0, heading: 0, pitch: 0, roll: 0, y: 1 }, ground = (x: number, z: number): number => 0.5 + 0.01 * x + 0 * z
  const find = (kind: Find['kind'], x = 8, z = 6): Find => ({ id: STORM_FIND_BASE, kind, source: 'storm', x, z, face: 0.7, coins: 10, timber: 1 })
  const run = (kind: Find['kind']): DigRun => newDig(find(kind), ship, PLAYER_CREW)
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)
  it('picks the action by kind, and is never longer than the cinematic cap', () => {
    expect(findAction('chest')).toBe('dig'); expect(findAction('crate')).toBe('dig'); expect(findAction('wreck')).toBe('search')
    for (const k of ['chest', 'crate', 'wreck'] as const) { const r = run(k); expect(r.kind).toBe(findAction(k)); expect(r.length).toBeLessThanOrEqual(TUNING.cine.max); expect(r.walkers).toHaveLength(2) }
  })
  it('the walkers start on the deck, dig close to the chest, and are back on the deck at the end', () => {
    const r = run('chest')
    let nearest = 99, ended = false
    for (let k = 0; k < 2000 && !ended; k++) {
      for (let i = 0; i < 2; i++) {
        const p = digWalkerPose(r, i, ship, ground)
        if (k === 0) expect(p.y).toBeGreaterThan(3) // on the castle deck (1 + 3.5)
        if (r.t > 3 && r.t < 4) { expect(dist(p, r.find)).toBeLessThan(1.5); expect(p.hold).toBe('tool-shovel') }
        nearest = Math.min(nearest, dist(p, r.find))
      }
      ended = stepDig(r, 1 / 60)
    }
    expect(ended).toBe(true)
    for (let i = 0; i < 2; i++) { const p = digWalkerPose(r, i, ship, ground), m = PLAYER_CREW[i]!; expect(p.y).toBeCloseTo(1 + m.up, 1); expect(Math.abs(p.x - m.side)).toBeLessThan(0.1) }
    expect(nearest).toBeLessThan(1.5)
  })
  it('the chest rises monotonically during the dig and is gone (scale ~0) at the end', () => {
    const r = run('chest')
    let last = -Infinity
    while (r.t < r.length * 4.8 / 7.5) { const p = digFindPose(r, ship, ground); expect(p.y).toBeGreaterThanOrEqual(last - 1e-9); last = p.y; stepDig(r, 1 / 30) }
    expect(digFindPose(run('chest'), ship, ground).y).toBeCloseTo(ground(8, 6) - findSink('chest'))
    const fin = run('chest'); stepDig(fin, 100)
    expect(digFindPose(fin, ship, ground).scale).toBeLessThan(0.01)
  })
  it('a wreck search walks above the ground and carries a crate back', () => {
    const r = run('wreck'), f = r.find
    let carried = false
    while (!stepDig(r, 1 / 30)) {
      const p = digWalkerPose(r, 0, ship, ground)
      if (r.t * 7.5 / r.length > 2.5 && r.t * 7.5 / r.length < 4.5) expect(p.y).toBeGreaterThan(ground(p.x, p.z) + 1)
      if (p.hold === 'crate') carried = true
    }
    expect(carried).toBe(true)
    expect(digFindPose(r, ship, ground).scale).toBe(1) // a wreck stays
    expect(digFindPose(r, ship, ground).x).toBe(f.x)
  })
  it('works with a crew of one and with the ship heading elsewhere (the side faces the find)', () => {
    const r = newDig(find('crate', -8, 6), { ...ship, heading: 1.2 }, PLAYER_CREW.slice(0, 1))
    expect(r.walkers).toHaveLength(1)
    const p = digWalkerPose(r, 0, { ...ship, heading: 1.2 }, ground)
    expect(Number.isFinite(p.x + p.y + p.z + p.rotY)).toBe(true)
  })
})

describe('the purse', () => {
  it("a 'find' ledger entry survives encode / decode, and old saves still read", () => {
    const p = earn(earn(emptyPurse(), 'salvage', 10).purse, 'find', 30).purse
    expect(decodePurse(encodePurse(p)).ledger.map((e) => e.kind)).toEqual(['salvage', 'find'])
    expect(decodePurse('{"v":1,"coins":5,"hires":[],"ledger":[[4,3,-3,-1]]}').ledger[0]!.kind).toBe('robbed')
  })
})

void heightAt

describe('finds: review fixes and sight (Q440)', () => {
  const storm = (id: number) => ({ id, bornX: -400, bornZ: -300, x: 100, z: 200, radius: 180 })
  it('a storm never uncovers twice (one brought back alive by a crash), even after its finds were taken', () => {
    const st = emptyFinds()
    const first = uncoverAfterStorm(1, st, storm(5))
    for (const f of [...st.storm]) takeFind(st, f)
    expect(uncoverAfterStorm(1, st, storm(5))).toEqual([])
    const back = decodeFinds(encodeFinds(st))
    expect(back.uncovered).toContain(5)
    expect(uncoverAfterStorm(1, back, storm(5))).toEqual([])
    expect(first.length).toBeGreaterThanOrEqual(0)
  })
  it('a seen find is remembered (saved) and leaves the maps when taken', () => {
    const st = emptyFinds(), f = scatterFinds(1)[0]!
    expect(markSeen(st, f.id)).toBe(true)
    expect(markSeen(st, f.id)).toBe(false)
    expect(decodeFinds(encodeFinds(st)).seen).toEqual([f.id])
    takeFind(st, f)
    expect(st.seen).toEqual([])
  })
  it('an old save without seen / uncovered still loads', () => {
    const back = decodeFinds(JSON.stringify({ v: 1, taken: [2], storm: [] }))
    expect(back).toEqual({ taken: [2], storm: [], uncovered: [], seen: [] })
  })
  it('dust shortens the sight range', () => {
    expect(findSightRange(0)).toBe(TUNING.finds.sight)
    expect(findSightRange(1)).toBeLessThan(findSightRange(0))
  })
})
