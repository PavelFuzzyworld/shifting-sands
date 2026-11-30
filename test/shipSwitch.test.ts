// Q505: every tier at every dock (Q783: bought, then owned); a ship too small is greyed with the reason; the large pirate band follows a T4.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { moneyText } from '../src/content/money.ts'
import { villageText } from '../src/content/village.ts'
import { TIER_NAMES, vesselText } from '../src/content/vessel.ts'
import { dockTiers, fleetAfterLoss, fleetStart, fleetSwitch, owns, shipOffers, shipPrice, switchBlock, TIER_ORDER, wantsLargeBand } from '../src/sim/shipSwitch.ts'
import { decodeVessel, encodeVessel } from '../src/sim/vessel.ts'
import { shipRowId, tierOfRow, statusLines, type VillageInfo } from '../src/sim/villageMenu.ts'
import { parentScreen, screenChoices, shipChoices } from '../src/sim/visit.ts'
import { LARGE_BAND_ID, decodePirates, pirateAt, encodePirates, spawnPirates, syncLargeBand } from '../src/sim/pirates.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { Route } from '../src/sim/routes.ts'

const empty = { travellers: 0, timber: 0 }

describe('Q505 ship switching', () => {
  it('every dock offers all four tiers, T1 first', () => {
    expect(dockTiers()).toEqual(['sailboat', 'shipSmall', 'ship', 'shipLarge'])
    expect(TIER_ORDER.map((v) => TUNING.tiers[v].tier)).toEqual([1, 2, 3, 4])
  })
  it('the ship sailed now cannot be taken again; any other fits an empty hold, up or down', () => {
    expect(switchBlock('ship', 'ship', empty)).toEqual({ why: 'current' })
    for (const to of TIER_ORDER) if (to !== 'ship') expect(switchBlock('ship', to, empty)).toBeUndefined()
  })
  it('Q608: travellers past the new ship\'s seats ride in its hold (1 unit each): only the hold can block', () => {
    const seats = TUNING.tiers.sailboat.seats
    expect(switchBlock('shipLarge', 'sailboat', { travellers: seats + 2, timber: 0 })).toBeUndefined() // (2 in the hold)
    expect(switchBlock('shipLarge', 'sailboat', { travellers: seats + 2, timber: 4 })).toEqual({ why: 'hold', n: 2 + 8, cap: TUNING.tiers.sailboat.hold })
  })
  it('a hold too full: greyed with "used / cap" in hold units', () => {
    const cap = TUNING.tiers.sailboat.hold, loads = Math.ceil((cap + 1) / TUNING.hold.size.timber)
    expect(switchBlock('shipLarge', 'sailboat', { travellers: 0, timber: loads })).toEqual({ why: 'hold', n: loads * TUNING.hold.size.timber, cap })
    expect(switchBlock('shipLarge', 'shipLarge', { travellers: 0, timber: loads })?.why).toBe('current')
  })
  it('Q584: the Ships screen is a hold list: every tier but the one sailed (T-number and name, the numbers or the reason as the note, a description), then Back to the Harbour master', () => {
    const sh = (current: 'sailboat' | 'shipLarge' | 'dinghy', aboard: { travellers: number; timber: number }) => ({ current, offers: shipOffers(current, aboard), travellers: aboard.travellers, used: 0, cap: 8, editing: true })
    const rows = shipChoices(sh('sailboat', { travellers: 0, timber: 0 })), shown = rows.filter((r) => r.hidden === undefined)
    expect(rows.map((r) => r.id)).toEqual(['shipT1', 'shipT2', 'shipT3', 'shipT4']) // (Q591 slice 4: every tier; the one sailed is a hidden row, for the dev view)
    expect(rows[0]).toMatchObject({ id: 'shipT1', hidden: 'current', enabled: false, note: vesselText('shipsCurrent') })
    expect(shown.map((r) => r.id)).toEqual(['shipT2', 'shipT3', 'shipT4'])
    expect(shown[0]).toMatchObject({ label: `T2 ${TIER_NAMES.shipSmall}`, enabled: true }); expect(shown[0]!.note).toContain(vesselText('shipsNoteGuns', { speed: TUNING.tiers.shipSmall.speed, cap: TUNING.tiers.shipSmall.hold })); expect(shown[0]!.desc).toContain(TIER_NAMES.shipSmall)
    expect(shipChoices(sh('shipLarge', { travellers: 0, timber: 6 }))[0]).toMatchObject({ id: 'shipT1', enabled: false, note: vesselText('shipsHold', { used: 12, cap: TUNING.tiers.sailboat.hold }) })
    expect(shipChoices(sh('shipLarge', { travellers: 6, timber: 0 }))[0]).toMatchObject({ enabled: true }) // (Q608: 4 seated, 2 in the hold)
    expect(shipChoices(sh('shipLarge', empty)).filter((r) => r.hidden).map((r) => r.id)).toEqual(['shipT4'])
    expect(shipChoices(sh('dinghy', { travellers: 0, timber: 0 })).map((r) => [r.id, r.hidden])).toEqual([['shipT1', undefined], ['shipT2', undefined], ['shipT3', undefined], ['shipT4', undefined]]) // (the dinghy: all four, none hidden)
    const info: VillageInfo = { name: 'X', slot: 0, slots: 3, people: 10, lost: 0, home: 0, trading: true, aboardHere: 0, ships: sh('sailboat', { travellers: 0, timber: 0 }) }
    expect(screenChoices('ships', info).filter((r) => !r.hidden).map((r) => r.id)).toEqual(['shipT2', 'shipT3', 'shipT4', 'back'])
    expect(screenChoices('ships', info).at(-1)!.desc).toBe(villageText('descBackHarbour'))
    expect(screenChoices('harbour', info).map((r) => r.id)).toContain('ships')
    expect(parentScreen('ships')).toBe('harbour')
    for (const v of TIER_ORDER) expect(tierOfRow(shipRowId(v))).toBe(v)
    expect(tierOfRow('back')).toBeUndefined()
  })
  it('the village screen shows the deal on the status block while the Ships screen is open; no press-to-choose rows (Q584)', () => {
    const base: VillageInfo = { name: 'X', slot: 0, slots: 3, people: 10, lost: 0, home: 0, trading: true, aboardHere: 0, ships: { current: 'ship', offers: shipOffers('ship', empty), travellers: 0, used: 0, cap: 12, editing: true } }
    expect(statusLines(base)[1]).toBe(vesselText('shipsYours', { name: TIER_NAMES.ship }))
    const withCoins: VillageInfo = { ...base, ships: { ...base.ships!, coins: 230 } } // (Q795, Pavel 2026-11-29: the coins are shown next to the prices)
    expect(statusLines(withCoins)[0]).toBe(moneyText('purseStatus', { n: 230 })); expect(statusLines(withCoins)[2]).toBe(vesselText('shipsYours', { name: TIER_NAMES.ship }))
    expect(readFileSync('src/main.ts', 'utf8')).toMatch(/goHome: gone\.map\(hireNameOf\) \} : o \}\), coins: purse\.coins,/)
  })
})

