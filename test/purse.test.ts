// Q405: the purse (coins now): splitting an income with hired hands, the ledger, robberies, the save and the timber pay on the hand-over row (Q410) / the book's Purse tab.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bookInfoRows, bookInfoStatus, BOOK_TABS, isInfoTab, type BookInfo } from '../src/sim/book.ts'
import { decodePurse, earn, emptyPurse, encodePurse, fullRepairCost, loseCoins, purseKey, repairQuote, sellTrade, spend, splitIncome, yieldCoins, type Hire, type Purse } from '../src/sim/purse.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { eventText } from '../src/content/events.ts'
import { MONEY_TEXT, moneyText, withCoin } from '../src/content/money.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import { screenChoices } from '../src/sim/visit.ts'
import { decodeEventLog, encodeEventLog, eventLine } from '../src/sim/eventLog.ts'

const hire = (cut: number, vi = 1, idx = 0): Hire => ({ vi, idx, spot: 0, cut, earned: 0 })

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
  it('Q698: an income toast with a crew cut reads like the ledger: "+45 [coin] (-2 for crew)"', () => {
    expect(moneyText('earnedShared', { kept: 43, gross: 45 })).toBe(withCoin(MONEY_TEXT.earnedShared.replace('{gross}', '45').replace('{cut}', '2')))
    expect(moneyText('earned', { kept: 45 })).toBe(withCoin(MONEY_TEXT.earned.replace('{kept}', '45')))
  })
  it('Q692 repairQuote: one PACK of 3 points for 15 (capped at the max, same price), all or nothing; a whole hull mends nothing', () => {
    expect(TUNING.money.repairPack).toBe(3)
    expect(repairQuote(9, 12, 100, 5)).toEqual({ points: 3, cost: 15, ok: true, full: true })
    expect(repairQuote(5, 12, 100, 5)).toEqual({ points: 3, cost: 15, ok: true, full: false }) // (7 missing: a pack at a time)
    expect(repairQuote(11, 12, 15, 5)).toEqual({ points: 1, cost: 15, ok: true, full: true }) // (capped at the max; the price is not)
    expect(repairQuote(5, 12, 14, 5)).toEqual({ points: 3, cost: 15, ok: false, full: false }) // (one coin short: no part pack)
    expect(repairQuote(12, 12, 50, 5)).toEqual({ points: 0, cost: 15, ok: false, full: true })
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
  it('round-trips coins and the ledger; the hires are NOT in this key (they have their own, src/sim/hiring.ts): it writes hires [] so 0.7.0 still reads it', () => {
    let p: Purse = { ...emptyPurse(), hires: [{ vi: 2, idx: 3, spot: 0, cut: 20, earned: 5 }] }
    p = earn(earn(p, 'bounty', 40, 2).purse, 'salvage', 20).purse
    expect(JSON.parse(encodePurse(p)).hires).toEqual([])
    expect(decodePurse(encodePurse(p))).toEqual({ ...p, hires: [] })
  })
  it('is its own key per seed', () => {
    expect(purseKey(1)).not.toBe(purseKey(2))
    expect(purseKey(1)).toContain('purse:v1')
  })
  it('anything unreadable, of another version or half-broken gives an empty purse / drops only the bad parts', () => {
    for (const bad of [null, undefined, '', 'x', '{', '[]', '{"v":2,"coins":5}', 'null']) expect(decodePurse(bad as string | null), String(bad)).toEqual(emptyPurse())
    expect(decodePurse('{"v":1,"coins":-3}').coins).toBe(0)
    expect(decodePurse('{"v":1,"coins":2.5}').coins).toBe(0)
    const p = decodePurse('{"v":1,"coins":7,"hires":[[1,0,0,10,0],"x"],"ledger":[[0,40,30,1],[14,1,1,1],[0,"a",1,1],[4,5,-5,-1]]}')
    expect(p.coins).toBe(7)
    expect(p.hires).toEqual([]) // (any hires an old purse key held are ignored: none was ever saved by a released build)
    expect(p.ledger).toEqual([{ kind: 'bounty', gross: 40, kept: 30, v: 1 }, { kind: 'robbed', gross: 5, kept: -5, v: -1 }])
  })
})

