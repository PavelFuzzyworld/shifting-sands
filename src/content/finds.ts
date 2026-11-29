// The words of the finds (Q304, Q440; half-buried chests, crates and wrecks the crew dig out or search, src/sim/finds.ts).
// THE WORDS ARE IN src/content/text/en/finds.yaml (Q776); this file holds the ids and the fill helper. `{n}` (coins) and `{t}` (timber) are filled by `findText`. The logic only ever picks ids.
import EN from './text/en.gen.ts'

export type FindTextId = 'digChest' | 'digCrate' | 'searchWreck' | 'tooFast' | 'digSay' | 'searchSay' | 'gotChest' | 'gotCrate' | 'gotWreck' | 'gotCrateNoTimber' | 'gotWreckNoTimber' | 'holdFull' | 'tooSmallTimber'

export const FIND_TEXT: Record<FindTextId, string> = EN.finds

/** The text of `id` with `{n}` / `{t}` filled (the coins are added by the caller, with the purse's own words and icon: src/content/money.ts). */
export const findText = (id: FindTextId, v: { n?: number; t?: number } = {}): string =>
  FIND_TEXT[id].replaceAll('{coin}', '').replaceAll('{n}', String(v.n ?? 0)).replaceAll('{t}', String(v.t ?? 0))
