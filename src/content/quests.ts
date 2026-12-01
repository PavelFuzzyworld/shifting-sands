// The words of the Quests menu (Q346) (Q304).
// `{lumber}` in a line is the lumber icon (a picture of logs, not the word), drawn by src/ui/kit.ts.
// THE WORDS ARE IN src/content/text/en/quests.yaml (Q776); this file holds the ids and the fill helper. `{village}`, `{n}`, `{home}`, `{lost}` and `{cap}` are filled by `questText`.
import EN from './text/en.gen.ts'
import { withCoin } from './money.ts'
export type QuestTextId =
  | 'title' | 'none' | 'noneNote'
  | 'timberBring' | 'timberCut' | 'timberCutAt' | 'timberNoForest'
  | 'crewPick' | 'travellerPickNote'
  | 'rescueBring' | 'rescueNoDock' | 'rescueFind' | 'rescueCount' | 'rescueUnseen'
  | 'waypointOn' | 'more' | 'statusTimber' | 'statusTimberFull' | 'statusAboard' | 'statusNone'
  | 'toastSet' | 'toastActive' | 'toastRemoved' | 'toastDone' | 'toastDoneTail' | 'toastMoved' | 'toastMovedTail'

export const QUEST_TEXT: Record<QuestTextId, string> = EN.quests

export const questText = (id: QuestTextId, v: { button?: string; village?: string; name?: string; n?: number; home?: number; lost?: number; cap?: number } = {}): string =>
  withCoin(QUEST_TEXT[id]).replaceAll('{button}', v.button ?? 'Logbook').replaceAll('{village}', v.village ?? 'the village').replaceAll('{name}', v.name ?? 'someone').replaceAll('{n}', String(v.n ?? 0)).replaceAll('{home}', String(v.home ?? 0)).replaceAll('{lost}', String(v.lost ?? 0)).replaceAll('{cap}', String(v.cap ?? 0))
