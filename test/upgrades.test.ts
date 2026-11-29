import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { activeLevel, buyFitting, canBuyFitting, buyOneOff, canBuyOneOff, canSwitchShip, FITTINGS, FITTING_IDS, placeAboard, SHIP_CLASS_IDS, SHIP_CLASSES, shipStats, startOwned, totalPrice, upgradesDocTables, yardShips, type Owned } from '../src/sim/upgrades.ts'
import { TUNING } from '../src/sim/tuning.ts'

const DOC = 'docs/upgrades.md', START = '<!-- upgrades:tables:start (generated from src/sim/upgrades.ts: npm run docs:upgrades) -->', END = '<!-- upgrades:tables:end -->'
const town = { size: 'L', tier: 'restored' } as const
const empty = { hires: 0, passengers: 0, travellers: 0, timber: 0, goods: 0 }

describe('upgrades (Q407)', () => {
  it('docs/upgrades.md shows exactly the table in the code', () => {
    const doc = readFileSync(DOC, 'utf8'), a = doc.indexOf(START), b = doc.indexOf(END)
    expect(a, 'start marker').toBeGreaterThan(-1)
    expect(b, 'end marker').toBeGreaterThan(a)
    const want = `${START}\n${upgradesDocTables()}\n${END}`
    if (process.env.UPDATE_DOCS) writeFileSync(DOC, doc.slice(0, a) + want + doc.slice(b + END.length))
    else expect(doc.slice(a, b + END.length), 'docs/upgrades.md is stale: run npm run docs:upgrades').toBe(want)
  })

  it('ships grow along the chain and only the sailboat is never sold', () => {
    for (let i = 1; i < SHIP_CLASS_IDS.length; i++) {
      const p = SHIP_CLASSES[SHIP_CLASS_IDS[i - 1]!], s = SHIP_CLASSES[SHIP_CLASS_IDS[i]!]
      expect(s.price).toBeGreaterThan(p.price)
      expect(s.hold).toBeGreaterThanOrEqual(p.hold)
      expect(s.seats).toBeGreaterThanOrEqual(p.seats)
      expect(s.fittingCap).toBeGreaterThanOrEqual(p.fittingCap)
    }
    expect(SHIP_CLASSES.sailboat.soldFrom).toBeUndefined()
    expect(SHIP_CLASSES.sailboat.gunsPerSide).toBe(0)
    for (const f of FITTING_IDS) for (let i = 1; i < FITTINGS[f].prices.length; i++) expect(FITTINGS[f].prices[i]!).toBeGreaterThan(FITTINGS[f].prices[i - 1]!)
    expect(totalPrice()).toBeGreaterThan(4000) // (Q783's ship prices: 4810 now)
  })

  it('a shipyard is a village service: closed until the village is restored; stock by size', () => {
    expect(yardShips({ size: 'XL', tier: 'degraded' })).toEqual([])
    expect(yardShips({ size: 'S', tier: 'ultimate' })).toEqual([])
    expect(yardShips({ size: 'M', tier: 'restored' })).toEqual(['small'])
    expect(yardShips({ size: 'XL', tier: 'restored' })).toEqual(['small', 'medium', 'large'])
    expect(canBuyFitting(startOwned(), 'hold', { size: 'XL', tier: 'ruined' }, 999)).toBe('noYard')
  })

  it('levels belong to the player: over the cap they wait for a bigger ship', () => {
    let o: Owned = startOwned()
    for (let i = 0; i < 3; i++) o = buyFitting(o, 'hold').owned
    expect(canBuyFitting(o, 'hold', town, 999)).toBe('maxed')
    expect(activeLevel(o, 'hold')).toBe(1) // the sailboat caps at 1
    expect(shipStats(o).hold).toBe(SHIP_CLASSES.sailboat.hold + 1)
    expect(activeLevel(o, 'hold', 'small')).toBe(2)
    expect(shipStats(o, 'medium').hold).toBe(SHIP_CLASSES.medium.hold + 3)
    // (Q509: the Gun deck fitting was dropped; a levels table that still has it is ignored)
    const old = { ...o, levels: { ...o.levels, gunDeck: 3 } } as unknown as Owned
    expect(shipStats(old)).toEqual(shipStats(o))
  })

  it('the rest of the refusals and sums', () => {
    const o = startOwned(), hamlet = { size: 'S', tier: 'restored' } as const
    expect(canSwitchShip(o, 'small', town, TUNING.money.shipPrice.shipSmall - 1, empty)).toBe('coins')
    expect(canSwitchShip(o, 'small', { size: 'L', tier: 'degraded' }, 999, empty)).toBe('noYard')
    expect(canBuyOneOff(buyOneOff(o, 'horn').owned, 'horn', town, 999)).toBe('owned')
    expect(canBuyOneOff(o, 'horn', { size: 'L', tier: 'ruined' }, 999)).toBe('noYard')
    expect(canBuyFitting(o, 'hold', hamlet, 999)).toBe(true) // levels 1-2 at any restored yard
    let r: Owned = { ...o, ship: 'medium' }
    for (let i = 0; i < 3; i++) r = buyFitting(buyFitting(r, 'rigging').owned, 'keel').owned
    expect(shipStats(r).speedMul).toBeCloseTo(1.15)
    expect(shipStats(r).turnMul).toBeCloseTo(1.24)
    const full = buyFitting(r, 'rigging')
    expect(full).toEqual({ owned: r, cost: 0 })
  })

  it('level 3 only at a town or a city', () => {
    let o: Owned = startOwned()
    o = buyFitting(buyFitting(o, 'rigging').owned, 'rigging').owned
    expect(canBuyFitting(o, 'rigging', { size: 'M', tier: 'restored' }, 999)).toBe('notSold')
    expect(canBuyFitting(o, 'rigging', town, 999)).toBe(true)
    expect(canBuyFitting(o, 'rigging', town, 10)).toBe('coins')
    expect(canBuyOneOff(o, 'horn', town, 999)).toBe(true)
  })

  it('people (Q608): hires and paying passengers need seats, never the hold; lost travellers take the free seats, then the hold', () => {
    const s = { work: 2, seats: 4, hold: 2 }
    expect(placeAboard({ ...empty, hires: 2, travellers: 3 }, s)).toEqual({ working: 1, seated: 4, inHold: 1 })
    expect(placeAboard({ ...empty, hires: 3, passengers: 2 }, s)).toBe('noRoom') // (5 people need seats)
    expect(placeAboard({ ...empty, passengers: 4, travellers: 2 }, s)).toEqual({ working: 0, seated: 4, inHold: 2 })
    expect(placeAboard({ ...empty, passengers: 5 }, s)).toBe('noRoom')
    expect(placeAboard({ ...empty, passengers: 4, travellers: 1, timber: 2 }, s)).toBe('noRoom')
  })

  it('changing ships: full price, no trade-in (Q783), smaller ships allowed, room checked', () => {
    const small: Owned = { ...startOwned(), ship: 'small' }, P = TUNING.money.shipPrice
    expect(canSwitchShip(startOwned(), 'small', town, P.shipSmall, empty)).toEqual({ cost: P.shipSmall })
    expect(canSwitchShip(small, 'medium', town, P.ship, empty)).toEqual({ cost: P.ship })
    expect(canSwitchShip(small, 'medium', town, P.ship - 1, empty)).toBe('coins')
    const medium: Owned = { ...startOwned(), ship: 'medium' }
    expect(canSwitchShip(medium, 'small', town, P.shipSmall, empty)).toEqual({ cost: P.shipSmall }) // (no coins back)
    expect(canSwitchShip(medium, 'small', town, P.shipSmall, { ...empty, passengers: 7 })).toBe('noRoom')
    expect(canSwitchShip(startOwned(), 'large', town, 9999, empty)).toBe('notSold')
    expect(canSwitchShip(startOwned(), 'sailboat', town, 0, empty)).toBe('sameShip')
  })
})