describe('Q783 ships cost money; the ones bought stay yours (Pavel 2026-11-29)', () => {
  const buy = (coins: number, fleet = {}) => ({ fleet, coins })
  it('prices: the sailboat is free and always owned, the ships cost TUNING.money.shipPrice', () => {
    expect(TIER_ORDER.map(shipPrice)).toEqual([0, 150, 400, 900])
    expect(owns({}, 'sailboat')).toBe(true); expect(owns({}, 'shipSmall')).toBe(false); expect(owns({ shipSmall: 4 }, 'shipSmall')).toBe(true)
  })
  it('a ship not owned is greyed when the purse is short (exactly enough buys it); an owned one is free; the hold reason comes first', () => {
    expect(switchBlock('sailboat', 'shipSmall', empty, 0, buy(149))).toEqual({ why: 'coins', cost: 150 })
    expect(switchBlock('sailboat', 'shipSmall', empty, 0, buy(150))).toBeUndefined()
    expect(switchBlock('sailboat', 'shipLarge', empty, 0, buy(0, { shipLarge: 3 }))).toBeUndefined()
    expect(switchBlock('shipLarge', 'sailboat', { travellers: 0, timber: 9 }, 0, buy(0))?.why).toBe('hold')
    expect(switchBlock('ship', 'sailboat', empty, 0, buy(0))).toBeUndefined() // (the sailboat costs nothing)
  })
  it('the Ships screen: a ship not owned says its price (note and description), greyed "Not enough" when short; owned ones show their numbers', () => {
    const offers = shipOffers('sailboat', empty, undefined, 0, buy(200, { ship: 5 }))
    expect(offers.map((o) => o.price)).toEqual([undefined, 150, undefined, 900])
    const rows = shipChoices({ current: 'sailboat', offers, travellers: 0, used: 0, cap: 8, editing: true })
    expect(rows[1]).toMatchObject({ id: 'shipT2', enabled: true, note: vesselText('shipsBuy', { cost: 150 }) }); expect(rows[1]!.desc).toBe(vesselText('shipsDescBuyGuns', { name: TIER_NAMES.shipSmall, speed: TUNING.tiers.shipSmall.speed, seats: TUNING.tiers.shipSmall.seats, cap: TUNING.tiers.shipSmall.hold, cost: 150 }))
    expect(rows[2]).toMatchObject({ id: 'shipT3', enabled: true, note: vesselText('shipsNoteGuns', { speed: TUNING.tiers.ship.speed, cap: TUNING.tiers.ship.hold }) })
    expect(rows[3]).toMatchObject({ id: 'shipT4', enabled: false, note: vesselText('shipsPoor', { cost: 900 }) })
  })
  it('switching parks the old ship with its hull and brings an owned one back with its own (a new one whole): never a free repair', () => {
    const a = fleetSwitch({}, 'sailboat', 2, 'shipSmall', 9)
    expect(a).toEqual({ fleet: { sailboat: 2, shipSmall: 9 }, hull: 9 })
    const b = fleetSwitch({ ...a.fleet }, 'shipSmall', 4, 'sailboat', 5)
    expect(b).toEqual({ fleet: { sailboat: 2, shipSmall: 4 }, hull: 2 })
    expect(fleetSwitch({ ship: 0 }, 'ship', 7, 'shipLarge', 18).fleet).toEqual({ ship: 7, shipLarge: 18 }) // (0 = owned with no hull noted: whole when taken)
    expect(fleetSwitch({ ship: 0 }, 'sailboat', 3, 'ship', 12).hull).toBe(12)
  })
  it('a loss: the ship sunk is no longer owned, the others stay; the new sailboat is whole', () => {
    expect(fleetAfterLoss({ sailboat: 2, shipSmall: 4, ship: 12 }, 'ship')).toEqual({ shipSmall: 4 })
    expect(fleetAfterLoss({ sailboat: 2, shipLarge: 9 }, 'sailboat')).toEqual({ shipLarge: 9 }) // (the sailboat itself sunk: a new one, whole)
    expect(fleetSwitch({}, 'dinghy', 1, 'ship', 12)).toEqual({ fleet: { ship: 12 }, hull: 12 }) // (the dinghy is never parked)
  })
  it('a save from before Q783 owns the ship it sails; the fleet rides in the vessel save as a third element (0.8.0 reads the first two)', () => {
    expect(fleetStart('ship')).toEqual({ ship: 0 }); expect(fleetStart('dinghy')).toEqual({})
    expect(decodeVessel(encodeVessel('shipSmall', { sailboat: 3, shipSmall: 9 }))).toEqual({ v: 'shipSmall', picked: true, fleet: { sailboat: 3, shipSmall: 9 } })
    expect(decodeVessel(encodeVessel('ship'))).toEqual({ v: 'ship', picked: true })
    expect(decodeVessel('[2,"ship",{"ship":"x","shipLarge":5,"boat":3}]')!.fleet).toEqual({ shipLarge: 5 })
  })
})

