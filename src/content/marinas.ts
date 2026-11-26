// PLACEHOLDER TEXT (Q304): the names of the houseboat villages (Q238, src/sim/marinas.ts), written on the world map. Pavel rewrites ALL of this before launch; keep the shape (a list of names).
// Each world takes its own shuffle of this list, one name per houseboat village.
export const MARINA_NAMES: readonly string[] = [
  'Driftwood Row', 'Lantern Walk', 'Gull Landing', 'Rope and Reed', 'Low Moorings', 'Old Pelican', 'Mossy Keel', 'Quiet Berth',
]

// PLACEHOLDER TEXT (Q304, Q238 slice 2): what a houseboat village's menu says (the keeper's rows, the status lines, the news). Pavel rewrites ALL of this before launch; keep the ids. Player-facing: "houseboat village" (never "marina"; "floating village" is the story's).
import { withCoin } from './money.ts'
export type MarinaTextId =
  | 'status' | 'statusSupplies' | 'statusNoSupplies' | 'statusPays'
  | 'sleepDesc' | 'sell' | 'sellNote' | 'sellDesc' | 'sellNothing' | 'sellNothingDesc' | 'news' | 'newsDesc' | 'newsNone' | 'newsIntro' | 'newsLine' | 'newsReply' | 'newsNoLost'
export const MARINA_TEXT: Record<MarinaTextId, string> = {
  status: 'A houseboat village',
  statusSupplies: 'Supplies aboard: {n}',
  statusNoSupplies: 'No supplies aboard',
  statusPays: 'The keeper pays {gross} {coin} for them',
  sleepDesc: 'Sleep on a houseboat until morning.',
  sell: 'Sell supplies',
  sellNote: '+{gross} {coin}',
  sellDesc: 'Sell {n} supplies: +{profit} {coin} profit ({pct} %), before your crew’s cut. The keeper only buys.',
  sellNothing: 'Nothing to sell',
  sellNothingDesc: 'The keeper buys the supplies you bring from the villages. You have none aboard.',
  news: 'News',
  newsDesc: 'Hear what the keeper has heard of the villages.',
  newsNone: 'Nothing has reached the houseboats yet.',
  newsIntro: 'News at {place}:',
  newsLine: '{village}: {state}',
  newsReply: 'Thank you.',
  newsNoLost: 'Nobody from there is lost',
}
export const marinaText = (id: MarinaTextId, v: Record<string, string | number> = {}): string =>
  withCoin(MARINA_TEXT[id]).replace(/\{(\w+)\}/g, (_m, k: string) => (v[k] !== undefined ? String(v[k]) : `{${k}}`))
