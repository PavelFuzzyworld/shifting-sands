// Q405: the purse (coins now): splitting an income with hired hands, the ledger, robberies, the save and the timber pay on the hand-over row (Q410) / the book's Purse tab.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bookInfoRows, bookInfoStatus, BOOK_TABS, isInfoTab, type BookInfo } from '../src/sim/book.ts'
import { decodePurse, earn, emptyPurse, encodePurse, loseCoins, purseKey, repairQuote, spend, splitIncome, yieldCoins, type Hire, type Purse } from '../src/sim/purse.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { COIN } from '../src/content/money.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import { screenChoices, visitEvents } from '../src/sim/visit.ts'
import { decodeEventLog, encodeEventLog, eventLine } from '../src/sim/eventLog.ts'

const hire = (cut: number, vi = 1, idx = 0): Hire => ({ vi, idx, skill: 'sailor', cut, earned: 0 })

describe('splitIncome', () => {
  it('nobody hired: the player keeps it all', () => {
    expect(splitIncome(40, [])).toEqual({ kept: 40, payouts: [] })
  })
  it('each hire takes floor(gross x cut / 100); the player keeps the rest', () => {
    expect(splitIncome(40, [hire(10), hire(25)])).toEqual({ kept: 40 - 4 - 10, payouts: [{ hire: 0, amount: 4 }, { hire: 1, amount: 10 }] })
    expect(splitIncome(15, [hire(10)])).toEqual({ kept: 14, payouts: [{ hire: 0, amount: 1 }] }) // floor(1.5)
    expect(splitIncome(3, [hire(25)]).kept).toBe(3) // floor(0.75) = 0: a tiny income is not split
  })
  it('never negative, never fractional, whatever comes in', () => {
    expect(splitIncome(-5, [hire(25)])).toEqual({ kept: 0, payouts: [{ hire: 0, amount: 0 }] })
    expect(splitIncome(10.9, [hire(100), hire(100)]).kept).toBe(0)
    expect(Number.isInteger(splitIncome(33.3, [hire(15)]).kept)).toBe(true)
  })
})

describe('earn and loseCoins', () => {
  it('adds what is kept, pays the hires into their own `earned`, and notes the ledger', () => {
    const p: Purse = { ...emptyPurse(), hires: [hire(25)] }
    const r = earn(p, 'bounty', TUNING.money.bounty, 2)
    expect(r.kept).toBe(30)
    expect(r.purse.coins).toBe(30)
    expect(r.purse.hires[0]!.earned).toBe(10)
    expect(r.purse.ledger).toEqual([{ kind: 'bounty', gross: 40, kept: 30, v: 2 }])
    expect(p.coins).toBe(0) // (the old purse is untouched)
  })
  it('a trader hand\'s bonus multiplies the gross (rounded)', () => {
    expect(earn(emptyPurse(), 'timber', 15, 0, 1.15).purse.coins).toBe(17)
  })
  it('the ledger keeps only the newest TUNING.money.ledger lines', () => {
    let p = emptyPurse()
    for (let i = 0; i < TUNING.money.ledger + 5; i++) p = earn(p, 'loot', 30, i).purse
    expect(p.ledger).toHaveLength(TUNING.money.ledger)
    expect(p.ledger[p.ledger.length - 1]!.v).toBe(TUNING.money.ledger + 4)
    expect(p.coins).toBe(30 * (TUNING.money.ledger + 5))
  })
  it('a robbery takes at most what the purse holds, and is noted', () => {
    const p = earn(emptyPurse(), 'loot', 30).purse
    expect(loseCoins(p, 100)).toMatchObject({ lost: 30, purse: { coins: 0 } })
    const r = loseCoins(p, 10, 1)
    expect(r.lost).toBe(10)
    expect(r.purse.ledger.at(-1)).toEqual({ kind: 'robbed', gross: 10, kept: -10, v: 1 })
    expect(loseCoins(emptyPurse(), 5)).toEqual({ purse: emptyPurse(), lost: 0 })
  })
  it('a yield costs half the coins, rounded down', () => {
    expect(yieldCoins(75)).toBe(37)
    expect(yieldCoins(0)).toBe(0)
    expect(yieldCoins(1)).toBe(0)
  })
})

