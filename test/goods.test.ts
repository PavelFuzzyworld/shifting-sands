// Q662 (Pavel 2026-11-23/24): ferrying Supplies between villages that trade (src/sim/goods.ts): the return by distance and Trader, buying, lots, selling vs selling back, the save, and the economy sim (Q320).
import { describe, expect, it } from 'vitest'
import { stepBuyQty, addLot, afterBack, afterSale, backQuote, buyQuote, canTradeAt, cargoKey, decodeCargo, emptyCargo, encodeCargo, goodsCount, saleQuote, tradeRate, tossLot } from '../src/sim/goods.ts'
import { sellTrade, emptyPurse, earn, spend, type Hire } from '../src/sim/purse.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { holdCap } from '../src/sim/hold.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { Vessel } from '../src/sim/vessel.ts'

describe('the tuning', () => {
  it('a flat price of 10 a unit; 10 % at 400 m rising to 20 % at 1200 m; +5 points per Trader level above 1', () => {
    expect(TUNING.trade).toEqual({ price: 10, near: 400, far: 1200, rateNear: 0.1, rateFar: 0.2, perTrader: 0.05 })
    expect(TUNING.hold.size.goods).toBe(1)
  })
})

describe('tradeRate', () => {
  it('Trader 1: 10 % up to 400 m, 15 % at 800 m, 20 % from 1200 m', () => {
    expect([100, 400, 800, 1200, 5000].map((d) => +tradeRate(d, 1).toFixed(4))).toEqual([0.1, 0.1, 0.15, 0.2, 0.2])
  })
  it('Trader 5 adds 20 points: 30 % near, 35 % at 800 m, 40 % far; each level adds 5', () => {
    expect([100, 400, 800, 1200, 5000].map((d) => +tradeRate(d, 5).toFixed(4))).toEqual([0.3, 0.3, 0.35, 0.4, 0.4])
    expect(+tradeRate(800, 2).toFixed(4)).toBe(0.2)
  })
  it('Trader below 1 counts as 1', () => { expect(tradeRate(800, 0)).toBe(tradeRate(800, 1)) })
})

describe('trading villages', () => {
  it('both a village that trades and a built dock', () => {
    expect(canTradeAt(true, 1)).toBe(true)
    expect(canTradeAt(true, 0)).toBe(false)
    expect(canTradeAt(false, 3)).toBe(false)
  })
})

describe('buyQuote', () => {
  it('35 coins with room for 8: 3 units for 30', () => { expect(buyQuote(35, 8)).toEqual({ n: 3, cost: 30 }) })
  it('room limits it; the price is flat 10', () => { expect(buyQuote(500, 4)).toEqual({ n: 4, cost: 40 }) })
  it('too few coins: noCoins; no room: noRoom (room first)', () => {
    expect(buyQuote(5, 8)).toEqual({ n: 0, cost: 0, why: 'noCoins' })
    expect(buyQuote(500, 0)).toEqual({ n: 0, cost: 0, why: 'noRoom' })
    expect(buyQuote(0, 0).why).toBe('noRoom')
  })
})

describe('lots, selling and selling back', () => {
  const dist = (from: number): number => (from === 1 ? 800 : 1200)
  it('a lot of the same village merges; another village is its own lot', () => {
    let c = addLot(emptyCargo(), 'supplies', 1, 3, 30)
    c = addLot(c, 'supplies', 1, 2, 20)
    c = addLot(c, 'supplies', 2, 4, 40)
    expect(c.lots).toEqual([{ good: 'supplies', from: 1, n: 5, paid: 50 }, { good: 'supplies', from: 2, n: 4, paid: 40 }])
    expect(goodsCount(c)).toBe(9)
    expect(goodsCount(c, 2)).toBe(4)
    expect(addLot(c, 'supplies', 3, 0, 0)).toBe(c)
  })
  it('a sale at another village pays capital plus the profit of each lot; lots bought here are not sold', () => {
    let c = addLot(emptyCargo(), 'supplies', 1, 5, 50)
    c = addLot(c, 'supplies', 2, 4, 40)
    c = addLot(c, 'supplies', 0, 2, 20)
    const q = saleQuote(c, 0, dist, 1)
    expect(q.lines.map((l) => [l.from, l.n, l.paid, l.profit])).toEqual([[1, 5, 50, 8], [2, 4, 40, 8]]) // 15 % of 50 = 7.5 -> 8; 20 % of 40 = 8
    expect(q.capital).toBe(90)
    expect(q.profit).toBe(16)
    expect(afterSale(c, 0).lots).toEqual([{ good: 'supplies', from: 0, n: 2, paid: 20 }])
  })
  it('selling back where they were bought returns the cost, nothing else', () => {
    let c = addLot(emptyCargo(), 'supplies', 1, 5, 50)
    c = addLot(c, 'supplies', 2, 4, 40)
    expect(backQuote(c, 1)).toEqual({ n: 5, capital: 50 })
    expect(backQuote(c, 7)).toEqual({ n: 0, capital: 0 })
    expect(afterBack(c, 1).lots).toEqual([{ good: 'supplies', from: 2, n: 4, paid: 40 }])
    expect(saleQuote(c, 1, dist).lines.map((l) => l.from)).toEqual([2])
  })
  it('a better Trader makes the same lot worth more', () => {
    const c = addLot(emptyCargo(), 'supplies', 1, 8, 80)
    expect(saleQuote(c, 0, () => 1200, 1).profit).toBe(16)
    expect(saleQuote(c, 0, () => 1200, 5).profit).toBe(32)
  })
  it('buying then selling back at the same village leaves the purse unchanged', () => {
    const b = buyQuote(100, 8), spent = spend({ ...emptyPurse(), coins: 100 }, 'goods', b.cost, 3)
    const c = addLot(emptyCargo(), 'supplies', 3, b.n, b.cost), back = backQuote(c, 3)
    const r = sellTrade(spent.purse, back.capital, 0, 3)
    expect(r.purse.coins).toBe(100)
    expect(afterBack(c, 3).lots).toEqual([])
  })
})

