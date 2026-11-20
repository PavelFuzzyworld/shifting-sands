// PLACEHOLDER TEXT (Q304, Q440): the words of the finds (half-buried chests, crates and wrecks the crew dig out or search, src/sim/finds.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` (coins) and `{t}` (timber) are filled by `findText`. The logic only ever picks ids.
export type FindTextId = 'digChest' | 'digCrate' | 'searchWreck' | 'tooFast' | 'digSay' | 'searchSay' | 'gotChest' | 'gotCrate' | 'gotWreck' | 'gotCrateNoTimber' | 'gotWreckNoTimber' | 'holdFull' | 'tooSmallTimber'

export const FIND_TEXT: Record<FindTextId, string> = {
  digChest: 'Dig out the chest',
  digCrate: 'Dig out the crate',
  searchWreck: 'Search the wreck',
  tooFast: 'Slow down to dig',
  digSay: 'Something is under the sand. Dig!',
  searchSay: 'Careful on the old planks...',
  gotChest: 'You dug out a chest',
  gotCrate: 'You dug out a crate: {t} lumber',
  gotWreck: 'You searched the wreck: {t} lumber',
  gotCrateNoTimber: 'You dug out a crate',
  gotWreckNoTimber: 'You searched the wreck',
  holdFull: 'The hold is full: the lumber stays in the sand',
  tooSmallTimber: 'This boat has no room for lumber: it stays in the sand',
}

/** The text of `id` with `{n}` / `{t}` filled (the coins are added by the caller, with the purse's own words and icon: src/content/money.ts). */
export const findText = (id: FindTextId, v: { n?: number; t?: number } = {}): string =>
  FIND_TEXT[id].replaceAll('{coin}', '').replace('{n}', String(v.n ?? 0)).replace('{t}', String(v.t ?? 0))
