// The money (Q304, Q405): the purse's words, the toasts when coins come in and the Purse tab of the ship's book.
// THE WORDS ARE IN src/content/text/en/money.yaml (Q776); this file holds the ids, the coin and hull icon characters and the fill helper. `{n}`, `{kept}`, `{gross}`, `{cut}` (= gross - kept, Q684) and `{village}` are filled by `moneyText`; `{coin}` is the coin ICON (Q412, Pavel 2026-11-18: an icon, not the word "coins"), drawn as a picture by src/ui/kit.ts. Keep the lines short: a 667 px wide phone shows two columns of rows.
import EN from './text/en.gen.ts'

export type MoneyTextId =
  | 'coins' | 'earned' | 'earnedShared' | 'purseStatus' | 'purseEmpty' | 'coinsNote'
  | 'bounty' | 'timber' | 'loot' | 'salvage' | 'find' | 'photo' | 'harold' | 'race' | 'robbed' | 'repair' | 'goods' | 'ship' | 'trade' | 'wanted'
  | 'ledgerNote' | 'ledgerShared'

export const MONEY_TEXT: Record<MoneyTextId, string> = EN.money

/** Q412: the coin icon's place in a text: a private-use character that src/ui/kit.ts draws as the coin picture (Kenney New Platformer Pack `hud_coin`, CC0) and measures as one. */
export const COIN = '\uE000'
/** `{coin}` in a text becomes the coin icon. */
/** Q692 (Pavel 2026-11-24: "Hull should use the same icon that is shown on the screen" (the HUD's hull bar, the battle panel's hull line: the Kenney shield)): `{hull}` in a text is this character, drawn as that shield by src/ui/kit.ts. */
export const HULL = '\uE001'
/** Q493 (Pavel 2026-11-20 / 2026-11-30: "icons for resources (lumber etc.) in toasts and the Inventory"): `{lumber}` in a text is this character, drawn as the Kenney logs picture (the sail logo `resource_lumber`) in the text's colour by src/ui/kit.ts. */
export const LUMBER = '\uE002'
export const withCoin = (s: string): string => s.replaceAll('{coin}', COIN).replaceAll('{hull}', HULL).replaceAll('{lumber}', LUMBER)

export const moneyText = (id: MoneyTextId, v: { n?: number; kept?: number; gross?: number; village?: string } = {}): string =>
  withCoin(MONEY_TEXT[id]).replaceAll('{n}', String(v.n ?? 0)).replaceAll('{kept}', String(v.kept ?? 0)).replaceAll('{gross}', String(v.gross ?? 0)).replaceAll('{cut}', String((v.gross ?? 0) - (v.kept ?? 0))).replaceAll('{village}', v.village ?? 'a village')
