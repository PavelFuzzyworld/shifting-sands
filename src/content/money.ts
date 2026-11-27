// PLACEHOLDER TEXT (Q304): the money (Q405): the purse's words, the toasts when coins come in and the Purse tab of the ship's book. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}`, `{kept}`, `{gross}`, `{cut}` (= gross - kept, Q684) and `{village}` are filled by `moneyText`; `{coin}` is the coin ICON (Q412, Pavel 2026-11-18: an icon, not the word "coins"), drawn as a picture by src/ui/kit.ts. Keep the lines short: a 667 px wide phone shows two columns of rows.
export type MoneyTextId =
  | 'coins' | 'earned' | 'earnedShared' | 'purseStatus' | 'purseEmpty' | 'coinsNote'
  | 'bounty' | 'timber' | 'loot' | 'salvage' | 'find' | 'photo' | 'harold' | 'race' | 'robbed' | 'repair' | 'goods' | 'trade'
  | 'ledgerNote' | 'ledgerShared'

export const MONEY_TEXT: Record<MoneyTextId, string> = {
  coins: '+{kept} {coin}',
  earned: '+{kept} {coin}',
  earnedShared: '+{gross} {coin} (-{cut} for crew)', // (Q698, Pavel 2026-11-24: like the Purse tab's ledger: the earned amount, then the crew's cut; was '+{kept} ({gross} earned)')
  purseStatus: 'Your purse: {n} {coin}',
  purseEmpty: 'No coins earned yet',
  coinsNote: '{n}\u00a0{coin}', // (a no-break space: the number and the coin icon never wrap apart, Q549)
  bounty: 'Reward: {village}',
  timber: 'Lumber sold: {village}',
  loot: 'Loot from pirates',
  salvage: 'Salvage from a wreck',
  find: 'Found in the sand',
  photo: 'A photo job', // (Q660 S1b: kept for an old ledger line; live again in Q342: a Mayor's photo request, paid on showing the photo)
  harold: "Harold's favour", // (Q660 S2: the pay for the photo of Chubs)
  race: 'A race request', // (Q239: a Mayor's race request, paid on the report)
  robbed: 'Robbed by pirates',
  repair: 'Hull repairs',
  goods: 'Supplies bought: {village}', // (Q662: the trade goods)
  trade: 'Supplies sold: {village}',
  ledgerNote: '{kept} {coin}',
  ledgerShared: '{gross} {coin} (-{cut} for crew)', // (Q684, Pavel 2026-11-24: the earned amount, then the crew's cut)
}

/** Q412: the coin icon's place in a text: a private-use character that src/ui/kit.ts draws as the coin picture (Kenney New Platformer Pack `hud_coin`, CC0) and measures as one. */
export const COIN = '\uE000'
/** `{coin}` in a text becomes the coin icon. */
/** Q692 (Pavel 2026-11-24: "Hull should use the same icon that is shown on the screen" (the HUD's hull bar, the battle panel's hull line: the Kenney shield)): `{hull}` in a text is this character, drawn as that shield by src/ui/kit.ts. */
export const HULL = '\uE001'
export const withCoin = (s: string): string => s.replaceAll('{coin}', COIN).replaceAll('{hull}', HULL)

export const moneyText = (id: MoneyTextId, v: { n?: number; kept?: number; gross?: number; village?: string } = {}): string =>
  withCoin(MONEY_TEXT[id]).replace('{n}', String(v.n ?? 0)).replace('{kept}', String(v.kept ?? 0)).replace('{gross}', String(v.gross ?? 0)).replace('{cut}', String((v.gross ?? 0) - (v.kept ?? 0))).replace('{village}', v.village ?? 'a village')