describe('paying for a hull repair (Pavel 2026-11-20)', () => {
  it('repairQuote: all of it, only what the coins pay for, nothing, and an already whole hull', () => {
    expect(repairQuote(9, 12, 100, 5)).toEqual({ points: 3, cost: 15, full: true })
    expect(repairQuote(5, 12, 12, 5)).toEqual({ points: 2, cost: 10, full: false })
    expect(repairQuote(5, 12, 0, 5)).toEqual({ points: 0, cost: 0, full: false })
    expect(repairQuote(5, 12, 4, 5)).toEqual({ points: 0, cost: 0, full: false })
    expect(repairQuote(12, 12, 50, 5)).toEqual({ points: 0, cost: 0, full: true })
    expect(TUNING.money.repairPoint).toBe(5)
  })
  it('spend takes the coins, never more than the purse holds, and writes a ledger line that survives a save', () => {
    const p = earn(emptyPurse(), 'bounty', 40, 1).purse
    const r = spend(p, 'repair', 15, 1)
    expect(r.paid).toBe(15); expect(r.purse.coins).toBe(25)
    expect(r.purse.ledger.at(-1)).toEqual({ kind: 'repair', gross: 15, kept: -15, v: 1 })
    expect(decodePurse(encodePurse(r.purse))).toEqual(r.purse)
    expect(spend(p, 'repair', 999).paid).toBe(40)
    expect(spend(emptyPurse(), 'repair', 5)).toEqual({ purse: emptyPurse(), paid: 0 })
  })
})

describe('the save', () => {
  it('round-trips coins, hires and the ledger', () => {
    let p: Purse = { ...emptyPurse(), hires: [{ vi: 2, idx: 3, skill: 'trader', cut: 20, earned: 5 }] }
    p = earn(earn(p, 'bounty', 40, 2).purse, 'salvage', 20).purse
    expect(decodePurse(encodePurse(p))).toEqual(p)
  })
  it('is its own key per seed', () => {
    expect(purseKey(1)).not.toBe(purseKey(2))
    expect(purseKey(1)).toContain('purse:v1')
  })
  it('anything unreadable, of another version or half-broken gives an empty purse / drops only the bad parts', () => {
    for (const bad of [null, undefined, '', 'x', '{', '[]', '{"v":2,"coins":5}', 'null']) expect(decodePurse(bad as string | null), String(bad)).toEqual(emptyPurse())
    expect(decodePurse('{"v":1,"coins":-3}').coins).toBe(0)
    expect(decodePurse('{"v":1,"coins":2.5}').coins).toBe(0)
    const p = decodePurse('{"v":1,"coins":7,"hires":[[1,0,0,10,0],[9,0,0,10,0],[1,0,9,10,0],[1,0,0,150,0],[1,0,0,10,0],"x"],"ledger":[[0,40,30,1],[9,1,1,1],[0,"a",1,1],[4,5,-5,-1]]}', 3)
    expect(p.coins).toBe(7)
    expect(p.hires).toEqual([{ vi: 1, idx: 0, skill: 'sailor', cut: 10, earned: 0 }]) // out of range / duplicate / junk dropped
    expect(p.ledger).toEqual([{ kind: 'bounty', gross: 40, kept: 30, v: 1 }, { kind: 'robbed', gross: 5, kept: -5, v: -1 }])
  })
})

