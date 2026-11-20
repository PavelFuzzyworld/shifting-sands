// PLACEHOLDER TEXT (Q304, Q473): the words of cutting timber from felled trees and picking up lumber logs (src/sim/logs.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` (loads aboard) and `{cap}` (the most the hold takes) are filled by `timberText`. A tree that falls with no room for its timber drops a log you can SEE: it has no toast of its own.
export type TimberTextId = 'aboard'

export const TIMBER_TEXT: Record<TimberTextId, string> = {
  aboard: 'Timber aboard: {n} of {cap}',
}

export const timberText = (id: TimberTextId, v: { n?: number; cap?: number } = {}): string => TIMBER_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{cap}', String(v.cap ?? 0))
