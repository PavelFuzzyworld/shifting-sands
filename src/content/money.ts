// PLACEHOLDER TEXT (Q304): the money (Q405): the purse's words, the toasts when coins come in and the Purse tab of the ship's book. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}`, `{kept}`, `{gross}` and `{village}` are filled by `moneyText`. Keep the lines short: a 667 px wide phone shows two columns of rows.
export type MoneyTextId =
  | 'coins' | 'earned' | 'earnedShared' | 'purseStatus' | 'purseEmpty' | 'coinsNote'
  | 'bounty' | 'timber' | 'loot' | 'salvage' | 'robbed'
  | 'sellTimber' | 'sellNone' | 'sold' | 'ledgerNote' | 'ledgerShared'

export const MONEY_TEXT: Record<MoneyTextId, string> = {
  coins: '+{kept} coins',
  earned: '+{kept} coins',
  earnedShared: '+{kept} coins ({gross} earned)',
  purseStatus: 'Your purse: {n} coins',
  purseEmpty: 'No coins earned yet',
  coinsNote: '{n}',
  bounty: 'Reward: {village}',
  timber: 'Timber sold: {village}',
  loot: 'Loot from pirates',
  salvage: 'Salvage from a wreck',
  robbed: 'Robbed by pirates',
  sellTimber: 'Sell timber (+{n})',
  sellNone: 'Sell timber',
  sold: 'Timber sold: +{kept} coins',
  ledgerNote: '{kept}',
  ledgerShared: '{kept} of {gross}',
}

export const moneyText = (id: MoneyTextId, v: { n?: number; kept?: number; gross?: number; village?: string } = {}): string =>
  MONEY_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{kept}', String(v.kept ?? 0)).replace('{gross}', String(v.gross ?? 0)).replace('{village}', v.village ?? 'a village')
