// THE WORDS ARE IN src/content/text/en/shout.yaml (Q776): the words of shouting at a village with no dock and of the timber job (Q343; since Q473 the timber comes from felled trees, not from a village).
// `{lumber}` in a line is the lumber icon (a picture of logs, not the word), drawn by src/ui/kit.ts.
// `{village}`, `{n}` and `{speaker}` (the mayor's title and name) are filled by `shoutText`. Q347: `buildDone` is the dock-build scene's caption (Q542: the announcer's `buildSay` line is gone).
import EN from './text/en.gen.ts'
import { withCoin } from './money.ts'
export type ShoutTextId = 'hint' | 'holdTap' | 'tooFast' | 'status' | 'ask' | 'built' | 'timberAboard' | 'buildDone'

export const SHOUT_TEXT: Record<ShoutTextId, string> = EN.shout

export const shoutText = (id: ShoutTextId, v: { village?: string; n?: number; speaker?: string } = {}): string =>
  withCoin(SHOUT_TEXT[id]).replaceAll('{village}', v.village ?? 'the village').replaceAll('{n}', String(v.n ?? 0)).replaceAll('{speaker}', v.speaker ?? 'The mayor')