describe('Q505 the large pirate band follows a T4', () => {
  // two long straight trade routes far apart (a Leg: points x / z with the running length s)
  const n = 101, mk = (index: number, x0: number) => ({ index, kind: 'trade', out: { x: Array(n).fill(x0), z: Array.from({ length: n }, (_, i) => i * 10), s: Array.from({ length: n }, (_, i) => i * 10), length: 1000 } }) as unknown as Route
  const routes = [mk(0, 0), mk(1, 3000)]
  it('only while sailing a T4', () => {
    expect(wantsLargeBand('shipLarge')).toBe(true)
    for (const v of ['sailboat', 'shipSmall', 'ship', 'dinghy']) expect(wantsLargeBand(v)).toBe(false)
  })
  it('appears out of sight, leaves only once unseen for seenFade s, never in a Standoff', () => {
    const real = spawnPirates(7, [])
    expect(real.ships).toEqual([])
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    const player = { x: 0, z: 500 } // (on route 0's middle: the band must go to route 1)
    expect(syncLargeBand(st, 7, routes, true, player)).toBe('added')
    const p = st.ships[0]!
    expect(p).toMatchObject({ id: LARGE_BAND_ID, hull: 'pirateLarge', route: 1 })
    expect(Math.hypot(p.x - player.x, p.z - player.z)).toBeGreaterThan(TUNING.pirates.sight * 1.5)
    expect(syncLargeBand(st, 7, routes, true, player)).toBeUndefined() // (one at a time)
    expect(decodePirates(encodePirates(st), routes, 5000)!.ships[0]).toMatchObject({ id: LARGE_BAND_ID, hull: 'pirateLarge', route: 1 }) // (the save keeps it)
    p.seenT = 0
    expect(syncLargeBand(st, 7, routes, false, player)).toBeUndefined() // (in sight: it gives up the hunt, keeps away)
    expect(p.state).toBe('fled')
    p.state = 'engage'; p.seenT = Infinity
    expect(syncLargeBand(st, 7, routes, false, player)).toBeUndefined() // (never in a Standoff)
    p.state = 'fled'; p.seenT = TUNING.pirates.seenFade
    st.tick = 0
    expect(syncLargeBand(st, 7, routes, false, player)).toBeUndefined() // (just loaded: the sight checks have not run yet, it may be in plain view)
    st.tick = TUNING.pirates.sightEvery + 1
    expect(syncLargeBand(st, 7, routes, false, player)).toBe('removed')
    expect(st.ships).toEqual([])
  })
  it('waits when every route\'s patrol point is within reach of the player; prefers a route no other band patrols', () => {
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    expect(syncLargeBand(st, 7, routes, true, { x: 1500, z: 500 }, 5000)).toBeUndefined()
    expect(st.ships).toEqual([])
    const st2 = { ships: [pirateAt(0, routes, 1, 500, 'pirateSmall')], warned: [], tick: 0 } as ReturnType<typeof spawnPirates> // (a regular band on route 1)
    expect(syncLargeBand(st2, 7, routes, true, { x: 9000, z: 9000 })).toBe('added')
    expect(st2.ships.find((q) => q.hull === 'pirateLarge')!.route).toBe(0)
    const st3 = { ships: [pirateAt(0, routes, 0, 500, 'pirateSmall')], warned: [], tick: 0 } as ReturnType<typeof spawnPirates> // (and the other way round: whatever the shuffle)
    syncLargeBand(st3, 7, routes, true, { x: 9000, z: 9000 })
    expect(st3.ships.find((q) => q.hull === 'pirateLarge')!.route).toBe(1)
  })
})
