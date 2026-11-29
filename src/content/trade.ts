// The Store (Q304, Q662) (Q720: its own row on the village's top screen, beside the Inn), where the player buys Supplies at one village and sells them at another (src/sim/goods.ts, src/sim/visit.ts builds the rows).
// THE WORDS ARE IN src/content/text/en/trade.yaml (Q776); this file holds the ids, their types and the fill helper. `{n}`, `{cost}`, `{gross}`, `{profit}`, `{pct}`, `{price}`, `{used}`, `{cap}`, `{village}`, `{capital}` are filled by `tradeText`; `{coin}` is the coin icon.
// Keep the lines short: a 667 px wide phone shows one status line and a two-line description card.
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'

export type TradeTextId =
  | 'row' | 'descRow' | 'title'
  | 'buy' | 'buyNote' | 'descBuy' | 'descBuyOne' | 'sell' | 'sellNote' | 'descSell' | 'sellBack' | 'sellBackNote' | 'descSellBack'
  | 'notTrading' | 'descNotTrading' | 'noRoom' | 'descNoRoom' | 'noCoins' | 'descNoCoins'
  | 'statusAboard' | 'statusPrice' | 'statusRule' | 'statusClosed'
  | 'bought'
  | 'inventory' | 'inventoryFrom' | 'inventoryToss' | 'starts'

export const TRADE_TEXT: Record<TradeTextId, string> = EN.trade

export type TradeVars = { n?: number; cost?: number; gross?: number; profit?: number; pct?: number; price?: number; used?: number; cap?: number; capital?: number; village?: string }
/** The words with the numbers filled in (and `{coin}` as the coin icon). */
export const tradeText = (id: TradeTextId, v: TradeVars = {}): string =>
  withCoin(TRADE_TEXT[id]).replaceAll('{n}', String(v.n ?? 0)).replaceAll('{cost}', String(v.cost ?? 0)).replaceAll('{gross}', String(v.gross ?? 0)).replaceAll('{profit}', String(v.profit ?? 0)).replaceAll('{pct}', String(v.pct ?? 0)).replaceAll('{price}', String(v.price ?? 0)).replaceAll('{used}', String(v.used ?? 0)).replaceAll('{cap}', String(v.cap ?? 0)).replaceAll('{capital}', String(v.capital ?? 0)).replaceAll('{village}', v.village ?? 'a village')
