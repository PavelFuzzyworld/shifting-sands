// PLACEHOLDER TEXT (Q304): the words of shouting at a village with no dock and of the timber job (Q343; since Q473 the timber comes from felled trees, not from a village). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{village}`, `{n}` and `{speaker}` (the mayor's title and name) are filled by `shoutText`. Q347: `buildSay` / `buildDone` are the dock-build scene's captions.
export type ShoutTextId = 'hint' | 'holdTap' | 'tooFast' | 'status' | 'ask' | 'built' | 'timberAboard' | 'buildSay' | 'buildDone'

export const SHOUT_TEXT: Record<ShoutTextId, string> = {
  hint: 'Hold to shout to {village}',
  holdTap: 'Hold to shout',
  tooFast: 'Slow down to shout',
  status: 'No dock: you shout up to the wall',
  ask: 'We will rebuild our dock: bring us timber',
  built: '{village} rebuilt its dock: you can dock there now',
  timberAboard: 'Timber aboard: {n}',
  buildSay: '{speaker}: "Timber! Everyone to the wall: we build our dock!"',
  buildDone: '{village} has a dock again',
}

export const shoutText = (id: ShoutTextId, v: { village?: string; n?: number; speaker?: string } = {}): string =>
  SHOUT_TEXT[id].replace('{village}', v.village ?? 'the village').replace('{n}', String(v.n ?? 0)).replace('{speaker}', v.speaker ?? 'The mayor')
