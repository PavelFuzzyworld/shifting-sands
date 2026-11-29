// The Almanac (Q544), the Logbook's tab of things the player has come across: one entry per kind of thing, unlocked the first time it is seen (src/sim/almanac.ts).
// THE WORDS ARE IN src/content/text/en/almanac.yaml (Q776); this file holds the ids, their types and the fill helper. `{n}`, `{of}`, `{title}` and `{button}` are filled by `almanacText`.
import EN from './text/en.gen.ts'

export type AlmanacId = 'villages' | 'marinas' | 'pirates' | 'pirateLine' | 'trains' | 'traders' | 'liners' | 'skiffs' | 'ghost' | 'cats' | 'housecats' | 'herds' | 'sandfish' | 'storms' | 'finds' | 'races'

export const ALMANAC_TEXT: Record<AlmanacId, { title: string; text: string }> = EN.almanac.entries

export type AlmanacPageTextId = 'title' | 'status' | 'statusEntry' | 'more' | 'back' | 'new' | 'empty' | 'notice' | 'noticeTouch'

export const ALMANAC_PAGE_TEXT: Record<AlmanacPageTextId, string> = EN.almanac.page

export const almanacText = (id: AlmanacPageTextId, v: { n?: number; of?: number; title?: string; button?: string } = {}): string =>
  ALMANAC_PAGE_TEXT[id].replaceAll('{n}', String(v.n ?? 0)).replaceAll('{of}', String(v.of ?? 0)).replaceAll('{title}', v.title ?? '').replaceAll('{button}', v.button ?? '')