describe('sellTrade: the cuts take only from the profit', () => {
  const hire: Hire = { vi: 1, idx: 0, spot: 0, cut: 10, earned: 0 }
  it('capital whole; the hand takes floor(profit x cut); the ledger line notes capital + profit', () => {
    const r = sellTrade({ ...emptyPurse(), coins: 5, hires: [hire] }, 80, 32, 2)
    expect(r.payouts).toEqual([{ hire: 0, amount: 3 }])
    expect(r.kept).toBe(29)
    expect(r.purse.coins).toBe(5 + 80 + 29)
    expect(r.purse.hires[0]!.earned).toBe(3)
    expect(r.purse.ledger.at(-1)).toEqual({ kind: 'trade', gross: 112, kept: 109, v: 2 })
  })
  it('working mates share the profit too', () => {
    const r = sellTrade(emptyPurse(), 80, 40, 1, [{ cut: 10 }, { cut: 5 }])
    expect(r.payouts.map((p) => p.amount)).toEqual([4, 2])
    expect(r.purse.coins).toBe(80 + 34)
  })
  it('no profit: the capital back, no cut', () => {
    const r = sellTrade({ ...emptyPurse(), hires: [hire] }, 50, 0)
    expect(r.purse.coins).toBe(50)
    expect(r.payouts).toEqual([{ hire: 0, amount: 0 }])
  })
})

describe('the save', () => {
  it('round-trips', () => {
    let c = addLot(emptyCargo(), 'supplies', 2, 5, 50)
    c = addLot(c, 'supplies', 4, 3, 30)
    expect(decodeCargo(encodeCargo(c))).toEqual(c)
    expect(cargoKey(7)).toBe('shifting-sands:cargo:v1:seed7')
  })
  it('missing, malformed or another version: empty', () => {
    for (const t of [null, undefined, '', 'nope', '[]', '{"v":2,"lots":[[0,1,2,20]]}', '{"v":1}', '{"v":1,"lots":5}']) expect(decodeCargo(t)).toEqual(emptyCargo())
  })
  it('bad lots are dropped one by one; numbers are clamped (units 1..1e4: a bigger hold later never loses a lot)', () => {
    expect(decodeCargo('{"v":1,"lots":[[0,1,18,180]]}').lots).toEqual([{ good: 'supplies', from: 1, n: 18, paid: 180 }])
    const c = decodeCargo('{"v":1,"lots":[[0,1,3,30],[5,1,3,30],[0,-1,3,30],[0,1,0,30],[0,1,10001,30],[0,1,3,-5],[0,1.5,3,30],"x",[0,2,3]]}')
    expect(c.lots).toEqual([{ good: 'supplies', from: 1, n: 3, paid: 30 }])
  })
})

describe('review guards', () => {
  it('an unknown distance pays the near rate; a NaN profit adds nothing', () => {
    expect(tradeRate(NaN)).toBe(TUNING.trade.rateNear)
    const r = sellTrade({ ...emptyPurse(), coins: 5 }, 30, NaN, 1); expect(r.purse.coins).toBe(35); expect(r.gross).toBe(30)
  })
})

