// PLACEHOLDER TEXT (Q304, Q400): sleeping through the night at a dock. Pavel rewrites these before launch; keep the ids.
export type SleepTextId = 'row' | 'notTired' | 'asleep' | 'woke'
export const SLEEP_TEXT: Record<SleepTextId, string> = {
  row: 'Sleep until morning',
  notTired: 'from dusk',
  asleep: 'You sleep through the night...',
  woke: 'Morning. You slept at {village}.',
}
export const sleepText = (id: SleepTextId, v: { village?: string } = {}): string => SLEEP_TEXT[id].replace('{village}', v.village ?? 'the dock')
