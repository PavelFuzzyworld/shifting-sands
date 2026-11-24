// Q621 (Pavel 2026-11-23: "merge the pools: yes please"): the travelling pool (src/sim/folk.ts): the pool's villagers use the trade ships, the Q550 travellers with no trade route home use the runners and trains.
import { describe, expect, it } from 'vitest'
import { stepFolk, syncFolk } from '../src/sim/folk.ts'
import type { RideShip } from '../src/sim/ownWayHome.ts'
import type { Route } from '../src/sim/routes.ts'
import type { Waiting } from '../src/sim/scatter.ts'
import { decodeScatter, encodeScatter, waitingAt } from '../src/sim/scatter.ts'
import { decodeTrains, encodeTrains, newTrains, type Person } from '../src/sim/trains.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { getWorld } from '../src/sim/world.ts'
import { CIVILIANS } from '../src/sim/crew.ts'

const leg = (length: number) => ({ x: [], z: [], s: [], length })
const route = (index: number, from: number, to: number, length: number): Route => ({ index, kind: 'trade', from, to, out: leg(length), back: leg(length), wait: [0, 0], berthFrom: {} as never, berthTo: {} as never } as unknown as Route)
// 0 - 1 - 2 (a line); village 3 has no route at all
const routes = [route(0, 0, 1, 100), route(1, 1, 2, 100)]
const ship = (id: number, r: number, l: 'out' | 'back', behaviour: RideShip['behaviour'] = 'berthed'): RideShip => ({ id, route: r, leg: l, behaviour })
const person = (at: number, dest: number, extra: Partial<Person> = {}): Person => ({ loc: 0, at, dest, tr: 0, to: 0, d: 0, t: 0, rng: 12345, model: CIVILIANS[0]!, ...extra })

describe('stepFolk: the pool\'s villagers on the trade ships', () => {
  it('a waiting person boards the berthed ship whose leg is the next hop toward where they want to go, rides it, and lands where it berths', () => {
    const p = person(0, 2)
    expect(stepFolk([p], [ship(9, 1, 'out')], routes, undefined, 4)).toBe(false) // (that ship berths at village 1: not here)
    expect(p.loc).toBe(0)
    const ps = [p], s = ship(9, 0, 'out')
    expect(stepFolk(ps, [s], routes, undefined, 4)).toBe(true)
    expect(p).toMatchObject({ loc: 4, tr: 9, rt: 0, hv: 1, dest: 2 })
    expect(stepFolk(ps, [{ ...s, behaviour: 'cruising' }], routes, undefined, 4)).toBe(false) // (under way: aboard)
    expect(p.loc).toBe(4)
    expect(stepFolk(ps, [{ ...s, behaviour: 'berthed', leg: 'back' }], routes, undefined, 4)).toBe(true) // (berthed at village 1, the origin of its leg 'back')
    expect(p).toMatchObject({ loc: 0, at: 1, dest: 2 }) // (not where they wanted: they wait for the next leg, and keep their wish)
    expect(p.hv).toBeUndefined()
    expect(stepFolk(ps, [ship(10, 1, 'out')], routes, undefined, 4)).toBe(true)
    expect(p.hv).toBe(2)
  })
  it('arriving where they wanted, a person picks another place they have not been at lately (nobody settles); a vanished ship puts them ashore where it was bound', () => {
    const p = person(1, 2, { loc: 4, tr: 10, rt: 1, hv: 2, rv: [0] })
    expect(stepFolk([p], [], routes, undefined, 4)).toBe(true) // (the ship is gone)
    expect(p).toMatchObject({ loc: 0, at: 2 })
    expect(p.dest).not.toBe(2)
    expect([0, 2]).not.toContain(p.dest)
    expect(p.rv).toEqual([0, 2]) // (the villages they were at lately: 0 kept, 2 added)
  })
  it('nobody boards with no route to where they want; a traveller of the Q550 pool is not boarded here', () => {
    const lost = person(3, 0), site = person(0, 2, { site: 5 })
    expect(stepFolk([lost, site], [ship(9, 0, 'out')], routes, undefined, 4)).toBe(false)
    expect(lost.loc).toBe(0); expect(site.loc).toBe(0)
  })
})

