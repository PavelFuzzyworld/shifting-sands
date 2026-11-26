// PLACEHOLDER TEXT (Q304, Q662): the Store (Q720: its own row on the village's top screen, beside the Inn), where the player buys Supplies at one village and sells them at another (src/sim/goods.ts, src/sim/visit.ts builds the rows).
// Pavel rewrites ALL of this before launch; keep the ids, change the words. `{n}`, `{cost}`, `{gross}`, `{profit}`, `{pct}`, `{price}`, `{used}`, `{cap}`, `{village}`, `{capital}` are filled by `tradeText`; `{coin}` is the coin icon.
// Keep the lines short: a 667 px wide phone shows one status line and a two-line description card.
import { withCoin } from './money.ts'

export type TradeTextId =
  | 'row' | 'descRow' | 'title'
  | 'buy' | 'buyNote' | 'descBuy' | 'descBuyOne' | 'sell' | 'sellNote' | 'descSell' | 'sellBack' | 'sellBackNote' | 'descSellBack'
  | 'notTrading' | 'descNotTrading' | 'noRoom' | 'descNoRoom' | 'noCoins' | 'descNoCoins'
  | 'statusAboard' | 'statusPrice' | 'statusRule' | 'statusClosed'
  | 'bought'
  | 'inventory' | 'inventoryFrom' | 'inventoryToss' | 'starts'

export const TRADE_TEXT: Record<TradeTextId, string> = {
  row: 'Store',
  descRow: 'Buy supplies here, sell them at another village for more.',
  title: 'Store',
  buy: 'Buy supplies',
  buyNote: '{n} for {cost} {coin}',
  descBuyOne: 'Supplies are {price} {coin} each; sell them at another village.',
  descBuy: 'Left / Right: how many. Supplies are {price} {coin} each; sell them at another village.',
  sell: 'Sell supplies',
  sellNote: '+{gross} {coin}',
  descSell: 'Sell {n} supplies from elsewhere: +{profit} {coin} profit ({pct} %), before your crew’s cut.',
  sellBack: 'Sell back',
  sellBackNote: '+{capital} {coin}',
  descSellBack: 'Sell {n} supplies bought here back at the price you paid.',
  notTrading: 'Not trading yet',
  descNotTrading: 'Bring the lost of this village home first: {n} to go.',
  noRoom: 'Hold full',
  descNoRoom: 'There is no room in the hold for more supplies.',
  noCoins: 'Not enough coins',
  descNoCoins: 'A supply costs {price} {coin}.',
  statusAboard: 'Aboard: {n} supplies · Hold {used} of {cap}',
  statusPrice: 'A supply costs {price} {coin} and takes one hold slot.',
  statusRule: 'Sold at another village, they bring more the farther it is.',
  statusClosed: 'Not trading yet: {n} lost not home.',
  bought: '{n} supplies loaded',
  inventory: 'Supplies x{n}',
  inventoryFrom: 'from {village}, 1 each',
  inventoryToss: 'from {village}, 1 each · hold to toss them all', // Q662 slice 3: the Inventory's supplies row is held: one hold tosses the whole lot (the coins paid are lost)
  starts: 'Trade starts up at {village}', // Q662 slice 3: shown once, the first time a village can trade (all its lost home and a dock built)
}

export type TradeVars = { n?: number; cost?: number; gross?: number; profit?: number; pct?: number; price?: number; used?: number; cap?: number; capital?: number; village?: string }
/** The words with the numbers filled in (and `{coin}` as the coin icon). */
export const tradeText = (id: TradeTextId, v: TradeVars = {}): string =>
  withCoin(TRADE_TEXT[id]).replace('{n}', String(v.n ?? 0)).replace('{cost}', String(v.cost ?? 0)).replace('{gross}', String(v.gross ?? 0)).replace('{profit}', String(v.profit ?? 0)).replace('{pct}', String(v.pct ?? 0)).replace('{price}', String(v.price ?? 0)).replace('{used}', String(v.used ?? 0)).replace('{cap}', String(v.cap ?? 0)).replace('{capital}', String(v.capital ?? 0)).replace('{village}', v.village ?? 'a village')