describe('selling timber (Q410: only to build a dock right away)', () => {
  const base: VillageInfo = { name: 'Saltwick', slot: 0, slots: 2, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0 }
  it('there is no plain sell choice: a dock with timber aboard and nobody asking offers no sale (the mayor has only the ask and the news)', () => {
    const rows = screenChoices('mayor', { ...base, timber: { aboard: 2, asked: false } })
    expect(rows.map((r) => String(r.id))).not.toContain('sellTimber')
    expect(rows.some((r) => /sell/i.test(r.label))).toBe(false)
    expect(screenChoices('mayor', { ...base, moreDocks: true, timber: { aboard: 2, asked: false } }).map((r) => r.id)).toEqual(['task', 'news'])
  })
  it('the hand-over is automatic (Q472): the visit runs it when timber was asked for, is aboard and a dock can be built; the pay is said in the reward conversation, not on a row', () => {
    const f = { aboardHere: 0, asked: true, timber: 1, canBuild: true }
    expect(visitEvents(f)).toEqual(['deliver'])
    expect(visitEvents({ ...f, timber: 0 })).toEqual([])
    expect(visitEvents({ ...f, asked: false })).toEqual([])
    expect(visitEvents({ ...f, canBuild: false })).toEqual([])
  })
  it('"timber sold" is a log kind that saves and reads right', () => {
    const log = [{ kind: 'timberSold' as const, v: 1, n: 15 }]
    expect(decodeEventLog(encodeEventLog(log), 4)).toEqual(log)
    expect(eventLine(log[0]!, ['A', 'Brink'])).toBe(`Lumber sold at Brink: +15 ${COIN}`)
  })
})

describe('the book: Inventory coins and the Purse tab', () => {
  const info = (o: Partial<BookInfo> = {}): BookInfo => ({ vessel: 'sailboat', timber: 0, holdCap: 8, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 15, coins: 70, ...o })
  it('Purse sits between Personnel and Ship and is an info tab', () => {
    expect(BOOK_TABS).toEqual(['quests', 'news', 'inventory', 'personnel', 'purse', 'ship'])
    expect(isInfoTab('purse')).toBe(true)
  })
  it('Inventory lists the coins as taking no room (the count is on the Purse tab)', () => {
    expect(bookInfoRows('inventory', info()).find((r) => r.id === 'coins')).toMatchObject({ label: 'Coins', note: 'no room needed' })
  })
  it('Purse: the coins, then the ledger newest first (the share when a hand took a cut), then Close', () => {
    const rows = bookInfoRows('purse', info({ ledger: [{ kind: 'bounty', gross: 40, kept: 30, village: 'Saltwick' }, { kind: 'loot', gross: 30, kept: 30 }, { kind: 'robbed', gross: 20, kept: -20 }] }))
    expect(rows.map((r) => r.label)).toEqual(['Coins', 'Robbed by pirates', 'Loot from pirates', 'Reward: Saltwick', 'Close'])
    expect(rows.map((r) => r.note ?? '')).toEqual([`70 ${COIN}`, `-20 ${COIN}`, `30 ${COIN}`, `30 ${COIN} of 40`, ''])
    expect(rows.slice(0, -1).every((r) => !r.enabled)).toBe(true)
    expect(bookInfoStatus('purse', info())).toEqual([`Your purse: 70 ${COIN}`])
  })
  it('Purse: an empty ledger says so; too many lines end with "and n older"', () => {
    expect(bookInfoRows('purse', info({ coins: 0 })).map((r) => r.label)).toEqual(['Coins', 'No coins earned yet', 'Close'])
    const many = Array.from({ length: 12 }, () => ({ kind: 'loot' as const, gross: 30, kept: 30 }))
    const rows = bookInfoRows('purse', info({ ledger: many }), 5)
    expect(rows).toHaveLength(6)
    expect(rows[4]!.label).toBe('and 9 older')
  })
})

describe('the wiring in main.ts', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the purse is saved in one place, only in free sailing outside Utopia, loaded per seed and cleared by Reset everything', () => {
    expect([...src.matchAll(/\bsavePurse\(/g)].length).toBe(1)
    expect(src).toMatch(/const savePurseNow = \(\): void => \{ if \(persistent && world && !UTOPIA\) savePurse\(/)
    expect(src).toMatch(/purse = persistent && world && !UTOPIA \? loadPurse\(/)
  })
  it('every income goes through earnCoins (the hands\' cuts and the ledger), saved at once', () => {
    expect([...src.matchAll(/\bearn\(purse,/g)].length).toBe(1)
    for (const kind of ['bounty', 'loot', 'salvage', 'timber']) expect(src, kind).toMatch(new RegExp(`earnCoins\\('${kind}'`))
  })
})
