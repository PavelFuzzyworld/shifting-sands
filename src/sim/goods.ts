// Q662 (Pavel 2026-11-23/24: "buy goods at village A, sell at most any other village for more; uses cargo space; a good trading mate raises the rate"): ferrying Supplies between villages that trade.
// The player buys units of a good at a village (a flat TUNING.trade.price each, one hold unit each), carries them in the hold and sells them at ANOTHER village for the price back plus a profit:
// `tradeRate` of what was paid, growing with the straight-line distance between the two village centres and with the crew's best Trader (percentage points per level above 1). Selling back where
// they were bought returns the price, no profit. Nothing spoils, nothing is time limited. The crew's cuts (src/sim/purse.ts sellTrade) take only from the profit. A lot remembers the village it was
// bought at (`from`) and what was paid, so the profit is known at sale time. Pure: no engine, no DOM; saved per world seed (src/mapStore.ts) under its own key.
import { TUNING } from './tuning.ts'

/** The goods there are; append-only (the save stores the index). */
export const GOOD_IDS = ['supplies'] as const
export type GoodId = (typeof GOOD_IDS)[number]
/** `n` units of `good` bought at village `from` for `paid` coins in all. */
export interface Lot { good: GoodId; from: number; n: number; paid: number }
export interface Cargo { lots: Lot[] }

export const emptyCargo = (): Cargo => ({ lots: [] })
export const cargoKey = (seed: number): string => `shifting-sands:cargo:v1:seed${seed}`
/** Units of trade goods aboard (all of them, or those bought at village `from`). */
export const goodsCount = (c: Cargo, from?: number): number => c.lots.reduce((a, l) => a + (from === undefined || l.from === from ? l.n : 0), 0)

/** A village trades when it is `trading` (every one of its lost home: src/sim/stranded.ts tradesAt) and has at least one built dock. Both ends must. */
export const canTradeAt = (trading: boolean, docks: number): boolean => trading && docks >= 1

/** The return (a fraction of what was paid) of a sale `dist` metres from where it was bought, for a crew whose best Trader is `trader`: rateNear up to `near` m, rateFar from `far` m, straight between; plus perTrader per level above 1. */
export function tradeRate(dist: number, trader = 1): number {
  const T = TUNING.trade, f = Number.isFinite(dist) ? Math.max(0, Math.min(1, (dist - T.near) / (T.far - T.near))) : 0 // (review: an unknown distance pays the near rate, never NaN coins)
  return T.rateNear + (T.rateFar - T.rateNear) * f + T.perTrader * Math.max(0, trader - TUNING.skills.min)
}

export interface BuyQuote { n: number; cost: number; why?: 'noRoom' | 'noCoins' }
/** What `coins` buy with `room` hold units free (one unit each) at `price`: as many as fit and can be paid, or the `want`ed number when less (Q669, Pavel 2026-11-24: Buy takes a quantity, starting at the max; never under 1); `why` when none (the room first). */
export function buyQuote(coins: number, room: number, price = TUNING.trade.price, want = Infinity): BuyQuote {
  const p = Math.max(1, Math.floor(price)), r = Math.max(0, Math.floor(room)), max = Math.min(r, Math.floor(Math.max(0, coins) / p)), n = max > 0 ? Math.max(1, Math.min(max, Number.isFinite(want) ? Math.floor(want) : max)) : 0
  return n > 0 ? { n, cost: n * p } : { n: 0, cost: 0, why: r <= 0 ? 'noRoom' : 'noCoins' }
}
/** Q669: the quantity row stepped by `dir` (-1 / 1) inside 1..`max`, wrapping round like the sail logo's value rows (0 when nothing can be bought). */
export const stepBuyQty = (n: number, max: number, dir: -1 | 1): number => (max <= 0 ? 0 : ((Math.min(Math.max(1, Math.floor(n)), max) - 1 + dir + max) % max) + 1)

/** Adds `n` units bought at village `from` for `paid` coins; a lot of the same good and village is merged. */
export function addLot(c: Cargo, good: GoodId, from: number, n: number, paid: number): Cargo {
  if (n <= 0) return c
  const i = c.lots.findIndex((l) => l.good === good && l.from === from)
  if (i < 0) return { lots: [...c.lots, { good, from, n, paid }] }
  return { lots: c.lots.map((l, j) => (j === i ? { ...l, n: l.n + n, paid: l.paid + paid } : l)) }
}

export interface SaleLine { from: number; n: number; paid: number; profit: number; rate: number }
export interface SaleQuote { lines: SaleLine[]; capital: number; profit: number }
/** What selling everything bought ELSEWHERE than `at` brings at `at`: per lot the profit round(paid x rate) (`distOf(from)`: metres between the two village centres), and the totals. */
export function saleQuote(c: Cargo, at: number, distOf: (from: number) => number, trader = 1): SaleQuote {
  const lines: SaleLine[] = c.lots.filter((l) => l.from !== at && l.n > 0).map((l) => {
    const rate = tradeRate(distOf(l.from), trader)
    return { from: l.from, n: l.n, paid: l.paid, profit: Math.round(l.paid * rate + 1e-9), rate }
  })
  return { lines, capital: lines.reduce((a, l) => a + l.paid, 0), profit: lines.reduce((a, l) => a + l.profit, 0) }
}
/** What selling back at `at` the units bought at `at` returns: the units and what was paid for them (no profit). */
export const backQuote = (c: Cargo, at: number): { n: number; capital: number } => {
  const mine = c.lots.filter((l) => l.from === at)
  return { n: mine.reduce((a, l) => a + l.n, 0), capital: mine.reduce((a, l) => a + l.paid, 0) }
}
/** The cargo after selling at `at` (everything bought elsewhere is gone), after selling back at `at` (what was bought at `at` is gone). */
export const afterSale = (c: Cargo, at: number): Cargo => ({ lots: c.lots.filter((l) => l.from === at) })
export const afterBack = (c: Cargo, at: number): Cargo => ({ lots: c.lots.filter((l) => l.from !== at) })

/** Q662 slice 3: the cargo without the lot at `idx` (tossed overboard; what was paid for it is lost). */
export const tossLot = (c: Cargo, idx: number): Cargo => ({ lots: c.lots.filter((_, i) => i !== idx) })

export const encodeCargo = (c: Cargo): string => JSON.stringify({ v: 1, lots: c.lots.map((l) => [GOOD_IDS.indexOf(l.good), l.from, l.n, l.paid]) })
/** A saved cargo; empty for anything missing, malformed or of another version. Bad lots are dropped one by one; numbers must be sane integers. */
export function decodeCargo(text: string | null | undefined): Cargo {
  if (!text) return emptyCargo()
  try {
    const o = JSON.parse(text) as { v?: unknown; lots?: unknown }
    if (!o || o.v !== 1 || !Array.isArray(o.lots)) return emptyCargo()
    const int = (n: unknown, lo: number, hi: number): number | undefined => (typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : undefined)
    let c = emptyCargo()
    for (const r of o.lots) {
      if (!Array.isArray(r) || r.length !== 4) continue
      const [g, from, n, paid] = [int(r[0], 0, GOOD_IDS.length - 1), int(r[1], 0, 1e6), int(r[2], 1, 1e4), int(r[3], 0, 1e6)]
      if (g === undefined || from === undefined || n === undefined || paid === undefined) continue
      c = addLot(c, GOOD_IDS[g]!, from, n, paid)
    }
    return c
  } catch {
    return emptyCargo()
  }
}
