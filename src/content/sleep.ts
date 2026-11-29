// Sleeping through the night at a dock (Q304, Q400).
// THE WORDS ARE IN src/content/text/en/sleep.yaml (Q776); this file holds the ids and the fill helper.
import EN from './text/en.gen.ts'
export type SleepTextId = 'row' | 'notTired' | 'asleep' | 'woke'
export const SLEEP_TEXT: Record<SleepTextId, string> = EN.sleep
export const sleepText = (id: SleepTextId, v: { village?: string } = {}): string => SLEEP_TEXT[id].replaceAll('{village}', v.village ?? 'the dock')
