// Q474: the one shared hold (src/sim/hold.ts): sizes, caps per vessel, travellers limited by seats too, timber in loads, and where a tossed load lands (src/sim/logs.ts tossSpot).
import { describe, expect, it } from 'vitest'
import { holdCap, holdSize, holdUsed, roomFor, timberCapFor } from '../src/sim/hold.ts'
import { dropLog, tossSpot, type Log } from '../src/sim/logs.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { vesselClass } from '../src/sim/vessel.ts'

describe('the hold', () => {
  it('the tuning: dinghy 0, sailboat 8, small 10, sand ship 12, large 16 units; a traveller 1, a load of timber 2', () => {
    expect(TUNING.hold).toEqual({ cap: { dinghy: 0 }, size: { traveller: 1, timber: 2 } })
    expect([holdCap('dinghy'), holdCap('sailboat'), holdCap('shipSmall'), holdCap('ship'), holdCap('shipLarge')]).toEqual([0, 8, 10, 12, 16])
    expect([holdSize('traveller'), holdSize('timber')]).toEqual([1, 2])
  })
  it('used = travellers x 1 + timber x 2 (coins and finds take no room: they are not in it)', () => {
    expect(holdUsed({ travellers: 0, timber: 0 })).toBe(0)
    expect(holdUsed({ travellers: 3, timber: 2 })).toBe(7)
  })
  it('the sailboat: 4 loads of timber, or 8 travellers by the hold but 4 by the seats, and they share the room', () => {
    expect(roomFor('timber', { travellers: 0, timber: 0 }, 'sailboat')).toBe(4)
    expect(roomFor('traveller', { travellers: 0, timber: 0 }, 'sailboat')).toBe(vesselClass('sailboat').cargo) // seats
    expect(roomFor('traveller', { travellers: 0, timber: 4 }, 'sailboat')).toBe(0) // timber filled the hold
    expect(roomFor('timber', { travellers: 3, timber: 0 }, 'sailboat')).toBe(2) // 5 units left: 2 loads
    expect(roomFor('timber', { travellers: 0, timber: 4 }, 'sailboat')).toBe(0)
    expect(roomFor('traveller', { travellers: 1, timber: 2 }, 'sailboat')).toBe(Math.min(3, vesselClass('sailboat').cargo - 1))
  })
  it('the sand ship: 6 loads of timber; seats limit travellers', () => {
    expect(roomFor('timber', { travellers: 0, timber: 0 }, 'ship')).toBe(6)
    expect(roomFor('traveller', { travellers: 0, timber: 0 }, 'ship')).toBe(Math.min(12, vesselClass('ship').cargo))
    expect(roomFor('traveller', { travellers: vesselClass('ship').cargo, timber: 0 }, 'ship')).toBe(0)
  })
  it('the dinghy carries nothing', () => {
    expect(roomFor('timber', { travellers: 0, timber: 0 }, 'dinghy')).toBe(0)
    expect(roomFor('traveller', { travellers: 0, timber: 0 }, 'dinghy')).toBe(0)
  })
  it('an overfull hold (an old save) has no room, never negative; timberCapFor = aboard + room', () => {
    expect(roomFor('timber', { travellers: 8, timber: 3 }, 'sailboat')).toBe(0)
    expect(timberCapFor({ travellers: 2, timber: 1 }, 'sailboat')).toBe(1 + 2)
    expect(timberCapFor({ travellers: 0, timber: 0 }, 'dinghy')).toBe(0)
  })
})

describe('tossing timber (the ship\'s book, Inventory)', () => {
  it('the log lands straight behind the ship, past the stern and past the pick-up reach', () => {
    const at = tossSpot(100, 50, 0, 3) // heading 0 faces -z: behind is +z
    expect(at.x).toBeCloseTo(100, 6)
    expect(at.z).toBeCloseTo(50 + Math.max(3, TUNING.logs.reach) + 2, 6)
    const east = tossSpot(0, 0, -Math.PI / 2, 10) // heading -pi/2 faces +x: behind is -x
    expect(east.x).toBeCloseTo(-12, 6)
    expect(Math.hypot(east.x, east.z)).toBeGreaterThan(TUNING.logs.reach)
  })
  it('it is dropped as an ordinary log (saved with the rest)', () => {
    const logs: Log[] = []
    const at = tossSpot(0, 0, 0, 2)
    dropLog(logs, at.x, at.z)
    expect(logs).toHaveLength(1)
  })
})
