// The visit to a houseboat village (Q238 slice 2; internal id "marina", the player reads "houseboat village"): what the menu offers while the ship lies at the T-quay, as plain data. PURE: no engine, no DOM; the words are in
// src/content/marinas.ts, the game (src/main.ts) runs it. ONE flat screen (Pavel 2026-11-26, answer B), four rows: Sleep (HELD, like the Inn's), Sell supplies (HELD: the keeper only BUYS what the player brings from the villages,
// by the store's price rule, and never sells), News (a press) and Set sail (a press). It rides on the village list's machinery: the rows are `VisitRow`s of the village list's top screen (src/sim/visit.ts `categoryChoices` asks
// `marinaChoices` when the info says `marina`), chosen the village list's way (`VISIT_CHOOSE`; `VISIT_HOLD` holds sleep and sellGoods), so the panel keeps the village screens' size (5 places on desktop and touch; on touch the
// compact layout, Q746). A sale goes into the purse's ledger with v = the place id (MARINA_VI + index, so the Logbook's Purse tab names the houseboat village) and takes every lot (they were all bought at villages). A houseboat village is place id MARINA_VI + index (src/sim/marinas.ts).
import { marinaText } from '../content/marinas.ts'
import { tradeMention, type SkillSay } from '../content/skills.ts'
import { traderPoints } from './skillView.ts'
import { sleepText } from '../content/sleep.ts'
import { villageText } from '../content/village.ts'
import { afterSale, saleQuote, type Cargo, type SaleQuote } from './goods.ts'
import { sellTrade, type Hire, type Purse } from './purse.ts'
import type { Talk } from './conversation.ts'
import type { VisitRow } from './visit.ts'

/** What the houseboat village's menu needs to know (VillageInfo.marina). */
export interface MarinaInfo {
  /** Sleeping is allowed (the Inn's rule, `canSleep`). */
  sleepOk: boolean
  /** What the keeper pays for the supplies aboard: the units, the coins in all (capital + profit), the profit and its percent of the capital. n 0 = nothing to sell. */
  sale: { n: number; gross: number; profit: number; pct: number; /** Q747 slice 4: the crew's Trader and who gives it. */ say?: SkillSay }
  /** The news lines, one per found village (`marinaNewsLines`). */
  news: readonly string[]
}

/** The `from` of a cargo lot never is this (a lot is bought at a village): `saleQuote(cargo, MARINA_AT, ...)` takes every lot. */
export const MARINA_AT = -1

/** The menu's choices, in order (Set sail is added after them by the village list's top screen). */
export function marinaChoices(i: MarinaInfo): VisitRow[] {
  const sell: VisitRow = i.sale.n > 0
    ? { id: 'sellGoods', label: marinaText('sell'), desc: marinaText('sellDesc', { n: i.sale.n, profit: i.sale.profit, pct: i.sale.pct }) + tradeMention(i.sale.say, i.sale.say ? traderPoints(i.sale.say.v) : 0), enabled: true, note: marinaText('sellNote', { gross: i.sale.gross }) }
    : { id: 'sellGoods', label: marinaText('sell'), desc: marinaText('sellNothingDesc'), enabled: false, note: marinaText('sellNothing') }
  const sleep: VisitRow = i.sleepOk
    ? { id: 'sleep', label: sleepText('row'), desc: marinaText('sleepDesc'), enabled: true }
    : { id: 'sleep', label: sleepText('row'), desc: marinaText('sleepDesc'), enabled: false, note: sleepText('notTired') }
  return [sleep, sell, { id: 'news', label: marinaText('news'), desc: marinaText('newsDesc'), enabled: true }]
}

/** The status lines under the title (touch shows the first): what the place is, the supplies aboard and what the keeper pays. */
export function marinaStatusLines(i: MarinaInfo, supplies: number): string[] {
  return [marinaText('status'), supplies > 0 ? marinaText('statusSupplies', { n: supplies }) : marinaText('statusNoSupplies'), ...(i.sale.n > 0 ? [marinaText('statusPays', { gross: i.sale.gross })] : [])]
}

/** What the keeper buys: every unit of supplies aboard (all of them were bought at villages), by the store's rule (`distOf(from)` = metres from village `from` to this place). */
export const marinaSale = (cargo: Cargo, distOf: (from: number) => number, trader = 1): SaleQuote => saleQuote(cargo, MARINA_AT, distOf, trader)
/** The sale in the menu's numbers. */
export const marinaSaleInfo = (q: SaleQuote): MarinaInfo['sale'] => ({ n: q.lines.reduce((a, l) => a + l.n, 0), gross: q.capital + q.profit, profit: q.profit, pct: q.capital > 0 ? Math.round(q.profit / q.capital * 100) : 0 })

export interface MarinaSold { purse: Purse; cargo: Cargo; /** The coins the player keeps (capital + what is left of the profit after the crew's cuts). */ kept: number; gross: number; payouts: ReturnType<typeof sellTrade>['payouts']; n: number }
/** Sell supplies, held to the end (the game's `sellAtMarinaNow`): the keeper takes every unit; the purse is paid the capital and the profit less the crew's cuts (the cuts take from the PROFIT only), the ledger line has v = `vi` (the place id). Undefined when there is nothing to sell. The caller saves the cargo BEFORE the purse (a crash between loses the pay, it can never pay twice). */
export function sellAtMarina(purse: Purse, cargo: Cargo, distOf: (from: number) => number, trader: number, mates: readonly Pick<Hire, 'cut'>[], vi: number): MarinaSold | undefined {
  const q = marinaSale(cargo, distOf, trader)
  if (q.lines.length === 0) return undefined
  const r = sellTrade(purse, q.capital, q.profit, vi, mates)
  return { purse: r.purse, cargo: afterSale(cargo, MARINA_AT), kept: q.capital + r.kept, gross: r.gross, payouts: r.payouts, n: q.lines.reduce((a, l) => a + l.n, 0) }
}

/** One news line per found village (all of them: at most the 5 story villages): how its lost are coming home (`lost` = how many were lost, `home` = how many are back). */
export function marinaNewsLines(villages: readonly { name: string; lost: number; home: number }[]): string[] {
  return villages.map((v) => marinaText('newsLine', { village: v.name, state: v.lost === 0 ? marinaText('newsNoLost') : villageText('statusHome', { n: v.home, lost: v.lost }) }))
}
/** The keeper reads the news out (a conversation, role 'keeper'). */
export function marinaNewsTalk(vi: number, place: string, lines: readonly string[]): Talk {
  return { start: 'news', nodes: { news: { id: 'news', speaker: { role: 'keeper', vi }, lines: [marinaText('newsIntro', { place }), ...(lines.length ? lines : [marinaText('newsNone')])], choices: [{ id: 'ok', label: marinaText('newsReply') }] } } }
}
