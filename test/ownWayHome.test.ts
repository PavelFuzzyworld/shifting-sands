// Q550: travellers find their own way home on the traders (src/sim/ownWayHome.ts).
import { describe, expect, it } from 'vitest'
import { destOfLeg, nextHop, riderSpot, stepRiders, strandRiders, berthedFor, type RideShip } from '../src/sim/ownWayHome.ts'
import type { Route } from '../src/sim/routes.ts'
import type { Riding } from '../src/sim/scatter.ts'
import { getWorld } from '../src/sim/world.ts'

const leg = (length: number) => ({ x: [], z: [], s: [], length })
const route = (index: number, from: number, to: number, length: number, kind: 'trade' | 'liner' = 'trade'): Route => ({ index, kind, from, to, out: leg(length), back: leg(length), wait: [0, 0], berthFrom: {} as never, berthTo: {} as never })
// 0 - 1 - 2 - 3 (a line), and a long shortcut 0 - 3
const routes = [route(0, 0, 1, 100), route(1, 1, 2, 100), route(2, 2, 3, 100), route(3, 0, 3, 900)]
const ship = (id: number, r: number, l: 'out' | 'back', behaviour: RideShip['behaviour'] = 'berthed'): RideShip => ({ id, route: r, leg: l, behaviour })

describe('nextHop', () => {
  it('takes the shortest way by leg length, in both directions', () => {
    expect(nextHop(routes, undefined, 0, 3)).toBe(1) // 300 m by the line beats the 900 m shortcut
    expect(nextHop(routes, undefined, 3, 0)).toBe(2)
    expect(nextHop(routes, undefined, 2, 0)).toBe(1)
  })
  it('skips dormant routes and liners; no route: undefined; at home: undefined', () => {
    expect(nextHop(routes, (r) => r.index === 1, 0, 3)).toBe(3) // the line is cut: the shortcut
    expect(nextHop(routes, (r) => r.index === 1 || r.index === 3, 0, 3)).toBeUndefined()
    expect(nextHop([route(0, 0, 1, 10, 'liner')], undefined, 0, 1)).toBeUndefined()
    expect(nextHop(routes, undefined, 2, 2)).toBeUndefined()
  })
  it('breaks ties deterministically', () => {
    const sq = [route(0, 0, 1, 100), route(1, 1, 3, 100), route(2, 0, 2, 100), route(3, 2, 3, 100)]
    expect(nextHop(sq, undefined, 0, 3)).toBe(1)
    expect(nextHop(sq, undefined, 0, 3)).toBe(nextHop([...sq], undefined, 0, 3))
  })
  it('works on a real world: every village reaches the others', () => {
    const w = getWorld(7)
    if (w.routes.some((r) => r.kind === 'trade')) for (let v = 1; v < w.villages.length; v++) { const h = nextHop(w.routes, undefined, v, 0); if (h !== undefined) expect(h).toBeGreaterThanOrEqual(0) }
  })
})

describe('berthedFor / destOfLeg', () => {
  it('a berthed trade ship at the origin of its leg; not a sailing one, not a liner, not another village', () => {
    expect(destOfLeg(routes[0]!, 'out')).toBe(1)
    expect(destOfLeg(routes[0]!, 'back')).toBe(0)
    expect(berthedFor(ship(1, 0, 'out'), routes, 0)).toBe(true)
    expect(berthedFor(ship(1, 0, 'back'), routes, 1)).toBe(true)
    expect(berthedFor(ship(1, 0, 'out'), routes, 1)).toBe(false)
    expect(berthedFor(ship(1, 0, 'out', 'cruising'), routes, 0)).toBe(false)
    expect(berthedFor(ship(1, 0, 'out'), [route(0, 0, 1, 10, 'liner')], 0)).toBe(false)
  })
})

