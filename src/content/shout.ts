// PLACEHOLDER TEXT (Q304): the words of shouting at a village with no dock and of the timber job (Q343). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{village}`, `{n}` and `{speaker}` (the mayor's title and name) are filled by `shoutText`. Q347: `buildSay` / `buildDone` are the dock-build scene's captions.
export type ShoutTextId = 'hint' | 'holdTap' | 'tooFast' | 'status' | 'ask' | 'asked' | 'deliver' | 'deliverNone' | 'leave' | 'accepted' | 'built' | 'load' | 'loadN' | 'loadNone' | 'loadFull' | 'loaded' | 'timberAboard' | 'buildSay' | 'buildDone' | 'askMore' | 'askedMore' | 'deliverMore' | 'acceptedMore' | 'loadHere'

export const SHOUT_TEXT: Record<ShoutTextId, string> = {
  hint: 'Hold to shout to {village}',
  holdTap: 'Hold to shout',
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
  loadN: 'Load {n} timber',
  loadNone: 'Load timber',
  loadFull: 'The hold is full of timber',
  loaded: 'Timber loaded ({n} aboard)',
  timberAboard: 'Timber aboard: {n}',
  buildSay: '{speaker}: "Timber! Everyone to the wall: we build our dock!"',
  buildDone: '{village} has a dock again',
  askMore: 'Build another dock: bring us timber',
  askedMore: 'Waiting for timber for a new dock',
  deliverMore: 'Hand over timber for the new dock ({n} aboard)',
  acceptedMore: '{village} wants another dock: bring timber from another working dock',
  loadHere: 'bring it from another dock',
}

export const shoutText = (id: ShoutTextId, v: { village?: string; n?: number; speaker?: string } = {}): string =>
  SHOUT_TEXT[id].replace('{village}', v.village ?? 'the village').replace('{n}', String(v.n ?? 0)).replace('{speaker}', v.speaker ?? 'The mayor')