describe('trade goods (Q662)', () => {
  it('spend goods pays the coins and writes a ledger line that survives a save (ledger kinds 7 goods and 8 trade, appended)', () => {
    const r = spend({ ...emptyPurse(), coins: 50 }, 'goods', 30, 2)
    expect(r.purse.coins).toBe(20)
    expect(r.purse.ledger.at(-1)).toEqual({ kind: 'goods', gross: 30, kept: -30, v: 2 })
    const sold = sellTrade(r.purse, 30, 8, 3)
    expect(sold.purse.ledger.at(-1)).toEqual({ kind: 'trade', gross: 38, kept: 38, v: 3 })
    const text = encodePurse(sold.purse)
    expect(JSON.parse(text).ledger).toEqual([[7, 30, -30, 2], [8, 38, 38, 3]])
    expect(decodePurse(text).ledger).toEqual(sold.purse.ledger)
    expect(decodePurse('{"v":1,"coins":1,"ledger":[[14,1,1,1],[8,1,1,1]]}').ledger).toEqual([{ kind: 'trade', gross: 1, kept: 1, v: 1 }])
    const ship = spend({ ...emptyPurse(), coins: 200 }, 'ship', 150, 0).purse // (Q783: a ship bought is kind 12, appended)
    expect(JSON.parse(encodePurse(ship)).ledger).toEqual([[12, 150, -150, 0]])
    expect(decodePurse(encodePurse(ship)).ledger).toEqual(ship.ledger)
  })
})

describe('selling timber (Q410: only to build a dock right away)', () => {
  const base: VillageInfo = { name: 'Saltwick', slot: 0, slots: 2, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0 }
  it('there is no plain sell choice: a dock with timber aboard and nobody asking offers no sale (the mayor has only the ask and the news)', () => {
    const rows = screenChoices('mayor', { ...base, timber: { aboard: 2, asked: false } })
    expect(rows.map((r) => String(r.id))).not.toContain('sellTimber')
    expect(rows.some((r) => /sell/i.test(r.label))).toBe(false)
    expect(screenChoices('mayor', { ...base, moreDocks: true, timber: { aboard: 2, asked: false } }).map((r) => r.id)).toEqual(['task', 'news', 'back'])
  })
  it('the hand-over is the player\'s choice (Q546, was automatic in Q472): the Mayor offers it when timber was asked for, is aboard and a dock can be built; nothing runs by itself', () => {
    expect(screenChoices('mayor', { ...base, moreDocks: true, timber: { aboard: 1, asked: true } }).map((r) => r.id)).toEqual(['handOver', 'news', 'back'])
  })
  it('"timber sold" is a log kind that saves and reads right', () => {
    const log = [{ kind: 'timberSold' as const, v: 1, n: 15 }]
    expect(decodeEventLog(encodeEventLog(log), 4)).toEqual(log)
    expect(eventLine(log[0]!, ['A', 'Brink'])).toBe(withCoin(eventText('timberSold', { village: 'Brink', n: 15 })))
  })
})

describe('the book: Inventory coins and the Purse tab', () => {
  const info = (o: Partial<BookInfo> = {}): BookInfo => ({ vessel: 'sailboat', timber: 0, holdCap: 8, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 15, coins: 70, ...o })
  it('Purse sits between Personnel and Ship and is an info tab', () => {
    expect(BOOK_TABS).toEqual(['quests', 'news', 'almanac', 'photos', 'inventory', 'personnel', 'purse', 'ship', 'races', 'villages'])
    expect(isInfoTab('purse')).toBe(true)
  })
  it('Inventory has no Coins row (Q635: the count is on the Purse tab)', () => {
    expect(bookInfoRows('inventory', info()).find((r) => r.id === 'coins')).toBeUndefined()
  })
  it('Purse (Q684: no Coins row): the ledger newest first (the earned amount and the crew cut when a hand took one)', () => {
    const rows = bookInfoRows('purse', info({ ledger: [{ kind: 'bounty', gross: 40, kept: 30, village: 'Saltwick' }, { kind: 'loot', gross: 30, kept: 30 }, { kind: 'robbed', gross: 20, kept: -20 }] }))
    expect(rows.map((r) => r.label)).toEqual([moneyText('robbed'), moneyText('loot'), moneyText('bounty', { village: 'Saltwick' })])
    expect(rows.map((r) => r.note ?? '')).toEqual([moneyText('ledgerNote', { kept: -20 }), moneyText('ledgerNote', { kept: 30 }), moneyText('ledgerShared', { gross: 40, kept: 30 })])
    expect(rows.every((r) => r.enabled)).toBe(true) // (Q718: selectable lines, so the list scrolls like the Log)
    expect(bookInfoStatus('purse', info())).toEqual([moneyText('purseStatus', { n: 70 })])
  })
  it('Purse: an empty ledger says so (not selectable); Q718: every ledger line is a row, never cut to the screen (the list scrolls), and the ledger keeps 300', () => {
    const empty = bookInfoRows('purse', info({ coins: 0 }))
    expect(empty.map((r) => r.label)).toEqual([moneyText('purseEmpty')]); expect(empty[0]!.enabled).toBe(false)
    const many = Array.from({ length: 40 }, () => ({ kind: 'loot' as const, gross: 30, kept: 30 }))
    const rows = bookInfoRows('purse', info({ ledger: many }), 5)
    expect(rows).toHaveLength(40)
    expect(new Set(rows.map((r) => r.id)).size).toBe(40)
    expect(TUNING.money.ledger).toBe(300)
  })
})