describe('stepRiders', () => {
  const home = (id: number): number => (id === 7 ? 3 : 0)
  it('someone waiting boards a berthed ship whose leg goes toward home, not one that goes away', () => {
    const r = stepRiders([{ id: 7, vi: 1 }], [], [ship(1, 0, 'back'), ship(2, 1, 'out')], routes, undefined, home) // ship 1 goes 1 -> 0 (away), ship 2 goes 1 -> 2
    expect(r.riding).toEqual([{ id: 7, ship: 2, route: 1, from: 1, to: 2 }])
    expect(r.waiting).toEqual([])
    expect(r.events).toEqual([{ type: 'boarded', id: 7, ship: 2, from: 1, to: 2 }])
  })
  it('keeps waiting while no berthed ship goes the right way (or no route at all)', () => {
    expect(stepRiders([{ id: 7, vi: 1 }], [], [ship(2, 1, 'out', 'cruising')], routes, undefined, home).waiting).toEqual([{ id: 7, vi: 1 }])
    expect(stepRiders([{ id: 7, vi: 1 }], [], [ship(2, 1, 'out')], routes, () => true, home).events).toEqual([])
  })
  it('a person waiting at their own village counts as home', () => {
    const r = stepRiders([{ id: 7, vi: 3 }], [], [], routes, undefined, home)
    expect(r.events).toEqual([{ type: 'home', id: 7, vi: 3 }])
    expect(r.waiting).toEqual([]); expect(r.riding).toEqual([])
  })
  it('a waiting person stays put when a ship is berthed but none of them goes toward home', () => {
    const r = stepRiders([{ id: 7, vi: 1 }], [], [ship(1, 0, 'back')], routes, undefined, home) // ship 1 goes 1 -> 0, home (3) lies the other way
    expect(r.waiting).toEqual([{ id: 7, vi: 1 }]); expect(r.riding).toEqual([]); expect(r.events).toEqual([])
  })
  it('an arrival at an intermediate village boards a berthed onward ship on the same step', () => {
    const r = stepRiders([], [{ id: 7, ship: 2, route: 1, from: 1, to: 2 }], [ship(2, 1, 'back'), ship(3, 2, 'out')], routes, undefined, home)
    expect(r.events.map((e) => e.type)).toEqual(['arrived', 'boarded'])
    expect(r.riding).toEqual([{ id: 7, ship: 3, route: 2, from: 2, to: 3 }]); expect(r.waiting).toEqual([])
  })
  it('a rider steps off at an intermediate village, changes ships and arrives home', () => {
    let riding: Riding[] = [{ id: 7, ship: 2, route: 1, from: 1, to: 2 }], waiting: { id: number; vi: number }[] = []
    let r = stepRiders(waiting, riding, [ship(2, 1, 'out', 'cruising')], routes, undefined, home)
    expect(r.riding).toEqual(riding) // still sailing
    r = stepRiders(waiting, riding, [ship(2, 1, 'back'), ship(3, 2, 'out')], routes, undefined, home) // ship 2 berthed at village 2; ship 3 leaves for 3
    expect(r.events.map((e) => e.type)).toEqual(['arrived', 'boarded'])
    expect(r.riding).toEqual([{ id: 7, ship: 3, route: 2, from: 2, to: 3 }])
    riding = r.riding; waiting = r.waiting
    r = stepRiders(waiting, riding, [ship(3, 2, 'back')], routes, undefined, home)
    expect(r.events).toEqual([{ type: 'home', id: 7, vi: 3 }])
    expect(r.riding).toEqual([]); expect(r.waiting).toEqual([])
  })
  it('a vanished ship (or one on another route) puts its riders ashore where it was bound', () => {
    const r = stepRiders([], [{ id: 7, ship: 9, route: 1, from: 1, to: 2 }], [], routes, undefined, home)
    expect(r.waiting).toEqual([{ id: 7, vi: 2 }])
    expect(stepRiders([], [{ id: 7, ship: 2, route: 1, from: 1, to: 2 }], [ship(2, 0, 'out', 'cruising')], routes, undefined, home).waiting).toEqual([{ id: 7, vi: 2 }])
  })
  it('no seat limit: many board the same ship; nothing changes with nobody to move', () => {
    const w = [4, 5, 6, 8, 9].map((id) => ({ id, vi: 1 }))
    expect(stepRiders(w, [], [ship(2, 1, 'back')], routes, undefined, () => 0).riding).toHaveLength(0) // that ship goes the wrong way (2 -> 1 starts at 2)
    expect(stepRiders(w, [], [ship(2, 0, 'back')], routes, undefined, () => 0).riding).toHaveLength(5)
    expect(stepRiders([], [], [ship(2, 0, 'back')], routes, undefined, home).events).toEqual([])
  })
  it('is deterministic', () => {
    const a = () => stepRiders([{ id: 7, vi: 1 }, { id: 8, vi: 1 }], [], [ship(2, 1, 'out'), ship(5, 1, 'out')], routes, undefined, () => 3)
    expect(a()).toEqual(a())
    expect(a().riding.every((r) => r.ship === 2)).toBe(true) // the first berthed ship
  })
})

describe('riderSpot', () => {
  it('trade hulls have deck spots that wrap; others none', () => {
    expect(riderSpot('cargoA', 0)).toBeDefined()
    expect(riderSpot('cargoA', 4)).toEqual(riderSpot('cargoA', 0))
    expect(riderSpot('liner', 0)).toBeUndefined()
  })
})

describe('strandRiders (not wired: traders cannot be attacked yet, Q502)', () => {
  const riding: Riding[] = [{ id: 1, ship: 5, route: 0, from: 0, to: 1 }, { id: 2, ship: 5, route: 0, from: 0, to: 1 }, { id: 3, ship: 6, route: 1, from: 1, to: 2 }]
  const w = getWorld(7), x = w.villages[0]!.village.cx + 400, z = w.villages[0]!.village.cz
  it("strands that ship's riders at new camps, deterministically, and leaves the others riding", () => {
    const r = strandRiders(7, riding, 5, x, z)
    expect(r.riding).toEqual([riding[2]])
    expect(r.strays.length + r.home.length).toBe(2)
    expect(strandRiders(7, riding, 5, x, z)).toEqual(r)
    for (const s of r.strays) expect(Math.hypot(s.x - x, s.z - z)).toBeGreaterThan(100)
  })
})
