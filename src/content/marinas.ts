// The names of the houseboat villages (Q238, src/sim/marinas.ts), written on the world map (Q304).
// THE WORDS ARE IN src/content/text/en/marinas.yaml (Q776); this file holds the ids and the fill helper.
import EN from './text/en.gen.ts'
// Each world takes its own shuffle of this list, one name per houseboat village.
export const MARINA_NAMES: readonly string[] = EN.marinas.names

// What a houseboat village's menu says (the keeper's rows, the status lines, the news) (Q304, Q238 slice 2; the words are in the same YAML). Player-facing: "houseboat village" (never "marina"; "floating village" is the story's).
import { withCoin } from './money.ts'
export type MarinaTextId =
  | 'status' | 'statusSupplies' | 'statusNoSupplies' | 'statusPays'
  | 'sleepDesc' | 'sell' | 'sellNote' | 'sellDesc' | 'sellNothing' | 'sellNothingDesc' | 'news' | 'newsDesc' | 'newsNone' | 'newsIntro' | 'newsLine' | 'newsReply' | 'newsNoLost'
export const MARINA_TEXT: Record<MarinaTextId, string> = EN.marinas.text
export const marinaText = (id: MarinaTextId, v: Record<string, string | number> = {}): string =>
  withCoin(MARINA_TEXT[id]).replace(/\{(\w+)\}/g, (_m, k: string) => (v[k] !== undefined ? String(v[k]) : `{${k}}`))