describe('the economy sim (Q320): seeds 1..30, every ordered village pair, a full sailboat', () => {
  const units = holdCap('sailboat' as Vessel), paid = units * TUNING.trade.price
  const pairs: { d: number }[] = []
  for (let seed = 1; seed <= 30; seed++) {
    const v = placeVillages(seed)
    for (let a = 0; a < v.length; a++) for (let b = 0; b < v.length; b++) if (a !== b) pairs.push({ d: Math.hypot(v[a]!.cx - v[b]!.cx, v[a]!.cz - v[b]!.cz) })
  }
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length
  const profit = (d: number, trader: number, n = units): number => saleQuote(addLot(emptyCargo(), 'supplies', 1, n, n * TUNING.trade.price), 0, () => d, trader).profit
  it('Trader 1: every rate in [.10, .20], every full load makes at least 1 coin; the mean sits in [.12, .18]', () => {
    const rates = pairs.map((p) => tradeRate(p.d, 1))
    expect(Math.min(...rates)).toBeGreaterThanOrEqual(0.1 - 1e-9)
    expect(Math.max(...rates)).toBeLessThanOrEqual(0.2 + 1e-9)
    expect(Math.min(...pairs.map((p) => profit(p.d, 1)))).toBeGreaterThanOrEqual(1)
    const m1 = mean(rates), m5 = mean(pairs.map((p) => tradeRate(p.d, 5)))
    console.log(`economy: ${pairs.length} pairs, mean rate T1 ${m1.toFixed(4)}, T5 ${m5.toFixed(4)}`)
    expect(m1).toBeGreaterThanOrEqual(0.12)
    expect(m1).toBeLessThanOrEqual(0.18)
    expect(Math.abs(m1 - 0.1412)).toBeLessThan(0.01) // (pinned: a placement change that moves the villages shows here)
    expect(pairs).toHaveLength(760)
    expect(m5).toBeCloseTo(m1 + 0.2, 9)
  })
  it('profit per full trip by tier and Trader, printed; Trader 5 at the farthest pair stays under twice the bounty', () => {
    const dmin = Math.min(...pairs.map((p) => p.d)), dmax = Math.max(...pairs.map((p) => p.d)), dmean = mean(pairs.map((p) => p.d))
    const rows: string[] = []
    for (const t of ['sailboat', 'shipSmall', 'ship', 'shipLarge'] as Vessel[]) {
      const n = holdCap(t)
      rows.push(`${t} (${n} units, ${n * 10} paid): T1 mean ${mean(pairs.map((p) => profit(p.d, 1, n))).toFixed(1)}, T5 mean ${mean(pairs.map((p) => profit(p.d, 5, n))).toFixed(1)}, T1 closest/farthest ${profit(dmin, 1, n)}/${profit(dmax, 1, n)}, T5 ${profit(dmin, 5, n)}/${profit(dmax, 5, n)}`)
      expect(profit(dmax, 5, n)).toBeLessThan(2 * TUNING.money.bounty)
    }
    console.log(`economy: distances min ${dmin.toFixed(0)} mean ${dmean.toFixed(0)} max ${dmax.toFixed(0)} m\n` + rows.join('\n'))
    expect(units).toBe(8)
  })
  it('the worst cuts (three mates taking 21 %) never touch the capital', () => {
    for (const p of pairs.slice(0, 200)) {
      const pr = profit(p.d, 5), r = sellTrade(emptyPurse(), paid, pr, 0, [{ cut: 7 }, { cut: 7 }, { cut: 7 }])
      expect(r.purse.coins).toBeGreaterThanOrEqual(paid)
      expect(r.purse.coins).toBeLessThanOrEqual(paid + pr)
    }
  })
  it('it is no bounty: an income of the same coins through earn() is untouched', () => { expect(earn(emptyPurse(), 'bounty', 40).purse.coins).toBe(40) })
})

describe('the Buy quantity (Q669)', () => {
  it('a wanted number below the most buys just that many at the flat price; above the most it is clamped; never under 1', () => {
    expect(buyQuote(500, 8, undefined, 5)).toEqual({ n: 5, cost: 50 })
    expect(buyQuote(500, 8, undefined, 20)).toEqual({ n: 8, cost: 80 })
    expect(buyQuote(35, 8, undefined, 5)).toEqual({ n: 3, cost: 30 }) // (the purse limits it)
    expect(buyQuote(500, 8, undefined, 0)).toEqual({ n: 1, cost: 10 })
    expect(buyQuote(500, 8, undefined, 2.9)).toEqual({ n: 2, cost: 20 })
    expect(buyQuote(5, 8, undefined, 3).why).toBe('noCoins')
  })
  it('the quantity steps by one and wraps like the other value rows; it stays inside 1..max', () => {
    expect(stepBuyQty(8, 8, -1)).toBe(7); expect(stepBuyQty(1, 8, -1)).toBe(8); expect(stepBuyQty(8, 8, 1)).toBe(1); expect(stepBuyQty(3, 8, 1)).toBe(4)
    expect(stepBuyQty(9, 8, 1)).toBe(1) // (a stale value above a smaller max is clamped first)
    expect(stepBuyQty(5, 0, 1)).toBe(0); expect(stepBuyQty(1, 1, 1)).toBe(1)
  })
})

describe('Toss supplies (Q662 slice 3)', () => {
  it('tossLot drops the whole lot at its place and keeps the others; the coins paid are simply gone', () => {
    const c = addLot(addLot(emptyCargo(), 'supplies', 1, 5, 50), 'supplies', 2, 3, 30)
    const t = tossLot(c, 0)
    expect(t.lots).toEqual([{ good: 'supplies', from: 2, n: 3, paid: 30 }]); expect(goodsCount(t)).toBe(3)
    expect(tossLot(c, 5)).toEqual(c); expect(c.lots).toHaveLength(2) // (a missing place changes nothing; the input is not changed)
    expect(decodeCargo(encodeCargo(tossLot(t, 0)))).toEqual(emptyCargo())
  })
})
