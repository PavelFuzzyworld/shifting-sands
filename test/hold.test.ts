// Q608 (Pavel 2026-11-22: "a ship has room for people, and room for cargo. those are separate"; replaces Q474's one shared hold, src/sim/hold.ts): seats for people, the hold for cargo; a lost
// traveller takes a free seat first and rides in the hold (1 unit) only when every seat is taken; lumber takes 2 units. Also where a tossed load lands (src/sim/logs.ts tossSpot).
import { describe, expect, it } from 'vitest'
import { holdCap, holdSize, holdUsed, inHold, noRoomWhy, roomFor, seatsOf, timberCapFor } from '../src/sim/hold.ts'
import { dropLog, tossSpot, type Log } from '../src/sim/logs.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { vesselClass, type Vessel } from '../src/sim/vessel.ts'

describe('trade goods in the hold (Q662)', () => {
  it('a unit of goods takes 1 hold unit; a missing count is 0', () => {
    expect(holdSize('goods')).toBe(1)
    expect(holdUsed({ travellers: 0, timber: 0 }, 'sailboat')).toBe(0)
    expect(holdUsed({ travellers: 0, timber: 0, goods: 5 }, 'sailboat')).toBe(5)
    expect(holdUsed({ travellers: 6, timber: 1, goods: 3 }, 'sailboat')).toBe(2 + 2 + 3)
  })
  it('roomFor goods is the free hold; goods cut into the room for lumber and for travellers past the seats', () => {
    expect(roomFor('goods', { travellers: 0, timber: 0 }, 'sailboat')).toBe(8)
    expect(roomFor('goods', { travellers: 0, timber: 1, goods: 3 }, 'sailboat')).toBe(3)
    expect(roomFor('goods', { travellers: 0, timber: 0 }, 'dinghy')).toBe(0)
    expect(roomFor('goods', { travellers: 0, timber: 0 }, 'sailboat', 1)).toBe(9)
    expect(roomFor('timber', { travellers: 0, timber: 0, goods: 6 }, 'sailboat')).toBe(1)
    expect(roomFor('traveller', { travellers: 4, timber: 0, goods: 8 }, 'sailboat')).toBe(0)
  })
})

describe('seats and the hold', () => {
  it('the tuning: dinghy 0, sailboat 8, small 10, sand ship 12, large 16 units; a traveller in the hold 1, a load of timber 2', () => {
    expect(TUNING.hold).toEqual({ cap: { dinghy: 0 }, size: { traveller: 1, timber: 2, goods: 1 } })
    expect([holdCap('dinghy'), holdCap('sailboat'), holdCap('shipSmall'), holdCap('ship'), holdCap('shipLarge')]).toEqual([0, 8, 10, 12, 16])
    expect([holdSize('traveller'), holdSize('timber')]).toEqual([1, 2])
    expect((['dinghy', 'sailboat', 'shipSmall', 'ship', 'shipLarge'] as Vessel[]).map(seatsOf)).toEqual([0, 4, 4, 8, 10])
  })
  it('people in the seats take no hold space; travellers past the seats take 1 unit each; lumber 2', () => {
    expect(holdUsed({ travellers: 0, timber: 0 }, 'sailboat')).toBe(0)
    expect(holdUsed({ travellers: 4, timber: 0 }, 'sailboat')).toBe(0) // all four seated
    expect(holdUsed({ travellers: 6, timber: 0 }, 'sailboat')).toBe(2) // two past the seats
    expect(holdUsed({ travellers: 3, timber: 2 }, 'sailboat')).toBe(4)
    expect(inHold({ travellers: 6, timber: 0 }, 'sailboat')).toBe(2)
    expect(inHold({ travellers: 3, timber: 0 }, 'sailboat')).toBe(0)
  })
  it('Pavel\'s case: the large ship with its hold full of lumber still takes 10 lost travellers (the seats)', () => {
    expect(roomFor('traveller', { travellers: 0, timber: 8 }, 'shipLarge')).toBe(10)
    expect(roomFor('traveller', { travellers: 10, timber: 8 }, 'shipLarge')).toBe(0)
    expect(noRoomWhy({ travellers: 10, timber: 8 })).toBe('lumber')
  })
  it('the sailboat: 4 seats, then the 8-unit hold; lumber and the overflow share the hold', () => {
    expect(roomFor('timber', { travellers: 0, timber: 0 }, 'sailboat')).toBe(4)
    expect(roomFor('traveller', { travellers: 0, timber: 0 }, 'sailboat')).toBe(4 + 8) // 4 seats + 8 units
    expect(roomFor('traveller', { travellers: 0, timber: 4 }, 'sailboat')).toBe(4) // the hold is full of lumber: the seats are still free
    expect(roomFor('timber', { travellers: 4, timber: 0 }, 'sailboat')).toBe(4) // all seated: the hold is empty
    expect(roomFor('timber', { travellers: 6, timber: 0 }, 'sailboat')).toBe(3) // 2 in the hold: 6 units left
    expect(roomFor('traveller', { travellers: 6, timber: 3 }, 'sailboat')).toBe(0) // 2 + 6 units: full
    expect(noRoomWhy({ travellers: 6, timber: 3 })).toBe('lumber')
  })
  it('the sand ship: 6 loads of timber; 8 seats, then the hold', () => {
    expect(roomFor('timber', { travellers: 0, timber: 0 }, 'ship')).toBe(6)
    expect(roomFor('traveller', { travellers: 0, timber: 0 }, 'ship')).toBe(8 + 12)
    expect(roomFor('traveller', { travellers: 8, timber: 6 }, 'ship')).toBe(0)
  })
  it('the dinghy carries nothing', () => {
    expect(roomFor('timber', { travellers: 0, timber: 0 }, 'dinghy')).toBe(0)
    expect(roomFor('traveller', { travellers: 0, timber: 0 }, 'dinghy')).toBe(0)
    expect(vesselClass('dinghy').seats).toBe(0)
  })
  it('an overfull hold (an old save) has no room, never negative; timberCapFor = aboard + room; full without lumber says so', () => {
    expect(roomFor('timber', { travellers: 8, timber: 3 }, 'sailboat')).toBe(0) // 4 + 6 = 10 > 8
    expect(roomFor('traveller', { travellers: 8, timber: 3 }, 'sailboat')).toBe(0)
    expect(timberCapFor({ travellers: 2, timber: 1 }, 'sailboat')).toBe(1 + 3)
    expect(timberCapFor({ travellers: 0, timber: 0 }, 'dinghy')).toBe(0)
    expect(noRoomWhy({ travellers: 12, timber: 0 })).toBe('full')
    expect(noRoomWhy({ travellers: 12, timber: 0, goods: 8 })).toBe('goods') // (Q662 slice 3: supplies fill the hold)
    expect(noRoomWhy({ travellers: 12, timber: 2, goods: 8 })).toBe('lumber') // (lumber is named first)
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

describe('goods make a ship switch refuse (Q662)', () => {
  it('only goods overfilling the smaller hull refuse the switch', async () => {
    const { switchBlock } = await import('../src/sim/shipSwitch.ts')
    expect(switchBlock('shipSmall', 'sailboat', { travellers: 0, timber: 0, goods: 10 })).toMatchObject({ why: expect.any(String) })
    expect(switchBlock('shipSmall', 'sailboat', { travellers: 0, timber: 0, goods: 8 })).toBeUndefined()
  })
})
