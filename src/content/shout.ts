// PLACEHOLDER TEXT (Q304): the words of shouting at a village with no dock and of the timber job (Q343). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{village}` and `{n}` are filled by `shoutText`.
export type ShoutTextId = 'hint' | 'tooFast' | 'status' | 'ask' | 'asked' | 'deliver' | 'deliverNone' | 'leave' | 'accepted' | 'built' | 'load' | 'loadNone' | 'loadFull' | 'loaded' | 'timberAboard'

export const SHOUT_TEXT: Record<ShoutTextId, string> = {
  hint: 'Shout to {village}',
  tooFast: 'Slow down to shout',
  status: 'No dock: you shout up to the wall',
  ask: 'We will rebuild our dock: bring us timber',
  asked: 'They are waiting for timber',
  deliver: 'Hand over timber ({n} aboard)',
  deliverNone: 'Hand over timber',
  leave: 'Sail on',
  accepted: '{village} needs timber for its dock: load it at a working dock',
  built: '{village} rebuilt its dock: you can dock there now',
  load: 'Load timber ({n} aboard)',
  loadNone: 'Load timber',
  loadFull: 'The hold is full of timber',
  loaded: 'Timber loaded ({n} aboard)',
  timberAboard: 'Timber aboard: {n}',
}

export const shoutText = (id: ShoutTextId, v: { village?: string; n?: number } = {}): string =>
  SHOUT_TEXT[id].replace('{village}', v.village ?? 'the village').replace('{n}', String(v.n ?? 0))