describe('the wiring in main.ts', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('Q718: the Purse tab scrolls (in the book\'s scrolling tabs and slots), is drawn as a scrolled list and its rows are memoised on the ledger', () => {
    expect(src).toMatch(/scrolls = tab === 'news' \|\| tab === 'personnel' \|\| tab === 'villages' \|\| tab === 'races' \|\| tab === 'purse' \|\|/)
    expect(src).toMatch(/curBookTab\(\) === 'villages' \|\| curBookTab\(\) === 'races' \|\| curBookTab\(\) === 'purse' \? Math\.min\(rows, bookListSlots\(\)\)/)
    expect(src).toMatch(/if \(tab === 'purse'\) \{ const v = menuView\(bookList, bookSpecNow\(q\)\); drawHubMenu\(\{[^\n]*scroll: v\.marks/)
    expect(src).toMatch(/purseMemo\.ledger !== purse\.ledger/)
  })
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

describe('the photo job income (Q660 S1b)', () => {
  it("'photo' pays through earn with the cuts and Trader bonus, and the ledger line survives a save", () => {
    const r = earn({ ...emptyPurse(), hires: [{ vi: 0, idx: 1, spot: 0, cut: 20, earned: 0 }] }, 'photo', 15, 0, 1, [])
    expect(r.gross).toBe(15); expect(r.kept).toBe(12); expect(r.purse.ledger.at(-1)!.kind).toBe('photo')
    expect(decodePurse(encodePurse(r.purse)).ledger.at(-1)).toMatchObject({ kind: 'photo', gross: 15, kept: 12 })
  })
})

describe("Harold's favour income (Q660 S2)", () => {
  it("'harold' is a new ledger kind appended at the END: it pays through earn, round-trips, the old 'photo' line still decodes, and the old indices are unchanged", () => {
    const r = earn(emptyPurse(), 'harold', 25, 0, 1, [])
    expect(r.purse.ledger.at(-1)!.kind).toBe('harold'); expect(decodePurse(encodePurse(r.purse)).ledger.at(-1)).toMatchObject({ kind: 'harold', gross: 25, kept: 25 })
    const old = decodePurse(JSON.stringify({ v: 1, coins: 15, hires: [], ledger: [[9, 15, 15, -1]] })) // (index 9 was 'photo' and still is)
    expect(old.ledger[0]!.kind).toBe('photo'); expect(moneyText('photo')).not.toMatch(/[{}]/); expect(moneyText('harold')).not.toMatch(/[{}]/); expect(moneyText('harold')).not.toBe(moneyText('photo'))
    expect(decodePurse(JSON.stringify({ v: 1, coins: 1, hires: [], ledger: [[10, 25, 25, -1]] })).ledger[0]!.kind).toBe('harold')
  })
})

describe('Q750 fullRepairCost: the price of a whole hull, pack by pack', () => {
  it('the sailboat 0 -> 5 is two packs (30), a whole hull is free, the ships pay 60 (T3) and 90 (T4) from nothing', () => {
    expect(fullRepairCost(0, 5, 5)).toBe(30); expect(fullRepairCost(1, 5, 5)).toBe(30); expect(fullRepairCost(5, 5, 5)).toBe(0)
    expect(fullRepairCost(0, 12, 5)).toBe(60); expect(fullRepairCost(0, 18, 5)).toBe(90)
  })
  it('equals the sum of the repair quotes a dock would charge one after the other', () => {
    for (const [now, max] of [[0, 5], [2, 9], [0, 12], [7, 18], [11, 12]] as const) {
      let at = now, sum = 0
      for (let i = 0; i < 20 && at < max; i++) { const q = repairQuote(at, max, 1e9, 5); sum += q.cost; at += q.points }
      expect(fullRepairCost(now, max, 5), `${now}/${max}`).toBe(sum)
    }
  })
})