describe('syncFolk: the Q550 travellers and the pool agree', () => {
  const io = (hops: (vi: number, home: number) => boolean) => ({ homeOf: (id: number) => (id === 5 ? 2 : 1), modelOf: () => CIVILIANS[1]!, hasHop: hops })
  it('a traveller with no trade route home is handed to the pool (dest = home), stays listed, and goes home from the pool', () => {
    const pass: Person[] = [person(0, 1)], w: Waiting[] = [{ id: 5, vi: 3 }]
    const a = syncFolk(pass, w, io(() => false))
    expect(a.changed).toBe(true)
    expect(a.waiting).toEqual([{ id: 5, vi: 3, tv: true }])
    expect(pass).toHaveLength(2)
    const folk = pass[1]!
    expect(folk).toMatchObject({ site: 5, loc: 0, at: 3, dest: 2 })
    // on the move: still listed, marked moving, not at a village any more
    folk.loc = 2
    const b = syncFolk(pass, a.waiting, io(() => false))
    expect(b.waiting[0]).toMatchObject({ id: 5, tv: true, mv: true })
    expect(waitingAt({ fights: 0, strays: [], riding: [], waiting: b.waiting }, 3).travellers).toEqual([])
    // landed at village 1: waiting there; encountered
    folk.loc = 0; folk.at = 1
    const c = syncFolk(pass, b.waiting, io(() => false))
    expect(c.waiting[0]).toMatchObject({ id: 5, vi: 1, tv: true }); expect(c.waiting[0]!.mv).toBeFalsy()
    expect(waitingAt({ fights: 0, strays: [], riding: [], waiting: c.waiting }, 1).travellers).toEqual([5])
    // home (village 2): they leave the pool
    folk.at = 2
    const d = syncFolk(pass, c.waiting, io(() => false))
    expect(d.home).toEqual([{ id: 5, vi: 2 }])
    expect(d.waiting).toEqual([])
    expect(pass).toHaveLength(1)
  })
  it('when a route home exists they are handed back to Q550\'s own riding; one with a route is never handed over', () => {
    const pass: Person[] = [], w: Waiting[] = [{ id: 5, vi: 0 }]
    expect(syncFolk(pass, w, io(() => true)).changed).toBe(false)
    expect(pass).toHaveLength(0)
    const tv = syncFolk(pass, w, io(() => false)).waiting
    const back = syncFolk(pass, tv, io(() => true))
    expect(back.waiting).toEqual([{ id: 5, vi: 0 }]); expect(pass).toHaveLength(0)
  })
  it('a pool person with no entry (taken aboard the player\'s ship) is dropped; an entry with no person (older trains save) gets one at the village', () => {
    const pass: Person[] = [person(0, 2, { site: 5 })]
    syncFolk(pass, [], io(() => false))
    expect(pass).toHaveLength(0)
    const r = syncFolk(pass, [{ id: 5, vi: 3, tv: true }], io(() => false))
    expect(pass).toHaveLength(1); expect(pass[0]).toMatchObject({ site: 5, at: 3 }); expect(r.waiting[0]!.mv).toBeFalsy()
  })
})

describe('saves', () => {
  it('the scatter save keeps who is in the pool in its own field; an older save has none', () => {
    const s = { fights: 0, strays: [], riding: [], waiting: [{ id: 5, vi: 3, tv: true }, { id: 6, vi: 1 }] }
    const text = encodeScatter(s)
    expect(JSON.parse(text).wait).toEqual([[5, 3], [6, 1]]) // (an older copy of the game reads the same)
    expect(decodeScatter(text, 10, 5, 5000).waiting).toEqual([{ id: 5, vi: 3, tv: true }, { id: 6, vi: 1 }])
    expect(decodeScatter(JSON.stringify({ v: 1, n: 0, crew: [], stray: [], wait: [[5, 3]] }), 10, 5, 5000).waiting).toEqual([{ id: 5, vi: 3 }])
  })
  it('the trains save keeps the pool\'s people aboard trade ships and the traveller people, and stays readable by 0.7.0: `pass` is exactly six 9-field tuples (loc 0-3, tr 0 | 1)', () => {
    const ctx = makeTrainCtx(getWorld(1)), st = newTrains(ctx), n = st.pass.length
    expect(decodeTrains(encodeTrains(st), ctx)?.pass).toHaveLength(n)
    st.pass[0]!.loc = 4; st.pass[0]!.tr = 77; st.pass[0]!.rt = 3; st.pass[0]!.hv = 1; st.pass[0]!.rv = [0, 2]
    st.pass.push({ ...st.pass[1]!, site: 4, loc: 4, tr: 12, rt: 2, hv: 1, rv: undefined })
    const text = encodeTrains(st), raw = JSON.parse(text) as { pass: unknown[][] }
    // (the 0.7.0 rules: exactly the pool's six, 9 fields each, loc in 0-3, tr in 0-1)
    expect(raw.pass).toHaveLength(6)
    for (const t of raw.pass) { expect(t).toHaveLength(9); expect([0, 1, 2, 3]).toContain(t[0]); expect([0, 1]).toContain(t[3]) }
    const back = decodeTrains(text, ctx)!
    expect(back.pass).toHaveLength(7)
    expect(back.pass[0]).toMatchObject({ loc: 4, tr: 77, rt: 3, hv: 1, rv: [0, 2] })
    expect(back.pass[6]).toMatchObject({ site: 4, loc: 4, tr: 12, rt: 2, hv: 1 })
    expect(back.pass[1]!.site).toBeUndefined()
    // an older save (no extras) and junk extras both load
    const junk = JSON.stringify({ ...JSON.parse(text), px: [[99, 4], 'x'], folk: [[1], 'x'] })
    expect(decodeTrains(junk, ctx)!.pass).toHaveLength(6)
  })
})
